use std::fs;
use std::path::Path;

use crate::models::{DriveInfo, PermissionCheckResult};

#[cfg(windows)]
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
#[cfg(windows)]
use windows_sys::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
#[cfg(windows)]
use windows_sys::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
};
#[cfg(windows)]
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
#[cfg(windows)]
use windows_sys::Win32::UI::Shell::ShellExecuteW;
#[cfg(windows)]
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

#[cfg(windows)]
fn to_wide(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

pub fn list_drives() -> Vec<DriveInfo> {
    let mut drives = Vec::new();

    #[cfg(windows)]
    {
        let bitmask = unsafe { GetLogicalDrives() };
        for i in 0..26u32 {
            if (bitmask & (1 << i)) == 0 {
                continue;
            }
            let letter = (b'A' + i as u8) as char;
            let mount = format!("{letter}:\\");
            let wide_root = to_wide(&mount);

            let drive_type = unsafe { GetDriveTypeW(wide_root.as_ptr()) };
            if drive_type <= 1 {
                continue;
            }
            let is_removable = drive_type == 2;

            let mut vol_name = [0u16; 260];
            let mut fs_name = [0u16; 260];
            let mut flags: u32 = 0;

            let vol_ok = unsafe {
                GetVolumeInformationW(
                    wide_root.as_ptr(),
                    vol_name.as_mut_ptr(),
                    vol_name.len() as u32,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    &mut flags,
                    fs_name.as_mut_ptr(),
                    fs_name.len() as u32,
                )
            } != 0;

            let name = if vol_ok {
                let len = vol_name.iter().position(|&c| c == 0).unwrap_or(vol_name.len());
                String::from_utf16_lossy(&vol_name[..len])
            } else {
                String::new()
            };

            let file_system = if vol_ok {
                let len = fs_name.iter().position(|&c| c == 0).unwrap_or(fs_name.len());
                String::from_utf16_lossy(&fs_name[..len])
            } else {
                String::new()
            };

            let is_read_only = (flags & 0x0008_0000) != 0;

            let mut free_avail: u64 = 0;
            let mut total: u64 = 0;
            let mut total_free: u64 = 0;

            let space_ok = unsafe {
                GetDiskFreeSpaceExW(
                    wide_root.as_ptr(),
                    &mut free_avail,
                    &mut total,
                    &mut total_free,
                )
            } != 0;

            if !space_ok && total == 0 {
                continue;
            }

            let used = total.saturating_sub(total_free);
            let usage_percent = if total > 0 {
                (used as f64 / total as f64) * 100.0
            } else {
                0.0
            };

            let (accessible, access_error) = match fs::read_dir(&mount) {
                Ok(_) => (true, None),
                Err(e) => (false, Some(e.to_string())),
            };

            drives.push(DriveInfo {
                name,
                mount_point: mount,
                file_system,
                total_bytes: total,
                used_bytes: used,
                available_bytes: free_avail,
                usage_percent,
                is_removable,
                is_read_only,
                accessible,
                access_error,
            });
        }
    }

    drives
}

pub fn get_default_locations() -> Vec<String> {
    let mut locations: Vec<String> = list_drives()
        .into_iter()
        .filter(|d| d.accessible)
        .map(|d| d.mount_point)
        .collect();

    if !locations.is_empty() {
        return locations;
    }

    let candidates = [
        dirs::download_dir(),
        dirs::document_dir(),
        dirs::desktop_dir(),
        dirs::picture_dir(),
        dirs::video_dir(),
        Some(std::env::temp_dir()),
    ];

    for c in candidates.into_iter().flatten() {
        if c.exists() && c.is_dir() {
            let s = c.to_string_lossy().to_string();
            if !locations.contains(&s) {
                locations.push(s);
            }
        }
    }
    locations
}

pub fn is_process_elevated() -> bool {
    #[cfg(windows)]
    unsafe {
        let mut token: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut size: u32 = 0;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            &mut elevation as *mut _ as *mut _,
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut size,
        );
        CloseHandle(token);
        ok != 0 && elevation.TokenIsElevated != 0
    }
    #[cfg(not(windows))]
    {
        false
    }
}

pub fn request_uac_elevation() -> Result<bool, String> {
    #[cfg(windows)]
    {
        if is_process_elevated() {
            return Ok(true);
        }
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let verb = to_wide("runas");
        let file = to_wide(&exe.to_string_lossy());
        let res = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                SW_SHOWNORMAL,
            )
        };
        if (res as isize) > 32 {
            Ok(true)
        } else {
            Err("UAC elevation was cancelled or denied by the user".to_string())
        }
    }
    #[cfg(not(windows))]
    {
        Err("Elevation is only supported on Windows".to_string())
    }
}

pub fn check_permissions(paths: &[String]) -> Vec<PermissionCheckResult> {
    let elevated = is_process_elevated();
    paths
        .iter()
        .map(|p| {
            let path = Path::new(p);
            if !path.exists() {
                return PermissionCheckResult {
                    path: p.clone(),
                    readable: false,
                    writable: false,
                    error: Some("Path does not exist".to_string()),
                    is_elevated: elevated,
                };
            }

            let readable = if path.is_dir() {
                fs::read_dir(path)
            } else {
                return match fs::metadata(path) {
                    Ok(meta) => PermissionCheckResult {
                        path: p.clone(),
                        readable: true,
                        writable: !meta.permissions().readonly(),
                        error: None,
                        is_elevated: elevated,
                    },
                    Err(e) => PermissionCheckResult {
                        path: p.clone(),
                        readable: false,
                        writable: false,
                        error: Some(e.to_string()),
                        is_elevated: elevated,
                    },
                };
            };

            match readable {
                Ok(_) => {
                    let writable = fs::metadata(path)
                        .map(|m| !m.permissions().readonly())
                        .unwrap_or(false);
                    PermissionCheckResult {
                        path: p.clone(),
                        readable: true,
                        writable,
                        error: None,
                        is_elevated: elevated,
                    }
                }
                Err(e) => PermissionCheckResult {
                    path: p.clone(),
                    readable: false,
                    writable: false,
                    error: Some(e.to_string()),
                    is_elevated: elevated,
                },
            }
        })
        .collect()
}

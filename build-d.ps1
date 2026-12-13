# Build StorageX Windows release executable & NSIS installer completely on D: drive
$env:RUSTUP_HOME = "D:\toolchains\rustup"
$env:CARGO_HOME = "D:\toolchains\cargo"
$env:CARGO_TARGET_DIR = "D:\toolchains\target-storagex"
$env:TMP = "D:\toolchains\tmp"
$env:TEMP = "D:\toolchains\tmp"
$env:LOCALAPPDATA = "D:\toolchains\localappdata"
$env:STORAGEX_DATA_DIR = "D:\StorageXData"
$env:Path = "D:\toolchains\cargo\bin;D:\toolchains\mingw64\bin;$env:Path"

New-Item -ItemType Directory -Force -Path $env:TMP, $env:LOCALAPPDATA, $env:STORAGEX_DATA_DIR, "D:\Storage detector\release\portable" | Out-Null
Set-Location "D:\Storage detector"

npm run tauri build -- --target x86_64-pc-windows-gnu --no-bundle
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$releaseDir = "D:\toolchains\target-storagex\x86_64-pc-windows-gnu\release"
Copy-Item "$releaseDir\storagex.exe" "D:\Storage detector\release\portable\StorageX.exe" -Force
Copy-Item "$releaseDir\WebView2Loader.dll" "D:\Storage detector\release\portable\WebView2Loader.dll" -Force

& "D:\toolchains\localappdata\tauri\NSIS\makensis.exe" "D:\Storage detector\installer\storagex.nsi"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output "Build complete:"
Get-ChildItem "D:\Storage detector\release" -Recurse -File | Select-Object FullName, Length

# Launch StorageX in development mode with all toolchains and caches on D: drive
$env:RUSTUP_HOME = "D:\toolchains\rustup"
$env:CARGO_HOME = "D:\toolchains\cargo"
$env:CARGO_TARGET_DIR = "D:\toolchains\target-storagex"
$env:TMP = "D:\toolchains\tmp"
$env:TEMP = "D:\toolchains\tmp"
$env:LOCALAPPDATA = "D:\toolchains\localappdata"
$env:STORAGEX_DATA_DIR = "D:\StorageXData"
$env:Path = "D:\toolchains\cargo\bin;D:\toolchains\mingw64\bin;$env:Path"

New-Item -ItemType Directory -Force -Path $env:TMP, $env:LOCALAPPDATA, $env:STORAGEX_DATA_DIR | Out-Null
Set-Location "D:\Storage detector"
npm run tauri dev -- --target x86_64-pc-windows-gnu

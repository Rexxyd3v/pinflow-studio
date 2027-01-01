# Run from the repository root with the ESP32 3.3.12 board package installed.
param(
    [string]$Cli = 'C:\Program Files\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe',
    [string]$Destination = 'releases/esp-sdk/qemu',
    [int]$Jobs = [Math]::Max(1, [Math]::Min(8, [Environment]::ProcessorCount - 1))
)
$ErrorActionPreference = 'Stop'
$factory = Join-Path $PWD ".verification/qemu-factory-$([guid]::NewGuid().ToString('N'))"
$sketch = Join-Path $factory 'NetworkSockets'
node scripts/prepare-radio-test.ts NetworkSockets $sketch
if ($LASTEXITCODE) { throw 'Failed to prepare QEMU sketch' }
$wraps = ((Get-Content scripts/esp32-peripherals.c | Where-Object { $_.StartsWith('// wraps: ') }) -replace '^// wraps: ', '') -join ' '
$flags = 'compiler.c.elf.extra_flags=-Wl,--wrap=' + (($wraps -split '\s+') -join ',--wrap=')
& $Cli compile --jobs $Jobs --fqbn 'esp32:esp32:esp32:FlashMode=dio' --build-property $flags --build-path "$factory/build" $sketch
if ($LASTEXITCODE) { throw 'ESP32 SDK compile failed' }
# Share the Tauri release dependency build with the final Windows binary.
# Let build.rs watch this directory before the exporter writes the QEMU files.
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
cargo run --release --locked --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml --example esp-performance -- --export $factory $Destination
if ($LASTEXITCODE) { throw 'QEMU SDK export failed' }
Write-Output "Verified factory build exported to $Destination"

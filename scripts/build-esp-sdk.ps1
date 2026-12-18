param(
    [string]$Cli = 'C:/Program Files/Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe',
    [string]$Executable = 'src-tauri/target/release/pinflow-studio-3d.exe',
    [string]$Version = '3.3.12'
)
$ErrorActionPreference = 'Stop'
$platforms = (& $Cli core list --json | ConvertFrom-Json).platforms
if ($LASTEXITCODE -or !($platforms | Where-Object { $_.id -eq 'esp32:esp32' -and $_.installed_version -eq $Version })) {
    throw "Install the ESP32 Arduino platform $Version before generating this SDK."
}
$factory = Join-Path $PSScriptRoot "../.verification/sdk-factory-$(New-Guid)"
$sketch = Join-Path $factory 'PinFlowSketch'
$build = Join-Path $factory 'build'
New-Item -ItemType Directory -Path $sketch -Force | Out-Null
@'
#include <WiFi.h>
#include <WebServer.h>
void setup() {}
void loop() {}
'@ | Set-Content (Join-Path $sketch 'PinFlowSketch.ino') -Encoding utf8NoBOM
& $Cli compile --fqbn esp32:esp32:esp32 --jobs 4 --build-path $build $sketch
if ($LASTEXITCODE) { throw 'SDK factory compilation failed.' }
'{"headers":["WiFi.h","WebServer.h"]}' | Set-Content (Join-Path $build 'index.json') -Encoding utf8NoBOM
New-Item -ItemType File -Path (Join-Path $factory 'compile.lock') | Out-Null
$options = Get-Content (Join-Path $build 'build.options.json') -Raw | ConvertFrom-Json
$platform = $options.hardwareFolders.Split(',')[0]
& (Join-Path $PSScriptRoot 'package-esp-sdk.ps1') -Workspace $factory -Platform $platform -Version $Version -Executable $Executable

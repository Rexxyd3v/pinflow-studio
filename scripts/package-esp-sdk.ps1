param(
    [Parameter(Mandatory=$true)][string]$Workspace,
    [Parameter(Mandatory=$true)][string]$Platform,
    [string]$Version = '3.3.12',
    [string]$Executable = 'src-tauri/target/release/pinflow-studio-3d.exe'
)
$ErrorActionPreference = 'Stop'
$destination = Join-Path $PSScriptRoot '../src-tauri/resources/esp-sdk'
$arguments = @('--export-esp-sdk',('"' + (Resolve-Path $Workspace).Path + '"'),('"' + $destination + '"'),$Version)
$exporter = Start-Process -FilePath (Resolve-Path $Executable).Path -ArgumentList $arguments -WindowStyle Hidden -PassThru -Wait
if ($exporter.ExitCode) { throw 'SDK export failed. Finish a successful isolated factory build first.' }
# Preserve corresponding platform sources and license notices beside the objects.
Compress-Archive -LiteralPath $Platform -DestinationPath (Join-Path $destination 'corresponding-platform-source.zip') -Force
@"
ESP32 Arduino platform $Version
Target esp32:esp32:esp32
The included source archive contains corresponding platform and library sources,
license notices and build recipes. Compiler objects are optional accelerators.
PinFlow verifies installed dependency contents and falls back to Arduino CLI
when the installed platform differs. Arduino CLI and the matching board package
must be installed separately.
"@ | Set-Content (Join-Path $destination 'README.txt') -Encoding utf8NoBOM

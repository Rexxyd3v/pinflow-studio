param(
    [Parameter(Mandatory)][string]$MakeNsis,
    [string]$ArduinoCli = 'src-tauri/resources/tools/arduino-cli.exe'
)

# Exercise the actual silent installer hook without touching installed boards,
# the registry or the user's sketchbook. The space in the test path is intentional.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$test = Join-Path $root ('.verification/board setup ' + [guid]::NewGuid().ToString('N'))
$tools = Join-Path $test 'tools'
$status = Join-Path $test 'logs/status.ini'
$calls = Join-Path $tools 'calls.txt'
$cli = Join-Path $tools 'arduino-cli.exe'
New-Item -ItemType Directory -Path $tools -Force | Out-Null
Copy-Item -LiteralPath "$root/src-tauri/installer-hooks.nsh" -Destination $test

function Build-TestInstaller([string]$name, [string]$source) {
    $file = Join-Path $test "$name.nsi"
    Set-Content -LiteralPath $file -Value $source -Encoding ascii
    & $MakeNsis /V2 $file
    if ($LASTEXITCODE) { throw "Could not compile $name" }
}

function Assert-InstallerResult([int]$expected, [string]$step, [string]$result) {
    $process = Start-Process -FilePath "$test/check.exe" -ArgumentList '/S' -Wait -PassThru -WindowStyle Hidden
    $lines = Get-Content -LiteralPath $status
    if ($process.ExitCode -ne $expected -or $lines -notcontains "Step=$step" -or $lines -notcontains "Result=$result") {
        throw "Unexpected exit $($process.ExitCode), status $lines"
    }
}

Build-TestInstaller 'check' @'
Unicode true
!include "LogicLib.nsh"
!define PF_SETUP_DIR "$EXEDIR\logs"
!define PF_BOARD_DIR "$EXEDIR\boards"
!include "installer-hooks.nsh"
OutFile "check.exe"
RequestExecutionLevel user
SilentInstall silent
Var PassiveMode
Section
  StrCpy $PassiveMode 0
  StrCpy $INSTDIR "$EXEDIR"
  ; Switch only the hook's mode after this test installer has started silently.
  IfFileExists "$EXEDIR\interactive" 0 +2
  SetSilent normal
  IfFileExists "$EXEDIR\passive" 0 +2
  StrCpy $PassiveMode 1
  IfFileExists "$EXEDIR\version-test" version normal
  version:
    !insertmacro PF_Run "Checking CLI" "version"
    Goto done
  normal:
    !insertmacro NSIS_HOOK_POSTINSTALL
  done:
SectionEnd
'@

Assert-InstallerResult 1 'Updating board indexes' 'Launch failed'
Build-TestInstaller 'stub' @'
Unicode true
OutFile "tools\arduino-cli.exe"
RequestExecutionLevel user
SilentInstall silent
Section
  FileOpen $1 "$EXEDIR\calls.txt" a
  FileSeek $1 0 END
  FileWrite $1 "$CMDLINE$\r$\n"
  FileClose $1
  IfFileExists "$EXEDIR\fail" 0 +2
  SetErrorLevel 7
SectionEnd
'@

Assert-InstallerResult 0 'Complete' '0'
$commands = @(Get-Content -LiteralPath $calls)
$steps = 'core update-index','core install arduino:avr','core install esp32:esp32','lib update-index','lib install'
if ($commands.Count -ne $steps.Count) { throw "Expected five CLI invocations, got $commands" }
for ($i = 0; $i -lt $steps.Count; $i++) {
    if (!$commands[$i].Contains($steps[$i]) -or !$commands[$i].Contains('--log-file "')) {
        throw "Unexpected command $($commands[$i])"
    }
    if ($commands[$i].Contains('--skip-post-install') -ne $steps[$i].StartsWith('core install ')) {
        throw "Unexpected post-install flag: $($commands[$i])"
    }
}
New-Item -ItemType File -Path "$test/interactive" | Out-Null
Assert-InstallerResult 0 'Complete' '0'
if ((Get-Content -LiteralPath $calls -Tail 5) -match '--skip-post-install') {
    throw 'Interactive setup must retain normal USB driver setup'
}
New-Item -ItemType File -Path "$test/passive" | Out-Null
Assert-InstallerResult 0 'Complete' '0'
if (@(Get-Content -LiteralPath $calls -Tail 5 | Where-Object { $_ -match 'core install .*--skip-post-install' }).Count -ne 2) {
    throw 'Passive setup must skip driver scripts for both cores'
}
Remove-Item -LiteralPath "$test/interactive","$test/passive","$calls"
foreach ($core in 'arduino/hardware/avr','esp32/hardware/esp32') {
    New-Item -ItemType Directory -Path "$test/boards/packages/$core/installed" -Force | Out-Null
}
New-Item -ItemType File -Path "$test/boards/library_index.json" | Out-Null
Assert-InstallerResult 0 'Complete' '0'
$commands = @(Get-Content -LiteralPath $calls)
if ($commands.Count -ne 1 -or !$commands[0].Contains('lib install')) { throw 'Unexpected reinstallation of cores' }
New-Item -ItemType File -Path "$tools/fail" | Out-Null
Assert-InstallerResult 1 'Installing example libraries' '7'

# Validate quoting and log creation with the real packaged Arduino CLI.
New-Item -ItemType File -Path "$test/version-test" | Out-Null
Copy-Item -LiteralPath $ArduinoCli -Destination $cli -Force
Assert-InstallerResult 0 'Checking CLI' '0'
if (!(Select-String -LiteralPath "$test/logs/arduino-cli.log" -Pattern 'arduino-cli version' -Quiet)) {
    throw 'Arduino CLI did not log its version'
}
Remove-Item -LiteralPath $cli
Write-Output 'Installer hooks passed: missing tool, silent, interactive, passive, existing cores, CLI failure, bundled CLI version.'

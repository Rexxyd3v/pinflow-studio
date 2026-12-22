param(
    [string]$ArduinoCli = "$env:ProgramFiles\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe",
    [string]$GplText = "$env:LOCALAPPDATA\Arduino15\packages\builtin\tools\serial-discovery\1.5.2\LICENSE.txt"
)

$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    foreach ($file in @($ArduinoCli, $GplText, 'releases/picsimlab_win64/lib/qemu/libqemu-xtensa.dll',
            'src-tauri/resources/esp-sdk/manifest.json', 'src-tauri/resources/esp-sdk/corresponding-platform-source.zip')) {
        if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing release input $file" }
    }
    if ((& $ArduinoCli version) -notmatch 'Version:\s+1\.5\.1\b') { throw 'Expected Arduino CLI 1.5.1' }
    if ((Get-Content $GplText -Raw) -notmatch 'Version 3, 29 June 2007') { throw 'Expected GPL v3 text' }
    $tools = 'src-tauri/resources/tools'
    New-Item -ItemType Directory -Force $tools | Out-Null
    Copy-Item $ArduinoCli "$tools/arduino-cli.exe"
    Copy-Item $GplText "$tools/GPL-3.0.txt"
    Set-Content "$tools/NOTICE.txt" -Value 'Arduino CLI 1.5.1 (GPL-3.0) source https://github.com/arduino/arduino-cli/tree/v1.5.1'
    npm.cmd run tauri -- build --bundles nsis --config src-tauri/tauri.release.conf.json
    if ($LASTEXITCODE -ne 0) { throw 'Tauri installer build failed' }
    $version = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
    $setup = 'releases/PinFlow-Studio-Setup.exe'
    Copy-Item "src-tauri/target/release/bundle/nsis/PinFlow Studio_${version}_x64-setup.exe" $setup
    $hash = (Get-FileHash $setup -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content "$setup.sha256" "$hash  PinFlow-Studio-Setup.exe" -Encoding ascii
} finally {
    Pop-Location
}

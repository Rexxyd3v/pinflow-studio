param([string]$Cache = '.verification/release-inputs', [string]$Runtime = 'releases/picsimlab_win64')
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Cache | Out-Null

function Expand-VerifiedPackage($Name, $Url, $Checksum) {
    $zip = Join-Path $Cache "$Name.zip"
    if (!(Test-Path $zip)) {
        Invoke-WebRequest $Url -OutFile $zip -MaximumRetryCount 3
    }
    if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $Checksum) {
        throw "Checksum mismatch for $zip"
    }
    Expand-Archive $zip -DestinationPath (Join-Path $Cache $Name) -Force
}

Expand-VerifiedPackage cli 'https://github.com/arduino/arduino-cli/releases/download/v1.5.1/arduino-cli_1.5.1_Windows_64bit.zip' 'fabe42e0eb04d00e776a66178299ff95a46c623dbc260f997e58fd514853dd40'
Expand-VerifiedPackage pic 'https://github.com/lcgamboa/picsimlab/releases/download/v0.9.3/PICSimLab_0.9.3_260920_win64.zip' 'b7014c97a839dc388a253fde10c1914ccb5f9a691e58e540831ba1e6bb208138'

foreach ($file in @(
    'AUTHORS', 'COPYING', 'libgcrypt-20.dll', 'libglib-2.0-0.dll', 'libgpg-error-0.dll',
    'libiconv-2.dll', 'libintl-8.dll', 'libpcre2-8-0.dll', 'libwinpthread-1.dll', 'zlib1.dll',
    'lib/qemu/libqemu-xtensa.dll', 'lib/qemu/fw/esp32-v3-rom-app.bin', 'lib/qemu/fw/esp32-v3-rom.bin'
)) {
    $target = Join-Path $Runtime $file
    New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
    Copy-Item -LiteralPath "$Cache/pic/picsimlab_win64/$file" -Destination $target
}

# Run on the release maintainer's Windows account. Never print the private key.
param([switch] $CopySecret, [switch] $SignLocal, [string] $SevenZip='7z.exe')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$folder = Join-Path $env:LOCALAPPDATA 'PinFlow-Release'
$key = Join-Path $folder 'signing-key.dpapi'
$pub = Join-Path $PSScriptRoot '../src-tauri/update-key.hex'
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
if ($CopySecret -or $SignLocal) {
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($key), $null, $scope)
    if ($CopySecret) {
        Set-Clipboard -Value ([Convert]::ToBase64String($bytes))
        Write-Host 'Paste into the PINFLOW_SIGNING_KEY Actions secret. Clear the clipboard afterwards.'
    } else {
        $version = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
        $folder = "releases/v$version"
        $exe = Get-Item src-tauri/target/release/pinflow-studio-3d.exe
        $setup = Get-Item "$folder/PinFlow-Studio-Setup.exe"
        if ($exe.VersionInfo.ProductVersion -ne $version -or $setup.VersionInfo.ProductVersion -ne $version) {
            throw 'Rebuild both artifacts before signing.'
        }
        $unpacked = ".verification/unpacked-$version-$([guid]::NewGuid())"
        & $SevenZip x $setup.FullName "-o$unpacked" -y -bso0
        if ($LASTEXITCODE) {throw 'Failed to extract installer'}
        node "$PSScriptRoot/update-pack.mjs" pack $folder $unpacked
        if ($LASTEXITCODE) {throw 'Packing failed'}
        try {
            $env:PINFLOW_SIGNING_KEY = [Convert]::ToBase64String($bytes)
            node "$PSScriptRoot/update-pack.mjs" sign $folder
            if ($LASTEXITCODE) {throw 'Signing failed'}
        } finally { Remove-Item Env:PINFLOW_SIGNING_KEY }
    }
    return
}
if ((Test-Path $pub) -or (Test-Path $key)) {throw 'A signing key already exists. Refusing to overwrite it.'}
$pair = node -e "const {privateKey:k,publicKey:p}=require('node:crypto').generateKeyPairSync('rsa',{modulusLength:3072});console.log(JSON.stringify({key:k.export({format:'der',type:'pkcs8'}).toString('base64'),n:Buffer.from(p.export({format:'jwk'}).n,'base64url').toString('hex')}))" | ConvertFrom-Json
if ($LASTEXITCODE -or $pair.n.Length -ne 768) {throw 'Could not generate the signing key.'}
New-Item -ItemType Directory -Force -Path $folder | Out-Null
[IO.File]::WriteAllBytes($key,[Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($pair.key),$null,$scope))
[IO.File]::WriteAllText($pub,$pair.n)
Write-Host "Saved Windows user-protected signing key to $key and public modulus to $pub."

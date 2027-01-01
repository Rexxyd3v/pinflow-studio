# Embedded by PinFlow. No downloaded scripts run here.
$ErrorActionPreference = 'Stop'
$stage = $env:PINFLOW_STAGE
$plan = Get-Content -LiteralPath (Join-Path $stage 'plan.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$exe = $plan.target
$root = Split-Path -LiteralPath $exe
$backup = Join-Path $stage 'backup'
$pending = Join-Path $stage 'pending'
$healthy = Join-Path $stage 'healthy'
$report = Join-Path (Split-Path -LiteralPath $stage) 'failure.txt'
$reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PinFlow Studio'
$registered = (Get-ItemProperty -LiteralPath $reg -ErrorAction SilentlyContinue).InstallLocation -eq $root
function Confirm-UpdateFile($path,$hash) {
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $hash) {throw 'Update file changed'}
}
function Set-InstalledVersion($version) {
    if ($registered) {Set-ItemProperty -LiteralPath $reg -Name DisplayVersion -Value $version}
}
function Start-PinFlow {
    Start-Process -FilePath $exe -WorkingDirectory $root -PassThru
}
if (Test-Path -LiteralPath $pending) {throw 'Another update is pending'}
$owner = Get-Process -Id $plan.pid -ErrorAction SilentlyContinue
New-Item -Path $pending -ItemType File | Out-Null
if ($owner -and !$owner.WaitForExit(30000)) {
    Remove-Item -LiteralPath $pending
    exit 1
}
$changed = @()
$started = $null
$full = [bool]$plan.setup
$managed = @('pinflow-studio-3d.exe','uninstall.exe','esp-sdk','tools','picsimlab_win64')
try {
    if (Test-Path -LiteralPath $healthy) {Remove-Item -LiteralPath $healthy}
    New-Item -Path $backup -ItemType Directory | Out-Null
    if ($full) {
        $setup = Join-Path $stage 'PinFlow-Studio-Setup.exe'
        Confirm-UpdateFile $setup $plan.setup
        foreach ($name in $managed) {
            $old = Join-Path $root $name
            if (Test-Path -LiteralPath $old) {
                Copy-Item -LiteralPath $old -Destination $backup -Recurse
            }
        }
        $changed = $managed
        $installer = Start-Process -FilePath $setup -ArgumentList ('/S /UPDATE /D='+$root) -PassThru -Wait -WindowStyle Hidden
        if ($installer.ExitCode -ne 0) {throw 'Installer failed'}
    } else {
        foreach ($file in $plan.files) {
            $src = Join-Path $stage $file.source
            $dst = Join-Path $root $file.name
            $old = Join-Path $backup $file.name
            Confirm-UpdateFile $src $file.hash
            if (Test-Path -LiteralPath $dst) {
                [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($old)) | Out-Null
                [IO.File]::Copy($dst,$old)
            }
            [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dst)) | Out-Null
            $changed += $file.name
            [IO.File]::Copy($src,$dst,$true)
            Confirm-UpdateFile $dst $file.hash
        }
    }
    Confirm-UpdateFile $exe $plan.binary
    Set-InstalledVersion $plan.version
    $started = Start-PinFlow
    $ok = $false
    for ($i=0;$i -lt 360;$i++) {
        if ($started.HasExited) {break}
        if ((Test-Path -LiteralPath $healthy) -and ((Get-Content -LiteralPath $healthy -Raw) -eq [string]$started.Id)) {
            $ok = $true
            break
        }
        Start-Sleep -Milliseconds 250
    }
    if (!$ok) {throw 'Startup check failed'}
} catch {
    $why = $_.Exception.Message
    try {
        if ($started -and !$started.HasExited) { $started.Kill(); $started.WaitForExit() }
        foreach ($name in $changed) {
            $old = Join-Path $backup $name
            $dst = Join-Path $root $name
            if ($full -and (Test-Path -LiteralPath $old -PathType Container)) {
                Copy-Item -LiteralPath $old -Destination $root -Recurse -Force
            } elseif (Test-Path -LiteralPath $old -PathType Leaf) {
                [IO.File]::Copy($old,$dst,$true)
            } elseif (!$full -and (Test-Path -LiteralPath $dst -PathType Leaf)) {
                Remove-Item -LiteralPath $dst
            }
        }
        Set-InstalledVersion $plan.previous
        [IO.File]::WriteAllText($report,('Update failed. Kept v'+$plan.previous+'. '+$why))
        Start-PinFlow | Out-Null
    } catch {
        [IO.File]::WriteAllText($report,('Recovery incomplete. Backup saved at '+$backup))
        exit 1
    }
}
# Only remove the specific completed version folder in PinFlow's private cache.
if ((Split-Path -Leaf $stage) -eq ('v'+$plan.version) -and (Split-Path -Leaf (Split-Path -LiteralPath $stage)) -eq 'updates') {
    Remove-Item -LiteralPath $stage -Recurse -Force
}

# Windows PowerShell test in a disposable directory. Never invokes the installed app.
$ErrorActionPreference='Stop'
$testRoot=Join-Path (Resolve-Path .verification) ("update QA "+[guid]::NewGuid())
New-Item -ItemType Directory -Path $testRoot | Out-Null
$code = @'
using System;
using System.IO;
using System.Diagnostics;
public class TestApp {
    public static int Main() {
        string dir = Environment.GetEnvironmentVariable("PINFLOW_STAGE");
        string mode = Path.GetFileNameWithoutExtension(Process.GetCurrentProcess().MainModule.FileName);
        if (mode=="PinFlow-Studio-Setup") {
            File.WriteAllText(Path.Combine(Environment.CurrentDirectory,"tools","resource.txt"),"modified");
            return 1;
        }
        if (File.Exists("old.txt") && File.ReadAllText("old.txt")=="updated") {
            if(Environment.GetEnvironmentVariable("PF_TEST")=="crash")return 1;
            File.WriteAllText(Path.Combine(dir,"healthy"),Process.GetCurrentProcess().Id.ToString());
            System.Threading.Thread.Sleep(1100);
        }else File.WriteAllText("restored.txt","yes");
        return 0;
    }
}
'@
$dummy=Join-Path $testRoot 'fixture.exe'
Add-Type -TypeDefinition $code -OutputAssembly $dummy -OutputType WindowsApplication
$hash=(Get-FileHash $dummy).Hash
$program=Get-Content "$PSScriptRoot/../src-tauri/src/releases/apply.ps1" -Raw
foreach($mode in @('success','crash','corrupt','installer')){
    $env:PF_TEST=$mode
    $dir=Join-Path $testRoot $mode
    $env:PINFLOW_STAGE=Join-Path $dir 'updates\v0.2.2'
    $stage=$env:PINFLOW_STAGE
    $root=Join-Path $dir 'app'
    New-Item -ItemType Directory -Path $stage,"$root\tools" | Out-Null
    $exe=Join-Path $root 'pinflow-studio-3d.exe'
    Copy-Item $dummy $exe
    Copy-Item $dummy "$stage\PinFlow-Studio-Setup.exe"
    [IO.File]::WriteAllText("$root\tools\resource.txt",'original')
    [IO.File]::WriteAllText("$root\old.txt",'original')
    [IO.File]::WriteAllText("$stage\0.ready",'updated')
    $item=@{name='old.txt';source='0.ready';hash=(Get-FileHash "$stage\0.ready").Hash}
    $plan=@{target=$exe;files=@($item);pid=999999999;binary=$hash;version='0.2.2';previous='0.2.1';setup=''}
    if($mode -eq 'corrupt'){$item.hash='wrong'}
    if($mode -eq 'installer'){$plan.setup=$hash}
    $plan | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath "$stage\plan.json" -Encoding UTF8
    Push-Location $root
    try {
        & powershell.exe -NoProfile -NonInteractive -Command $program
        if ($LASTEXITCODE) {throw "$mode helper failed"}
    }finally{Pop-Location}
    if (Test-Path $stage){throw 'Staging folder not cleaned'}
    if($mode -eq 'success'){
        if((Get-Content "$root\old.txt") -ne 'updated'){throw 'Failed to apply'}
    }else{
        for($i=0;$i -lt 20 -and !(Test-Path "$root\restored.txt");$i++){Start-Sleep -Milliseconds 100}
        if(!(Test-Path "$dir\updates\failure.txt") -or !(Test-Path "$root\restored.txt") -or
            (Get-Content "$root\old.txt") -ne 'original' -or (Get-Content "$root\tools\resource.txt") -ne 'original'){throw 'Rollback failed'}
    }
    Write-Host "Passed $mode"
}

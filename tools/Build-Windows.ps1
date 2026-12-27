[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root 'src\PlanMyWeek.Windows\PlanMyWeek.Windows.csproj'
$version = ([xml](Get-Content -LiteralPath $project -Raw)).Project.PropertyGroup.Version
$artifacts = Join-Path $root 'artifacts'
$stage = Join-Path $artifacts ('windows-' + [Guid]::NewGuid().ToString('N'))
$zip = Join-Path $artifacts "PlanMyWeek-$version-Windows-x64.zip"

if ([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'Run this packaging script on Windows x64.'
}
New-Item -Path $stage -ItemType Directory -Force | Out-Null
dotnet publish $project -c Release --self-contained false -p:NuGetAudit=false -o $stage
if ($LASTEXITCODE -ne 0) {throw 'Windows publish failed.'}
$exe = Join-Path $stage 'PlanMyWeek.exe'
$log = Join-Path $artifacts 'windows-self-test.log'
$process = Start-Process -FilePath $exe -ArgumentList '--self-test' -WindowStyle Hidden -PassThru -RedirectStandardError $log
if (-not $process.WaitForExit(90000)) {
    Stop-Process -Id $process.Id -ErrorAction SilentlyContinue
    throw 'The isolated Windows smoke test timed out.'
}
if ($process.ExitCode -ne 0) {
    Get-Content -LiteralPath $log
    throw "The isolated Windows smoke test failed ($($process.ExitCode))."
}
Copy-Item -LiteralPath (Join-Path $root 'WINDOWS.md') -Destination $stage
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force
Write-Output "Passed isolated Windows self-test. Built $zip"
Write-Output "Unpacked executable: $exe"

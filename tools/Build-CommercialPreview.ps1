[CmdletBinding()]
param([ValidateSet('Windows','Android','Stage')][string]$Target='Stage')
$ErrorActionPreference='Stop'
$stage = & node (Join-Path $PSScriptRoot 'stage-commercial.cjs')
if ($LASTEXITCODE -ne 0 -or -not $stage) { throw 'Could not stage a separate commercial preview.' }
Write-Output "Isolated commercial preview with simulated purchases in $stage"
if ($Target -eq 'Stage') { return }
$out=Join-Path $stage 'package'
if ($Target -eq 'Windows') {
    $project=Join-Path $stage 'src\PlanMyWeek.Windows\PlanMyWeek.Windows.csproj'
    & dotnet publish $project -c Release --self-contained false -p:NuGetAudit=false -p:RestoreIgnoreFailedSources=true -o $out
    if ($LASTEXITCODE -ne 0) { throw 'Windows preview failed.' }
    $exe=Join-Path $out 'PlanMyWeekPreview.exe'
    $log=Join-Path $stage 'selftest.log'
    $process=Start-Process -FilePath $exe -ArgumentList '--self-test' -WindowStyle Hidden -PassThru -RedirectStandardError $log
    if (-not $process.WaitForExit(120000)) {
        Stop-Process -Id $process.Id -ErrorAction SilentlyContinue
        throw 'Preview smoke test timed out.'
    }
    if ($process.ExitCode -ne 0) { throw "Preview smoke test failed. Check $log" }
} else {
    $project=Join-Path $stage 'src\QuoVadis\QuoVadis.csproj'
    $arguments=@('build',$project,'-f','net11.0-android','-c','Release','-p:NuGetAudit=false',
        '-p:AndroidKeyStore=false','-p:RestoreIgnoreFailedSources=true',"-p:BaseOutputPath=$out\")
    if ($env:ANDROID_HOME) { $arguments += "-p:AndroidSdkDirectory=$env:ANDROID_HOME" }
    if ($env:JAVA_HOME) { $arguments += "-p:JavaSdkDirectory=$env:JAVA_HOME" }
    & dotnet @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Android preview failed.' }
}
Write-Output "Preview only. Do not distribute. Output in $out"

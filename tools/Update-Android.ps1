<#
  Upgrade an existing diary in place on one USB phone. Pass an emulator serial
  only when testing in a disposable Android Virtual Device.
#>
[CmdletBinding()]
param(
    [string]$Apk = (Join-Path (Split-Path -Parent $PSScriptRoot) 'artifacts\QuoVadis-2027.apk'),
    [ValidatePattern('^emulator-\d+$')][string]$TestEmulator
)
$ErrorActionPreference = 'Stop'
$package = 'com.lolliesoft.quovadis'
$adb = @(
    (Get-Command adb.exe -ErrorAction SilentlyContinue).Source
    "$env:ANDROID_HOME\platform-tools\adb.exe"
    "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
    "${env:ProgramFiles(x86)}\Android\android-sdk\platform-tools\adb.exe"
) | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1

if (!$adb) { throw 'Android platform-tools are required.' }
$Apk = (Resolve-Path -LiteralPath $Apk).Path
[xml]$project = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\src\QuoVadis\QuoVadis.csproj') -Raw
$version = $project.Project.PropertyGroup[0].ApplicationDisplayVersion
$code = [int]$project.Project.PropertyGroup[0].ApplicationVersion
$target = @('-d')
if ($TestEmulator) { $target = @('-s', $TestEmulator) }
$serial = (& $adb @target get-serialno 2>$null)
if ($LASTEXITCODE -or !$serial -or $serial -eq 'unknown') {
    throw 'Connect one unlocked USB phone, allow USB debugging and try again.'
}
function Invoke-DiaryDevice {
    $output = & $adb -s $serial @args
    if ($LASTEXITCODE) { throw "Android command failed. Keep the app installed and retry after reconnecting." }
    return $output
}
function Get-DiaryInstall {
    $details = (Invoke-DiaryDevice shell dumpsys package $package) -join [Environment]::NewLine
    if ($details -notmatch 'versionCode=(\d+)') { throw 'An installed Quo Vadis diary was not found. No update attempted.' }
    $installed = [int]$Matches[1]
    if ($details -notmatch 'firstInstallTime=([^\r\n]+)') { throw 'Could not check the original installation date.' }
    return @{ Code = $installed; First = $Matches[1].Trim() }
}
$before = Get-DiaryInstall
if ($before.Code -gt $code) { throw 'A newer build is installed. No downgrade attempted.' }
if ($before.Code -lt $code) {
    Write-Output "Updating build $($before.Code) to $version (build $code) in place."
    $result = Invoke-DiaryDevice install -r $Apk
    if ($result -notcontains 'Success') { throw "Update unsuccessful. Keep the current app and its storage. $result" }
    $after = Get-DiaryInstall
    if ($before.First -ne $after.First -or $after.Code -ne $code) { throw 'The Android package details could not be verified.' }
    Write-Output "Build $code installed. Original installation date unchanged."
} else {
    Write-Output "Build $code already installed. Verifying without reinstalling."
}
$baseApk = (Invoke-DiaryDevice shell pm path $package | Where-Object { $_ -match '/base\.apk$' } | Select-Object -First 1) -replace '^package:', ''
if (!$baseApk -or $baseApk -notmatch '^/data/app/[\w=~+./-]+/base\.apk$') { throw 'Could not verify installed package path.' }
$hash = ((Invoke-DiaryDevice shell sha256sum $baseApk) -split '\s+')[0]
if ($hash -ne (Get-FileHash -LiteralPath $Apk -Algorithm SHA256).Hash) { throw 'Installed APK did not match the local release.' }
Write-Output 'Installed APK matches the signed release.'
$activity = Invoke-DiaryDevice shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER $package |
    Where-Object { $_.StartsWith("$package/") } | Select-Object -First 1
if (!$activity) { throw 'The app was installed, but Android did not return a launcher activity.' }
Invoke-DiaryDevice shell am start -W -n $activity | Out-Null
$tag = [regex]::Escape($version)
for ($check = 0; $check -lt 15; $check++) {
    Start-Sleep -Seconds 2
    $record = Invoke-DiaryDevice logcat -d -v brief -s DiaryUpgrade:I |
        Select-String -Pattern "Verified layout $tag snapshot rows=(\d+) loaded=(\d+)" | Select-Object -Last 1
    if ($record) {
        $counts = $record.Matches[0].Groups
        if ($counts[1].Value -ne $counts[2].Value) { throw 'Entry counts differ. Check the diary before making edits.' }
        Write-Output "Verified recovery copy and loaded $($counts[2].Value) entries."
        return
    }
}
throw 'The upgrade is installed, but the first-load recovery check could not be confirmed. Unlock the phone and check the diary.'

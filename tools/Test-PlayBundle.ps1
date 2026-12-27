<#
    Local package-format rehearsal only. This uses the personal code without
    billing and is unsuitable for upload. No keys or Play accounts are needed.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root 'src\QuoVadis\QuoVadis.csproj'
$out = Join-Path $root 'artifacts\PlayRehearsal'
$buildArgs = @('build', $project, '-f', 'net11.0-android', '-c', 'Release', '--no-restore',
    '-p:AndroidPackageFormats=aab', "-p:BaseOutputPath=$out\", '-p:AndroidKeyStore=false')
if ($env:ANDROID_HOME) { $buildArgs += "-p:AndroidSdkDirectory=$env:ANDROID_HOME" }
if ($env:JAVA_HOME) { $buildArgs += "-p:JavaSdkDirectory=$env:JAVA_HOME" }
& dotnet @buildArgs
if ($LASTEXITCODE) { throw 'The local bundle rehearsal failed.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$bundles = @(Get-ChildItem -LiteralPath $out -Recurse -Filter '*.aab' -File | Where-Object { $_.Name -notmatch '-Signed' })
if ($bundles.Count -ne 1) { throw 'Expected one unsigned package in the rehearsal directory.' }
$zip = [IO.Compression.ZipFile]::OpenRead($bundles[0].FullName)
try {
    $files = $zip.Entries.FullName
    foreach ($file in 'BundleConfig.pb','base/manifest/AndroidManifest.xml','base/assets/wwwroot/index.html',
        'base/assets/wwwroot/everyday6.js','base/assets/wwwroot/notebook6.js','base/lib/arm64-v8a/*.so','base/lib/x86_64/*.so') {
        if (!($files -like $file)) { throw "Bundle missing $file" }
    }
    if ($files -match '(^META-INF/.*\.(RSA|DSA|EC)$|store-preview/|release/art/)') { throw 'Unexpected signature or preview contents.' }
    Write-Output 'Verified unsigned bundle structure, Android assets and both ABIs. Local rehearsal only. Do not upload.'
} finally {
    $zip.Dispose()
}

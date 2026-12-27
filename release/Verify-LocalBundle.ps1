<#
  Inspect an existing rehearsal without signing, uploading or running it.
  Run tools/Test-PlayBundle.ps1 separately to produce the local AAB.
#>
[CmdletBinding()]
param(
    [string] $Directory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'artifacts\PlayRehearsal')
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$bundles = @(Get-ChildItem -LiteralPath $Directory -File -Recurse -Filter '*.aab')
$plain = @($bundles | Where-Object { $_.Name -notmatch '-Signed\.aab$' })
if ($plain.Count -ne 1) { throw 'Expected one unsigned AAB.' }
$required = @('BundleConfig.pb', 'base/manifest/AndroidManifest.xml', 'base/assets/wwwroot/index.html',
    'base/lib/arm64-v8a/*.so', 'base/lib/x86_64/*.so')
foreach ($name in 'planner.js','diary-ui.js','tablet10.js','tablet10.css','sync10.js','sync10.css') {
    $required += 'base/assets/wwwroot/' + $name
}
foreach ($bundle in $bundles) {
    $signed = $bundle.Name -match '-Signed\.aab$'
    $zip = [IO.Compression.ZipFile]::OpenRead($bundle.FullName)
    try {
        $files = $zip.Entries.FullName
        foreach ($name in $required) {
            if (!($files -like $name)) { throw "Rehearsal missing $name" }
        }
        if ($files -match '(^|/)(store-preview|release)/|/(fixture\.js|sample\.js|demo-frame\.html)$|\.(db3?|sqlite|jks|keystore|p12|dpapi)$') {
            throw 'Preview content or private files detected in the bundle.'
        }
        $hasSignature = [bool]($files -match '^META-INF/.*\.(RSA|DSA|EC)$')
        if ($signed -ne $hasSignature) { throw 'Filename and signing state disagree.' }
        $reader = [IO.StreamReader]::new($zip.GetEntry('base/assets/wwwroot/index.html').Open())
        try { $html = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if ($html -match 'StoreSimulation|store-preview|FictionalDiary') { throw 'Store or demonstration code detected.' }
        foreach ($asset in [regex]::Matches($html,'(?:href|src)="([\w.-]+\.(?:js|css))"')) {
            if (!$zip.GetEntry('base/assets/wwwroot/' + $asset.Groups[1].Value)) { throw 'An app script or stylesheet is missing.' }
        }
    } finally { $zip.Dispose() }
    if ($signed) {
        $verify = (Get-Command jarsigner -ErrorAction Stop).Source
        $result = & $verify '-J-Duser.language=en' '-J-Duser.country=US' -verify $bundle.FullName
        if ($LASTEXITCODE -ne 0 -or !($result -match '^jar verified\.') -or ($result -match 'unsigned entries')) {
            throw 'JAR signature verification failed or entries were excluded.'
        }
    }
    Write-Output "Rehearsal asset checks passed for $($bundle.Name)."
}
Write-Output 'Personal code only. Keep these files local. No publisher identity or production signing key was verified.'

<#
  Sign the locally built release APK with a persistent per-user signing identity.
  The private key and its Windows-protected password stay outside the source tree.
#>
[CmdletBinding()]
param(
    [string]$AndroidSdk = $env:ANDROID_HOME,
    [string]$JavaHome = $env:JAVA_HOME,
    [string]$KeyDirectory = (Join-Path $env:LOCALAPPDATA 'Lolliesoft\QuoVadis\Signing')
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$package = 'com.lolliesoft.quovadis'
$unsigned = Join-Path $root "src\QuoVadis\bin\Release\net11.0-android\$package.apk"
$release = Join-Path $root 'artifacts'
$signed = Join-Path $release 'PlanMyWeek-Personal.apk'
$tools = Get-ChildItem (Join-Path $AndroidSdk 'build-tools') -Directory |
    Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' } |
    Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
$signer = Join-Path $tools.FullName 'lib\apksigner.jar'
$keytool = Join-Path $JavaHome 'bin\keytool.exe'
$java = Join-Path $JavaHome 'bin\java.exe'
foreach ($file in @($unsigned, $signer, $keytool, $java)) {
    if (-not (Test-Path -LiteralPath $file)) { throw "Required file missing: $file" }
}
New-Item -ItemType Directory -Path $KeyDirectory,$release -Force | Out-Null
$key = Join-Path $KeyDirectory 'diary.p12'
$password = Join-Path $KeyDirectory 'diary.dpapi'
if ((Test-Path -LiteralPath $key) -xor (Test-Path -LiteralPath $password)) {
    throw 'Incomplete signing identity. Restore the missing file before signing.'
}
try {
    if (!(Test-Path -LiteralPath $key)) {
        $bytes = New-Object byte[] 32
        $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
        $generator.GetBytes($bytes)
        $generator.Dispose()
        $env:QV_STORE_PASSWORD = [Convert]::ToBase64String($bytes)
        $protected = ConvertTo-SecureString $env:QV_STORE_PASSWORD -AsPlainText -Force
        $protected | ConvertFrom-SecureString | Set-Content -LiteralPath $password -Encoding ASCII
        & $keytool -genkeypair -keystore $key -alias diary -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=Lolliesoft Diary' -storepass:env QV_STORE_PASSWORD
        if ($LASTEXITCODE -ne 0) { throw 'Key creation failed.' }
    } else {
        $protected = Get-Content -LiteralPath $password | ConvertTo-SecureString
        $env:QV_STORE_PASSWORD = [Net.NetworkCredential]::new('', $protected).Password
    }
    & $java -jar $signer sign --ks $key --ks-key-alias diary --ks-pass env:QV_STORE_PASSWORD --v4-signing-enabled false --out $signed $unsigned
    if ($LASTEXITCODE -ne 0) { throw 'APK signing failed.' }
    & $java -jar $signer verify --verbose $signed
    if ($LASTEXITCODE -ne 0) { throw 'Signature verification failed.' }
    Get-Item -LiteralPath $signed | Select-Object FullName,Length
} finally {
    $env:QV_STORE_PASSWORD = $null
}

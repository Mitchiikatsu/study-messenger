# Builds the Android app and signs it with your key. Asks for the key's password; nothing is written down.
param([string]$Key = "$HOME\study-messenger-key\release.jks", [string]$Out = "$HOME\study-messenger-release", [switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$app = (Resolve-Path "$PSScriptRoot\..\..\apps\multiplatform").Path
if (-not (Test-Path $Key)) { throw "No key at $Key. Run make-keystore.ps1 first." }
$sdkLine = Get-Content "$app\local.properties" | Where-Object { $_ -match '^sdk\.dir=' }
$sdk = ($sdkLine -replace '^sdk\.dir=', '') -replace '\\(.)', '$1'
$tools = (Get-ChildItem "$sdk\build-tools" | Sort-Object { [version]$_.Name } | Select-Object -Last 1).FullName
if (-not $SkipBuild) {
  Push-Location $app
  try { & .\gradlew.bat :android:assembleFossRelease --console=plain; if ($LASTEXITCODE) { throw 'The build failed' } } finally { Pop-Location }
}
$id = (Get-Content "$PSScriptRoot\..\brand.properties" | Where-Object { $_ -match '^app\.id=' }) -replace '^app\.id=', ''
if ($id -match 'placeholder') { Write-Warning "The app ID is still $id. Do not give this build to friends: changing the ID later makes it a different app, without their chats." }
$pass = Read-Host 'Key password' -AsSecureString
$env:STUDY_KEY_PASS = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($pass))
New-Item -ItemType Directory -Force $Out | Out-Null
try {
  foreach ($abi in 'arm64-v8a', 'armeabi-v7a') {
    $from = "$app\android\build\outputs\apk\foss\release\android-foss-$abi-release-unsigned.apk"
    $to = "$Out\study-messenger-$abi.apk"
    & "$tools\zipalign.exe" -p -f 4 $from "$to.tmp"; if ($LASTEXITCODE) { throw "zipalign failed for $abi" }
    & "$tools\apksigner.bat" sign --ks $Key --ks-key-alias study --ks-pass env:STUDY_KEY_PASS --out $to "$to.tmp"; if ($LASTEXITCODE) { throw "Signing failed for $abi" }
    Remove-Item "$to.tmp"
    & "$tools\apksigner.bat" verify --print-certs $to; if ($LASTEXITCODE) { throw "Verification failed for $abi" }
  }
} finally { Remove-Item Env:\STUDY_KEY_PASS }
Get-FileHash "$Out\*.apk" | Format-List Path, Hash

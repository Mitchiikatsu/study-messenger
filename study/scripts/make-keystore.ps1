# Makes the key that signs the Android app, outside the repository. Run it once, yourself: it asks for a password.
param([string]$Path = "$HOME\study-messenger-key\release.jks")
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$Path = [IO.Path]::GetFullPath($Path)
if ($Path.StartsWith($repo, 'OrdinalIgnoreCase')) { throw "Keep the key outside the repository ($repo)." }
if (Test-Path $Path) { throw "$Path already exists. Replacing it would stop your friends' apps from updating." }
$keytool = if ($env:JAVA_HOME) { "$env:JAVA_HOME\bin\keytool.exe" } else { 'keytool' }
New-Item -ItemType Directory -Force (Split-Path $Path) | Out-Null
& $keytool -genkeypair -keystore $Path -alias study -keyalg RSA -keysize 4096 -validity 10000 -dname 'CN=Study Messenger'
if ($LASTEXITCODE) { throw 'keytool failed' }
Write-Host "`nKey saved to $Path"
Write-Host 'Back up this file and its password in two places. Without both, nobody can update the app: they would have to'
Write-Host 'uninstall it, which deletes their chats.'

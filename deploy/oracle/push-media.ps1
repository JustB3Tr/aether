# Copies the licensed meme pack from this Windows checkout to the Oracle
# server. The pack is gitignored and never enters the Docker image.
#
# Usage (from the repository root):
#   powershell -ExecutionPolicy Bypass -File deploy/oracle/push-media.ps1 `
#     -Server 123.45.67.89 -Key "$env:USERPROFILE\.ssh\aether-oracle"

[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string]$Server,
  [string]$User = 'ubuntu',
  [string]$Key = "$HOME\.ssh\aether-oracle",
  [string]$RemoteDir = '/opt/aether/media/meme',
  [string]$LocalDir = 'media/meme'
)

$ErrorActionPreference = 'Stop'

if ($Server -notmatch '^[A-Za-z0-9.-]+$') { throw "Invalid server: $Server" }
if ($User -notmatch '^[A-Za-z0-9._-]+$') { throw "Invalid user: $User" }
if ($RemoteDir -notmatch '^/[A-Za-z0-9._/-]+$') { throw "Invalid remote directory: $RemoteDir" }
if (-not (Test-Path -LiteralPath $LocalDir -PathType Container)) { throw "Missing local media directory: $LocalDir" }
if (-not (Test-Path -LiteralPath $Key -PathType Leaf)) { throw "Missing SSH key: $Key" }

$archive = Join-Path $env:TEMP ("aether-meme-media-{0}.tar.gz" -f (Get-Date -Format 'yyyyMMddTHHmmssZ'))
try {
  Write-Host "Creating $archive ..."
  $parent = Split-Path -Parent (Resolve-Path -LiteralPath $LocalDir)
  $leaf = Split-Path -Leaf (Resolve-Path -LiteralPath $LocalDir)
  tar -czf $archive -C $parent $leaf
  if ($LASTEXITCODE -ne 0) { throw 'tar failed' }

  $remoteArchive = "/tmp/$([System.IO.Path]::GetFileName($archive))"
  Write-Host "Uploading to ${User}@${Server}:$remoteArchive ..."
  scp -i $Key -o ConnectTimeout=20 $archive "${User}@${Server}:$remoteArchive"
  if ($LASTEXITCODE -ne 0) { throw 'scp failed' }

  Write-Host "Extracting on the server ..."
  $remoteCommand = "mkdir -p '$RemoteDir' && tar -xzf '$remoteArchive' -C '$RemoteDir' --strip-components=1 && rm -f '$remoteArchive' && find '$RemoteDir' -type f | wc -l"
  ssh -i $Key -o ConnectTimeout=20 "${User}@${Server}" $remoteCommand
  if ($LASTEXITCODE -ne 0) { throw 'remote extraction failed' }

  Write-Host 'Media copied. If Aether is already running, restart it:'
  Write-Host '  ssh -i <key> <user>@<server> "sudo systemctl restart aether"'
}
finally {
  Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue
}

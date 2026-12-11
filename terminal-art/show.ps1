param(
  [Parameter(Position = 0)]
  [string]$Name,
  [switch]$Animate,
  [switch]$Once,
  [int]$Delay = 120,
  [switch]$List
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Files = Get-ChildItem -LiteralPath $Root -Filter *.txt -Recurse | Sort-Object Name

if ($List -or -not $Name) {
  Write-Host "Terminal art collection in $Root`n"
  foreach ($f in $Files) {
    $kind = if ((Get-Content -LiteralPath $f.FullName -Raw) -match '=====FRAME=====') { 'animated' } else { 'still' }
    Write-Host ("  {0,-32} {1}" -f $f.Name, $kind)
  }
  Write-Host "`nUsage: .\show.ps1 <file> [-Animate] [-Once] [-Delay 120]"
  return
}

$match = $Files |
  Where-Object { $_.Name -eq $Name -or $_.BaseName -eq $Name -or $_.Name -like "$Name*" } |
  Select-Object -First 1
if (-not $match) { throw "No art file matches '$Name'. Try -List." }

$raw = Get-Content -LiteralPath $match.FullName -Raw
# Literal escape markers written in the art files -> real ANSI escape character
$raw = $raw -replace '\\x1b', [char]27 -replace '\\u001b', [char]27

if (-not $Animate) {
  try { Clear-Host } catch { }
  Write-Host $raw
  return
}

$frames = @($raw -split "(?m)^=====FRAME=====\r?$")
if ($frames.Count -lt 2) { throw "'$($match.Name)' has no frame separators to animate." }

$frameLines = $frames | ForEach-Object { ,($_ -split "\r?\n") }
$height = ($frameLines | ForEach-Object { $_.Count } | Measure-Object -Maximum).Maximum
$width  = ($frameLines | ForEach-Object { $_ } | ForEach-Object { $_.Length } | Measure-Object -Maximum).Maximum

$normalized = foreach ($frame in $frameLines) {
  $out = for ($i = 0; $i -lt $height; $i++) {
    $line = if ($i -lt $frame.Count) { $frame[$i] } else { '' }
    $line.PadRight($width)
  }
  ,$out
}

try {
  do {
    foreach ($frame in $normalized) {
      try { Clear-Host } catch { }
      Write-Host ($frame -join "`n")
      Start-Sleep -Milliseconds $Delay
    }
  } while (-not $Once)
} finally {
  try { Clear-Host } catch { }
}

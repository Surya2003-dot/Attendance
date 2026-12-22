param(
  [Parameter(Mandatory=$true)][string]$PhaseName
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$Root = (Resolve-Path "$PSScriptRoot\..").Path
$ZipsDir = Join-Path $Root "zips"
if (!(Test-Path $ZipsDir)) { New-Item -ItemType Directory -Path $ZipsDir | Out-Null }

$ZipPath = Join-Path $ZipsDir "SURYA-CODE-Attendance-Payroll-$PhaseName.zip"
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }

$StageDir = Join-Path $ZipsDir "_stage_$PhaseName"
if (Test-Path $StageDir) { Remove-Item $StageDir -Recurse -Force }
New-Item -ItemType Directory -Path $StageDir | Out-Null

$ExcludeNames = @("node_modules", "dist", "release", "zips", ".git", "data")

Get-ChildItem -Path $Root -Force | Where-Object {
  $ExcludeNames -notcontains $_.Name -and $_.Name -notlike "*.db*"
} | ForEach-Object {
  Copy-Item -Path $_.FullName -Destination (Join-Path $StageDir $_.Name) -Recurse -Force
}

[System.IO.Compression.ZipFile]::CreateFromDirectory($StageDir, $ZipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)
Remove-Item $StageDir -Recurse -Force

$SizeKB = [Math]::Round((Get-Item $ZipPath).Length / 1KB, 1)
Write-Host "Created zip: $ZipPath ($SizeKB KB)"

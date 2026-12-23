$ErrorActionPreference = 'Stop'

Write-Host "Building production bundle..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) {
  throw "Build failed with exit code $LASTEXITCODE"
}

$targets = @(
  "C:\laragon\www\jasvicall",
  "C:\xampp\htdocs\jasvicall"
)

foreach ($dest in $targets) {
  $parent = Split-Path -Parent $dest
  if (Test-Path $parent) {
    if (Test-Path $dest) {
      Remove-Item -Recurse -Force $dest
    }
    New-Item -ItemType Directory -Path $dest -Force | Out-Null
    Copy-Item -Path "dist\*" -Destination $dest -Recurse -Force
    Write-Host "Deployed to $dest" -ForegroundColor Green
  }
}

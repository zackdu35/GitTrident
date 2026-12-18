$ErrorActionPreference = "Stop"

$Repo = "zackdu35/GitTrident"

Write-Host "==> Fetching latest Git Trident release for Windows..." -ForegroundColor Cyan
try {
    $Release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "GitTrident-Installer" }
} catch {
    Write-Error "No published release found yet at https://github.com/$Repo/releases. Publish a tag (e.g. v0.1.0) first."
    exit 1
}

$Asset = $Release.assets | Where-Object { $_.name -match "setup\.exe$" } | Select-Object -First 1
if (-not $Asset) {
    $Asset = $Release.assets | Where-Object { $_.name -match "\.msi$" } | Select-Object -First 1
}

if (-not $Asset) {
    Write-Error "No Windows installer (.exe or .msi) found in the latest release."
    exit 1
}

$DownloadPath = Join-Path $env:TEMP $Asset.name
Write-Host "==> Downloading $($Asset.name)..." -ForegroundColor Cyan
Invoke-WebRequest -Uri $Asset.browser_download_url -OutFile $DownloadPath -UseBasicParsing

Write-Host "==> Launching Git Trident installer..." -ForegroundColor Cyan
if ($DownloadPath -like "*.msi") {
    Start-Process "msiexec.exe" -ArgumentList "/i `"$DownloadPath`"" -Wait
} else {
    Start-Process -FilePath $DownloadPath -Wait
}

Remove-Item -Path $DownloadPath -Force -ErrorAction SilentlyContinue
Write-Host "✔ Git Trident installation complete!" -ForegroundColor Green

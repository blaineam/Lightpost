# Lays out and packs the Lightpost Helper's Microsoft Store package (x64).
#   helper-msix/pack.ps1 -Program lightpost-helper-windows-x64.exe -OutDir msix-out -Version 0.2.1
# Writes <OutDir>/layout/ (installable for testing with Add-AppxPackage -Register) and
# <OutDir>/LightpostHelper-<version>-x64.msix. The package is unsigned: the Store signs what it publishes.
# LIGHTPOST_MSIX_NAME, LIGHTPOST_MSIX_PUBLISHER, LIGHTPOST_MSIX_PUBLISHER_DISPLAY and
# LIGHTPOST_MSIX_DISPLAY_NAME carry the Partner Center identity.
param(
    [Parameter(Mandatory)][string]$Program,
    [Parameter(Mandatory)][string]$OutDir,
    [Parameter(Mandatory)][string]$Version
)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot

if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "the Store needs X.Y.Z, not '$Version'" }

function Setting($name, $default) {
    $value = [Environment]::GetEnvironmentVariable($name)
    if ($value) { return $value } else { return $default }
}
$values = @{
    IdentityName         = Setting 'LIGHTPOST_MSIX_NAME' 'BlaineMiller.LightpostHelper.Dev'
    Publisher            = Setting 'LIGHTPOST_MSIX_PUBLISHER' 'CN=Lightpost Development'
    PublisherDisplayName = Setting 'LIGHTPOST_MSIX_PUBLISHER_DISPLAY' 'Blaine Miller'
    DisplayName          = Setting 'LIGHTPOST_MSIX_DISPLAY_NAME' 'Lightpost Helper'
    # The Store keeps the fourth number for itself: it must be 0.
    Version              = "$Version.0"
}

$layout = Join-Path $OutDir 'layout'
if (Test-Path $layout) { Remove-Item -Recurse -Force $layout }
New-Item -ItemType Directory -Force $layout | Out-Null
Copy-Item $Program (Join-Path $layout 'lightpost-helper.exe')
Copy-Item -Recurse "$here/Assets" $layout

$manifest = Get-Content -Raw -Encoding utf8 "$here/AppxManifest.xml"
foreach ($key in $values.Keys) {
    $manifest = $manifest.Replace("{$key}", [Security.SecurityElement]::Escape($values[$key]))
}
Set-Content -Path (Join-Path $layout 'AppxManifest.xml') -Value $manifest -Encoding utf8

$kits = "${env:ProgramFiles(x86)}\Windows Kits\10\bin"
$makeappx = Get-ChildItem "$kits\10.*\x64\makeappx.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
if (-not $makeappx) { throw "makeappx.exe not found under $kits (install the Windows SDK)" }
$package = Join-Path $OutDir "LightpostHelper-$Version-x64.msix"
& $makeappx.FullName pack /o /d $layout /p $package
if ($LASTEXITCODE -ne 0) { throw "makeappx failed ($LASTEXITCODE)" }
Write-Host "packed $package as $($values.IdentityName) $($values.Version)"

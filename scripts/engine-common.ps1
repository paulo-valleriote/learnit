# Funções usadas por build-whisper.ps1, check-engine-deps.ps1 e pelo workflow do motor.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

function Invoke-Native {
  param([scriptblock]$Command)
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "falhou (exit $LASTEXITCODE): $Command" }
}

function Assert-Sha256 {
  param([string]$Path, [string]$Expected)
  $actual = (Get-FileHash $Path -Algorithm SHA256).Hash
  if ($actual -ne $Expected) { throw "SHA-256 de $Path não confere: $actual, esperado $Expected" }
}

# Baixa um item de engine/versions.json, só uma vez, e confere o hash.
function Get-Pinned {
  param($Item, [string]$Directory)
  New-Item -ItemType Directory -Force $Directory | Out-Null
  $file = Join-Path $Directory ($Item.url -split "/")[-1]
  if (-not (Test-Path $file)) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest $Item.url -OutFile "$file.part" -UseBasicParsing
    Move-Item "$file.part" $file -Force
  }
  Assert-Sha256 $file $Item.sha256
  $file
}

function Get-VisualStudio {
  $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
  $vs = & $vswhere -latest -products * -version "[17,18)" -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
  if (-not $vs) { throw "Visual Studio 2022 (ou Build Tools) com C++ não encontrado" }
  $vs
}

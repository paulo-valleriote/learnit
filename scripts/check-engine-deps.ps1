# Falha se o motor depender, pelo dumpbin, de algo fora da própria pasta e do Windows.
param([Parameter(Mandatory)][string]$EngineDir)
. "$PSScriptRoot\engine-common.ps1"

$dumpbin = Get-ChildItem "$(Get-VisualStudio)\VC\Tools\MSVC\*\bin\Hostx64\x64\dumpbin.exe" | Select-Object -Last 1
if (-not $dumpbin) { throw "dumpbin não encontrado" }

# Lista explícita: o System32 de uma máquina de build também tem o runtime do Visual C++.
$windows = "^(kernel32|advapi32|user32|ws2_32|api-ms-win-.+)\.dll$"
$files = @(Get-ChildItem $EngineDir -File)
$local = $files.Name

$required = "whisper-server.exe", "ggml-vulkan.dll", "ggml-cpu-x64.dll", "vcruntime140.dll", "msvcp140.dll", "vcomp140.dll"
$missing = @($required | Where-Object { $local -notcontains $_ })
if ($missing) { throw "faltam no motor: $($missing -join ', ')" }

$outside = @()
foreach ($file in $files | Where-Object { $_.Extension -in ".exe", ".dll" }) {
  $output = & $dumpbin.FullName /nologo /dependents $file.FullName
  if ($LASTEXITCODE -ne 0) { throw "dumpbin falhou em $($file.Name)" }
  $deps = @($output | ForEach-Object { $_.Trim() } | Where-Object { $_ -match "^\S+\.dll$" })
  "{0}: {1}" -f $file.Name, ($deps -join ", ")
  foreach ($dep in $deps) {
    # vulkan-1.dll vem do driver de vídeo; sem ela só o backend Vulkan deixa de carregar.
    $vulkan = $file.Name -eq "ggml-vulkan.dll" -and $dep -eq "vulkan-1.dll"
    if ($local -notcontains $dep -and $dep -notmatch $windows -and -not $vulkan) { $outside += "$($file.Name) -> $dep" }
  }
}
if ($outside) { throw "dependências fora da pasta do motor e do Windows: $($outside -join '; ')" }

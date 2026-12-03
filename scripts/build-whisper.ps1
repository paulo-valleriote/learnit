<#
Compila o whisper-server com o patch (Vulkan + CPU, um único build) em dist\engine.

Para desenvolvimento e para o workflow do motor: o release usa só o motor saído do CI.
Precisa do Visual Studio 2022 (ou Build Tools) com C++, do git e do Vulkan SDK (VULKAN_SDK).
O CMake e o código do whisper.cpp são baixados nas versões de engine\versions.json.

  powershell -ExecutionPolicy Bypass -File scripts\build-whisper.ps1
#>
param(
  [string]$WorkDir = (Join-Path (Split-Path $PSScriptRoot) ".build"),
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot) "dist")
)
. "$PSScriptRoot\engine-common.ps1"

$repo = Split-Path $PSScriptRoot
$versions = Get-Content "$repo\engine\versions.json" -Raw | ConvertFrom-Json
$patch = "$repo\engine\$($versions.patch.file)"
Assert-Sha256 $patch $versions.patch.sha256

if (-not $env:VULKAN_SDK) { $env:VULKAN_SDK = [Environment]::GetEnvironmentVariable("VULKAN_SDK", "Machine") }
if (-not $env:VULKAN_SDK -or -not (Test-Path "$env:VULKAN_SDK\Bin\glslc.exe")) { throw "Vulkan SDK não encontrado (VULKAN_SDK='$env:VULKAN_SDK')" }
$env:PATH = "$env:VULKAN_SDK\Bin;$env:PATH"
$vs = Get-VisualStudio
$tar = "$env:SystemRoot\System32\tar.exe"

$downloads = "$WorkDir\downloads"
$cmakeZip = Get-Pinned $versions.cmake $downloads
$cmake = "$WorkDir\cmake-$($versions.cmake.version)-windows-x86_64\bin\cmake.exe"
if (-not (Test-Path $cmake)) { Invoke-Native { & $tar -xf $cmakeZip -C $WorkDir } }

# Fonte e build sempre do zero: o patch é aplicado sobre o tarball conferido.
$tarball = Get-Pinned $versions.whisper $downloads
$src = "$WorkDir\whisper.cpp-$($versions.whisper.version)"
$build = "$WorkDir\b"
foreach ($dir in $src, $build, "$OutDir\engine") { if (Test-Path $dir) { Remove-Item $dir -Recurse -Force } }
Invoke-Native { & $tar -xf $tarball -C $WorkDir }
# Sem um repositório próprio, o git apply dentro de outro repositório ignora o patch e sai com 0.
Invoke-Native { git -C $src init --quiet }
Invoke-Native { git -C $src -c core.autocrlf=false apply --verbose $patch }

Invoke-Native {
  & $cmake -S $src -B $build -G "Visual Studio 17 2022" -A x64 `
    -DBUILD_SHARED_LIBS=ON -DGGML_BACKEND_DL=ON -DGGML_CPU_ALL_VARIANTS=ON -DGGML_NATIVE=OFF -DGGML_VULKAN=ON `
    -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_BUILD_SERVER=ON
}
Invoke-Native { & $cmake --build $build --config Release --parallel }

$engine = "$OutDir\engine"
New-Item -ItemType Directory -Force $engine | Out-Null
$bin = "$build\bin\Release"
Copy-Item "$bin\whisper-server.exe", "$bin\whisper.dll", "$bin\ggml*.dll" $engine
# Licença do whisper.cpp (ggml faz parte da mesma árvore): vai junto ao motor.
# O texto versionado em engine/ tem de ser o do tarball conferido.
# Sem os `r: o checkout no Windows pode converter o fim de linha do arquivo versionado.
$text = { param($path) (Get-Content $path -Raw) -replace "`r", "" }
if ((& $text "$src\LICENSE") -cne (& $text "$repo\engine\LICENSE-whisper.cpp.txt")) { throw "LICENSE do whisper.cpp mudou: atualize engine\LICENSE-whisper.cpp.txt" }
Copy-Item "$repo\engine\LICENSE-whisper.cpp.txt" "$engine\LICENSE-whisper.cpp.txt"

# Runtime do Visual C++ ao lado do motor: o PC da pessoa pode não ter.
$redistVersion = (Get-Content "$vs\VC\Auxiliary\Build\Microsoft.VCRedistVersion.default.txt" -Raw).Trim()
$redist = "$vs\VC\Redist\MSVC\$redistVersion\x64"
Copy-Item "$redist\Microsoft.VC143.CRT\vcruntime140.dll", "$redist\Microsoft.VC143.CRT\vcruntime140_1.dll",
  "$redist\Microsoft.VC143.CRT\msvcp140.dll", "$redist\Microsoft.VC143.OpenMP\vcomp140.dll" $engine

# Modelo falso do próprio whisper.cpp, só para os testes: fica fora da pasta do motor.
Copy-Item "$src\models\for-tests-ggml-base.bin" "$OutDir\test-model.bin"

& "$PSScriptRoot\check-engine-deps.ps1" -EngineDir $engine

# Fumaça do motor instalado (spec, seção 13): sobe o whisper-server como o app sobe e confere /health com o segredo.
# Sem GPU: o runner não tem vulkan-1.dll, então o motor tem de subir só na CPU.
param(
  [Parameter(Mandatory)][string]$Engine,
  [Parameter(Mandatory)][string]$Model
)
$ErrorActionPreference = "Stop"

# Mesmo caminho de vulkan-1.dll que o Windows procura; se existir, a prova de CPU sem ele não vale.
if (Test-Path "$env:SystemRoot\System32\vulkan-1.dll") { throw "este runner tem vulkan-1.dll: a fumaça de CPU não se aplica" }

# Segredo só em memória; mascarado no log do Actions para nunca aparecer.
$bytes = New-Object byte[] 24
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
$secret = -join ($bytes | ForEach-Object { $_.ToString("x2") })
Write-Host "::add-mask::$secret"

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()

# Os argumentos são os de src/main/engine.ts; stdio fechado, como no app.
$engineArgs = @("-m", $Model, "-l", "pt", "-t", "2", "--host", "127.0.0.1", "--port", "$port", "--request-path", "/$secret")
$proc = Start-Process -FilePath $Engine -ArgumentList $engineArgs -WorkingDirectory (Split-Path $Engine) -WindowStyle Hidden -PassThru
try {
  $ok = $false
  $deadline = (Get-Date).AddSeconds(90)
  while (-not $ok -and (Get-Date) -lt $deadline) {
    if ($proc.HasExited) { throw "o motor saiu com $($proc.ExitCode) antes de responder" }
    try {
      $r = Invoke-WebRequest "http://127.0.0.1:$port/$secret/health" -UseBasicParsing -TimeoutSec 3
      $ok = $r.StatusCode -eq 200
    } catch { Start-Sleep -Milliseconds 300 }
  }
  if (-not $ok) { throw "o motor não respondeu /health em 90 s" }

  # Sem o segredo, a rota não existe.
  try {
    Invoke-WebRequest "http://127.0.0.1:$port/health" -UseBasicParsing -TimeoutSec 3 | Out-Null
    throw "/health respondeu sem o segredo"
  } catch [System.Net.WebException] { }
  catch [Microsoft.PowerShell.Commands.HttpResponseException] { }
  Write-Host "motor respondeu /health na CPU, sem vulkan-1.dll"
} finally {
  if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
}

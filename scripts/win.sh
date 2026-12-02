#!/usr/bin/env bash
# Copia o código do WSL para o disco do Windows e roda lá (spec, seção 2).
# Uso: npm run win [-- <script do package.json>]   (padrão: build e start)
# LEARNIT_WIN_DIR muda o destino; o padrão é %LOCALAPPDATA%\learnit-build.
set -euo pipefail
cd "$(dirname "$0")/.."

cmd=/mnt/c/Windows/System32/cmd.exe
dest="${LEARNIT_WIN_DIR:-}"
if [ -z "$dest" ]; then
  dest="$(cd /mnt/c && "$cmd" /d /c 'echo %LOCALAPPDATA%' | tr -d '\r')\\learnit-build"
fi
# Aceita caminho do Windows (E:\pasta) ou do WSL (/mnt/e/pasta).
case "$dest" in [A-Za-z]:*) dest="$(wslpath -u "$dest")" ;; esac

# O destino é esvaziado a cada cópia: só uma pasta nova, vazia ou já marcada por este script.
marker="$dest/.learnit-build"
mkdir -p "$dest"
if [ ! -e "$marker" ] && [ -n "$(ls -A "$dest")" ]; then
  echo "$dest não está vazia nem foi criada por este script; escolha outra pasta" >&2
  exit 1
fi
touch "$marker"
find "$dest" -mindepth 1 -maxdepth 1 ! -name node_modules ! -name out ! -name .learnit-build -exec rm -rf {} +

# O que o git acompanha ou acompanharia; node_modules do Windows fica no destino.
git ls-files -z --cached --others --exclude-standard -- . ':!.scratch' |
  while IFS= read -r -d '' file; do [ -f "$file" ] && printf '%s\0' "$file"; done |
  xargs -0 cp --parents -t "$dest"
echo "copiado para $dest"

run="npm run build && npm start"
[ $# -gt 0 ] && run="npm run $1"

# `npm ci` só quando o lock muda. O Electron baixa o binário à parte.
# O cmd herda a pasta atual, então o caminho não precisa de aspas.
cd "$dest"
"$cmd" /d /c "(fc /b package-lock.json node_modules\\.lock-copiado >nul 2>nul || (npm ci && copy /y package-lock.json node_modules\\.lock-copiado >nul)) && (if not exist node_modules\\electron\\dist\\electron.exe node node_modules\\electron\\install.js) && $run"

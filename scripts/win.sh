#!/usr/bin/env bash
# Copia o código do WSL para o disco do Windows e roda lá (spec, seção 2).
# Uso: npm run win [-- <script do package.json>]   (padrão: build e start)
# LEARNIT_WIN_DIR muda o destino; o padrão é %LOCALAPPDATA%\learnit-build.
set -euo pipefail
cd "$(dirname "$0")/.."

cmd=/mnt/c/Windows/System32/cmd.exe
windows() { (cd /mnt/c && "$cmd" /d /c "$1"); }

dest="${LEARNIT_WIN_DIR:-}"
if [ -z "$dest" ]; then
  local_app_data="$(windows 'echo %LOCALAPPDATA%' | tr -d '\r')"
  dest="$(wslpath -u "$local_app_data")/learnit-build"
fi
mkdir -p "$dest"

# O que o git acompanha ou acompanharia; node_modules do Windows fica no destino.
rm -rf "$dest/src" "$dest/build"
git ls-files -z --cached --others --exclude-standard -- . ':!.scratch' |
  while IFS= read -r -d '' file; do [ -f "$file" ] && printf '%s\0' "$file"; done |
  xargs -0 cp --parents -t "$dest"
echo "copiado para $dest"

run="npm run build && npm start"
[ $# -gt 0 ] && run="npm run $1"

# `npm ci` só quando o lock muda. O Electron baixa o binário à parte.
windows "cd /d $(wslpath -w "$dest") && (fc /b package-lock.json node_modules\\.lock-copiado >nul 2>nul || (npm ci && copy /y package-lock.json node_modules\\.lock-copiado >nul)) && (if not exist node_modules\\electron\\dist\\electron.exe node node_modules\\electron\\install.js) && $run"

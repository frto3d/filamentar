#!/bin/bash
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Najprv nainštaluj Node.js LTS z https://nodejs.org a spusti tento súbor znova."
  open https://nodejs.org
  read -n 1 -s -r -p "Stlač kláves…"
  exit 1
fi
npm install
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dmg --$(uname -m | sed 's/x86_64/x64/') -c.productName=Filamentar
echo
echo "Hotovo. Aplikácia je v priečinku dist (Filamentar-*.dmg)."
open dist

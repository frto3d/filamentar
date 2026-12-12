#!/bin/bash
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Najprv nainštaluj Node.js LTS z https://nodejs.org a spusti tento súbor znova."
  open https://nodejs.org
  read -n 1 -s -r -p "Stlač kláves…"
  exit 1
fi
[ -d node_modules ] || { echo "Inštalujem potrebné balíčky, prvý raz to trvá pár minút…"; npm install; }
npm start

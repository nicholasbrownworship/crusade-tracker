#!/bin/bash
# Adds /pair and /pairings to ~/crusade-bot. Safe to run twice.
# REF is the commit to download from (it avoids GitHub serving a cached older copy).
set -e
cd ~/crusade-bot
BASE=https://raw.githubusercontent.com/nicholasbrownworship/crusade-tracker/${REF:-main}/bot-update
cp organiser.js organiser.js.bak
for f in organiser pairing_cmds; do
  curl -fsSL "$BASE/$f.js" -o "$f.js"
done
for f in index organiser pairing_cmds store; do
  node --check "$f.js"
done
grep -q "Alliances do not play against each other" pairing_cmds.js || { echo "Downloaded an old copy. Do not restart."; exit 1; }
echo "Install OK. Now restart the bot."

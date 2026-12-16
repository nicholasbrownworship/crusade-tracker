#!/bin/bash
# Installs the organiser commands into ~/crusade-bot. Safe to run twice.
set -e
cd ~/crusade-bot
BASE=https://raw.githubusercontent.com/nicholasbrownworship/crusade-tracker/main/bot-update
cp index.js index.js.bak2
cp github.js github.js.bak2
cp armies.js armies.js.bak2
for f in store roster_cmds campaign_cmds match_cmds organiser patch2; do
  curl -fsSL "$BASE/$f.js" -o "$f.js"
done
node patch2.js
for f in index github armies store roster_cmds campaign_cmds match_cmds organiser; do
  node --check "$f.js"
done
echo "Install OK. Now restart the bot."

#!/usr/bin/env bash
# Runs ON THE VPS. Asks for the Anthropic API key without echoing it, stores it in /opt/aether-data/aether.env (mode 600),
# restarts AETHER and checks that the Claude narrative is on. The key never appears on screen or in shell history.
#   ssh -t root@<server> bash /opt/aether/deploy/set-key.sh
set -euo pipefail
ENV=/opt/aether-data/aether.env
read -r -s -p "Paste your Anthropic API key (input is hidden): " KEY; echo
case "$KEY" in sk-ant-*) ;; *) echo "That does not look like an Anthropic key (it starts with sk-ant-). Nothing changed."; exit 1;; esac
touch "$ENV"; chmod 600 "$ENV"
grep -v '^ANTHROPIC_API_KEY=' "$ENV" > "$ENV.tmp" || true
printf 'ANTHROPIC_API_KEY=%s\n' "$KEY" >> "$ENV.tmp"; mv "$ENV.tmp" "$ENV"; chmod 600 "$ENV"; unset KEY
systemctl restart aether; sleep 3
if curl -fsS http://127.0.0.1:5480/api/config | grep -q '"ai":true'; then echo "Claude narrative is ON."; else echo "Saved, but the server does not report AI on. Check: journalctl -u aether -n 20"; fi

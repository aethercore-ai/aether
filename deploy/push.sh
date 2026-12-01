#!/usr/bin/env bash
# From the laptop: ships the committed code to the VPS and installs it.
#   HOSTIP=1.2.3.4 SSH_KEY=~/.ssh/id_ed25519 bash deploy/push.sh                     service only
#   DOMAIN=example.com GET_CERT=1 HOSTIP=1.2.3.4 SSH_KEY=~/.ssh/id_ed25519 bash deploy/push.sh   plus nginx + HTTPS
set -euo pipefail
HOSTIP=${HOSTIP:?set HOSTIP to your server IP}; KEY=${SSH_KEY:?set SSH_KEY to your SSH key file}
cd "$(dirname "$0")/.."
git archive --format=tar.gz -o /tmp/aether.tgz HEAD
scp -q -i "$KEY" -o LogLevel=ERROR /tmp/aether.tgz deploy/remote.sh "root@$HOSTIP:/tmp/" && rm -f /tmp/aether.tgz
ssh -i "$KEY" -o BatchMode=yes -o LogLevel=ERROR "root@$HOSTIP" "mv /tmp/remote.sh /tmp/aether-remote.sh && DOMAIN='${DOMAIN:-}' GET_CERT='${GET_CERT:-0}' bash /tmp/aether-remote.sh"

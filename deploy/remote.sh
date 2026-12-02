#!/usr/bin/env bash
# Installs/updates AETHER on a VPS. Its :443 is an nginx `stream` SNI router whose default route is
# 127.0.0.1:8443 (proxy_protocol), so a new domain needs only a server block there. Never uses `certbot --nginx`.
# Run on the VPS: [DOMAIN=aethercore.ai] [GET_CERT=1] bash /tmp/aether-remote.sh   (expects /tmp/aether.tgz)
set -euo pipefail
APP=/opt/aether; DATA=/opt/aether-data; PORT=5480
mkdir -p "$APP" "$DATA"
if [ -f "$APP/server.mjs" ]; then mkdir -p /opt/aether-bak; tar --exclude=node_modules -czf "/opt/aether-bak/pre-$(date +%Y%m%d-%H%M%S).tgz" -C "$APP" . 2>/dev/null || true; fi
for d in engine web test; do rm -rf "${APP:?}/$d"; done
tar -xzf /tmp/aether.tgz -C "$APP" && rm -f /tmp/aether.tgz
(cd "$APP" && npm ci --omit=dev --no-audit --no-fund --silent && node web/build.mjs && node test/engine.test.mjs | tail -1)
# AETHER runs as its own unprivileged user; it may only write its data folder. The Claude key file stays root-only:
# systemd reads it before dropping privileges, so the AETHER process itself cannot read the file.
id aether >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin aether
touch "$DATA/aether.env"; chown root:root "$DATA/aether.env"; chmod 600 "$DATA/aether.env"
find "$DATA" -mindepth 1 ! -name aether.env -exec chown aether:aether {} +; chown aether:aether "$DATA"; chmod 700 "$DATA"
find "$DATA" -type f ! -name aether.env -exec chmod 600 {} +; find "$DATA" -mindepth 1 -type d -exec chmod 700 {} +
chown -R root:root "$APP"; chmod -R go-w "$APP"
cat > /etc/systemd/system/aether.service <<UNIT
[Unit]
Description=AETHER-CORE terminal
After=network.target
[Service]
User=aether
Group=aether
WorkingDirectory=$APP
ExecStart=$(command -v node) server.mjs
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=$PORT
Environment=AETHER_DATA=$DATA
Environment=GODSEYE_URL=http://127.0.0.1:5610
EnvironmentFile=-$DATA/aether.env
Restart=always
RestartSec=3
MemoryMax=300M
CPUQuota=50%
UMask=0077
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$DATA
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
LockPersonality=true
RestrictNamespaces=true
CapabilityBoundingSet=
AmbientCapabilities=
SystemCallArchitectures=native
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload; systemctl enable aether >/dev/null 2>&1; systemctl restart aether
sleep 3; echo "service: $(systemctl is-active aether) · health $(curl -fsS http://127.0.0.1:$PORT/healthz)"

[ -n "${DOMAIN:-}" ] || { echo "no DOMAIN given: service updated, nginx untouched"; exit 0; }
WEB=/var/www/$DOMAIN; mkdir -p "$WEB/.well-known/acme-challenge"
cat > /etc/nginx/aether.conf <<NGX
server_tokens off;
client_max_body_size 64k;
gzip on; gzip_vary on; gzip_proxied any; gzip_comp_level 6; gzip_min_length 1024;
gzip_types text/plain text/css application/javascript application/json image/svg+xml text/html;
add_header Strict-Transport-Security "max-age=31536000" always;
location / { proxy_pass http://127.0.0.1:$PORT; proxy_set_header Host \$host; proxy_set_header X-Real-IP \$client_ip; proxy_set_header X-Forwarded-For \$client_ip; proxy_set_header X-Forwarded-Proto https; proxy_read_timeout 90s; }
NGX
CONF=/etc/nginx/conf.d/$DOMAIN.conf; CERT=/etc/letsencrypt/live/$DOMAIN/fullchain.pem
[ -f "$CONF" ] && cp "$CONF" "/root/$DOMAIN.nginx.bak"
write_conf() {
{
  echo "# AETHER: $DOMAIN. Port 80 serves the ACME challenge; HTTPS arrives via the SNI router on :443 -> 127.0.0.1:8443."
  echo "server {"
  echo "  listen 80; listen [::]:80; server_name $DOMAIN www.$DOMAIN;"
  echo "  location ^~ /.well-known/acme-challenge/ { root $WEB; default_type text/plain; }"
  if [ -f "$CERT" ]; then echo "  location / { return 301 https://$DOMAIN\$request_uri; }"; else echo "  set \$client_ip \$remote_addr;"; echo "  include /etc/nginx/aether.conf;"; fi
  echo "}"
  if [ -f "$CERT" ]; then
    echo "server {"
    echo "  listen 127.0.0.1:8443 ssl proxy_protocol; server_name $DOMAIN www.$DOMAIN;"
    echo "  ssl_certificate $CERT; ssl_certificate_key /etc/letsencrypt/live/$DOMAIN/privkey.pem;"
    echo "  include /etc/letsencrypt/options-ssl-nginx.conf; ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;"
    echo "  if (\$host = www.$DOMAIN) { return 301 https://$DOMAIN\$request_uri; }"
    echo "  set \$client_ip \$proxy_protocol_addr;"
    echo "  include /etc/nginx/aether.conf;"
    echo "}"
  fi
} > "$CONF"
if ! nginx -t 2>/tmp/aether-nginx-test.txt; then
  cat /tmp/aether-nginx-test.txt; echo "!! nginx -t failed: restoring, nothing reloaded"
  rm -f "$CONF"; [ -f "/root/$DOMAIN.nginx.bak" ] && cp "/root/$DOMAIN.nginx.bak" "$CONF"; exit 1
fi
systemctl reload nginx
}
write_conf
if [ "${GET_CERT:-0}" = "1" ] && [ ! -f "$CERT" ]; then
  certbot certonly --webroot -w "$WEB" -d "$DOMAIN" -d "www.$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --cert-name "$DOMAIN" \
    && write_conf || echo "certbot failed: check that $DOMAIN and www.$DOMAIN point at this server"
fi
echo "panel key file: $DATA/panel.json"
[ -f "$CERT" ] && echo "HTTPS active: https://$DOMAIN" || echo "no certificate yet: rerun with GET_CERT=1 once DNS points here"

#!/usr/bin/env bash
# Installs or updates the site on an Ubuntu 22.04 / 24.04 server,
# behind Nginx with a free Let's Encrypt HTTPS certificate.
#
# First install and every later update use the same command:
#   sudo EMAIL=you@example.com bash install.sh
#
# Optional settings: DOMAIN (default ehabfouad.com), PORT (default 3100),
# EMAIL (for certificate expiry notices).
set -euo pipefail

DOMAIN="${DOMAIN:-ehabfouad.com}"
PORT="${PORT:-3100}"
EMAIL="${EMAIL:-}"
REPO="https://github.com/ehabfouad93/ehab-fouad-site.git"
APP_DIR=/opt/ehab-site
DATA_DIR=/var/lib/ehab-site
ENV_FILE=/etc/ehab-site.env
SVC=ehab-site
APP_USER=ehabsite
NGINX_SITE=/etc/nginx/sites-available/ehab-site

say() { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }
stop() { printf '\n\033[1;31m!! %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || stop "Run this as root (or with sudo)."
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || stop "This script is for Ubuntu. Found: ${PRETTY_NAME:-unknown}."
command -v openssl >/dev/null || { apt-get update -qq; apt-get install -y -qq openssl >/dev/null; }

# ---------- Docker + Traefik mode ----------
# Used when a Traefik container already owns ports 80/443 (e.g. Hostinger's
# n8n template). The site then runs as a container that Traefik routes to,
# and Traefik gets the HTTPS certificate. Other containers are not touched.
traefik_mode() {
  local T="$1" args net resolver websecure web names rule c_name=ehab-site vol=ehab-site-data
  say "Found Traefik ($T). Adding the site as a container behind it."
  command -v git >/dev/null || { apt-get update -qq; apt-get install -y -qq git >/dev/null; }

  args=$(docker inspect -f '{{range .Config.Cmd}}{{println .}}{{end}}{{range .Args}}{{println .}}{{end}}' "$T" | sort -u)
  grep -q -- '--providers.docker' <<<"$args" || stop "Traefik here does not read Docker containers (no --providers.docker). Nothing was changed."
  resolver=$(grep -oE -- '--certificatesresolvers\.[A-Za-z0-9_-]+\.' <<<"$args" | head -1 | cut -d. -f2 || true)
  [ -n "$resolver" ] || stop "Could not find Traefik's certificate setting. Nothing was changed. Send this to Claude:  docker inspect $T"
  websecure=$(grep -E -- '--entrypoints\.[A-Za-z0-9_-]+\.address=:443$' <<<"$args" | head -1 | cut -d. -f2 || true)
  web=$(grep -E -- '--entrypoints\.[A-Za-z0-9_-]+\.address=:80$' <<<"$args" | head -1 | cut -d. -f2 || true)
  [ -n "$websecure" ] || stop "Could not find Traefik's HTTPS entry point. Nothing was changed. Send this to Claude:  docker inspect $T"
  net=$(grep -oE -- '--providers\.docker\.network=[^ ]+' <<<"$args" | head -1 | cut -d= -f2 || true)
  if [ -z "$net" ]; then
    net=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{println $k}}{{end}}' "$T" | grep -vE '^(host|none|)$' | head -1)
  fi
  [ -n "$net" ] || stop "Could not find Traefik's Docker network. Nothing was changed."
  echo "Traefik settings: network=$net, https=$websecure, http=${web:-none}, certificates=$resolver"

  # Which names already point at this server (a name that does not would block the certificate).
  local server_ips ip n
  server_ips=" $(hostname -I) "
  names=()
  for n in "$DOMAIN" "www.$DOMAIN"; do
    ip=$(getent ahostsv4 "$n" | awk 'NR==1{print $1}' || true)
    if [ -n "$ip" ] && [[ "$server_ips" == *" $ip "* ]]; then names+=("$n"); else echo "Skipping $n: it points to '${ip:-nowhere}', not this server."; fi
  done
  [ ${#names[@]} -gt 0 ] || stop "$DOMAIN does not point to this server yet. Set its DNS A record to this server's IP, wait 10-30 minutes, then run again."
  rule=""
  for n in "${names[@]}"; do rule="${rule:+$rule || }Host(\`$n\`)"; done

  say "Getting the latest website code"
  if [ -d "$APP_DIR/.git" ]; then
    git -C "$APP_DIR" fetch --quiet origin main && git -C "$APP_DIR" reset --quiet --hard origin/main
  else
    git clone --quiet --depth 1 "$REPO" "$APP_DIR"
  fi
  git -C "$APP_DIR" log -1 --format='Version: %h  %s'

  say "Building the site container"
  docker build -q -t ehab-site:latest "$APP_DIR" >/dev/null

  NEW_PASSWORD=""
  if [ ! -f "$ENV_FILE" ]; then
    NEW_PASSWORD=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 20)
    umask 077
    cat > "$ENV_FILE" <<EOF
NODE_ENV=production
PORT=3000
DATA_DIR=/data
TRUST_PROXY=1
SITE_URL=https://$DOMAIN
ADMIN_PASSWORD=$NEW_PASSWORD
# Optional email alerts for new messages:
# SMTP_HOST=smtp.office365.com
# SMTP_PORT=587
# SMTP_USER=
# SMTP_PASS=
# SMTP_FROM=
EOF
    umask 022
    echo "Created $ENV_FILE"
  else
    echo "Keeping your existing settings in $ENV_FILE"
  fi
  chmod 600 "$ENV_FILE"

  say "Starting the site"
  docker rm -f "$c_name" >/dev/null 2>&1 || true
  local labels=(
    --label "traefik.enable=true"
    --label "traefik.docker.network=$net"
    --label "traefik.http.routers.ehabsite.rule=$rule"
    --label "traefik.http.routers.ehabsite.entrypoints=$websecure"
    --label "traefik.http.routers.ehabsite.tls=true"
    --label "traefik.http.routers.ehabsite.tls.certresolver=$resolver"
    --label "traefik.http.services.ehabsite.loadbalancer.server.port=3000"
  )
  if [ -n "$web" ]; then
    labels+=(
      --label "traefik.http.middlewares.ehabsite-https.redirectscheme.scheme=https"
      --label "traefik.http.middlewares.ehabsite-https.redirectscheme.permanent=true"
      --label "traefik.http.routers.ehabsite-http.rule=$rule"
      --label "traefik.http.routers.ehabsite-http.entrypoints=$web"
      --label "traefik.http.routers.ehabsite-http.middlewares=ehabsite-https"
    )
  fi
  docker run -d --name "$c_name" --restart unless-stopped \
    --network "$net" --env-file "$ENV_FILE" -v "$vol:/data" \
    "${labels[@]}" ehab-site:latest >/dev/null

  local ok=""
  for _ in $(seq 1 30); do
    if docker exec "$c_name" wget -qO- http://127.0.0.1:3000/healthz >/dev/null 2>&1; then ok=1; break; fi
    sleep 1
  done
  [ -n "$ok" ] || { docker logs --tail 30 "$c_name"; stop "The site container did not start. The log is above."; }
  echo "Site container is running."

  say "Waiting for the HTTPS certificate (up to 90 seconds)"
  local code=""
  for _ in $(seq 1 30); do
    code=$(curl -s -o /dev/null -w '%{http_code}' --resolve "${names[0]}:443:127.0.0.1" "https://${names[0]}/healthz" || true)
    [ "$code" = "200" ] && curl -fsS --resolve "${names[0]}:443:127.0.0.1" "https://${names[0]}/healthz" >/dev/null 2>&1 && break
    sleep 3
  done
  if curl -fsS --resolve "${names[0]}:443:127.0.0.1" "https://${names[0]}/healthz" >/dev/null 2>&1; then
    echo "HTTPS works."
  else
    echo "The site is up, but the certificate is not ready yet. It usually arrives within a few minutes."
    echo "If it still fails after 10 minutes, send Claude:  docker logs --tail 40 $T 2>&1 | grep -i -E 'acme|error|$DOMAIN'"
  fi

  say "Done"
  echo "Website:  https://${names[0]}"
  echo "Admin:    https://${names[0]}/admin"
  if [ -n "$NEW_PASSWORD" ]; then
    printf '\nYour admin password (shown only once, save it now):\n\n    \033[1m%s\033[0m\n\n' "$NEW_PASSWORD"
    echo "To change it later: nano $ENV_FILE  then run this script again."
  fi
  echo "Your data is kept in the Docker volume '$vol'. To update later, run this same script again."
}

# ---------- 1. Make sure nothing else would be disturbed ----------
echo "Installer version 3 (Nginx or Traefik)"
say "Checking what already runs on this server"
owners=$(ss -ltnpH '( sport = :80 or sport = :443 )' 2>/dev/null | grep -o 'users:(("[^"]*' | sed 's/users:(("//' | sort -u || true)
if grep -qw docker-proxy <<<"$owners" && command -v docker >/dev/null; then
  traefik=$(docker ps --format '{{.Names}} {{.Image}} {{.Ports}}' | awk '$2 ~ /traefik/ && /:443->/ {print $1; exit}')
  if [ -n "$traefik" ]; then traefik_mode "$traefik"; exit 0; fi
fi
for o in $owners; do
  [ "$o" = "nginx" ] || stop "Ports 80/443 are already used by '$o'. Nothing was changed. Send this message to whoever set up the server (or back to Claude) so the site can be added next to it."
done
if [ -n "$owners" ]; then echo "Nginx already serves websites here. The site will be added alongside them."; else echo "Ports 80/443 are free."; fi

port_owner=$(ss -ltnpH "( sport = :$PORT )" 2>/dev/null | grep -o 'users:(("[^"]*' | sed 's/users:(("//' | sort -u || true)
if [ -n "$port_owner" ] && ! systemctl is-active --quiet "$SVC"; then
  stop "Port $PORT is used by '$port_owner'. Run again with another port, e.g.  PORT=3200 bash install.sh"
fi

# ---------- 2. Packages ----------
say "Installing packages (git, nginx, certbot, Node.js 22)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git nginx certbot python3-certbot-nginx curl ca-certificates openssl >/dev/null
need_node=1
if command -v node >/dev/null; then
  node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' && need_node=0
fi
if [ "$need_node" = 1 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
  bash /tmp/nodesource_setup.sh >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
NODE_BIN=$(command -v node)
echo "Node $("$NODE_BIN" -v) at $NODE_BIN"

# ---------- 3. Code ----------
say "Getting the latest website code"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --no-create-home --shell /usr/sbin/nologin "$APP_USER"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --quiet origin main
  git -C "$APP_DIR" reset --quiet --hard origin/main
else
  git clone --quiet --depth 1 "$REPO" "$APP_DIR"
fi
cd "$APP_DIR"
npm ci --omit=dev --no-audit --no-fund --loglevel=error
git -C "$APP_DIR" log -1 --format='Version: %h  %s'

# ---------- 4. Settings and data ----------
say "Settings and data folder"
mkdir -p "$DATA_DIR"
chown -R "$APP_USER:$APP_USER" "$DATA_DIR"
chmod 750 "$DATA_DIR"
NEW_PASSWORD=""
if [ ! -f "$ENV_FILE" ]; then
  NEW_PASSWORD=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 20)
  umask 077
  cat > "$ENV_FILE" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=$PORT
DATA_DIR=$DATA_DIR
TRUST_PROXY=1
SITE_URL=https://$DOMAIN
ADMIN_PASSWORD=$NEW_PASSWORD
# Optional email alerts for new messages:
# SMTP_HOST=smtp.office365.com
# SMTP_PORT=587
# SMTP_USER=
# SMTP_PASS=
# SMTP_FROM=
EOF
  umask 022
  echo "Created $ENV_FILE"
else
  echo "Keeping your existing settings in $ENV_FILE"
  PORT=$(grep -E '^PORT=' "$ENV_FILE" | cut -d= -f2 || echo "$PORT")
fi
chmod 600 "$ENV_FILE"

# ---------- 5. Background service ----------
say "Starting the website service"
cat > /etc/systemd/system/$SVC.service <<EOF
[Unit]
Description=Ehab Fouad website
After=network.target

[Service]
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=$NODE_BIN --disable-warning=ExperimentalWarning server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$DATA_DIR

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --quiet "$SVC"
systemctl restart "$SVC"
for _ in $(seq 1 20); do curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1 && break; sleep 0.5; done
curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null || { journalctl -u "$SVC" -n 30 --no-pager; stop "The site did not start. The log is above."; }
echo "Running on 127.0.0.1:$PORT"

# ---------- 6. Nginx ----------
say "Connecting $DOMAIN through Nginx"
if [ ! -f "$NGINX_SITE" ]; then
  cat > "$NGINX_SITE" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN www.$DOMAIN;
    client_max_body_size 4m;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
  ln -sf "$NGINX_SITE" /etc/nginx/sites-enabled/ehab-site
  # Remove the Nginx welcome page only if it is the untouched default.
  if [ -L /etc/nginx/sites-enabled/default ] && [ -z "$owners" ]; then rm -f /etc/nginx/sites-enabled/default; fi
fi
nginx -t -q || stop "Nginx settings have an error. Nothing was reloaded."
systemctl enable --quiet nginx
systemctl reload nginx 2>/dev/null || systemctl start nginx
if command -v ufw >/dev/null && grep -q "Status: active" <<<"$(ufw status)"; then ufw allow 'Nginx Full' >/dev/null; echo "Firewall: opened HTTP/HTTPS"; fi

# ---------- 7. HTTPS ----------
say "HTTPS certificate"
if [ -n "$EMAIL" ]; then ACCT=(-m "$EMAIL"); else ACCT=(--register-unsafely-without-email); fi
server_ips=" $(hostname -I) "
names=()
for n in "$DOMAIN" "www.$DOMAIN"; do
  ip=$(getent ahostsv4 "$n" | awk 'NR==1{print $1}' || true)
  if [ -n "$ip" ] && [[ "$server_ips" == *" $ip "* ]]; then names+=(-d "$n"); else echo "Skipping $n: it points to '${ip:-nowhere}', not this server yet."; fi
done
if [ ${#names[@]} -eq 0 ]; then
  echo "No domain points here yet. Set the DNS records, wait 10-30 minutes, then run this script again."
elif grep -q "Domains: .*$DOMAIN" <<<"$(certbot certificates 2>/dev/null)"; then
  echo "Certificate already in place (renews automatically)."
  if [ ${#names[@]} -eq 4 ]; then certbot --nginx "${names[@]}" --non-interactive --agree-tos --expand --redirect --keep-until-expiring "${ACCT[@]}" >/dev/null 2>&1 || true; fi
else
  certbot --nginx "${names[@]}" --non-interactive --agree-tos --redirect "${ACCT[@]}" \
    || echo "Certificate request failed. Check the DNS records, then run the script again."
fi

# ---------- Done ----------
say "Done"
echo "Website:  https://$DOMAIN"
echo "Admin:    https://$DOMAIN/admin"
if [ -n "$NEW_PASSWORD" ]; then
  printf '\nYour admin password (shown only once, save it now):\n\n    \033[1m%s\033[0m\n\n' "$NEW_PASSWORD"
  echo "To change it later: nano $ENV_FILE  then  systemctl restart $SVC"
fi
echo "To update after new code is pushed: run this same script again."

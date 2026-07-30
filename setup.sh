#!/bin/bash
# Run on a fresh Ubuntu VPS: curl -sL <url> | bash
# Or paste directly into an SSH session.

set -e

REPO="https://github.com/jackstewart254/email-verifier"
APP_DIR="/opt/email-verifier"

API_KEY="${API_KEY:-$(openssl rand -hex 16)}"
EHLO_DOMAIN="${EHLO_DOMAIN:-$(hostname)}"
PORT="${PORT:-3001}"

echo "==> Installing Node.js 22 and git..."
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git

echo "==> Fetching source into $APP_DIR..."
sudo mkdir -p "$APP_DIR"
sudo chown "$USER:$USER" "$APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO" "$APP_DIR"
fi
cd "$APP_DIR"

echo "==> Installing dependencies..."
npm install

echo "==> Building..."
npm run build

echo "==> Creating systemd service..."
sudo tee /etc/systemd/system/email-verifier.service > /dev/null << SYSTEMD
[Unit]
Description=Email Verifier
After=network.target

[Service]
Type=simple
User=$USER
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/node dist/index.js
Restart=on-failure
RestartSec=5
Environment=PORT=$PORT
Environment=API_KEY=$API_KEY
Environment=EHLO_DOMAIN=$EHLO_DOMAIN

[Install]
WantedBy=multi-user.target
SYSTEMD

sudo systemctl daemon-reload
sudo systemctl enable email-verifier
sudo systemctl start email-verifier

echo ""
echo "============================================"
echo "  Email verifier is running on port $PORT"
echo "  API_KEY: $API_KEY"
echo "============================================"
echo ""
echo "Add to your .env:"
echo "  EMAIL_VERIFIER_URL=http://$(curl -s ifconfig.me):$PORT"
echo "  EMAIL_VERIFIER_API_KEY=$API_KEY"
echo ""
echo "Test (default: syntax + MX + disposable/role, no port 25 needed):"
echo "  curl -X POST http://localhost:$PORT/verify \\"
echo "    -H 'Content-Type: application/json' \\"
echo "    -H 'Authorization: Bearer $API_KEY' \\"
echo "    -d '{\"email\":\"test@example.com\"}'"
echo ""
echo "Test (deep: adds an SMTP mailbox probe, needs OUTBOUND PORT 25):"
echo "  curl -X POST http://localhost:$PORT/verify \\"
echo "    -H 'Content-Type: application/json' \\"
echo "    -H 'Authorization: Bearer $API_KEY' \\"
echo "    -d '{\"email\":\"test@example.com\",\"deep\":true}'"

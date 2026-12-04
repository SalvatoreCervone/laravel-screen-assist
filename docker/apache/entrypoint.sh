#!/bin/sh
set -e

CERT_DIR="/usr/local/apache2/certs"
RUNTIME_CERT_DIR="/tmp/sa-certs"
mkdir -p "$RUNTIME_CERT_DIR"

if [ -f "$CERT_DIR/fullchain.pem" ] && [ -f "$CERT_DIR/privkey.pem" ]; then
    echo "[peerjs-apache] Certificati SSL trovati in $CERT_DIR."
    ln -sf "$CERT_DIR/fullchain.pem" "$RUNTIME_CERT_DIR/fullchain.pem"
    ln -sf "$CERT_DIR/privkey.pem" "$RUNTIME_CERT_DIR/privkey.pem"
else
    echo "[peerjs-apache] Nessun certificato trovato in docker/certs: genero certificato self-signed automatico..."
    openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
        -keyout "$RUNTIME_CERT_DIR/privkey.pem" \
        -out "$RUNTIME_CERT_DIR/fullchain.pem" \
        -subj "/CN=${SSL_CN:-localhost}" >/dev/null 2>&1
fi

exec httpd-foreground

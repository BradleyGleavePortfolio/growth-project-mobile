#!/usr/bin/env bash
# certs.sh <folder>: a root certificate and one for localhost, made here, gone with this machine.
set -euo pipefail
d=$1; mkdir -p "$d"; [ -f "$d/ca.pem" ] && exit 0
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj '/CN=Throwaway test root' -keyout "$d/ca.key" -out "$d/ca.pem" \
  -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' 2> /dev/null
openssl req -newkey rsa:2048 -nodes -subj '/CN=localhost' -keyout "$d/server.key" -out "$d/server.csr" 2> /dev/null
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n' > "$d/ext"
openssl x509 -req -in "$d/server.csr" -CA "$d/ca.pem" -CAkey "$d/ca.key" -CAcreateserial -days 30 -extfile "$d/ext" -out "$d/server.pem" 2> /dev/null
rm -f "$d/server.csr" "$d/ext" "$d/ca.srl"

#!/usr/bin/env bash
# certs.sh <folder>: a root certificate and one for localhost, made here, gone with this machine.
# With a settings file of its own: the openssl of a Mac adds its own extensions beside -addext, and a certificate with one extension twice is refused.
set -euo pipefail
d=$1; mkdir -p "$d"; [ -f "$d/ca.pem" ] && exit 0
printf '[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ca\n[dn]\nCN=Throwaway test root\n[ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n' > "$d/ca.cnf"
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 30 -config "$d/ca.cnf" -keyout "$d/ca.key" -out "$d/ca.pem" 2> /dev/null
printf '[req]\nprompt=no\ndistinguished_name=dn\n[dn]\nCN=localhost\n' > "$d/server.cnf"
openssl req -newkey rsa:2048 -nodes -sha256 -config "$d/server.cnf" -keyout "$d/server.key" -out "$d/server.csr" 2> /dev/null
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n' > "$d/ext"
openssl x509 -req -sha256 -in "$d/server.csr" -CA "$d/ca.pem" -CAkey "$d/ca.key" -CAcreateserial -days 30 -extfile "$d/ext" -out "$d/server.pem" 2> /dev/null
rm -f "$d/server.csr" "$d/ext" "$d/ca.srl" "$d/ca.cnf" "$d/server.cnf"
openssl verify -CAfile "$d/ca.pem" "$d/server.pem"

#!/usr/bin/env bash
# Despliegue del taller en tu VPS (Debian) con git + systemd + nginx.
#
#   ./deploy.sh setup     primera vez: prepara el VPS, sube el repo, crea el servicio
#   ./deploy.sh           (o «push») trae tus ediciones en línea, sube tus cambios, reinicia si hace falta
#   ./deploy.sh pull      sólo trae a tu computadora lo que editaste en línea
#   ./deploy.sh estado    estado del servicio en el VPS
#   ./deploy.sh logs      últimos mensajes del servicio
#   ./deploy.sh nginx     imprime el bloque de nginx para tu dominio
#   ./deploy.sh local     corre el taller en tu computadora (go run .)
#
# Cómo funciona: el VPS guarda una copia del repo. Tus ediciones en línea se escriben
# en los .md de esa copia y el servidor (un binario de Go) hace commit cada pocos minutos.
# Este script hace commit de lo pendiente en el VPS, lo trae aquí (merge) y sube tu rama
# (git push); el VPS actualiza sus archivos al recibirlo (receive.denyCurrentBranch=updateInstead).
# El binario se compila aquí (hace falta Go) para la arquitectura del VPS y se sube por scp
# a $DIR/.bin/ sólo si cambió; en ese caso se reinicia el servicio.
set -euo pipefail
cd "$(dirname "$0")"

if [[ "${1:-}" == "local" ]]; then   # no necesita deploy.conf
  command -v go >/dev/null || { echo "Necesitas Go (pacman -S go)."; exit 1; }
  exec go run . "${@:2}"
fi
[[ -f deploy.conf ]] || { echo "Falta deploy.conf. Copia deploy.conf.example a deploy.conf y edítalo."; exit 1; }
# shellcheck source=/dev/null
source deploy.conf
: "${VPS:?Define VPS en deploy.conf}" "${DIR:?Define DIR en deploy.conf}"
PORT="${PORT:-8017}"; SERVICIO="${SERVICIO:-taller-liturgia}"; RAMA="${RAMA:-main}"
REMOTO="vps"

rssh() { ssh "$VPS" "$@"; }
BIN_REMOTO="$DIR/.bin/$SERVICIO"

compilar() {        # compila el servidor para la arquitectura del VPS → .bin/taller-linux-ARQ
  command -v go >/dev/null || { echo "Necesitas Go en esta computadora para compilar el servidor (pacman -S go)."; exit 1; }
  local m; m="$(rssh uname -m)"
  case "$m" in
    x86_64|amd64) GOARCH=amd64 ;; aarch64|arm64) GOARCH=arm64 ;;
    armv7*|armv6*) GOARCH=arm ;; i?86) GOARCH=386 ;;
    *) echo "No sé compilar para la arquitectura del VPS: $m"; exit 1 ;;
  esac
  BIN_LOCAL=".bin/taller-linux-$GOARCH"
  mkdir -p .bin
  CGO_ENABLED=0 GOOS=linux GOARCH="$GOARCH" GOARM=7 go build -trimpath -buildvcs=false -ldflags "-s -w" -o "$BIN_LOCAL" .
}
subir_binario() {   # sube el binario si cambió; deja BIN_CAMBIO=1 en ese caso
  compilar
  local local_sum remoto_sum
  local_sum="$(sha256sum "$BIN_LOCAL" | cut -d' ' -f1)"
  remoto_sum="$(rssh "sha256sum '$BIN_REMOTO' 2>/dev/null | cut -d' ' -f1" || true)"
  BIN_CAMBIO=0
  if [[ "$local_sum" != "$remoto_sum" ]]; then
    rssh "mkdir -p '$DIR/.bin'"
    scp -q "$BIN_LOCAL" "$VPS:$BIN_REMOTO.nuevo"
    rssh "chmod 755 '$BIN_REMOTO.nuevo' && mv -f '$BIN_REMOTO.nuevo' '$BIN_REMOTO'"
    BIN_CAMBIO=1
    echo "→ Servidor compilado ($GOARCH) y subido."
  fi
}
commit_remoto() {   # deja limpio el árbol del VPS (commit de ediciones en línea pendientes)
  rssh "cd '$DIR' && git add -A traduccion capa-sonora lexico.md glosario-propio.md vocabulario.md 2>/dev/null; \
        git diff --cached --quiet || git commit -qm 'Ediciones en línea (antes de sincronizar)'; true"
}
asegurar_limpio() {
  if [[ -n "$(git status --porcelain)" ]]; then
    echo "Tienes cambios sin commit en tu computadora. Haz commit primero:"
    echo "  git add -A && git commit -m 'mensaje'"; exit 1
  fi
}
traer() {
  commit_remoto
  git fetch -q "$REMOTO" "$RAMA"
  if ! git merge-base --is-ancestor "$REMOTO/$RAMA" HEAD; then
    echo "→ Trayendo ediciones hechas en línea…"
    git merge --no-edit "$REMOTO/$RAMA" || { echo "Conflicto al combinar: resuélvelo, haz commit y vuelve a ejecutar."; exit 1; }
  else
    echo "→ No hay ediciones nuevas en línea."
  fi
}

case "${1:-push}" in
  setup)
    command -v git >/dev/null || { echo "Necesitas git."; exit 1; }
    [[ -d .git ]] || { git init -q -b "$RAMA"; git add -A; git commit -qm "Taller de traducción: versión inicial"; echo "→ Repo git creado aquí."; }
    asegurar_limpio
    USUARIO_VPS="$(rssh whoami)"
    echo "→ Preparando $VPS:$DIR (usuario $USUARIO_VPS)…"
    rssh "command -v git >/dev/null" || { echo "Instala git en el VPS: sudo apt install git"; exit 1; }
    rssh "mkdir -p '$DIR' && cd '$DIR' && { [ -d .git ] || git init -q -b '$RAMA'; } && \
          git config receive.denyCurrentBranch updateInstead && \
          git config user.name 'Taller (VPS)' && git config user.email 'taller@localhost'"
    git remote get-url "$REMOTO" >/dev/null 2>&1 || git remote add "$REMOTO" "$VPS:$DIR"
    git push -q "$REMOTO" "$RAMA"
    echo "→ Código subido."
    subir_binario
    if [[ -z "${PASSWORD:-}" ]]; then read -rsp "Contraseña para entrar al taller (usuario «${USUARIO:-taller}»): " PASSWORD; echo; fi
    UNIDAD="[Unit]
Description=Taller de traducción (Liturgia de Mithra)
After=network.target

[Service]
User=$USUARIO_VPS
WorkingDirectory=$DIR
EnvironmentFile=/etc/$SERVICIO.env
ExecStart=$BIN_REMOTO -dir $DIR
Restart=on-failure

[Install]
WantedBy=multi-user.target"
    ENV="PORT=$PORT
HOST=127.0.0.1
USUARIO=${USUARIO:-taller}
PASSWORD=$PASSWORD
COMMIT_CADA=${COMMIT_CADA:-300}"
    echo "→ Instalando el servicio systemd (el VPS te pedirá tu contraseña de sudo)…"
    printf '%s\n' "$UNIDAD" | rssh "umask 077; cat > ~/.taller-unidad.tmp"
    printf '%s\n' "$ENV"    | rssh "umask 077; cat > ~/.taller-env.tmp"
    ssh -t "$VPS" "sudo install -m 644 ~/.taller-unidad.tmp /etc/systemd/system/$SERVICIO.service && \
                   sudo install -m 600 ~/.taller-env.tmp /etc/$SERVICIO.env && rm -f ~/.taller-unidad.tmp ~/.taller-env.tmp && \
                   sudo systemctl daemon-reload && sudo systemctl enable $SERVICIO && sudo systemctl restart $SERVICIO && sleep 1 && \
                   systemctl --no-pager --lines=3 status $SERVICIO"
    echo
    echo "✓ Listo. El taller corre en el VPS en 127.0.0.1:$PORT."
    echo "  Para publicarlo con tu dominio, ejecuta:  ./deploy.sh nginx"
    ;;

  push|"")
    asegurar_limpio
    traer
    git push -q "$REMOTO" "$RAMA"
    echo "→ Subido al VPS."
    subir_binario
    if [[ "$BIN_CAMBIO" == "1" ]]; then
      echo "→ Reiniciando el servicio…"; ssh -t "$VPS" "sudo systemctl restart $SERVICIO"
    fi
    if git remote get-url origin >/dev/null 2>&1; then git push -q origin "$RAMA" && echo "→ También subido a origin."; fi
    echo "✓ Desplegado."
    ;;

  pull)
    asegurar_limpio
    traer
    echo "✓ Tu copia local tiene las ediciones en línea."
    ;;

  estado) rssh "systemctl --no-pager status $SERVICIO | head -n 12; cd '$DIR' && git log --oneline -5" ;;
  logs)   rssh "journalctl -u $SERVICIO --no-pager -n 50" ;;

  nginx)
    cat <<EOF
# 1) Guarda esto en el VPS como /etc/nginx/sites-available/$SERVICIO
#    (cambia ${DOMINIO:-taller.tudominio.mx} por tu dominio o subdominio):
server {
    listen 80;
    server_name ${DOMINIO:-taller.tudominio.mx};
    client_max_body_size 10m;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    }
}
# 2) Actívalo y saca el certificado HTTPS:
#    sudo ln -s /etc/nginx/sites-available/$SERVICIO /etc/nginx/sites-enabled/
#    sudo nginx -t && sudo systemctl reload nginx
#    sudo certbot --nginx -d ${DOMINIO:-taller.tudominio.mx}
EOF
    ;;

  *) sed -n '2,11p' "$0"; exit 1 ;;
esac

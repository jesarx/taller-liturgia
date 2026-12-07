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
#   ./deploy.sh llave     una sola vez: entra al VPS con una llave ssh en vez de contraseña
#   ./deploy.sh permisos  una sola vez: reiniciar el taller ya no pide la contraseña de sudo
#   ./deploy.sh salir     cierra ya la conexión ssh que se mantiene abierta unos minutos
#
# Cómo funciona: el VPS guarda una copia del repo. Tus ediciones en línea se escriben
# en los .md de esa copia y el servidor (un binario de Go) hace commit cada pocos minutos.
# Este script hace commit de lo pendiente en el VPS, lo trae aquí (merge) y sube tu rama
# (git push); el VPS actualiza sus archivos al recibirlo (receive.denyCurrentBranch=updateInstead).
# El binario se compila aquí (hace falta Go) para la arquitectura del VPS y se sube por scp
# a $DIR/.bin/ sólo si cambió; en ese caso se reinicia el servicio.
# Todo va por una sola conexión ssh (ControlMaster), así que la contraseña se pide una vez,
# y ninguna si usas «./deploy.sh llave» y «./deploy.sh permisos».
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

# Una sola conexión ssh para todo el despliegue: ssh, scp y git (que llega al VPS por ssh)
# reutilizan la primera, así que la contraseña se pide una vez. La conexión queda abierta
# MANTENER_CONEXION (15 min) por si vuelves a desplegar; «./deploy.sh salir» la cierra.
CTL="${XDG_RUNTIME_DIR:-}"; [[ -n "$CTL" && -d "$CTL" && -w "$CTL" ]] || CTL="/tmp"
SSH_OPC=(-o ControlMaster=auto -o "ControlPath=$CTL/taller-ssh-%C" -o "ControlPersist=${MANTENER_CONEXION:-15m}" -o ServerAliveInterval=30)
GIT_SSH_COMMAND="ssh $(printf '%q ' "${SSH_OPC[@]}")"; export GIT_SSH_COMMAND
rssh()   { ssh "${SSH_OPC[@]}" "$VPS" "$@"; }
rssh_t() { ssh -t "${SSH_OPC[@]}" "$VPS" "$@"; }       # con terminal: para lo que pide la contraseña de sudo
conectar() {
  ssh "${SSH_OPC[@]}" -O check "$VPS" 2>/dev/null && return 0
  echo "→ Conectando con $VPS…"
  ssh "${SSH_OPC[@]}" -fN "$VPS"
}
# Regla de sudo para reiniciar el servicio sin contraseña (sólo start/stop/restart de este servicio).
SUDOERS="/etc/sudoers.d/$(printf '%s' "$SERVICIO" | tr -c 'A-Za-z0-9_-' '_')"
subir_regla_sudo() {    # la deja en ~/.taller-sudoers.tmp del VPS; la instala quien use instalar_regla_sudo
  local u cmds="" sc; u="$(rssh whoami)"
  for sc in /usr/bin/systemctl /bin/systemctl; do
    cmds+="${cmds:+, }$sc start $SERVICIO, $sc stop $SERVICIO, $sc restart $SERVICIO"
  done
  printf '# Instalado por deploy.sh del taller: %s puede iniciar, detener y reiniciar el servicio sin contraseña.\n%s ALL=(root) NOPASSWD: %s\n' "$u" "$u" "$cmds" \
    | rssh "umask 077; cat > ~/.taller-sudoers.tmp"
}
instalar_regla_sudo="sudo visudo -cqf ~/.taller-sudoers.tmp && sudo install -m 440 -o root -g root ~/.taller-sudoers.tmp '$SUDOERS' && rm -f ~/.taller-sudoers.tmp"
reiniciar() {
  rssh "sudo -n systemctl restart '$SERVICIO'" 2>/dev/null && return 0
  echo "  (te pide la contraseña de sudo; para que no la vuelva a pedir: ./deploy.sh permisos)"
  rssh_t "sudo systemctl restart '$SERVICIO'"
}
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
    scp -q "${SSH_OPC[@]}" "$BIN_LOCAL" "$VPS:$BIN_REMOTO.nuevo"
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
  setup|push|pull|estado|logs|permisos) conectar ;;
esac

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
    echo "→ Instalando el servicio systemd (el VPS te pedirá tu contraseña de sudo, una vez)…"
    printf '%s\n' "$UNIDAD" | rssh "umask 077; cat > ~/.taller-unidad.tmp"
    printf '%s\n' "$ENV"    | rssh "umask 077; cat > ~/.taller-env.tmp"
    subir_regla_sudo
    rssh_t "$instalar_regla_sudo && sudo install -m 644 ~/.taller-unidad.tmp /etc/systemd/system/$SERVICIO.service && \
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
      echo "→ Reiniciando el servicio…"; reiniciar
    fi
    if git remote get-url origin >/dev/null 2>&1; then git push -q origin "$RAMA" && echo "→ También subido a origin."; fi
    echo "✓ Desplegado."
    ;;

  pull)
    asegurar_limpio
    traer
    echo "✓ Tu copia local tiene las ediciones en línea."
    ;;

  llave)    # entrar por llave ssh: después no se pide la contraseña de ssh nunca más
    command -v ssh-copy-id >/dev/null || { echo "Necesitas ssh-copy-id (viene con OpenSSH: pacman -S openssh)."; exit 1; }
    CLAVE="${CLAVE_SSH:-$HOME/.ssh/id_ed25519}"
    if [[ ! -f "$CLAVE.pub" ]]; then
      echo "→ Creando tu llave ssh en $CLAVE."
      echo "  Te pedirá una frase de paso: Enter para dejarla vacía, o pon una y el agente ssh la recordará en tu sesión."
      mkdir -p "$(dirname "$CLAVE")"; chmod 700 "$(dirname "$CLAVE")"
      ssh-keygen -t ed25519 -f "$CLAVE"
    fi
    echo "→ Copiando la llave pública a $VPS (es la última vez que te pide la contraseña de ssh)…"
    ssh-copy-id -o ControlPath=none -i "$CLAVE.pub" "$VPS"
    if ssh -o ControlPath=none -o BatchMode=yes -i "$CLAVE" "$VPS" true 2>/dev/null; then
      echo "✓ Ya entras a $VPS sin contraseña."
      grep -qs "IdentitiesOnly" ~/.ssh/config && echo "  (Si ~/.ssh/config fija otra IdentityFile para $VPS, añade ahí: IdentityFile $CLAVE)"
    else
      echo "La llave se copió, pero el VPS no la aceptó. Revisa que tenga PubkeyAuthentication yes en /etc/ssh/sshd_config."
    fi
    ;;

  permisos) # reiniciar el servicio sin la contraseña de sudo (la pide esta última vez)
    subir_regla_sudo
    echo "→ Instalando $SUDOERS en el VPS (te pide la contraseña de sudo esta última vez)…"
    rssh_t "$instalar_regla_sudo"
    rssh "sudo -n -l systemctl restart '$SERVICIO' >/dev/null 2>&1" \
      && echo "✓ Listo: ./deploy.sh reinicia el taller sin pedir contraseña (sólo puede iniciar, detener o reiniciar este servicio)." \
      || { echo "No quedó instalado; revisa el mensaje de arriba."; exit 1; }
    ;;

  salir) ssh "${SSH_OPC[@]}" -O exit "$VPS" 2>/dev/null && echo "→ Conexión cerrada." || echo "→ No había conexión abierta." ;;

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

  *) sed -n '2,14p' "$0"; exit 1 ;;
esac

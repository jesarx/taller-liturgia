# Taller de traducción · Liturgia de Mithra y Kosmopoiia de Leiden

Sitio para traducir PGM IV.475–834 (la Liturgia de Mithra) y PGM XIII (la Kosmopoiia de Leiden). Para cada bloque de cinco líneas del papiro muestra el griego y, debajo, la traducción editable.

**Haz clic en una palabra griega** y se abre un panel con:

- su análisis, su glosa y la entrada del léxico comentado;
- todas las apariciones del mismo lema en los dos textos, cada una con su traducción actual;
- un campo para escribir **tu decisión de traducción** para ese lema;
- enlaces a Logeion, Perseus y Wiktionary.

Lo que editas son archivos **Markdown**. No hay base de datos ni dependencias: el sitio es HTML, CSS y JavaScript, y para guardar basta un servidor en Go (`main.go`, unas 420 líneas, sólo biblioteca estándar) que se compila en un único binario estático.

---

## 1. Empezar en tu computadora

```bash
cd taller-liturgia
go run .                  # abre http://127.0.0.1:8017   (o: ./deploy.sh local)
```

O compílalo una vez y úsalo como binario:

```bash
go build -o taller . && ./taller             # sirve la carpeta actual
./taller -dir ~/repos/taller-liturgia -port 9000
go test ./...                                # pruebas del servidor
```

Lo que escribas se guarda en los `.md` de la carpeta, con escritura atómica (temporal + renombrar). Si editas a la vez desde dos pestañas o dos dispositivos, no se pisan: el servidor detecta que el archivo cambió desde que lo abriste y el sitio combina los cambios bloque por bloque (si los dos tocaron el mismo bloque, se queda el que está guardando y te avisa). Si la carpeta es un repo de git, el servidor hace commit de lo que editaste cada 5 minutos y al cerrarlo (Ctrl+C o `systemctl stop`). Sólo puede escribir en `traduccion/`, `capa-sonora/`, `lexico.md`, `glosario-propio.md` y `vocabulario.md`; nunca sirve `.git`, `.bin`, ni `deploy.conf`.

Opciones: `-port` (o `PORT`, 8017), `-host` (o `HOST`, 127.0.0.1), `-dir`, `-commit` (o `COMMIT_CADA`, segundos; 0 = sin commits). Por entorno: `USUARIO` (taller) y `PASSWORD` (si existe, el sitio pide usuario y contraseña); `LOG=1` registra cada petición.

Si abres el sitio sin el servidor (por ejemplo, servido por nginx como estático), los cambios se guardan en el navegador. Tienes dos maneras de pasarlos a los archivos:

- **⋯ → Conectar la carpeta del repo**: en Chromium o Chrome, el sitio escribe directamente en los `.md`.
- **⋯ → Descargar respaldo**: descarga un `.zip` con todos los `.md`; descomprímelo encima del repo.

El indicador de arriba a la derecha dice siempre dónde se está guardando.

## 2. Qué hay en el repo

| Ruta | Qué es | ¿Se edita? |
|---|---|---|
| `traduccion/liturgia.md`, `traduccion/kosmopoiia.md` | **Tu traducción**, un bloque por cada `## número` | Sí: desde el sitio o a mano |
| `capa-sonora/*.md` | Acontecimientos sonoros de cada bloque | Sí |
| `glosario-propio.md` | Tus decisiones de traducción por lema | Sí (desde el panel de la palabra) |
| `vocabulario.md` | Tu vocabulario de estudio, con su repaso espaciado | Sí (☆ en el panel de la palabra y «Estudiar») |
| `lexico.md` | Léxico comentado (207 entradas) | Sí (botón «Editar la entrada») |
| `original/*.md` | La traducción tal como salió de la edición de trabajo, para comparar | No |
| `datos/textos.json` | Griego por bloques, enlazado al análisis, y notas de la edición | No (se genera) |
| `datos/analisis.json` | Análisis palabra por palabra | No (se genera) |
| `datos/usos.json.gz` | Historia de cada palabra de los textos en el griego antiguo (de Homero a Plotino), sacada del corpus GLAUx; comprimido | No (se genera con `tools/usos.py`) |
| `tools/analisis_kosmopoiia_B.txt` | Análisis palabra por palabra de la versión B (XIII.472–566), que la edición no traía | Sí, y luego regenera `datos/` |
| `index.html`, `app.js`, `estilo.css`, `fuentes/` | El sitio | Si quieres cambiarlo |
| `griego.js`, `aprender.js` | Pronunciación, morfología y paradigmas; la sección «Aprender» y el diálogo «Estudiar» | Si quieres cambiarlo |
| `historia.js` | La «Historia de la palabra» (tabla por etapas y pasajes) | Si quieres cambiarlo |
| `main.go`, `main_test.go`, `go.mod` | El servidor: sirve el sitio y guarda los `.md` | — |
| `usos.go`, `usos_test.go` | El servidor: entrega la historia de cada palabra (`api/usos`) | — |
| `deploy.sh`, `deploy.conf.example` | Despliegue al VPS | — |
| `tools/extraer.py` | Regenera `datos/` desde el `.docx` (requiere `python-docx`) | Casi nunca |
| `tools/usos.py` | Regenera `datos/usos.json.gz` desde el corpus GLAUx | Cuando añadas entradas al léxico o cambies lemas del análisis |

### Formato de la traducción

```markdown
## 485 · en curso

y lo contemple todo desde lo alto.

### II. Primera oración (485–537)

«Génesis primera de mi génesis, AEĒIOYŌ;{♪ las siete vocales, una sola respiración}

Esta es la invocación^[λόγος: aquí «fórmula», no «palabra».] de la fórmula:
```

- `## 485` es la línea del papiro donde empieza el bloque. **No cambies los números**: son lo que une el griego con el español.
- `· en curso` o `· revisado` tras el número es el estado del bloque. Lo pone el botón ○ / ◐ / ●.
- `### …` marca un título de sección.
- `{♪ …}` es una **marca musical** en el punto exacto del texto. El botón ♪ o <kbd>Alt</kbd>+<kbd>M</kbd> la insertan.
- `palabra^[nota]` es una **nota al pie** anclada a esa palabra; `{varias palabras}^[nota]` la ancla a toda la frase (las llaves no se imprimen). Es la sintaxis de notas en línea de Pandoc. La nota admite `*cursiva*`, `**negrita**` y `[corchetes]`. El botón **nota¹** o <kbd>Alt</kbd>+<kbd>N</kbd> la insertan en la palabra seleccionada.
- Las palabras **transliteradas en MAYÚSCULAS** (ANOCH, PPP SSS…) se reconocen como voces mágicas.

### Formato de la capa sonora

```markdown
## 555
- SIL 558 · «¡Silencio, silencio, silencio!» — fórmula del silencio
- SON 561 · sisea un largo siseo, luego chasquea
- RESP 537 · aspira de los rayos tres veces
```

Los tipos son VM (voz mágica), VOC (serie vocálica), SON (sonido), RESP (respiración), GESTO, ESCUCHA, VOZ (modo de decir), SIL (silencio), RISA y ESCR (escritura). Puedes inventar los tuyos.

## 3. Herramientas del sitio

- **Interlineal** (<kbd>i</kbd>): pone la glosa debajo de cada palabra griega.
- **Lectura** (<kbd>l</kbd>): muestra la traducción como texto corrido, con las voces mágicas y las marcas musicales resaltadas.
- **Notas al pie**: selecciona una palabra o una frase de tu traducción y pulsa **nota¹** (o <kbd>Alt</kbd>+<kbd>N</kbd>); el cursor queda dentro de la nota para que escribas por qué traduces así. En el editor la palabra anclada queda subrayada y la nota se ve en otro color; debajo del bloque aparece la lista de sus notas (clic en una para editarla). En **Lectura** se ven como en el libro: número volado, la palabra subrayada y las notas al pie del bloque. *⋯ → Ver todas mis notas al pie* las reúne y lleva a cada una.
- **Original**: compara tu versión de un bloque con la de la edición de trabajo, con los cambios resaltados, y permite volver a ella.
- **Notas de la edición**: las 156 notas filológicas de la edición, cada una junto a su bloque. *⋯ → Abrir todas las notas de la edición* las despliega todas a la vez.
- **Léxico**: busca en todas las entradas y en tu glosario propio, con el número de apariciones de cada lema.
- **Búsqueda** (<kbd>/</kbd>): busca en el griego y en el español, sin importar acentos ni mayúsculas. <kbd>Enter</kbd> salta a la siguiente coincidencia.
- **Ir a línea**: escribe el número de una línea del papiro, por ejemplo 612.
- **Enlace a un bloque**: haz clic en el número del bloque y se copia un enlace del tipo `#liturgia-612` (o `#kosmopoiia-150`), que abre el texto correcto.
- **Progreso**: la barra superior muestra cuántos bloques están revisados.
- **Tema** claro, sepia u oscuro, y tamaño de letra, en el menú ⋯.

Todas las palabras de los dos textos tienen análisis, también la versión B de la Kosmopoiia (XIII.472–566), cuyo análisis está en `tools/analisis_kosmopoiia_B.txt` (una fila por palabra: `forma | lema; análisis | glosa`). Si corriges algo ahí, regenera los datos (§6).

### Aprender griego con el texto

El panel que se abre al hacer clic en una palabra griega tiene, además del análisis, secciones para estudiar:

- **Pronunciación**: la palabra dividida en sílabas con la tónica marcada, el tipo de acento (oxítona, paroxítona, properispómena…) y por qué, la transliteración, y la transcripción fonética (AFI) en tres sistemas: **erasmiana** (la de las gramáticas escolares), **koiné de los siglos III–IV d. C.** (la época de estos papiros: ya con itacismo, sin cantidad vocálica y con β, γ, δ, φ, θ, χ fricativas) y **griego moderno**. El botón ▶ la lee con la voz griega del sistema (si está instalada; en Linux, con `speech-dispatcher` y `espeak-ng`, ver abajo). Explica también lo que tenga de particular: espíritus, iota suscrita, diéresis, γγ = [ŋg], segundo acento por enclítica…
- **Análisis explicado**: cada rasgo (aoristo, subjuntivo, voz media, genitivo…) con su nombre completo; clic en ⓘ para una explicación breve de qué es y para qué se usa. Las notas del análisis (*pap.*, *crasis*, *sin aumento*, *genitivo absoluto*…) también se explican. En **Cómo se reconoce** dice qué marcas de la forma delatan el análisis: aumento, -σα- del aoristo, -θη- del pasivo, reduplicación, -ντ- del participio, la terminación de caso, etc.
- **Paradigma modelo**: la tabla del modelo que sigue la palabra (λύω, εἰμί, verbos contractos y en -μι; las declinaciones de λόγος, ὁδός, δῶρον, χώρα, δόξα, τιμή, νεανίας, πολίτης, φύλαξ, σῶμα, πόλις, γένος, βασιλεύς, πατήρ; el artículo, los pronombres y los adjetivos; los participios) con la celda de esta forma marcada y las terminaciones en negrita.
- **Formas en los textos**: todas las formas de ese lema en los dos papiros, con su análisis y cuántas veces aparece cada una; clic para ir a ella. Debajo, su **frecuencia** (y si está entre las 60 más usadas, para aprenderla de memoria).
- **Modo estudio**: oculta el análisis, la glosa, el léxico y las traducciones hasta que pulses *Mostrar el análisis*. Lees la palabra, la analizas tú, y luego compruebas.
- **☆ a mi vocabulario**: guarda el lema en `vocabulario.md` con la forma y el lugar donde lo encontraste.

El botón **Estudiar** (arriba; el número dice cuántas palabras tocan hoy) abre:

- **Repasar vocabulario**: tarjetas con repaso espaciado (sistema Leitner de 6 cajas: 1, 2, 4, 8, 16 y 32 días). Ves el lema y la frase del papiro donde lo encontraste; <kbd>espacio</kbd> muestra el significado, la forma, la pronunciación y tu traducción del bloque; califica con <kbd>1</kbd> otra vez, <kbd>2</kbd> difícil o <kbd>3</kbd> la sabía.
- **Practicar el análisis**: una palabra real de los textos, en su contexto, y tú eliges tiempo, modo, voz, persona, caso, género y número (y, si quieres, escribes el lema). Puedes practicar sólo verbos conjugados, participios, infinitivos, sustantivos y adjetivos, artículos y pronombres, o de todo; en uno de los textos o en los dos. Al comprobar te corrige campo por campo, te da la explicación y lleva la cuenta de tus aciertos por rasgo, para que veas dónde fallas más.
- **Mi vocabulario**: la lista, con su caja y la fecha del próximo repaso, y las palabras más frecuentes de los textos que aún no tienes, para añadirlas de una vez.

**Voz griega en Linux.** El navegador habla a través de `speech-dispatcher`; `espeak-ng` trae griego:

```bash
sudo pacman -S speech-dispatcher espeak-ng     # Arch (en Debian/Ubuntu: apt install speech-dispatcher espeak-ng)
spd-say -l el "Καλημέρα"                        # prueba: debe oírse
```

Firefox lo usa directamente (reinícialo). Chrome y Chromium necesitan arrancar con `--enable-speech-dispatcher` (por ejemplo, en `~/.config/chromium-flags.conf` o `~/.config/chrome-flags.conf`). La voz de eSpeak es robótica pero útil para la acentuación y los sonidos; las voces de Windows, macOS, Android o iOS suenan más naturales.

`vocabulario.md` es Markdown legible (`## lema` y debajo `- glosa:`, `- caja:`, `- repasar:`, `- forma:`, `- ejemplo:`); puedes escribir tus propias notas debajo de esas líneas y aparecerán en la tarjeta. La pronunciación, la morfología y los paradigmas los calcula `griego.js` en el navegador, sin conexión; la interfaz de estudio está en `aprender.js`.

### Historia de la palabra: de Homero a Plotino

Cada palabra de los dos textos (unos 820 lemas: las 207 entradas del léxico y todos los lemas del análisis, salvo las voces mágicas) trae, en el panel de la palabra y en el diálogo **Léxico**, su historia en el griego antiguo, en nueve etapas:

| Etapa | Qué entra |
|---|---|
| Época arcaica | Homero, Hesíodo, Himnos homéricos, lírica (hasta c. 500 a. C.) |
| Época clásica | Tragedia, comedia, Heródoto, Tucídides, Platón, Aristóteles, oradores, *Corpus hipocrático* (hasta c. 300 a. C.) |
| Época helenística | Polibio, Apolonio de Rodas, Calímaco, astrónomos (hasta el 30 a. C.) |
| Septuaginta | La Biblia griega, con los libros deuterocanónicos |
| Judaísmo helenístico | Filón, Josefo, *Carta de Aristeas*, *José y Asenet*, Jubileos y otros apócrifos |
| Nuevo Testamento | Los 27 libros |
| Cristianismo antiguo | Padres apostólicos, apologistas, Clemente de Alejandría, Orígenes, Hipólito, Metodio, actas de mártires |
| Filosofía y religión imperiales | Plutarco (sus tratados filosóficos), Epicteto, Marco Aurelio, Sexto Empírico, *Corpus Hermeticum*, Oráculos caldeos, Plotino, Porfirio, Jámblico |
| Otra prosa y poesía imperial | Historiadores (y las *Vidas* de Plutarco), médicos (Galeno), novelistas, Luciano, Dión de Prusa, astrólogos… |

Para cada etapa: cuántas veces aparece, la frecuencia por cada 10 000 palabras (la barra, para poder comparar corpus de tamaños muy distintos: el Nuevo Testamento tiene unas 140 000 palabras y la prosa imperial más de 7 millones), los autores que más la usan y pasajes de ejemplo en griego con la palabra resaltada (hasta 14 por etapa: una muestra al azar, uno por autor, o por libro en la Biblia). Para la Septuaginta y el Nuevo Testamento sale además la lista de citas (hasta 400); las del Nuevo Testamento abren el pasaje en el texto griego de la SBL (SBLGNT) en Bible Gateway. Arriba se indica la primera aparición en el corpus y, si el corpus registra la palabra con otro lema (νόος por νοῦς, φάος por φῶς), cuál.

En unas 45 palabras clave (Αἰών, πνεῦμα, ψυχή, νοῦς, λόγος, φῶς, ζωή, ἀθανασία, γένεσις, ἀνάγκη, κόσμος, μυστήριον, σιγή, ἔκστασις, ὄνομα, σύμβολον…), la entrada de `lexico.md` tiene además un párrafo **Historia de la palabra** que comenta las etapas (Homero, época clásica, Septuaginta, Nuevo Testamento, Filón y hermetismo, Plotino, cristianismo antiguo) con citas comprobadas en el corpus, y una **Bibliografía** específica. La bibliografía general (LSJ, DGE, Muraoka, BDAG, Lampe, ThWNT, Festugière, *Lexicon Plotinianum*…) está al principio del diálogo **Léxico**, en «Cómo leer la historia de la palabra».

Los datos salen de [GLAUx](https://glaux.be) (*the GreekLanguage AUtomated eXtraction corpus*, A. Keersmaekers, KU Leuven): unos 20 millones de palabras del siglo VIII a. C. al IV d. C., lematizadas automáticamente. Por eso puede haber errores de lema (χράομαι, por ejemplo, incluye a veces χράω, «dar un oráculo»). Además, GLAUx registra los adverbios en -ως bajo su adjetivo (εὐθέως bajo εὐθύς) y algunos verbos bajo otra forma (δεῖ bajo δέω, πορεύομαι bajo πορεύω); el panel lo indica. Faltan además autores importantes para estos papiros: Proclo, Damascio y los propios PGM; 57 palabras que sólo existen en los papiros mágicos no aparecen. Para un trabajo de publicación, contrasta con el TLG. GLAUx se distribuye en general con licencia CC BY-SA 4.0, aunque algunos textos o anotaciones tienen una más restrictiva (por ejemplo, CC BY-NC); `datos/usos.json.gz` sólo reproduce fragmentos breves, con su referencia y la fuente.

La historia la sirve el servidor del taller palabra por palabra (`api/usos?l=lema`, unos 10 KB comprimidos por palabra), así que el navegador no descarga los 12 MB de datos; sólo se pide al abrir la sección. Necesita el servidor (no funciona abriendo `index.html` como sitio estático). Si regeneras `datos/usos.json.gz` en el VPS, el servidor lo relee solo, sin reiniciar.

## 4. Exportar

Botón **Exportar**. Puedes exportar sólo el texto actual o los dos juntos.

| Formato | Para qué sirve |
|---|---|
| **Documento Word (.docx)** | Texto de lectura en español con **notas al pie de página** de verdad (las numera Word). Títulos con estilos *Título 1/2*; las voces mágicas y las marcas ♪ con los estilos de carácter «Voz mágica» y «Marca musical», para cambiarlas o buscarlas todas de una vez. Se abre también en LibreOffice y se importa en InDesign. |
| **Edición enfrentada (HTML / PDF)** | Tabla imprimible en horizontal: línea · griego · español · capa sonora al margen. Las notas al pie van al pie de cada fila (una fila nunca se parte entre páginas). Se abre lista para «Guardar como PDF». |
| **Markdown bilingüe** | Griego, español y capa sonora por bloque, con las marcas ♪ y las notas `[^n]` con su texto debajo del bloque. |
| **JSON estructurado** | Para maquetar o para programar la partitura. Cada bloque trae `griego`, `espanol` (con las llamadas `[^n]`), `notas_al_pie` (número, ancla y nota), `voces_magicas`, `marcas_musicales` y `capa_sonora` (tipo, línea, descripción). |
| **TSV** | Una fila por bloque, para la combinación de datos de InDesign o Scribus, o para una hoja de cálculo. La última columna es `notas_al_pie`. |
| **Sólo el español** | Texto de lectura corrido (los bloques del papiro se unen sin cortar las frases), con notas de Pandoc `[^n]`: `pandoc liturgia-espanol.md -o libro.docx` (o `-o libro.pdf`) las pone al pie de página. |
| **Respaldo .zip** | Todos los `.md` editables. |

Las notas al pie se numeran seguidas en toda la exportación (si exportas los dos textos, la numeración continúa del primero al segundo).

Lo musical queda marcado en todas las exportaciones de tres maneras: las voces mágicas detectadas, tus marcas `{♪ …}` y la capa sonora. Así, en la edición gráfica puedes sustituir cada marca por su fragmento de partitura.

## 5. Publicarlo en tu VPS

Necesitas acceso por ssh y sudo en el VPS (Debian, con `git`), además de nginx y certbot. En el VPS **no hace falta Go**: el binario se compila en tu computadora (`go build` cruzado para la arquitectura del VPS, que el script detecta con `uname -m`) y se sube por `scp` a `.bin/` dentro de la carpeta del taller.

```bash
cp deploy.conf.example deploy.conf     # pon tu host, carpeta y dominio
./deploy.sh setup                      # la primera vez
./deploy.sh nginx                      # imprime el bloque de nginx y los pasos de certbot
```

`setup` hace lo siguiente:

1. Crea el repo en el VPS y lo configura para que se actualice al recibir un `git push` (`updateInstead`).
2. Sube el código y el binario.
3. Te pide una contraseña para el sitio.
4. Instala el servicio `systemd` (`ExecStart=…/.bin/taller-liturgia -dir …`).

Puedes volver a ejecutar `setup` sin miedo (por ejemplo, para cambiar la contraseña).

El sitio queda escuchando en `127.0.0.1:8017`, y nginx lo publica con HTTPS.

**El día a día**:

```bash
git add -A && git commit -m "lo que cambié"
./deploy.sh            # trae lo que editaste en línea, lo combina con lo tuyo y sube todo
./deploy.sh pull       # sólo traer a tu computadora lo editado en línea
./deploy.sh estado     # ver el servicio y los últimos commits en el VPS
./deploy.sh logs
```

Cómo viajan los cambios:

- Lo que editas en línea se escribe en los `.md` del VPS, y el servidor hace commit cada 5 minutos.
- `./deploy.sh` hace commit de lo pendiente en el VPS, lo trae a tu computadora con un merge y luego sube tu rama.
- Los cambios en el sitio (`app.js`, `estilo.css`, `datos/`) se ven al instante, sin reiniciar: el servidor los lee del disco.
- El binario se recompila en cada despliegue; como la compilación es reproducible, sólo se sube y se reinicia el servicio si cambiaste `main.go`.
- Si además tienes un remoto `origin` (GitHub o Codeberg), también hace push ahí.
- Si alguna vez un push falla porque editaste en línea en ese mismo instante, vuelve a ejecutarlo.

**Sin escribir contraseñas.** Todo el despliegue va por **una sola conexión ssh**, que `deploy.sh` reutiliza para `ssh`, `scp` y `git`: la contraseña se pide una vez, y la conexión queda abierta 15 minutos (`MANTENER_CONEXION` en `deploy.conf`) por si vuelves a desplegar; `./deploy.sh salir` la cierra antes. Para no escribirla nunca, haz esto una sola vez:

```bash
./deploy.sh llave      # crea una llave ssh (si no tienes) y la instala en el VPS: ssh ya no pide contraseña
./deploy.sh permisos   # regla de sudo que sólo permite iniciar, detener y reiniciar el servicio del taller
```

La contraseña no se guarda en ningún archivo: con `llave` entras con tu llave ssh (que puede tener su propia frase de paso, recordada por el agente ssh de tu sesión), y `permisos` instala `/etc/sudoers.d/taller-liturgia` (validado con `visudo`) para que el reinicio no pida sudo. Ninguna otra cosa con sudo cambia.

## 6. Regenerar los datos desde la edición

Sólo hace falta si cambias el `.docx` de la edición de trabajo (el griego, el análisis o las notas):

```bash
pip install python-docx
python3 tools/extraer.py tools/Liturgia-de-Mithra-traduccion.docx tools/sonido_kosmopoiia.txt .
```

Esto regenera `datos/`, `original/` y `lexico.md` (este último sólo si no existe), y añade el análisis de `tools/analisis_kosmopoiia_B.txt`. **Nunca sobrescribe** `traduccion/` ni `capa-sonora/` si ya existen.

**La historia de las palabras** (`datos/usos.json.gz`) se regenera aparte, por ejemplo si añades entradas a `lexico.md` o corriges lemas del análisis. Hace falta una copia del corpus GLAUx (unos 3,6 GB) y Python 3, sin otras dependencias:

```bash
git clone --depth 1 https://github.com/alekkeersmaekers/glaux.git ../glaux
python3 tools/usos.py ../glaux
```

Tarda un minuto y medio. Toma los lemas de las cabeceras de `lexico.md` (todas las palabras griegas antes de la glosa) y los de `datos/analisis.json`, y busca el lema exacto en GLAUx; si no lo encuentra, lo busca sin acentos. Si una palabra sale con 0 apariciones porque el corpus la escribe de otro modo, añádela al diccionario `ALIAS` al principio del script. Los párrafos «Historia de la palabra» de `lexico.md` no se generan: son texto normal y se editan como el resto de la entrada.

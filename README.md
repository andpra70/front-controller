# Front Controller

Front controller Docker-based con:

- un solo `nginx` pubblico sulle porte `80` e `443`
- certificato Let's Encrypt richiesto e rinnovato automaticamente da Certbot
- log effimeri nel container, ruotati giornalmente e conservati per 7 giorni

Espone un punto di ingresso unico verso i servizi interni:

- `galleria`
- `minicms`
- `watermarks`
- `catalogo-opere`
- `luoghi`
- `desktop`
- `calendario`
- `camera`
- `gpdr`
- `ginnastica`
- `trumpet`
- `tuner`
- `kodak2-web`
- `fileserver`
- `plotterfun-node-editor`
- `labirinth`
- `mongo`
- `vfs2-example`

Il servizio `fileserver` include anche widget e API VFS2; non esiste più un
container `vfs-service` separato.

## Requisiti

- Docker
- Docker Compose (`docker-compose`)

## Configurazione

Creare `.env` nella root del progetto:

```env
DOMAIN=zanotti.iliadboxos.it
LETSENCRYPT_EMAIL=nome@example.com
```

`DOMAIN` viene usato per HTTPS, OAuth e CORS. Certbot salva certificati e stato
in `./letsencrypt`; il front-controller rileva automaticamente emissioni e
rinnovi tramite un volume certificati dedicato e ricarica Nginx.
`LETSENCRYPT_EMAIL` riceve gli avvisi di Let's Encrypt.
Le variabili OAuth non sono piu gestite dal `.env` root: `oauth-server` usa il suo `.env` interno.

Variabili opzionali che puoi aggiungere al `.env` root:

```env
MONGO_ROOT_USERNAME=root
MONGO_ROOT_PASSWORD=rootpass
MONGO_DATABASE=app
MONGO_HOST_PORT=27017
MONGO_EXPRESS_HOST_PORT=8081
MONGO_EXPRESS_USERNAME=admin
MONGO_EXPRESS_PASSWORD=adminpass
```

## Avvio locale

Per avviare tutto da zero:

```bash
./start.sh
```

Lo script fa queste operazioni:

1. scarica le immagini configurate dal registry
2. ferma lo stack corrente se esiste
3. avvia lo stack, incluso Certbot, senza build locali

Endpoint locali:

- `http://<DOMAIN>` (redirect a HTTPS)
- `https://<DOMAIN>`

MongoDB:

- container: `mongo`
- volume dati: `./data/mongo`
- host port: `27017` di default
- client web: `mongo-express` su `http://localhost:8081`

## Configurare HTTPS con Let's Encrypt

Prima dell'avvio, il record DNS A/AAAA di `DOMAIN` deve puntare all'IP pubblico
del server. Se il server è dietro NAT, inoltrare TCP `80` e `443` alle stesse
porte del server Docker. La porta `80` è necessaria anche per la challenge HTTP
di Let's Encrypt.

Avviare lo stack con `./start.sh`. Nginx parte immediatamente con un certificato
temporaneo valido un giorno; Certbot esegue la challenge HTTP, installa il
certificato pubblico e Nginx lo carica automaticamente entro 60 secondi.

Non usare `localhost` per richiedere un certificato pubblico.

### Dove si trova il certificato

Certbot conserva lo stato persistente nella directory del progetto:

```text
./letsencrypt/
```

Per il dominio configurato, i riferimenti principali sull'host sono:

```text
./letsencrypt/live/<DOMAIN>/fullchain.pem
./letsencrypt/live/<DOMAIN>/privkey.pem
```

Con `DOMAIN=belle.iliadboxos.it` diventano:

```text
./letsencrypt/live/belle.iliadboxos.it/fullchain.pem
./letsencrypt/live/belle.iliadboxos.it/privkey.pem
```

Questi file sono link gestiti da Certbot verso le versioni numerate presenti
in `./letsencrypt/archive/<DOMAIN>/`. La configurazione del rinnovo si trova in
`./letsencrypt/renewal/<DOMAIN>.conf`. Le directory e la chiave privata sono
intenzionalmente accessibili solo a `root`: non modificarne proprietario o
permessi e non aggiungere `./letsencrypt` al repository Git.

Per mantenere Nginx non-root, Certbot pubblica inoltre una copia runtime nel
volume Docker `front-controller_nginx-certs`, montato nei container come:

```text
/etc/nginx-certs/fullchain.pem
/etc/nginx-certs/privkey.pem
```

Nginx copia questi file nella propria directory effimera
`/tmp/front-controller-tls` e ricarica la configurazione quando il certificato
cambia. La fonte da salvare nei backup è sempre `./letsencrypt`, non il volume
runtime.

Per controllare il certificato attualmente pubblicato:

```bash
openssl s_client -connect "${DOMAIN}:443" -servername "${DOMAIN}" </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates
```

Certbot controlla il rinnovo ogni 12 ore. Dopo un rinnovo, Nginx carica il nuovo
certificato entro 60 secondi.

## Log Nginx

I file `front-controller-access.log` ed `error.log` restano nel filesystem
effimero del container. Sono ruotati ogni giorno, compressi e conservati per
7 rotazioni. Vengono eliminati quando il container viene rimosso.

## Avvio in foreground

Per sviluppo o diagnostica:

```bash
./localrun.sh
```

## Stop

Per fermare solo questo progetto:

```bash
./stop.sh
```

Per fermare tutti i container della macchina:

```bash
./stopAll.sh
```

Attenzione: `stopAll.sh` è distruttivo rispetto agli altri stack Docker presenti sull'host.

## Build e publish immagine

Per costruire e pubblicare l'immagine del front controller:

```bash
./deploy.sh
```

Immagine pubblicata:

```text
docker.io/andpra70/front-controller:latest
```

## Avvio con immagini da registry

Per tirare le immagini remote e rialzare lo stack:

```bash
./run.sh
```

## Aggiornare un singolo servizio

Per aggiornare un servizio, scaricare l'immagine disponibile dal registry e
ricreare soltanto quel container. Lo stack non esegue build locali: l'immagine
del servizio deve essere gia disponibile nel registry:

```bash
./update-service.sh <service-name>
```

Esempi:

```bash
./update-service.sh calendario
./update-service.sh mongo-express
./update-service.sh tuner
./update-service.sh fileserver
```

## Aggiornare tutto lo stack

Per aggiornare tutti i servizi definiti nel compose con un solo comando:

```bash
./updateAll.sh
```

Lo script enumera tutti i servizi del compose e invoca `./update-service.sh` per ciascuno, mostrando alla fine un riepilogo di eventuali errori.

## Aggiornare un servizio sul server SSH

Per aggiornare il front controller già in esecuzione sul server:

```bash
./update-remote.sh front
```

Quando il compose locale è stato aggiornato per aggiungere un servizio (incluse
la sua route e le dipendenze del front controller), aggiornare prima il front
controller remoto e poi il solo servizio richiesto:

```bash
./update-remote.sh service coder
```

Lo script usa l'alias SSH `server` e individua la directory remota dalla label
del container `front-controller`. Per usare un host diverso o una directory
esplicita:

```bash
SSH_TARGET=utente@host ./update-remote.sh service coder
SSH_TARGET=server REMOTE_PROJECT_DIR=/percorso/front-controller ./update-remote.sh service coder
```

Il compose aggiornato deve essere già presente nella directory del progetto sul
server e l'immagine del servizio deve essere disponibile nel registry. Il
front controller viene ricreato prima del singolo servizio.

## Monitor TUI locale

Per monitorare lo stato dei servizi del compose da terminale e lanciare l'update del singolo servizio:

```bash
./run-compose-monitor.sh
```

Il riquadro del servizio selezionato mostra stato runtime, processi `top`, RAM, uso disco del container e live tail log.

Il monitor usa il comando Compose V2 (`docker compose`). L'update non avvia né
ricrea le dipendenze del servizio selezionato e usa `--pull never` nella fase di
avvio, evitando che un'immagine appena costruita venga sostituita da un vecchio
tag presente nel registry.

Comandi disponibili nella TUI:

- `Freccia su/giu` oppure `j/k` per cambiare selezione
- `Invio` oppure `u` per eseguire `./update-service.sh <service>`
- `l` per attivare o disattivare il live tail delle ultime 5 righe di log del servizio selezionato
- `r` per refresh manuale
- `q` per uscire

## MongoDB

MongoDB e disponibile come servizio locale nello stack Docker e salva i dati in:

```text
./data/mongo
./data/minio
./data/redis

## OAuth, VFS e storage

Il front-controller espone gli endpoint OIDC sotto `/auth`, il Profile Widget
su `/auth/profile-widget.js` (`/auth/widget.js` è l'alias legacy),
`/vfs/api/`, `/vfs/widget.js`, `/vfs/files/` e `/example/`. MongoDB conserva
utenti e sessioni OIDC; Redis conserva la cache VFS; MinIO
conserva gli oggetti nel bucket `public-assets`.

Nel client OAuth 2.0 della Google Cloud Console devono essere registrati
esattamente questi URI di reindirizzamento autorizzati:

```text
https://<DOMAIN>/auth/api/callback
https://localhost/auth/api/callback
```

Il servizio seleziona automaticamente quello coerente con l'host dal quale è
stato aperto `/example/`; host diversi non presenti nella whitelist usano il
callback pubblico configurato da `DOMAIN`.

Tutta la persistenza è raccolta sotto un'unica radice di backup:

```text
./data/mongo
./data/minio
./data/redis
```

Prima del primo avvio copiare i valori di `.env.example` in `.env` e configurare
le credenziali Google OAuth:

```bash
docker-compose pull
docker-compose up
```

### Backup e restore MinIO

Il backup usa l'API S3, preserva oggetti e metadata, esporta la policy anonima,
genera un manifest e un checksum SHA-256:

```bash
./minio-backup.sh
./minio-backup.sh nome-backup
```

Il restore senza argomento usa l'archivio più recente. La modalità predefinita
è `merge`; `--replace` elimina anche gli oggetti estranei al backup e richiede
conferma (`--yes` è destinato alle automazioni controllate):

```bash
./minio-restore.sh
./minio-restore.sh export-minio/nome-backup.tar.gz
./minio-restore.sh export-minio/nome-backup.tar.gz --replace
```

Test end-to-end non distruttivo del flusso:

```bash
./minio-smoke-test.sh
```

Per una copia filesystem dell'intera `./data`, arrestare prima MongoDB, Redis e
MinIO. A servizi attivi usare invece `mongo-backup.sh` e `minio-backup.sh`.
```

Credenziali di default:

```env
MONGO_ROOT_USERNAME=root
MONGO_ROOT_PASSWORD=rootpass
MONGO_DATABASE=app
MONGO_HOST_PORT=27017
MONGO_EXPRESS_HOST_PORT=8081
MONGO_EXPRESS_USERNAME=admin
MONGO_EXPRESS_PASSWORD=adminpass
```

Puoi cambiarle in `.env`.

Esempi di accesso:

```text
mongodb://root:rootpass@localhost:27017/admin
http://localhost:8081
```

### Backup

Per creare un backup dentro `./export-mongo/`:

```bash
./mongo-backup.sh
```

Il backup include tutti i database dell'istanza Mongo.

Per specificare un nome custom:

```bash
./mongo-backup.sh my-backup
```

### Restore

Per ripristinare l'ultimo backup disponibile:

```bash
./mongo-restore.sh
```

Il restore ripristina tutti i database contenuti nell'archive selezionato.

Per ripristinare un backup specifico:

```bash
./mongo-restore.sh export-mongo/my-backup.archive.gz
```

### Smoke test backup/restore

Per eseguire un test end-to-end:

```bash
./mongo-smoke-test.sh
```

Lo script:

1. inserisce un documento di test in un database temporaneo
2. esegue il backup completo
3. elimina il database di test
4. esegue il restore dell'archive generato
5. verifica che il documento sia stato ripristinato

## Esempio da server nuovo

Esempio Ubuntu/Debian da macchina pulita.

### 1. Installare Docker

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-v2 git
sudo systemctl enable --now docker
```

Se `docker-compose-v2` non è disponibile nel repository della distro:

```bash
sudo apt install -y docker-compose-plugin
```

### 2. Clonare il progetto

```bash
git clone <URL-DEL-REPOSITORY> front-controller
cd front-controller
```

### 3. Configurare il dominio

```bash
cat > .env <<'EOF'
DOMAIN=zanotti.iliadboxos.it
LETSENCRYPT_EMAIL=nome@example.com
EOF
```

### 4. Avviare lo stack

```bash
chmod +x *.sh
./start.sh
```

### 5. Verificare

```bash
docker-compose ps
curl -I http://zanotti.iliadboxos.it
curl -I https://zanotti.iliadboxos.it
```

### 6. Esporre dall'esterno

Se il server è dietro router/NAT, inoltrare:

- porta pubblica `80` verso `80` del server
- porta pubblica `443` verso `443` del server


## Routing applicazioni

Il front controller pubblica questi path:

- `/` homepage statica
- `/catalogo-opere/`
- `/galleria/`
- `/minicms/`
- `/watermarks/`
- `/calendario/`
- `/camera/`
- `/gpdr/`
- `/ginnastica/`
- `/trumpet/`
- `/tuner/`
- `/fileserver/`
- `/plotterfun-node-editor/`
- `/labirinth/`

API `fileserver` pubblicate anche su:

- `/fileserver/api/`

## File pubblici temporanei

La directory host `./nginx/html` e montata nel front controller in sola lettura,
quindi i file aggiunti dopo l'avvio sono disponibili immediatamente senza
riavviare Nginx. Per pubblicare un file, copiarlo nella sottodirectory dedicata:

```bash
mkdir -p nginx/html/public-files
cp documento.pdf nginx/html/public-files/
```

Il file sara disponibile su:

```text
https://<DOMAIN>/public-files/documento.pdf
```

L'elenco della directory e disabilitato. Usare nomi difficili da indovinare e
rimuovere i file appena non servono piu: chiunque conosca l'URL puo scaricarli.

## Speed test

La homepage include uno speed test browser-side che usa:

- `GET /__speedtest__/download`
- `POST /__speedtest__/upload`

## Troubleshooting

Per verificare Certbot e forzare un nuovo tentativo dopo aver corretto DNS o NAT:

```bash
docker-compose restart certbot
docker-compose logs -f certbot
```

Per verificare che il front-controller sia healthy:

```bash
docker-compose ps front-controller certbot
curl -I "https://${DOMAIN}/"
```

Se il browser mostra errori strani dopo una modifica di configurazione:

```bash
docker-compose down
./start.sh
```

## Console locale

Dalla directory `front-controller`, avvia lo stack con `docker compose up --build -d`.
Per aggiornare la console e il provider condiviso usa
`docker compose up --build -d oauth-server front-controller-console`. Il gateway
deve rendere raggiungibile l’issuer `https://<DOMAIN>/oauth-server`. Per costruire
il provider Compose usa `../app/oauth-server`, configurabile con
`OAUTH_SERVER_BUILD_CONTEXT`. La distribuzione con `run.sh` usa le immagini
pubblicate da `deploy.sh`. La console usa lo stesso issuer HTTPS per il login
e per lo scambio del codice. Configura `CONSOLE_OIDC_INTERNAL` solo se
l’indirizzo interno raggiunge la medesima istanza del provider.
In produzione apri `https://<DOMAIN>/console/`, raggiungibile anche dalla
scheda **Console di amministrazione** in `/idx.html`. Il gateway inoltra
anche il WebSocket del terminale. In locale puoi usare ancora
[http://127.0.0.1:8092/](http://127.0.0.1:8092/). `CONSOLE_HOST_PORT`
e `CONSOLE_BASE_PATH` configurano soltanto l’accesso loopback.

I documenti pubblicati come file HTML, inclusi quelli sotto `/public-files/`,
eseguono gli script in un’origine isolata. I siti statici possono servire i
propri asset, ma non hanno accesso allo storage dell’origine della console.

**Accesso.** Il login usa Google attraverso il server OpenID Connect condiviso.
La console richiede che il token OIDC firmato attesti un accesso tramite Google
e accetta soltanto l’indirizzo verificato `andpra70@gmail.com`. Risponde con
`401` agli altri account. Il provider registra i callback loopback della
console usando `CONSOLE_HOST_PORT` e `CONSOLE_BASE_PATH`, il callback HTTPS
`https://<DOMAIN>/console/api/auth/callback` e la porta di sviluppo 5173. L’accesso protegge terminale e API dei file; gli URL pubblicati
sotto `/public-files/` restano pubblici. La sessione dura 30 minuti e
l’uscita chiude i terminali aperti.

- **Terminale** apre Bash come utente non root in Ubuntu 24.04 LTS e parte da
  `/data`. Include Bun, Node.js 24 con npm, Python 3 con pip e venv, Git, strumenti
  di compilazione, curl, rsync e il client OpenSSH. Il filesystem di runtime
  è in sola lettura salvo `/data`, `/public-files` e `/tmp`.
- **File** consente di scegliere la radice nell’albero a sinistra. **data**
  corrisponde a `./data`; **public-files** corrisponde a
  `./nginx/html/public-files` e viene pubblicata da Nginx sotto
  `https://<DOMAIN>/public-files/`; **OPFS locale** è lo spazio privato del
  browser per l’origine della console. L’Explorer permette anche di copiare
  o spostare file e cartelle tra le radici. I contenuti OPFS restano nel
  browser fino a quando li copi esplicitamente su una radice del server.
- Le viste Dettagli, Elenco e Griglia offrono filtri, ordinamento e anteprime.
  Puoi trascinare più file sul pannello o su una cartella, fino a 100 MiB per
  file. Nelle radici del server puoi estrarre ZIP, TGZ e TAR.GZ nella cartella
  accanto all’archivio, fino a 10.000 elementi e 512 MiB estratti.
- **Editor** apre e crea file di testo UTF-8 fino a 1 MiB. Salva con il pulsante
  o con Ctrl+S e segnala le modifiche concorrenti sul disco. Un upload con un
  nome già presente viene rifiutato.
- Le operazioni usano l'utente non root del container. Configura
  `CONSOLE_UID` e `CONSOLE_GID` in base ai permessi della directory sull'host.

Per collegarti all’host Docker apri il Terminale e usa SSH con un account
abilitato sull’host. Il server SSH deve essere raggiungibile dal container.
Se il daemon Docker non risolve `host-gateway`, imposta
`CONSOLE_HOST_GATEWAY` con l’IP del gateway della rete della console e ricrea
il servizio `front-controller-console`.

```bash
ssh -o UserKnownHostsFile=/tmp/known_hosts utente@host.docker.internal
```

Per lo sviluppo locale servono Bun 1.3.8 o successivo e Node.js. L’estrazione
degli archivi nelle radici server richiede Python 3, incluso nell’immagine
Docker. Esegui `./localrun.sh` e apri [Vite](http://127.0.0.1:5173/). Bash e
l’API usano l’utente locale e partono da `./data`. Se la porta 8092 è già
occupata, imposta `CONSOLE_DEV_API_PORT` per il backend di sviluppo.

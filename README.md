# Laravel Screen Assist (`salvatorecervone/laravel-screen-assist`)

Pacchetto Composer **nativo per Laravel** per il **supporto live e screen-sharing WebRTC (PeerJS)** tra utenti e operatori helpdesk.

Questo componente è progettato per **lavorare direttamente con Laravel**: utilizza il sistema di autenticazione e sessione/CSRF di Laravel, i Middleware, i `Gate` di autorizzazione, il **Broadcasting di Laravel (`ShouldBroadcastNow` + `window.Echo` con Reverb, Pusher o Soketi)** e le direttive Blade.

Lato interfaccia è **zero-build**: i componenti `<screen-assist-button>` e `<screen-assist-admin>` sono Web Components nativi con Shadow DOM (stile conforme AGID, zero conflitti CSS con il tema del portale) serviti direttamente dal pacchetto insieme a `peerjs.min.js`.

---

## Requisiti nell'applicazione Laravel

- **PHP** `^8.1`
- **Laravel** `^10.0 | ^11.0 | ^12.0` (compatibile con **Blade**, **Livewire**, **Filament**, **Inertia Vue 3 / React**)
- **Autenticazione Laravel** attiva (di default tutte le rotte del pacchetto usano il middleware `['web', 'auth']`)
- **Laravel Broadcasting + Laravel Echo (`window.Echo`)** configurati nell'app Laravel (**Laravel Reverb**, **Pusher** o **Soketi**)
- **Docker** per eseguire il server di signaling WebRTC (`peerjs/peerjs-server`) incluso nel pacchetto

---

## 1. Installazione via Composer

### Da Packagist

```bash
composer require salvatorecervone/laravel-screen-assist
```

### Da repository GitHub (prima della pubblicazione su Packagist o repo privato)

Aggiungi il repository nel `composer.json` della tua applicazione Laravel:

```json
"repositories": [
    {
        "type": "vcs",
        "url": "https://github.com/salvatorecervone/laravel-screen-assist"
    }
]
```

Poi installa il pacchetto:

```bash
composer require salvatorecervone/laravel-screen-assist
```

### Da cartella locale (sviluppo)

```json
"repositories": [
    {
        "type": "path",
        "url": "../laravel-screen-assist"
    }
]
```

```bash
composer require salvatorecervone/laravel-screen-assist:@dev
```

Il Service Provider `SalvatoreCervone\ScreenAssist\ScreenAssistServiceProvider` viene registrato in automatico tramite **Laravel Package Discovery**.

---

## 2. Prerequisito Laravel Broadcasting (`window.Echo`)

La coda richieste in tempo reale (`NuovaRichiestaSupporto`, `RichiestaPresaInCarico`, `RichiestaAnnullata`) usa il sistema di **Broadcasting di Laravel**.

> **Attenzione:** in un progetto Laravel appena creato il broadcasting è impostato su `log` o `null`. Se non attivi un driver real-time (es. **Reverb** o **Pusher**), gli operatori non riceveranno le notifiche in coda.

Su **Laravel 11 / 12**, se non hai ancora attivato il broadcasting:

```bash
php artisan install:broadcasting
```

Assicurati che il tuo bundle JS Laravel (`resources/js/app.js` → `echo.js` / `bootstrap.js`, caricato tramite `@vite`) esponga **`window.Echo`** e che il server WebSocket di Laravel sia avviato (es. `php artisan reverb:start` + `npm run dev` o `npm run build`).

---

## 3. Variabili `.env` da dichiarare in Laravel

Di seguito trovi le variabili `.env` da dichiarare nel file `.env` della tua applicazione Laravel (sia quelle **standard di Laravel** usate dal componente, sia quelle **`SCREEN_ASSIST_*`** del pacchetto).

### A. Ambiente di Sviluppo Locale (`http://localhost:8000`)

In locale su HTTP (`php artisan serve`), i browser consentono `getDisplayMedia()` su `localhost`, ma bloccano connessioni WebSocket `wss://` verso certificati SSL self-signed. Per questo in locale si usa la porta HTTP **`9000`** (`SCREEN_ASSIST_PEERJS_SECURE=false`):

```env
# --- Variabili Laravel usate dal componente ---
APP_URL=http://localhost:8000

# Laravel 11 / 12 usa BROADCAST_CONNECTION (su Laravel 10 usa BROADCAST_DRIVER=reverb o pusher)
BROADCAST_CONNECTION=reverb

# (Configurazione standard generata da `php artisan install:broadcasting`)
REVERB_APP_ID=100001
REVERB_APP_KEY=localkey
REVERB_APP_SECRET=localsecret
REVERB_HOST="localhost"
REVERB_PORT=8080
REVERB_SCHEME=http

VITE_REVERB_APP_KEY="${REVERB_APP_KEY}"
VITE_REVERB_HOST="${REVERB_HOST}"
VITE_REVERB_PORT="${REVERB_PORT}"
VITE_REVERB_SCHEME="${REVERB_SCHEME}"

# --- Variabili Laravel Screen Assist (Sviluppo Locale HTTP) ---
SCREEN_ASSIST_ROUTE_PREFIX=supporto
SCREEN_ASSIST_REQUIRE_PIN=false
SCREEN_ASSIST_DIRECT_OPEN=false

SCREEN_ASSIST_PEERJS_HOST=localhost
SCREEN_ASSIST_PEERJS_PORT=9000
SCREEN_ASSIST_PEERJS_PATH=/myapp
SCREEN_ASSIST_PEERJS_SECURE=false
SCREEN_ASSIST_PEERJS_KEY=peerjs

SCREEN_ASSIST_BROADCAST_CHANNEL=assistenza-global
SCREEN_ASSIST_PRIVATE_CHANNEL=false
SCREEN_ASSIST_ADMIN_GATE=
```

### B. Ambiente di Produzione HTTPS (`https://portale.azienda.it`)

Su qualsiasi dominio diverso da `localhost`, i browser richiedono obbligatoriamente **HTTPS** per la condivisione schermo WebRTC e **`wss://`** (`SCREEN_ASSIST_PEERJS_SECURE=true`) per PeerJS:

```env
# --- Variabili Laravel usate dal componente ---
APP_URL=https://portale.azienda.it

# Laravel 11 / 12: BROADCAST_CONNECTION (su Laravel 10: BROADCAST_DRIVER)
BROADCAST_CONNECTION=reverb

# --- Variabili Laravel Screen Assist (Produzione HTTPS) ---
SCREEN_ASSIST_ROUTE_PREFIX=supporto
SCREEN_ASSIST_REQUIRE_PIN=false
SCREEN_ASSIST_DIRECT_OPEN=false

# Server PeerJS (porta 8443 con container Apache HTTPS incluso, oppure 443 dietro Nginx/Apache dell'app)
SCREEN_ASSIST_PEERJS_HOST=portale.azienda.it
SCREEN_ASSIST_PEERJS_PORT=8443
SCREEN_ASSIST_PEERJS_PATH=/myapp
SCREEN_ASSIST_PEERJS_SECURE=true
SCREEN_ASSIST_PEERJS_KEY=peerjs

# Cartella con fullchain.pem e privkey.pem per il container Docker Apache :8443 (es. Let's Encrypt)
SCREEN_ASSIST_SSL_CERTS_DIR=/etc/letsencrypt/live/portale.azienda.it

# Canale privato Echo + Gate Laravel per proteggere la coda operatori in produzione
SCREEN_ASSIST_BROADCAST_CHANNEL=assistenza-global
SCREEN_ASSIST_PRIVATE_CHANNEL=true
SCREEN_ASSIST_ADMIN_GATE=screen-assist-admin

# --- Opzionali: STUN / TURN (Coturn) per reti aziendali sotto NAT/Firewall restrittivi ---
SCREEN_ASSIST_STUN_URL=stun:stun.l.google.com:19302
# SCREEN_ASSIST_TURN_URL=turn:portale.azienda.it:3478
# SCREEN_ASSIST_TURN_USERNAME=streamuser
# SCREEN_ASSIST_TURN_CREDENTIAL=CambiaQuestaPasswordSicura
```

> Dopo aver modificato il `.env` in produzione, se usi la cache di configurazione di Laravel ricordati di eseguire `php artisan config:clear && php artisan config:cache`.

### Tabella completa di tutte le variabili `.env` (`config/screen-assist.php`)

| Variabile `.env` | Chiave Config | Default | Descrizione |
| --- | --- | --- | --- |
| `SCREEN_ASSIST_ROUTE_PREFIX` | `route_prefix` | `'supporto'` | Prefisso URL delle rotte (`/{prefix}/sessione`, `/{prefix}/apristream`, `/{prefix}/api/*`, `/{prefix}/assets/*`). |
| `SCREEN_ASSIST_REQUIRE_PIN` | `require_pin` | `false` | Se `true`, oscura `peer_id` a `null` nell'evento `NuovaRichiestaSupporto` (modalità AnyDesk con PIN a voce/chat). |
| `SCREEN_ASSIST_DIRECT_OPEN` | `direct_open_on_accept` | `false` | Se `true` (con `require_pin=false`), *Prendi in carico* apre subito `/supporto/apristream/{code}`. |
| `SCREEN_ASSIST_PEERJS_HOST` | `peerjs.host` | host da `APP_URL` / request | Hostname pubblico del server PeerJS raggiungibile dal browser di utenti e operatori. |
| `SCREEN_ASSIST_PEERJS_PORT` | `peerjs.port` | `9000` (HTTP) / `8443` (HTTPS) | Porta del server PeerJS (`9000` in locale HTTP, `8443` con Docker Apache HTTPS, `443` dietro reverse proxy). |
| `SCREEN_ASSIST_PEERJS_PATH` | `peerjs.path` | `'/myapp'` | Path del server PeerJS (usato sia da Laravel sia dal container Docker). |
| `SCREEN_ASSIST_PEERJS_SECURE` | `peerjs.secure` | `false` (HTTP) / `true` (HTTPS) | `true` per connessioni `wss://` (obbligatorio su pagine HTTPS), `false` per `ws://` in locale HTTP. |
| `SCREEN_ASSIST_PEERJS_KEY` | `peerjs.key` | `'peerjs'` | Chiave istanza `peerjs-server`. |
| `SCREEN_ASSIST_STUN_URL` | `peerjs.ice_servers` | `'stun:stun.l.google.com:19302'` | URL del server STUN per la negoziazione WebRTC. |
| `SCREEN_ASSIST_TURN_URL` | `peerjs.ice_servers` | `null` | URL opzionale del server TURN (es. `turn:portale.azienda.it:3478`). |
| `SCREEN_ASSIST_TURN_USERNAME` | `peerjs.ice_servers` | `null` | Username del server TURN. |
| `SCREEN_ASSIST_TURN_CREDENTIAL` | `peerjs.ice_servers` | `null` | Password/credenziale del server TURN. |
| `SCREEN_ASSIST_BROADCAST_CHANNEL` | `broadcast.channel` | `'assistenza-global'` | Nome del canale Laravel Echo per la coda richieste. |
| `SCREEN_ASSIST_PRIVATE_CHANNEL` | `broadcast.private_channel` | `false` | Se `true`, usa `PrivateChannel` e registra automaticamente la regola di autorizzazione canale in Laravel. |
| `SCREEN_ASSIST_ADMIN_GATE` | `admin_gate` | `null` | Nome del `Gate` Laravel richiesto per visualizzare `@screenAssistAdmin`, usare le API admin e accedere al canale privato. |
| `SCREEN_ASSIST_CORS_ALLOWED_ORIGINS` | `cors_allowed_origins` | `[]` | Lista opzionale di origini CORS separate da virgola per gli asset statici del pacchetto. |
| `SCREEN_ASSIST_SSL_CERTS_DIR` | *(Docker Compose)* | `./certs` | Percorso sul server contenente `fullchain.pem` e `privkey.pem` montato dal container Apache `:8443`. |
| `SCREEN_ASSIST_PEERJS_HTTP_PORT` | *(Docker Compose)* | `9000` | Porta locale `127.0.0.1` su cui Docker espone `peerjs-server` in HTTP. |
| `SCREEN_ASSIST_PEERJS_SSL_PORT` | *(Docker Compose)* | `8443` | Porta pubblica HTTPS su cui Docker espone il reverse proxy Apache per PeerJS. |

---

## 4. Avvio del Server PeerJS con Docker

Pubblica la configurazione Docker nella tua applicazione Laravel (fuori da `vendor/`, in `docker/screen-assist/`):

```bash
php artisan vendor:publish --tag=screen-assist-docker
```

Avvia lo stack passando il `.env` della tua applicazione Laravel:

```bash
docker compose --env-file .env -f docker/screen-assist/docker-compose.peerjs.yml up -d --build
```

Lo stack avvia automaticamente:
1. **`peerjs-server`** in ascolto localmente su **`127.0.0.1:9000`** (pronto sia per lo sviluppo locale HTTP sia per un eventuale reverse proxy Nginx/Apache su `:443`).
2. **`peerjs-apache`** in ascolto in HTTPS sulla porta **`8443`** (senza toccare il web server sulla porta `80`/`443` della tua app Laravel):
   - in **produzione**, monta i certificati reali (`fullchain.pem` e `privkey.pem`) dalla cartella indicata in `SCREEN_ASSIST_SSL_CERTS_DIR` (ricordati di aprire la porta TCP `8443` sul firewall: `sudo ufw allow 8443/tcp`);
   - se non trova certificati, genera un certificato self-signed di fallback.

<details>
<summary><strong>Alternativa (opzionale): esporre PeerJS sulla porta 443 del web server Nginx / Apache di Laravel</strong></summary>

Se per policy di rete non vuoi aprire la porta `8443`, puoi usare solo il container `peerjs` già in ascolto su `127.0.0.1:9000`, impostare nel `.env`:

```env
SCREEN_ASSIST_PEERJS_HOST=portale.azienda.it
SCREEN_ASSIST_PEERJS_PORT=443
SCREEN_ASSIST_PEERJS_PATH=/myapp
SCREEN_ASSIST_PEERJS_SECURE=true
```

e aggiungere il proxy WebSocket nel VirtualHost `:443` della tua app Laravel:

#### Nginx
```nginx
location /myapp {
    proxy_pass http://127.0.0.1:9000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
    proxy_buffering off;
}
```

#### Apache (`sudo a2enmod proxy proxy_http proxy_wstunnel rewrite`)
```apache
ProxyPreserveHost On
RewriteEngine On
RewriteCond %{HTTP:Upgrade} =websocket [NC]
RewriteRule ^/myapp(.*)$ ws://127.0.0.1:9000/myapp$1 [P,L]
ProxyPass /myapp http://127.0.0.1:9000/myapp timeout=3600
ProxyPassReverse /myapp http://127.0.0.1:9000/myapp
```
</details>

---

## 5. Utilizzo nelle Viste Laravel

### A. Blade / Livewire / Filament

1. Nel layout principale (es. `resources/views/layouts/app.blade.php`), assicurati che siano caricati gli asset dell'app con `window.Echo` (es. `@vite(['resources/css/app.css', 'resources/js/app.js'])`) e aggiungi prima di `</body>`:

```blade
@screenAssistScripts
```

2. Inserisci le direttive dove desideri mostrare i controlli:

```blade
{{-- Lato Utente: bottone "Richiedi supporto" (visibile agli utenti autenticati) --}}
@screenAssistButton

{{-- Lato Operatore: pannello collassabile "Richieste di supporto live" (rispetta automaticamente admin_gate) --}}
@screenAssistAdmin
```

Puoi anche personalizzare le etichette usando direttamente i tag HTML:

```blade
<screen-assist-button
    label="Richiedi assistenza tecnica"
    active-label="Sessione supporto aperta">
</screen-assist-button>

<screen-assist-admin header="Centralino Supporto Live"></screen-assist-admin>
```

### B. Inertia (Vue 3 / React)

1. Inserisci `@screenAssistScripts` nel template Blade principale (`resources/views/app.blade.php`), prima di `</body>`.
2. Usa `<screen-assist-button></screen-assist-button>` e `<screen-assist-admin></screen-assist-admin>` dentro i tuoi componenti Vue o React (il pannello `<screen-assist-admin>` verifica automaticamente `canAdmin` iniettato da Laravel e non si renderizza né apre connessioni se l'utente non è autorizzato dal `Gate`).
3. **Solo per Vue 3**, dichiara i tag `screen-assist-*` come Custom Elements in `vite.config.js`:

```js
vue({
    template: {
        compilerOptions: {
            isCustomElement: (tag) => tag.startsWith('screen-assist-'),
        },
    },
})
```

---

## 6. Autorizzazione Operatori (`Gate`) e Canale Privato Echo

In un'applicazione Laravel con utenti standard e operatori helpdesk, definisci un `Gate` (es. in `App\Providers\AppServiceProvider::boot()`):

```php
use App\Models\User;
use Illuminate\Support\Facades\Gate;

Gate::define('screen-assist-admin', function (User $user): bool {
    return $user->isAdmin() || $user->hasRole('helpdesk');
});
```

E dichiara nel `.env`:

```env
SCREEN_ASSIST_ADMIN_GATE=screen-assist-admin
SCREEN_ASSIST_PRIVATE_CHANNEL=true
```

Con queste due righe il pacchetto protegge **tutti i livelli** in automatico:
- nasconde `@screenAssistAdmin` / `<screen-assist-admin>` agli utenti non autorizzati;
- blocca con `403 Forbidden` l'accesso a `/supporto/apristream` e a `POST /supporto/api/prendi-in-carico` tramite il middleware `AuthorizeStreamAdmin`;
- registra automaticamente `Broadcast::channel(...)` verificando lo stesso `Gate` sul canale privato Echo (senza dover modificare `routes/channels.php`).

---

## 7. Modalità Operative (`require_pin` e `direct_open_on_accept`)

- **Modalità Standard (`SCREEN_ASSIST_REQUIRE_PIN=false`, `SCREEN_ASSIST_DIRECT_OPEN=false`):** l'utente clicca *Richiedi supporto*; l'operatore clicca *Prendi in carico* e poi *Abilita Stream*, aprendo la console `/supporto/apristream/{code}` già precompilata.
- **Apertura Rapida 1-Click (`SCREEN_ASSIST_REQUIRE_PIN=false`, `SCREEN_ASSIST_DIRECT_OPEN=true`):** il click su *Prendi in carico* apre direttamente la console video e invia il segnale di sblocco condivisione all'utente.
- **Modalità AnyDesk / PIN Segreto (`SCREEN_ASSIST_REQUIRE_PIN=true`):** `NuovaRichiestaSupporto` trasmette agli operatori solo `request_id` e `name` (`peer_id` viene impostato a `null` lato server). L'operatore deve inserire manualmente il codice numerico a 9 cifre comunicato dall'utente a voce o via chat.

---

## 8. Pubblicazione File per Personalizzazione (Opzionale)

```bash
# File di configurazione -> config/screen-assist.php
php artisan vendor:publish --tag=screen-assist-config

# Stack Docker PeerJS -> docker/screen-assist/
php artisan vendor:publish --tag=screen-assist-docker

# Viste Blade -> resources/views/vendor/screen-assist/
php artisan vendor:publish --tag=screen-assist-views

# Asset JS/CSS -> public/vendor/screen-assist/ (se pubblicati, hanno priorità automatica su quelli interni)
php artisan vendor:publish --tag=screen-assist-assets
```

---

## 9. Test del Pacchetto

```bash
composer install
vendor/bin/phpunit --testdox
```

---

## Licenza

Rilasciato sotto licenza **MIT**.

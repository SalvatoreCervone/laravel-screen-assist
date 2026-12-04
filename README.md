# Laravel Screen Assist (`salvatorecervone/laravel-screen-assist`)

Pacchetto Composer **100% Laravel** per **supporto live e screen-sharing WebRTC (PeerJS)** con integrazione nativa Laravel (Blade directives, Gate, middleware, Laravel Echo/Reverb).

Progettato per essere **100% zero-build**: niente Vue, niente Vite, niente `npm`, niente `node_modules`. Tutti i widget sono **Web Components nativi in puro JavaScript** con Shadow DOM e stile conforme AGID, serviti direttamente dal pacchetto insieme a `peerjs.min.js`.

> **Non usi Laravel?** Usa la versione 100% autonoma (Docker + Node.js + WebSocket, zero PHP/Laravel) nel repository **`screen-assist`**.

---

## Requisiti

Questo pacchetto è pensato esclusivamente per applicazioni **Laravel**:

- **PHP** `^8.1`
- **Laravel** `^10.0 | ^11.0 | ^12.0` (compatibile con Blade, Inertia Vue/React, Livewire, Filament)
- **Broadcasting Laravel** configurato nell'app ospite (Laravel Reverb, Pusher o Soketi con `window.Echo`)
- **PeerJS Server** (es. container Docker `peerjs/peerjs-server` incluso in [`docker/docker-compose.peerjs.yml`](docker/docker-compose.peerjs.yml))

---

## Caratteristiche principali

- **Resistente a `F5` e navigazione:** sia la sessione utente (`/supporto/sessione`) sia la console operatore (`/supporto/apristream/{code?}`) girano in finestre dedicate servite dal pacchetto. L'utente può ricaricare o cambiare pagina sul portale senza interrompere WebRTC.
- **Zero build, zero npm, zero framework frontend:** nessun `package.json`, nessun bundler, nessuna compilazione. I file in `resources/assets/` (`peerjs.min.js`, `widgets.js`, `sessione-utente.js/css`, `apri-stream.js/css`) sono puro JS/CSS serviti direttamente tramite `/supporto/assets/*` con `ETag` e caching.
- **Zero conflitti CSS:** `<screen-assist-button>` e `<screen-assist-admin>` usano Shadow DOM.
- **Pulizia automatica della coda:** `BroadcastChannel` mantiene sincronizzato il bottone utente (anche dopo `F5`) e `navigator.sendBeacon` annulla la richiesta se l'utente chiude la popup prima della presa in carico.
- **Modalità AnyDesk (`require_pin`):** una singola opzione per mascherare il codice in coda e richiedere il PIN a 9 cifre a voce/chat.
- **Supporto Cross-Origin opzionale:** se hai già questa app Laravel come centrale di supporto, puoi incorporare `<screen-assist-button>` anche in portali esterni tramite `cors_allowed_origins`.

---

## 1. Installazione via Composer

### Da Packagist (una volta pubblicato)

```bash
composer require salvatorecervone/laravel-screen-assist
```

### Da repository GitHub (prima di Packagist o repo privato)

Aggiungi il repository nel `composer.json` del tuo progetto Laravel:

```json
"repositories": [
    {
        "type": "vcs",
        "url": "https://github.com/salvatorecervone/laravel-screen-assist"
    }
]
```

Poi installa:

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

---

### Package Discovery & Pubblicazione opzionale

Il provider `SalvatoreCervone\ScreenAssist\ScreenAssistServiceProvider` viene registrato automaticamente da Laravel.

Se desideri personalizzare configurazione, viste o copiare gli asset in `public/vendor/screen-assist`:

```bash
# Configurazione (config/screen-assist.php)
php artisan vendor:publish --tag=screen-assist-config

# Viste Blade (opzionale)
php artisan vendor:publish --tag=screen-assist-views

# Asset statici in public/vendor/screen-assist (opzionale: di default serviti da /supporto/assets/*)
php artisan vendor:publish --tag=screen-assist-assets
```

---

## 2. Variabili `.env` e `config/screen-assist.php`

```env
# Prefisso URL per pagine, API e asset del pacchetto (default: supporto)
SCREEN_ASSIST_ROUTE_PREFIX=supporto

# Se true, il PIN a 9 cifre NON viene inviato agli admin (modalità AnyDesk)
SCREEN_ASSIST_REQUIRE_PIN=false

# Se true (con require_pin=false), "Prendi in carico" apre subito la console video
SCREEN_ASSIST_DIRECT_OPEN=false

# Server PeerJS autonomo (container Docker con Apache HTTPS su porta 8443)
SCREEN_ASSIST_PEERJS_HOST=tuo-dominio.it
SCREEN_ASSIST_PEERJS_PORT=8443
SCREEN_ASSIST_PEERJS_PATH=/myapp
SCREEN_ASSIST_PEERJS_SECURE=true
SCREEN_ASSIST_PEERJS_KEY=peerjs

# Canale Broadcasting Laravel Echo
SCREEN_ASSIST_BROADCAST_CHANNEL=assistenza-global
SCREEN_ASSIST_PRIVATE_CHANNEL=false

# Gate Laravel opzionale per autorizzare gli operatori (es. screen-assist-admin)
SCREEN_ASSIST_ADMIN_GATE=
```

### Riepilogo chiavi `config/screen-assist.php`

| Chiave | Default | Descrizione |
| --- | --- | --- |
| `route_prefix` | `'supporto'` | Prefisso URL delle rotte (`/{prefix}/sessione`, `/{prefix}/apristream`, `/{prefix}/api/*`, `/{prefix}/assets/*`). |
| `require_pin` | `false` | Se `true`, oscura `peer_id` a `null` nell'evento `NuovaRichiestaSupporto`. |
| `direct_open_on_accept` | `false` | Se `true` (e `require_pin` è `false`), il click su *Prendi in carico* apre subito `/supporto/apristream/{code}`. |
| `peerjs.host` | host corrente / `localhost` | Hostname del server PeerJS raggiungibile dal browser. |
| `peerjs.port` | `9000` | Porta PeerJS (usa `443` dietro Nginx HTTPS). |
| `peerjs.path` | `'/myapp'` | Path configurato su `peerjs-server`. |
| `peerjs.secure` | `false` | Imposta `true` in produzione HTTPS (`wss://`). |
| `peerjs.key` | `'peerjs'` | Chiave PeerJS server. |
| `peerjs.ice_servers` | STUN Google | Array `RTCIceServer` (STUN/TURN per reti aziendali). |
| `broadcast.channel` | `'assistenza-global'` | Nome del canale Echo per la coda richieste. |
| `broadcast.private_channel` | `false` | Usa `PrivateChannel` invece di `Channel` pubblico (l'autorizzazione canale viene registrata automaticamente dal pacchetto senza toccare `routes/channels.php`). |
| `middleware.user` | `['web', 'auth']` | Middleware per la pagina sessione utente. |
| `middleware.admin` | `['web', 'auth']` | Middleware per la console operatore. |
| `middleware.api_user` | `['web', 'auth']` | Middleware per gli endpoint API utente (`/api/richiedi`, `/api/annulla`). |
| `middleware.api_admin` | `['web', 'auth']` | Middleware per gli endpoint API operatore (`/api/prendi-in-carico`). |
| `admin_gate` | `null` | Nome di un `Gate` Laravel per restringere l'accesso operatore. |
| `cors_allowed_origins` | `[]` | Origini consentite (`['*']` o domini specifici) per incorporare il bottone da portali esterni verso questa istanza Laravel. |

---

## 3. Docker PeerJS con Apache HTTPS autonomo (porta `8443`)

Il pacchetto include [`docker/docker-compose.peerjs.yml`](docker/docker-compose.peerjs.yml) con **PeerJS + Apache HTTPS autonomo** sulla porta dedicata **`8443`** (configurabile via `PEERJS_HTTPS_PORT`), così **non devi toccare né Apache/Nginx né la configurazione server della tua app Laravel**.

### Passo 1 — Certificati SSL (opzionale in locale, richiesto in produzione)

- **Test rapido in locale:** puoi saltare questo passaggio! Se `docker/certs/` è vuota, all'avvio il container Apache **genera automaticamente un certificato SSL self-signed**.
- **In produzione:** copia i certificati SSL reali del tuo dominio in `docker/certs/fullchain.pem` e `docker/certs/privkey.pem`.

### Passo 2 — Avvia il Docker autonomo

```bash
docker compose -f docker/docker-compose.peerjs.yml up -d
```

> **Firewall server (produzione):** assicurati che la porta TCP **`8443`** sia aperta (es. `sudo ufw allow 8443/tcp` o nel Security Group cloud).

### Passo 3 — Configura il `.env` della tua app Laravel

```env
SCREEN_ASSIST_PEERJS_HOST=tuo-dominio.it
SCREEN_ASSIST_PEERJS_PORT=8443
SCREEN_ASSIST_PEERJS_PATH=/myapp
SCREEN_ASSIST_PEERJS_SECURE=true
```

### Alternativa: Reverse Proxy manuale sulla porta `443` (Nginx / Apache)

Se preferisci esporre PeerJS direttamente sulla porta `443` usando il web server già esistente della tua app (decommentando `ports: - "9000:9000"` nel compose e avviando solo `peerjs`):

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

#### Apache

Abilita i moduli richiesti (Debian/Ubuntu):

```bash
sudo a2enmod proxy proxy_http proxy_wstunnel rewrite
sudo systemctl reload apache2
```

Aggiungi nel `<VirtualHost *:443>` della tua app Laravel:

```apache
ProxyPreserveHost On

# Signaling WebRTC PeerJS (gestisce sia HTTP sia WebSocket su /myapp)
RewriteEngine On
RewriteCond %{HTTP:Upgrade} =websocket [NC]
RewriteRule ^/myapp(.*)$ ws://127.0.0.1:9000/myapp$1 [P,L]
ProxyPass /myapp http://127.0.0.1:9000/myapp timeout=3600
ProxyPassReverse /myapp http://127.0.0.1:9000/myapp
```

Con `.env` di produzione:

```env
SCREEN_ASSIST_PEERJS_HOST=tuo-dominio.it
SCREEN_ASSIST_PEERJS_PORT=443
SCREEN_ASSIST_PEERJS_PATH=/myapp
SCREEN_ASSIST_PEERJS_SECURE=true
```

Per firewall aziendali restrittivi è presente anche un esempio commentato di **Coturn (TURN)** nello stesso `docker-compose.peerjs.yml`.

---

## 4. Uso in Laravel

### A. Blade / Livewire / Filament

1. Aggiungi nel layout principale (`resources/views/layouts/app.blade.php`), prima di `</body>`:

```blade
@screenAssistScripts
```

2. Inserisci i widget dove preferisci:

```blade
{{-- Lato Utente: bottone "Richiedi supporto" --}}
@screenAssistButton

{{-- Lato Operatore: pannello collassabile "Richieste di supporto live" --}}
@screenAssistAdmin
```

### B. Inertia (Vue 3 / React)

1. Inserisci `@screenAssistScripts` nel template Blade root (`resources/views/app.blade.php`).
2. Usa `<screen-assist-button></screen-assist-button>` e `<screen-assist-admin></screen-assist-admin>` dentro qualsiasi componente Vue o React.
3. **Solo per Vue 3**, registra i tag `screen-assist-*` come Custom Elements in `vite.config.js`:

```js
vue({
    template: {
        compilerOptions: {
            isCustomElement: (tag) => tag.startsWith('screen-assist-'),
        },
    },
})
```

### C. Autorizzazione Operatori (`admin_gate`)

```php
use Illuminate\Support\Facades\Gate;

Gate::define('screen-assist-admin', function ($user) {
    return $user->isAdmin() || $user->hasRole('helpdesk');
});
```

```env
SCREEN_ASSIST_ADMIN_GATE=screen-assist-admin
```

---

## 5. Modalità `require_pin` (Stile AnyDesk)

- **`SCREEN_ASSIST_REQUIRE_PIN=false` (Default):** `NuovaRichiestaSupporto` include `peer_id`. L'operatore apre `/supporto/apristream/{code}` già precompilato (con input comunque modificabile).
- **`SCREEN_ASSIST_REQUIRE_PIN=true` (AnyDesk):** `NuovaRichiestaSupporto` maschera `peer_id` a `null`. L'operatore vede nome/email dell'utente in coda e inserisce il PIN a 9 cifre comunicato dall'utente.

---

## 6. Centrale Supporto Unica (Cross-Origin da portali esterni)

Se hai già questa applicazione Laravel come centrale di supporto e vuoi esporre il bottone utente su un altro portale (WordPress, PHP legacy, sito statico), imposta `cors_allowed_origins` in `config/screen-assist.php` e incolla sul sito esterno:

```html
<script>
  window.ScreenAssistConfig = {
    baseUrl: "https://supporto.azienda.it/supporto",
    userName: "Mario Rossi (Portale Esterno)"
  };
</script>
<script src="https://supporto.azienda.it/supporto/assets/widgets.js" defer></script>

<screen-assist-button></screen-assist-button>
```

> Se invece vuoi un server di supporto **100% senza Laravel**, usa il repository autonomo **`screen-assist`**.

---

## 7. Sviluppo, Test e Pubblicazione su Packagist

Il pacchetto è **100% zero-build**: qualsiasi modifica ai file in `resources/assets/` (`widgets.js`, `sessione-utente.js/css`, `apri-stream.js/css`) è immediatamente attiva senza alcun passaggio di compilazione o `npm`.

### Eseguire i test

```bash
composer install
vendor/bin/phpunit --testdox
```

### Pubblicazione su Packagist

1. Crea il repository `https://github.com/salvatorecervone/laravel-screen-assist` e fai push.
2. Crea un tag semantico:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
3. Invia l'URL del repository su [packagist.org/packages/submit](https://packagist.org/packages/submit).

---

## Licenza

Rilasciato sotto licenza **MIT**.

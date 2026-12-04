# Architettura di `salvatorecervone/laravel-screen-assist`

## 1. Obiettivo e Filosofia del Componente

`salvatorecervone/laravel-screen-assist` è un pacchetto Composer progettato **esclusivamente per applicazioni Laravel** (`^10.0 | ^11.0 | ^12.0`), ispirato all'approccio di pacchetti come *Laravel Horizon* e *Telescope*:

```bash
composer require salvatorecervone/laravel-screen-assist
```

### Principi architetturali
1. **Integrazione 100% nativa con Laravel**:
   - sfrutta sessioni, protezione CSRF e autenticazione (`['web', 'auth']`) dell'applicazione ospite;
   - usa i `Gate` di Laravel (`SCREEN_ASSIST_ADMIN_GATE`) per autorizzare gli operatori sia sulle rotte HTTP/API, sia sul rendering dei widget, sia sui canali privati di broadcasting;
   - usa il sistema di **Broadcasting di Laravel** (`ShouldBroadcastNow` + `window.Echo` con Reverb, Pusher o Soketi) per sincronizzare in tempo reale la coda richieste tra tutti gli operatori.
2. **Resistenza totale a refresh (`F5`) e navigazione**:
   - sia la sessione utente (`/{prefix}/sessione`) sia la console video operatore (`/{prefix}/apristream/{code?}`) girano in finestre dedicate servite da rotte Laravel del pacchetto. L'utente può navigare o ricaricare le pagine del portale principale senza mai interrompere il flusso WebRTC/PeerJS.
3. **Zero build aggiuntive e compatibilità universale nello stack Laravel**:
   - nessun pacchetto `npm` aggiuntivo richiesto per i widget;
   - compatibile con **Blade**, **Livewire**, **Filament** e **Inertia (Vue 3 / React)** grazie ai Web Components standard (`<screen-assist-button>` e `<screen-assist-admin>`) isolati tramite **Shadow DOM** (zero conflitti CSS).

---

## 2. Struttura Reale del Pacchetto

```text
laravel-screen-assist/
├── composer.json
├── phpunit.xml
├── README.md
├── ARCHITETTURA_SUPPORTO_LIVE.md
├── config/
│   └── screen-assist.php                  # Configurazione completa guidata da variabili .env
├── docker/
│   ├── docker-compose.peerjs.yml          # Stack PeerJS (:9000 locale + Apache HTTPS :8443)
│   └── apache/
│       ├── Dockerfile
│       ├── entrypoint.sh                  # Gestione certificati SSL reali o fallback self-signed
│       └── peerjs.conf                    # Reverse proxy HTTPS + WebSocket verso peerjs:9000
├── resources/
│   ├── assets/                            # Bundle JS/CSS zero-build serviti con ETag e caching
│   │   ├── peerjs.min.js
│   │   ├── widgets.js                     # Web Components <screen-assist-button> e <screen-assist-admin>
│   │   ├── sessione-utente.js             # Applicazione finestra popup utente
│   │   ├── sessione-utente.css
│   │   ├── apri-stream.js                 # Console video operatore (zoom, fit, 1:1, fullscreen)
│   │   └── apri-stream.css
│   └── views/
│       ├── components/
│       │   └── scripts.blade.php          # Inietta window.ScreenAssistConfig + script defer
│       ├── sessione-utente.blade.php
│       └── apri-stream.blade.php
├── routes/
│   └── screen-assist.php                  # Rotte pagine, asset statici e API di segnalazione
├── src/
│   ├── ScreenAssistServiceProvider.php    # Config, rotte, viste, direttive Blade, canale privato, publish
│   ├── Events/
│   │   ├── NuovaRichiestaSupporto.php
│   │   ├── RichiestaPresaInCarico.php
│   │   └── RichiestaAnnullata.php
│   ├── Http/
│   │   ├── Controllers/
│   │   │   ├── StreamPageController.php
│   │   │   ├── StreamSignalController.php
│   │   │   └── StreamAssetController.php
│   │   └── Middleware/
│   │       └── AuthorizeStreamAdmin.php
│   └── Support/
│       └── StreamConfigBuilder.php        # Costruisce la configurazione runtime da Laravel/.env/Gate
└── tests/
    ├── TestCase.php
    └── Feature/
        └── ScreenAssistPackageTest.php
```

---

## 3. Flusso Completo (Utente ↔ Backend Laravel ↔ Operatore)

```mermaid
sequenceDiagram
    participant UMain as Portale Laravel (Utente)
    participant UPop as Popup /{prefix}/sessione
    participant BE as Laravel + Broadcasting (Reverb/Pusher)
    participant AMain as Pannello <screen-assist-admin>
    participant APop as Console /{prefix}/apristream

    UMain->>UPop: Click <screen-assist-button> -> window.open('/supporto/sessione', 'screen_assist_session')
    Note over UMain,UPop: BroadcastChannel('screen-assist-sync') sincronizza lo stato del bottone
    Note over UPop: Genera request_id + codice a 9 cifre e apre PeerJS di controllo
    UPop->>BE: POST /supporto/api/richiedi (CSRF + auth Laravel)
    BE-->>AMain: Broadcast NuovaRichiestaSupporto su window.Echo (con o senza peer_id in base a require_pin)
    AMain->>BE: Click "Prendi in carico" -> POST /supporto/api/prendi-in-carico
    BE-->>AMain: Broadcast RichiestaPresaInCarico (rimuove la richiesta dagli altri operatori)
    AMain->>UPop: Connessione dati PeerJS -> invia comando "abilita-stream"
    AMain->>APop: Apre /supporto/apristream/{code?}
    Note over UPop: Sblocca "Avvia Condivisione Schermo" -> getDisplayMedia()
    UPop->>APop: Flusso video WebRTC diretto su {code}-stream
    Note over UMain: L'utente può navigare o fare F5 sul portale Laravel senza interrompere lo stream
```

---

## 4. Integrazione con `.env` e Sicurezza Laravel

1. **Risoluzione configurazione (`StreamConfigBuilder`)**:
   - legge le variabili `SCREEN_ASSIST_*` da `config/screen-assist.php`;
   - se `SCREEN_ASSIST_PEERJS_HOST`, `SCREEN_ASSIST_PEERJS_PORT` o `SCREEN_ASSIST_PEERJS_SECURE` non sono esplicitati nel `.env`, deduce automaticamente schema (`http` → `:9000` `ws://`, `https` → `:8443` `wss://`) e dominio da `APP_URL` e dalla `Request` corrente;
   - costruisce dinamicamente `iceServers` includendo STUN (`SCREEN_ASSIST_STUN_URL`) ed eventuale server TURN (`SCREEN_ASSIST_TURN_URL`, `SCREEN_ASSIST_TURN_USERNAME`, `SCREEN_ASSIST_TURN_CREDENTIAL`).
2. **Autorizzazione multilivello (`SCREEN_ASSIST_ADMIN_GATE`)**:
   - **Blade (`@screenAssistAdmin`)** e **Frontend (`canAdmin` in `widgets.js`)**: impediscono il rendering del pannello e qualsiasi connessione Echo/PeerJS agli utenti privi del permesso `Gate`;
   - **HTTP & API (`AuthorizeStreamAdmin`)**: protegge `/supporto/apristream` e `POST /supporto/api/prendi-in-carico` restituendo `403`;
   - **Broadcasting (`Broadcast::channel`)**: quando `SCREEN_ASSIST_PRIVATE_CHANNEL=true`, autorizza la sottoscrizione al `PrivateChannel` usando lo stesso `Gate`.
3. **Pulizia coda automatica (`navigator.sendBeacon`)**:
   - se l'utente chiude la popup mentre è in attesa di un operatore, `sendBeacon` invia `POST /supporto/api/annulla` con token CSRF `_token`, emettendo `RichiestaAnnullata` e rimuovendo subito la voce dalla coda di tutti gli operatori.

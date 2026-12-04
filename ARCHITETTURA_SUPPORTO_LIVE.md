# Architettura Pacchetto Composer Autonomo (`screen-assist`)

## 1. Obiettivo e Filosofia del Pacchetto

Trasformare il sistema di supporto live e screen-sharing in un **unico pacchetto Composer autonomo** (stile *Laravel Horizon / Telescope / Pulse*), installabile in qualsiasi progetto Laravel con:

```bash
composer require salvatorecervone/screen-assist
```

### Vantaggi chiave della scelta "Composer Autonomo + Finestra Separata"
1. **Resistenza totale a refresh (`F5`) e navigazione**: sia l'utente (`/{prefix}/sessione`) sia l'operatore (`/{prefix}/apristream/{code?}`) lavorano in finestre dedicate servite direttamente dal pacchetto. L'utente può navigare, cambiare pagina o ricaricare il portale principale senza mai far cadere WebRTC o PeerJS.
2. **Zero dipendenze npm nell'app ospite**: `peerjs`, Vue 3 e il CSS (conforme AGID) sono pre-compilati dentro `dist/` del pacchetto. Chi installa il pacchetto via Composer non deve configurare Vite, né installare PrimeVue, né copiare `peerjs-1.5.js`, né modificare `HandleInertiaRequests.php`.
3. **Compatibile con qualsiasi stack Laravel**: funziona identicamente su progetti **Inertia (Vue/React)**, **Blade**, **Livewire** o **Filament**.
4. **Zero conflitti CSS**: i due widget da inserire nel portale ospite (bottone *Richiedi supporto* e tendina *Richieste di supporto live*) vengono esposti come **Web Components (`<screen-assist-button>` e `<screen-assist-admin>`)** tramite `defineCustomElement` di Vue 3, con stili isolati nel Shadow DOM (niente più guerre di `!important` o `.reset-btn` contro il CSS del portale).

---

## 2. Struttura delle Cartelle del Pacchetto

```text
screen-assist/
├── composer.json
├── package.json                     # Usato SOLO per compilare gli asset del pacchetto durante lo sviluppo
├── vite.config.js                   # Compila resources/js -> dist/ (committato nel repo)
├── config/
│   └── screen-assist.php           # Tutte le opzioni (PeerJS, PIN, rotte, middleware, canale)
├── dist/                            # Asset JS/CSS già compilati e pronti all'uso via Composer
│   ├── widgets.js                   # Web Components: <screen-assist-button> e <screen-assist-admin>
│   ├── sessione-utente.js           # App standalone per la popup utente
│   ├── apri-stream.js               # App standalone per il viewer operatore
│   └── stream.css
├── docker/
│   └── docker-compose.peerjs.yml    # Esempio pronto per il container peerjs/peerjs-server
├── resources/
│   ├── views/
│   │   ├── sessione-utente.blade.php
│   │   └── apri-stream.blade.php
│   └── js/
│       ├── widgets/
│       │   ├── SupportoLiveButton.ce.vue
│       │   └── SupportoLiveAdmin.ce.vue
│       ├── pages/
│       │   ├── SessioneUtente.vue   # Unifica gli attuali Utente.vue + LiveStream.vue
│       │   └── ApriStream.vue       # Console video operatore con controlli zoom/fullscreen
│       └── shared/
│           └── broadcastSync.js     # BroadcastChannel tra portale e popup
├── routes/
│   └── stream.php                   # Rotte web (pagine + asset) e API di segnalazione
└── src/
    ├── ScreenAssistServiceProvider.php
    ├── Http/
    │   ├── Controllers/
    │   │   ├── StreamPageController.php
    │   │   ├── StreamSignalController.php
    │   │   └── StreamAssetController.php
    │   └── Middleware/
    │       └── AuthorizeStreamAdmin.php
    └── Events/
        ├── NuovaRichiestaSupporto.php
        ├── RichiestaPresaInCarico.php
        └── RichiestaAnnullata.php
```

---

## 3. Flusso Completo (Utente ↔ Backend ↔ Operatore)

```mermaid
sequenceDiagram
    participant UMain as Portale Ospite (Utente)
    participant UPop as Popup /{prefix}/sessione
    participant BE as Pacchetto Laravel + Echo
    participant AMain as Tendina <screen-assist-admin>
    participant APop as Tab /{prefix}/apristream

    UMain->>UPop: Click <screen-assist-button> -> window.open('/supporto/sessione', 'screen_assist_user')
    Note over UMain,UPop: BroadcastChannel sincronizza stato bottone ("Supporto attivo")
    Note over UPop: Genera ID/PIN 9 cifre e apre connessione PeerJS
    UPop->>BE: POST /supporto/api/richiedi (request_id, peer_id, name)
    BE-->>AMain: Broadcast NuovaRichiestaSupporto (con o senza peer_id in base a require_pin)
    AMain->>BE: Click "Prendi in carico" -> POST /supporto/api/prendi-in-carico
    BE-->>AMain: Broadcast RichiestaPresaInCarico (rimuove dagli altri operatori)
    AMain->>APop: Apre /supporto/apristream/{code?}
    APop->>UPop: Connessione PeerJS dati -> invia "abilita-stream"
    Note over UPop: Sblocca pulsante "Avvia Condivisione Schermo"
    UPop->>APop: getDisplayMedia() -> Flusso WebRTC attivo
    Note over UMain: L'utente può fare F5 o cambiare pagina liberamente!
```

---

## 4. Gestione del Codice / PIN (`config/screen-assist.php`)

Con una singola opzione di configurazione supportiamo entrambi gli scenari operativi:

### Modalità Default (`'require_pin' => false` — Automatica con fallback manuale)
- L'evento `NuovaRichiestaSupporto` include il `peer_id`.
- Quando l'admin prende in carico e apre lo stream, la pagina `/supporto/apristream/{code}` ha già il codice precompilato (e può agganciarsi subito), mantenendo comunque il campo input modificabile per collegamenti manuali.

### Modalità AnyDesk / Alta Verifica (`'require_pin' => true` — PIN segreto)
- La popup utente genera un `request_id` (UUID per la coda) e un `pin` a 9 cifre (usato come ID PeerJS dello stream).
- L'evento `NuovaRichiestaSupporto` trasmette agli admin **solo** `request_id` e `name` (l'operatore vede chi chiede aiuto, ma **non** vede le 9 cifre).
- L'operatore apre `/supporto/apristream` e deve inserire il codice a 9 cifre comunicato dall'utente (a voce o via chat) per stabilire la connessione WebRTC.

---

## 5. Configurazione del Pacchetto (`config/screen-assist.php`)

```php
<?php

return [
    // Prefisso URL per tutte le rotte del pacchetto
    'route_prefix' => env('SCREEN_ASSIST_ROUTE_PREFIX', 'supporto'),

    // Se true, il codice a 9 cifre NON viene inviato nella coda admin (stile AnyDesk)
    'require_pin' => env('SCREEN_ASSIST_REQUIRE_PIN', false),

    // Se true (e require_pin = false), "Prendi in carico" apre subito la console video
    'direct_open_on_accept' => env('SCREEN_ASSIST_DIRECT_OPEN', false),

    // Configurazione Server PeerJS (Docker peerjs/peerjs-server)
    'peerjs' => [
        'host' => env('SCREEN_ASSIST_PEERJS_HOST', request()?->getHost() ?? 'localhost'),
        'port' => (int) env('SCREEN_ASSIST_PEERJS_PORT', 9000),
        'path' => env('SCREEN_ASSIST_PEERJS_PATH', '/myapp'),
        'secure' => (bool) env('SCREEN_ASSIST_PEERJS_SECURE', false),
        'key' => env('SCREEN_ASSIST_PEERJS_KEY', 'peerjs'),
        'ice_servers' => [
            ['urls' => 'stun:stun.l.google.com:19302'],
            // Possibilità di aggiungere server TURN aziendali da .env/config
        ],
    ],

    // Configurazione Broadcasting (riusa Laravel Echo / Reverb / Pusher)
    'broadcast' => [
        'channel' => env('SCREEN_ASSIST_BROADCAST_CHANNEL', 'assistenza-global'),
        'private_channel' => (bool) env('SCREEN_ASSIST_PRIVATE_CHANNEL', false),
    ],

    // Middleware per le rotte utente e operatore
    'middleware' => [
        'user' => ['web'],
        'admin' => ['web', 'auth'],
    ],

    // Gate opzionale per autorizzare gli operatori (es. Gate::define('screen-assist-admin', ...))
    'admin_gate' => env('SCREEN_ASSIST_ADMIN_GATE', null),
];
```

---

## 6. Come si userà nell'Applicazione Ospite

Una volta installato con `composer require`, chi usa il pacchetto dovrà fare solo **2 cose**:

### 1. Caricare lo script dei widget nel layout principale (`app.blade.php`)
Tramite una direttiva Blade registrata dal `ScreenAssistServiceProvider`:
```blade
@screenAssistScripts
```
*(Inietta automaticamente `window.ScreenAssistConfig` con utente loggato, URL rotte, opzioni PeerJS e carica `/supporto/assets/widgets.js` direttamente dal pacchetto senza neanche obbligare a fare `vendor:publish`).*

### 2. Inserire i tag dove preferisce (in Blade, Vue/Inertia, Livewire o React)
- **Lato Utente** (bottone conforme AGID che apre/riporta in primo piano la popup):
  ```html
  <screen-assist-button></screen-assist-button>
  ```
- **Lato Admin** (pannello collassabile `+ Richieste di supporto live`):
  ```html
  <screen-assist-admin></screen-assist-admin>
  ```
*(Nota per Vue/Inertia: basta dire a Vite `isCustomElement: (tag) => tag.startsWith('screen-assist-')`, oppure usare un piccolo wrapper `.vue` pubblicabile opzionalmente).*

---

## 7. Robustezza Tecnica Integrata nel Pacchetto

1. **Finestra Singola Garantita (`windowName` fisso + `BroadcastChannel`)**:
   - `window.open('/supporto/sessione', 'screen_assist_session', 'width=480,height=620')` viene invocato in modo sincrono sul click (nessun blocco popup).
   - Se la finestra è già aperta, il browser la rimette a fuoco senza crearne una seconda.
   - `BroadcastChannel('screen-assist')` aggiorna lo stato di `<screen-assist-button>` anche se l'utente fa `F5` sulla pagina principale.
2. **Ciclo di vita unico in `SessioneUtente.vue`**:
   - Niente più smontaggio tra `Utente.vue` e `LiveStream.vue` e niente dipendenza fragile da `localStorage`.
   - Protezione `beforeunload` sulla popup quando la sessione è attiva per evitare chiusure accidentali.
3. **Pulizia Coda Automatica (`navigator.sendBeacon`)**:
   - Se l'utente chiude la popup mentre è in attesa, parte `sendBeacon('/supporto/api/annulla')` che emette `RichiestaAnnullata` e rimuove istantaneamente la richiesta dalla coda di tutti gli admin.
4. **Riuso automatico di `window.Echo`**:
   - `<screen-assist-admin>` usa automaticamente `window.Echo` dell'app ospite per ascoltare `NuovaRichiestaSupporto`, `RichiestaPresaInCarico` e `RichiestaAnnullata`.

---

## 8. Utilizzo anche su Applicazioni NON Laravel

**Sì!** Proprio grazie alla scelta dei **Web Components (`widgets.js`)** + **finestra popup separata**, il frontend non ha più alcun legame con Blade, Inertia o Vue dell'app ospite.

Di fatto ciò che dipende da Laravel nel pacchetto è **solo la coda delle richieste** (le 3 rotte `richiedi`, `prendi-in-carico`, `annulla` + il broadcast Echo agli operatori), mentre tutto lo streaming WebRTC passa già dal container Docker `peerjs-server`.

Questo apre **due scenari immediati** per usare lo stesso identico codice anche fuori da Laravel:

### Scenario A: "Centrale Supporto Unica" (Multi-sito / Cross-Domain)
Se hai più applicativi (es. WordPress, PHP legacy, Symfony, Node, siti statici) e un'unica console operatori:
1. Installi il pacchetto su un'istanza Laravel centrale (es. `https://supporto.azienda.it`).
2. Su **qualsiasi sito non-Laravel** incolli solo due righe HTML:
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
3. Quando l'utente clicca, si apre la popup `https://supporto.azienda.it/supporto/sessione` e gli operatori ricevono la richiesta nella stessa identica tendina admin (sapendo anche da quale sito proviene).

### Scenario B: Installazione 100% senza Laravel (Docker All-in-One)
Se vuoi distribuirlo a chi non usa affatto PHP/Laravel:
- I file compilati in `dist/` (`widgets.js`, `sessione-utente.js`, `apri-stream.js`) restano **identici al 100%**, perché parlano con 3 semplici endpoint JSON (`POST /api/richiedi`, `POST /api/prendi-in-carico`, `POST /api/annulla`) e un canale WebSocket standard.
- Basta affiancare nel `docker-compose` di `peerjs-server` un micro-servizio Node.js (~60 righe con Express + `ws`/Pusher-protocol) che espone quelle 3 rotte e le 2 pagine HTML statiche.

> **Regola d'oro in fase di scrittura del codice**: mantenendo `window.ScreenAssistConfig` come unico punto di ingresso per URL e configurazioni (senza hardcodare nulla di specifico a Laravel nel JS), lo stesso bundle `dist/` funzionerà sia dentro il pacchetto Composer sia su qualsiasi altra piattaforma.

---

## 9. Piano di Implementazione

1. **Inizializzazione struttura Composer + Vite** (`composer.json` PSR-4, `package.json` con `vue` e `peerjs`, `vite.config.js` multi-entry per `dist/`).
2. **Backend Laravel (`src/`, `config/`, `routes/`, `resources/views/`)**:
   - `ScreenAssistServiceProvider` (registrazione config, rotte, views, direttiva `@screenAssistScripts`, publishing opzionale).
   - Controller pagine (`sessione-utente`, `apri-stream`), controller API (`richiedi`, `prendi-in-carico`, `annulla`) e controller asset (`dist/`).
   - Eventi `ShouldBroadcastNow`: `NuovaRichiestaSupporto`, `RichiestaPresaInCarico`, `RichiestaAnnullata`.
3. **Frontend Standalone & Web Components (`resources/js/`)**:
   - Porting e pulizia dei 6 file Vue attuali rimuovendo le dipendenze esterne (`PrimeVue`, `@inertiajs/vue3`, `peerjs-1.5.js` locale) mantenendo intatto il design AGID e tutti i controlli video (zoom, adatta, dimensioni originali, fullscreen).
4. **Build di produzione (`npm run build` → `dist/`) + `README.md` e Docker PeerJS**:
   - Compilazione asset dentro `dist/` e documentazione d'installazione pronta per l'uso.

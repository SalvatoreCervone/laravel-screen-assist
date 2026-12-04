<?php

declare(strict_types=1);

return [
    // Prefisso URL per tutte le rotte del pacchetto
    'route_prefix' => env('SCREEN_ASSIST_ROUTE_PREFIX', 'supporto'),

    // Se true, il codice a 9 cifre NON viene inviato nella coda admin (stile AnyDesk)
    'require_pin' => (bool) env('SCREEN_ASSIST_REQUIRE_PIN', false),

    // Se true (e require_pin = false), "Prendi in carico" apre subito la console video
    'direct_open_on_accept' => (bool) env('SCREEN_ASSIST_DIRECT_OPEN', false),

    // Configurazione Server PeerJS (es. container Docker peerjs/peerjs-server)
    'peerjs' => [
        'host' => env('SCREEN_ASSIST_PEERJS_HOST'),
        'port' => (int) env('SCREEN_ASSIST_PEERJS_PORT', 9000),
        'path' => env('SCREEN_ASSIST_PEERJS_PATH', '/myapp'),
        'secure' => (bool) env('SCREEN_ASSIST_PEERJS_SECURE', false),
        'key' => env('SCREEN_ASSIST_PEERJS_KEY', 'peerjs'),
        'ice_servers' => [
            ['urls' => 'stun:stun.l.google.com:19302'],
        ],
    ],

    // Configurazione Broadcasting (riusa Laravel Echo / Reverb / Pusher)
    'broadcast' => [
        'channel' => env('SCREEN_ASSIST_BROADCAST_CHANNEL', 'assistenza-global'),
        'private_channel' => (bool) env('SCREEN_ASSIST_PRIVATE_CHANNEL', false),
    ],

    // Middleware per le rotte pagine e API
    'middleware' => [
        'user' => ['web', 'auth'],
        'admin' => ['web', 'auth'],
        'api_user' => ['web', 'auth'],
        'api_admin' => ['web', 'auth'],
    ],

    // Gate opzionale per autorizzare gli operatori (es. Gate::define('screen-assist-admin', ...))
    'admin_gate' => env('SCREEN_ASSIST_ADMIN_GATE', null),

    // Origini CORS consentite per gli asset serviti dal pacchetto (es. ['https://portale.example.it'] o ['*'])
    'cors_allowed_origins' => [],
];

<?php

declare(strict_types=1);

$stunUrl = env('SCREEN_ASSIST_STUN_URL', 'stun:stun.l.google.com:19302');
$iceServers = [];

if (is_string($stunUrl) && trim($stunUrl) !== '') {
    $iceServers[] = ['urls' => trim($stunUrl)];
}

$turnUrl = env('SCREEN_ASSIST_TURN_URL');
if (is_string($turnUrl) && trim($turnUrl) !== '') {
    $turnServer = ['urls' => trim($turnUrl)];

    $turnUsername = env('SCREEN_ASSIST_TURN_USERNAME');
    if (is_string($turnUsername) && $turnUsername !== '') {
        $turnServer['username'] = $turnUsername;
    }

    $turnCredential = env('SCREEN_ASSIST_TURN_CREDENTIAL');
    if (is_string($turnCredential) && $turnCredential !== '') {
        $turnServer['credential'] = $turnCredential;
    }

    $iceServers[] = $turnServer;
}

$rawPeerPort = env('SCREEN_ASSIST_PEERJS_PORT');
$rawPeerSecure = env('SCREEN_ASSIST_PEERJS_SECURE');
$rawCorsOrigins = env('SCREEN_ASSIST_CORS_ALLOWED_ORIGINS', '');
$corsAllowedOrigins = is_string($rawCorsOrigins) && trim($rawCorsOrigins) !== ''
    ? array_values(array_filter(array_map('trim', explode(',', $rawCorsOrigins)), static fn (string $origin): bool => $origin !== ''))
    : [];

return [
    // Prefisso URL per tutte le rotte del pacchetto (es. /supporto/sessione, /supporto/apristream)
    'route_prefix' => env('SCREEN_ASSIST_ROUTE_PREFIX', 'supporto'),

    // Se true, il codice a 9 cifre NON viene trasmesso nella coda admin (modalità AnyDesk)
    'require_pin' => filter_var(env('SCREEN_ASSIST_REQUIRE_PIN', false), FILTER_VALIDATE_BOOLEAN),

    // Se true (e require_pin = false), "Prendi in carico" apre subito la console video
    'direct_open_on_accept' => filter_var(env('SCREEN_ASSIST_DIRECT_OPEN', false), FILTER_VALIDATE_BOOLEAN),

    // Configurazione Server PeerJS (se host/port/secure non sono dichiarati nel .env, vengono dedotti da APP_URL)
    'peerjs' => [
        'host' => env('SCREEN_ASSIST_PEERJS_HOST'),
        'port' => $rawPeerPort !== null && $rawPeerPort !== '' ? (int) $rawPeerPort : null,
        'path' => env('SCREEN_ASSIST_PEERJS_PATH', '/myapp'),
        'secure' => $rawPeerSecure !== null && $rawPeerSecure !== ''
            ? filter_var($rawPeerSecure, FILTER_VALIDATE_BOOLEAN)
            : null,
        'key' => env('SCREEN_ASSIST_PEERJS_KEY', 'peerjs'),
        'ice_servers' => $iceServers,
    ],

    // Configurazione Broadcasting Laravel (usa la connessione definita in BROADCAST_CONNECTION / BROADCAST_DRIVER + Laravel Echo)
    'broadcast' => [
        'channel' => env('SCREEN_ASSIST_BROADCAST_CHANNEL', 'assistenza-global'),
        'private_channel' => filter_var(env('SCREEN_ASSIST_PRIVATE_CHANNEL', false), FILTER_VALIDATE_BOOLEAN),
    ],

    // Middleware Laravel applicati alle rotte pagine e API del pacchetto
    'middleware' => [
        'user' => ['web', 'auth'],
        'admin' => ['web', 'auth'],
        'api_user' => ['web', 'auth'],
        'api_admin' => ['web', 'auth'],
    ],

    // Nome del Gate Laravel per autorizzare gli operatori (es. Gate::define('screen-assist-admin', ...))
    'admin_gate' => env('SCREEN_ASSIST_ADMIN_GATE'),

    // Origini CORS opzionali per gli asset serviti dal pacchetto (separate da virgola in SCREEN_ASSIST_CORS_ALLOWED_ORIGINS)
    'cors_allowed_origins' => $corsAllowedOrigins,
];

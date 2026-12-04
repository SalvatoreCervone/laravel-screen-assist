<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Support;

use Illuminate\Http\Request;

class StreamConfigBuilder
{
    /**
     * @return array<string, mixed>
     */
    public static function build(Request $request, ?string $initialCode = null): array
    {
        $prefix = trim((string) config('screen-assist.route_prefix', 'supporto'), '/');
        $user = $request->user();

        $userName = null;
        $userEmail = null;

        if (is_object($user)) {
            $userName = isset($user->name) ? (string) $user->name : null;
            $userEmail = isset($user->email) ? (string) $user->email : null;
        } elseif (is_array($user)) {
            $userName = isset($user['name']) ? (string) $user['name'] : null;
            $userEmail = isset($user['email']) ? (string) $user['email'] : null;
        }

        if (($userName === null || $userName === '') && is_string($request->query('name'))) {
            $queryName = trim($request->query('name'));
            if ($queryName !== '') {
                $userName = mb_substr($queryName, 0, 255);
            }
        }

        $configuredHost = config('screen-assist.peerjs.host');
        $peerHost = is_string($configuredHost) && $configuredHost !== ''
            ? $configuredHost
            : ($request->getHost() ?: 'localhost');

        $csrfToken = $request->hasSession()
            ? $request->session()->token()
            : csrf_token();

        return [
            'baseUrl' => rtrim(url($prefix), '/'),
            'sessionUrl' => route('screen-assist.session'),
            'viewerUrl' => route('screen-assist.viewer'),
            'api' => [
                'request' => route('screen-assist.api.request'),
                'accept' => route('screen-assist.api.accept'),
                'cancel' => route('screen-assist.api.cancel'),
            ],
            'csrfToken' => is_string($csrfToken) ? $csrfToken : '',
            'user' => [
                'name' => $userName,
                'email' => $userEmail,
            ],
            'requirePin' => (bool) config('screen-assist.require_pin', false),
            'directOpenOnAccept' => (bool) config('screen-assist.direct_open_on_accept', false),
            'peerjs' => [
                'host' => $peerHost,
                'port' => (int) config('screen-assist.peerjs.port', 9000),
                'path' => (string) config('screen-assist.peerjs.path', '/myapp'),
                'secure' => (bool) config('screen-assist.peerjs.secure', false),
                'key' => (string) config('screen-assist.peerjs.key', 'peerjs'),
                'iceServers' => (array) config('screen-assist.peerjs.ice_servers', [
                    ['urls' => 'stun:stun.l.google.com:19302'],
                ]),
            ],
            'broadcast' => [
                'channel' => (string) config('screen-assist.broadcast.channel', 'assistenza-global'),
                'privateChannel' => (bool) config('screen-assist.broadcast.private_channel', false),
            ],
            'initialCode' => $initialCode,
        ];
    }
}

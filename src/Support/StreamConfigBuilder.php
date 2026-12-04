<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Support;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class StreamConfigBuilder
{
    public static function canAccessUser(mixed $user): bool
    {
        $middleware = (array) config('screen-assist.middleware.user', ['web', 'auth']);
        if ($user === null && self::requiresAuthentication($middleware)) {
            return false;
        }

        return true;
    }

    public static function canAccessAdmin(mixed $user): bool
    {
        $middleware = (array) config('screen-assist.middleware.admin', ['web', 'auth']);
        if ($user === null && self::requiresAuthentication($middleware)) {
            return false;
        }

        $gate = config('screen-assist.admin_gate');
        if (is_string($gate) && trim($gate) !== '') {
            if (! is_object($user)) {
                return false;
            }

            return Gate::forUser($user)->allows(trim($gate));
        }

        return true;
    }

    /**
     * @param  array<int, mixed>  $middleware
     */
    protected static function requiresAuthentication(array $middleware): bool
    {
        foreach ($middleware as $entry) {
            if (! is_string($entry)) {
                continue;
            }

            if ($entry === 'auth' || str_starts_with($entry, 'auth:')) {
                return true;
            }
        }

        return false;
    }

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

        $appUrl = (string) config('app.url', '');
        $appUrlScheme = strtolower((string) parse_url($appUrl, PHP_URL_SCHEME));
        $appUrlHost = parse_url($appUrl, PHP_URL_HOST);

        $configuredSecure = config('screen-assist.peerjs.secure');
        $peerSecure = $configuredSecure !== null
            ? (bool) $configuredSecure
            : ($appUrlScheme === 'https' || $request->isSecure());

        $configuredPort = config('screen-assist.peerjs.port');
        $peerPort = $configuredPort !== null && $configuredPort !== ''
            ? (int) $configuredPort
            : ($peerSecure ? 8443 : 9000);

        $configuredHost = config('screen-assist.peerjs.host');
        $peerHost = is_string($configuredHost) && trim($configuredHost) !== ''
            ? trim($configuredHost)
            : (is_string($appUrlHost) && $appUrlHost !== '' && ! in_array($appUrlHost, ['localhost', '127.0.0.1'], true)
                ? $appUrlHost
                : ($request->getHost() ?: (is_string($appUrlHost) && $appUrlHost !== '' ? $appUrlHost : 'localhost')));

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
            'authenticated' => $user !== null,
            'canUser' => self::canAccessUser($user),
            'canAdmin' => self::canAccessAdmin($user),
            'user' => [
                'name' => $userName,
                'email' => $userEmail,
            ],
            'requirePin' => (bool) config('screen-assist.require_pin', false),
            'directOpenOnAccept' => (bool) config('screen-assist.direct_open_on_accept', false),
            'peerjs' => [
                'host' => $peerHost,
                'port' => $peerPort,
                'path' => (string) config('screen-assist.peerjs.path', '/myapp'),
                'secure' => $peerSecure,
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

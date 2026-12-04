<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Http\Controllers;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class StreamAssetController
{
    /**
     * Strict whitelist of servable files and their Content-Type headers.
     *
     * @var array<string, string>
     */
    private const ALLOWED_FILES = [
        'peerjs.min.js' => 'application/javascript; charset=utf-8',
        'widgets.js' => 'application/javascript; charset=utf-8',
        'sessione-utente.js' => 'application/javascript; charset=utf-8',
        'sessione-utente.css' => 'text/css; charset=utf-8',
        'apri-stream.js' => 'application/javascript; charset=utf-8',
        'apri-stream.css' => 'text/css; charset=utf-8',
    ];

    public function show(Request $request, string $file): Response
    {
        if (! array_key_exists($file, self::ALLOWED_FILES)) {
            abort(404);
        }

        $path = self::resolveAssetPath($file);

        if ($path === null) {
            abort(404);
        }

        $etag = '"' . md5_file($path) . '"';

        $headers = [
            'Content-Type' => self::ALLOWED_FILES[$file],
            'Cache-Control' => 'public, max-age=86400',
            'ETag' => $etag,
            'X-Content-Type-Options' => 'nosniff',
        ];

        $headers = array_merge($headers, $this->corsHeaders($request));

        if ($request->headers->get('If-None-Match') === $etag) {
            return response('', 304, $headers);
        }

        $contents = file_get_contents($path);
        if ($contents === false) {
            abort(404);
        }

        return response($contents, 200, $headers);
    }

    public static function resolveAssetPath(string $file): ?string
    {
        if (! array_key_exists($file, self::ALLOWED_FILES)) {
            return null;
        }

        $publishedPath = public_path('vendor/screen-assist/' . $file);
        if (is_file($publishedPath) && is_readable($publishedPath)) {
            return $publishedPath;
        }

        $packagePath = dirname(__DIR__, 3) . '/resources/assets/' . $file;
        if (is_file($packagePath) && is_readable($packagePath)) {
            return $packagePath;
        }

        return null;
    }

    /**
     * @return array<string, string>
     */
    protected function corsHeaders(Request $request): array
    {
        $allowedOrigins = (array) config('screen-assist.cors_allowed_origins', []);

        if ($allowedOrigins === []) {
            return [];
        }

        if (in_array('*', $allowedOrigins, true)) {
            return [
                'Access-Control-Allow-Origin' => '*',
            ];
        }

        $origin = $request->headers->get('Origin');

        if (is_string($origin) && in_array($origin, $allowedOrigins, true)) {
            return [
                'Access-Control-Allow-Origin' => $origin,
                'Vary' => 'Origin',
            ];
        }

        return [];
    }
}

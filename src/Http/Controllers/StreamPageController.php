<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Http\Controllers;

use Illuminate\Contracts\View\View;
use Illuminate\Http\Request;
use SalvatoreCervone\ScreenAssist\Support\StreamConfigBuilder;

class StreamPageController
{
    public function userSession(Request $request): View
    {
        return view('screen-assist::sessione-utente', [
            'streamConfig' => StreamConfigBuilder::build($request),
            'hasCss' => StreamAssetController::resolveAssetPath('sessione-utente.css') !== null,
        ]);
    }

    public function adminViewer(Request $request, ?string $code = null): View
    {
        $sanitizedCode = $code !== null ? trim($code) : null;
        if ($sanitizedCode === '') {
            $sanitizedCode = null;
        }

        return view('screen-assist::apri-stream', [
            'streamConfig' => StreamConfigBuilder::build($request, $sanitizedCode),
            'hasCss' => StreamAssetController::resolveAssetPath('apri-stream.css') !== null,
        ]);
    }
}

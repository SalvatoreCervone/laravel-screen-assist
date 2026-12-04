<?php

declare(strict_types=1);

namespace SalvatoreCervone\ScreenAssist\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use SalvatoreCervone\ScreenAssist\Events\NuovaRichiestaSupporto;
use SalvatoreCervone\ScreenAssist\Events\RichiestaAnnullata;
use SalvatoreCervone\ScreenAssist\Events\RichiestaPresaInCarico;

class StreamSignalController
{
    public function request(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'request_id' => ['required', 'string', 'max:100'],
            'peer_id' => ['nullable', 'string', 'max:100'],
            'name' => ['nullable', 'string', 'max:255'],
        ]);

        $user = $request->user();
        $fallbackName = is_object($user) && isset($user->name) ? (string) $user->name : 'Utente';
        $name = isset($validated['name']) && trim($validated['name']) !== ''
            ? trim($validated['name'])
            : ($fallbackName !== '' ? $fallbackName : 'Utente');

        event(new NuovaRichiestaSupporto(
            requestId: $validated['request_id'],
            peerId: $validated['peer_id'] ?? null,
            name: $name
        ));

        return response()->json([
            'status' => 'ok',
            'request_id' => $validated['request_id'],
        ]);
    }

    public function accept(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'request_id' => ['nullable', 'string', 'max:100', 'required_without:peer_id'],
            'peer_id' => ['nullable', 'string', 'max:100', 'required_without:request_id'],
        ]);

        event(new RichiestaPresaInCarico(
            requestId: $validated['request_id'] ?? null,
            peerId: $validated['peer_id'] ?? null
        ));

        return response()->json([
            'status' => 'ok',
            'request_id' => $validated['request_id'] ?? null,
            'peer_id' => $validated['peer_id'] ?? null,
        ]);
    }

    public function cancel(Request $request): JsonResponse
    {
        $requestId = $request->input('request_id');
        $peerId = $request->input('peer_id');

        if ($requestId === null && $peerId === null) {
            $rawContent = $request->getContent();

            if (is_string($rawContent) && $rawContent !== '') {
                $decoded = json_decode($rawContent, true);

                if (is_array($decoded)) {
                    $requestId = $decoded['request_id'] ?? null;
                    $peerId = $decoded['peer_id'] ?? null;
                }
            }
        }

        $validated = Validator::make([
            'request_id' => $requestId,
            'peer_id' => $peerId,
        ], [
            'request_id' => ['nullable', 'string', 'max:100', 'required_without:peer_id'],
            'peer_id' => ['nullable', 'string', 'max:100', 'required_without:request_id'],
        ])->validate();

        event(new RichiestaAnnullata(
            requestId: $validated['request_id'] ?? null,
            peerId: $validated['peer_id'] ?? null
        ));

        return response()->json([
            'status' => 'ok',
            'request_id' => $validated['request_id'] ?? null,
            'peer_id' => $validated['peer_id'] ?? null,
        ]);
    }
}

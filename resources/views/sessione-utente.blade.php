<!DOCTYPE html>
<html lang="it">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ $streamConfig['csrfToken'] ?? '' }}">
    <title>Supporto Live — Sessione Utente</title>
    @if (! empty($hasCss))
        <link rel="stylesheet" href="{{ route('screen-assist.asset', ['file' => 'sessione-utente.css']) }}">
    @endif
    <script>
        window.ScreenAssistConfig = @json($streamConfig);
    </script>
</head>
<body>
    <div id="screen-assist-session-app"></div>
    <script src="{{ route('screen-assist.asset', ['file' => 'peerjs.min.js']) }}" defer></script>
    <script src="{{ route('screen-assist.asset', ['file' => 'sessione-utente.js']) }}" defer></script>
</body>
</html>

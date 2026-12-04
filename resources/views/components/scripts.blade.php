@php
    $defaultConfig = $streamConfig ?? \SalvatoreCervone\ScreenAssist\Support\StreamConfigBuilder::build(request());
@endphp
<script>
    window.ScreenAssistConfig = Object.assign(
        @json($defaultConfig),
        window.ScreenAssistConfig || {}
    );
</script>
<script src="{{ route('screen-assist.asset', ['file' => 'peerjs.min.js']) }}" defer></script>
<script src="{{ route('screen-assist.asset', ['file' => 'widgets.js']) }}" defer></script>

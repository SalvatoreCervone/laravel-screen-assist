(function () {
  'use strict';

  function getConfig() {
    const raw = window.ScreenAssistConfig || {};
    const rawPeer = raw.peerjs || {};
    const rawUser = raw.user || {};
    const params = new URLSearchParams(window.location.search);

    const secure =
      rawPeer.secure !== undefined
        ? Boolean(rawPeer.secure)
        : window.location.protocol === 'https:';

    return {
      initialCode: raw.initialCode || params.get('code') || '',
      adminName: rawUser.name || rawUser.email || 'Operatore',
      peerjs: {
        host: rawPeer.host || window.location.hostname || 'localhost',
        port:
          rawPeer.port !== undefined && rawPeer.port !== null && rawPeer.port !== ''
            ? Number(rawPeer.port)
            : secure
              ? 8443
              : 9000,
        path: rawPeer.path || '/myapp',
        secure,
        key: rawPeer.key || 'peerjs',
        iceServers:
          Array.isArray(rawPeer.iceServers) && rawPeer.iceServers.length > 0
            ? rawPeer.iceServers
            : [{ urls: 'stun:stun.l.google.com:19302' }],
      },
    };
  }

  function createPeer(peerCfg) {
    if (typeof window.Peer !== 'function') {
      throw new Error('PeerJS non caricato.');
    }
    return new window.Peer(undefined, {
      host: peerCfg.host,
      port: Number(peerCfg.port),
      path: peerCfg.path,
      secure: Boolean(peerCfg.secure),
      key: peerCfg.key || 'peerjs',
      config: { iceServers: peerCfg.iceServers },
    });
  }

  function mount() {
    const root = document.getElementById('screen-assist-viewer-app');
    if (!root) return;

    const config = getConfig();
    let peer = null;
    let currentCall = null;
    let retryTimer = null;
    let zoomLevel = 100;
    let isOriginalSize = false;

    root.innerHTML = `
      <h1 class="sa-viewer-title">Console Monitoraggio Schermo Supporto</h1>
      <p id="sa-v-status" class="sa-viewer-status" style="color: #555">
        Inserisci l'ID di 9 cifre dell'utente per guardare lo schermo.
      </p>

      <div class="sa-connect-bar">
        <input id="sa-v-input" class="sa-code-input" type="text" placeholder="Inserisci ID numerico utente" />
        <button id="sa-v-connect" type="button" class="sa-btn sa-btn--primary">Guarda Live</button>
      </div>

      <div id="sa-v-toolbar" class="sa-toolbar">
        <span class="sa-toolbar-label">Controlli Finestra:</span>
        <button id="sa-v-fullscreen" type="button" class="sa-btn sa-btn--success">🖥️ A tutto schermo</button>
        <button id="sa-v-original" type="button" class="sa-btn sa-btn--secondary">📐 Dimensioni Originali</button>
        <button id="sa-v-fit" type="button" class="sa-btn sa-btn--info">↔️ Adatta a Finestra</button>
        <div class="sa-zoom-group">
          <button id="sa-v-zoom-out" type="button" class="sa-zoom-btn">🔍-</button>
          <span id="sa-v-zoom-val" class="sa-zoom-value">100%</span>
          <button id="sa-v-zoom-in" type="button" class="sa-zoom-btn">🔍+</button>
        </div>
      </div>

      <div class="sa-video-stage">
        <video id="sa-v-video" autoplay playsinline controls></video>
      </div>
    `;

    const elStatus = document.getElementById('sa-v-status');
    const elInput = document.getElementById('sa-v-input');
    const elConnect = document.getElementById('sa-v-connect');
    const elToolbar = document.getElementById('sa-v-toolbar');
    const elVideo = document.getElementById('sa-v-video');
    const elZoomVal = document.getElementById('sa-v-zoom-val');

    if (config.initialCode) {
      elInput.value = String(config.initialCode).replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
    }

    function setStatus(text, color) {
      elStatus.textContent = text;
      elStatus.style.color = color || '#555';
    }

    function applyVideoStyle() {
      elZoomVal.textContent = `${zoomLevel}%`;
      if (isOriginalSize) {
        elVideo.style.width = 'auto';
        elVideo.style.height = 'auto';
        elVideo.style.maxWidth = 'none';
        elVideo.style.transform = `scale(${zoomLevel / 100})`;
        elVideo.style.transformOrigin = 'top left';
        elVideo.style.margin = '0';
      } else {
        elVideo.style.width = `${zoomLevel}%`;
        elVideo.style.maxWidth = '100%';
        elVideo.style.height = 'auto';
        elVideo.style.transform = 'none';
        elVideo.style.margin = '0 auto';
      }
    }

    function cleanup() {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (currentCall) {
        try {
          currentCall.close();
        } catch {}
        currentCall = null;
      }
      if (peer) {
        try {
          peer.destroy();
        } catch {}
        peer = null;
      }
    }

    function createDummyStream() {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      return canvas.captureStream();
    }

    function connect() {
      const rawVal = elInput.value.trim();
      if (!rawVal) {
        setStatus('⚠️ Inserisci un codice prima di premere Guarda Live.', '#b06000');
        return;
      }

      const cleanId = rawVal.replace(/\s+/g, '');
      const streamTargetId = `${cleanId}-stream`;

      cleanup();
      elToolbar.classList.remove('visible');
      elVideo.srcObject = null;
      setStatus(`⏳ Connessione alla stanza video dell'utente (${cleanId})...`, '#0066cc');

      try {
        peer = createPeer(config.peerjs);
      } catch (err) {
        setStatus(`❌ ${err.message}`, '#c5221f');
        return;
      }

      let streamReceived = false;
      let attempts = 0;
      const maxAttempts = 6;

      function callStream() {
        if (!peer || peer.destroyed || streamReceived) return;
        attempts += 1;
        const call = peer.call(streamTargetId, createDummyStream());
        currentCall = call;

        call.on('stream', (remoteStream) => {
          streamReceived = true;
          if (retryTimer) clearTimeout(retryTimer);
          setStatus("🎥 DIRETTA ATTIVA: Schermo dell'utente visualizzato.", '#137333');
          elToolbar.classList.add('visible');
          elVideo.srcObject = remoteStream;
          applyVideoStyle();
        });

        call.on('close', () => {
          if (!streamReceived) return;
          setStatus("🔴 Sessione streaming terminata dall'utente.", '#c5221f');
          elToolbar.classList.remove('visible');
          elVideo.srcObject = null;
        });
      }

      peer.on('open', () => {
        // Also unlock control peer in case opened directly via directOpenOnAccept
        try {
          const ctrl = peer.connect(cleanId, { metadata: { adminName: config.adminName } });
          ctrl.on('open', () => {
            ctrl.send('abilita-stream');
          });
        } catch {}

        callStream();
      });

      peer.on('error', (err) => {
        if (!streamReceived && err.type === 'peer-unavailable' && attempts < maxAttempts) {
          setStatus(
            `⏳ In attesa che l'utente avvii la condivisione schermo (tentativo ${attempts}/${maxAttempts})...`,
            '#b06000'
          );
          retryTimer = setTimeout(callStream, 2500);
          return;
        }
        console.error('[screen-assist] Errore viewer:', err);
        setStatus("❌ Impossibile agganciare il video. L'utente ha avviato la condivisione?", '#c5221f');
        elToolbar.classList.remove('visible');
      });
    }

    elConnect.addEventListener('click', connect);
    elInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') connect();
    });

    document.getElementById('sa-v-fullscreen').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        elVideo.requestFullscreen().catch((err) => alert(`Errore tutto schermo: ${err.message}`));
      } else {
        document.exitFullscreen();
      }
    });

    document.getElementById('sa-v-original').addEventListener('click', () => {
      isOriginalSize = true;
      zoomLevel = 100;
      applyVideoStyle();
      setStatus('📐 Visualizzazione in dimensioni pixel originali.', '#137333');
    });

    document.getElementById('sa-v-fit').addEventListener('click', () => {
      isOriginalSize = false;
      zoomLevel = 100;
      applyVideoStyle();
      setStatus("↔️ Video adattato alla larghezza della finestra dell'admin.", '#137333');
    });

    document.getElementById('sa-v-zoom-in').addEventListener('click', () => {
      zoomLevel = Math.min(zoomLevel + 10, 200);
      applyVideoStyle();
    });

    document.getElementById('sa-v-zoom-out').addEventListener('click', () => {
      zoomLevel = Math.max(zoomLevel - 10, 30);
      applyVideoStyle();
    });

    window.addEventListener('beforeunload', cleanup);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();

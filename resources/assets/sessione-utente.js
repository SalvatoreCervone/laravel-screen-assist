(function () {
  'use strict';

  const CHANNEL_NAME = 'screen-assist-sync';
  const STORAGE_KEY = 'screen_assist_session_active';

  function getConfig() {
    const raw = window.ScreenAssistConfig || {};
    const baseUrl = String(raw.baseUrl || '/supporto').replace(/\/+$/, '');
    const metaCsrf =
      document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    const rawPeer = raw.peerjs || {};
    const rawApi = raw.api || {};
    const rawUser = raw.user || {};

    const secure =
      rawPeer.secure !== undefined
        ? Boolean(rawPeer.secure)
        : window.location.protocol === 'https:';

    return {
      baseUrl,
      api: {
        request: rawApi.request || `${baseUrl}/api/richiedi`,
        cancel: rawApi.cancel || `${baseUrl}/api/annulla`,
      },
      csrfToken: raw.csrfToken || metaCsrf || '',
      userName: rawUser.name || rawUser.email || raw.userName || 'Utente Ospite',
      requirePin: Boolean(raw.requirePin),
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

  function generateNumericPin() {
    return Math.floor(100000000 + Math.random() * 900000000).toString();
  }

  function generateRequestId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function formatCode(code) {
    return String(code || '').replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
  }

  function createPeer(id, peerCfg) {
    if (typeof window.Peer !== 'function') {
      throw new Error('PeerJS non caricato.');
    }
    return new window.Peer(id, {
      host: peerCfg.host,
      port: Number(peerCfg.port),
      path: peerCfg.path,
      secure: Boolean(peerCfg.secure),
      key: peerCfg.key || 'peerjs',
      config: { iceServers: peerCfg.iceServers },
    });
  }

  async function postJson(url, payload, csrfToken) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (csrfToken) headers['X-CSRF-TOKEN'] = csrfToken;

    const response = await fetch(url, {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json().catch(() => null);
  }

  function sendBeaconCancel(url, payload, csrfToken) {
    const body = csrfToken ? { ...payload, _token: csrfToken } : payload;
    if (typeof navigator.sendBeacon === 'function') {
      const params = new URLSearchParams();
      Object.entries(body).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.append(k, String(v));
      });
      if (navigator.sendBeacon(url, params)) return;
    }
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
      },
      credentials: 'same-origin',
      keepalive: true,
      body: JSON.stringify(body),
    }).catch(() => {});
  }

  function mount() {
    const root = document.getElementById('screen-assist-session-app');
    if (!root) return;

    const config = getConfig();
    const requestId = generateRequestId();
    const myPeerId = generateNumericPin();
    const formattedId = formatCode(myPeerId);

    const state = {
      peerReady: false,
      inQueue: false,
      adminConnected: false,
      streamEnabled: config.requirePin,
      sharing: false,
      cancelled: false,
    };

    let controlPeer = null;
    let controlConn = null;
    let videoPeer = null;
    let mediaStream = null;

    // BroadcastChannel + postMessage sync with main portal button (works same-origin & cross-origin)
    let bc = null;
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {}
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({ source: 'screen-assist', type: 'SESSION_STARTED' }, '*');
      }
    } catch {}
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = (e) => {
        if (e.data?.type === 'PING') bc.postMessage({ type: 'ACTIVE' });
      };
      bc.postMessage({ type: 'SESSION_STARTED' });
    }

    root.innerHTML = `
      <main class="sa-card">
        <h1 class="sa-title">Supporto Live</h1>

        <div class="sa-alert" role="alert">
          <div>
            <strong>Importante: condizioni del servizio</strong><br />
            La richiesta di supporto live deve essere effettuata
            <strong>solo per errori tecnici del sistema</strong> e non per la mancanza di dati.
          </div>
        </div>

        <div id="sa-banner" class="sa-banner sa-banner--waiting">
          ⏳ Inizializzazione sessione...
        </div>

        <div class="sa-code-box">
          <p class="sa-code-label">Il tuo ID Supporto Numerico:</p>
          <span class="sa-code-value">${formattedId}</span>
          <p class="sa-code-hint">
            Comunica questo codice all'operatore quando richiesto. Puoi continuare a navigare liberamente sul portale principale.
          </p>
        </div>

        <p id="sa-status" class="sa-status" role="status" aria-live="polite">
          📡 Connessione al server di supporto...
        </p>

        <div class="sa-actions">
          <button type="button" id="sa-btn-queue" class="sa-btn sa-btn--primary" disabled>
            Richiedi supporto
          </button>
        </div>

        <div id="sa-stream-box" class="sa-stream-box" style="display: ${config.requirePin ? 'block' : 'none'}">
          <p id="sa-stream-status" class="sa-status" style="margin-top: 0">
            Pronto per condividere lo schermo...
          </p>
          <div class="sa-actions">
            <button type="button" id="sa-btn-start" class="sa-btn sa-btn--success">
              Avvia Condivisione Schermo
            </button>
            <button type="button" id="sa-btn-stop" class="sa-btn sa-btn--warning" style="display: none">
              Interrompi Condivisione
            </button>
            <button type="button" id="sa-btn-close" class="sa-btn sa-btn--danger">
              Chiudi sessione
            </button>
          </div>
        </div>
      </main>
    `;

    const elBanner = document.getElementById('sa-banner');
    const elStatus = document.getElementById('sa-status');
    const elBtnQueue = document.getElementById('sa-btn-queue');
    const elStreamBox = document.getElementById('sa-stream-box');
    const elStreamStatus = document.getElementById('sa-stream-status');
    const elBtnStart = document.getElementById('sa-btn-start');
    const elBtnStop = document.getElementById('sa-btn-stop');
    const elBtnClose = document.getElementById('sa-btn-close');

    function setBanner(text, type) {
      elBanner.textContent = text;
      elBanner.className = `sa-banner sa-banner--${type}`;
    }

    function setStatus(text) {
      elStatus.textContent = text;
    }

    function setStreamStatus(text, color) {
      elStreamStatus.textContent = text;
      elStreamStatus.style.color = color || '#1c2024';
    }

    function notifyCancelIfNeeded() {
      if (state.inQueue && !state.adminConnected && !state.cancelled) {
        state.cancelled = true;
        sendBeaconCancel(
          config.api.cancel,
          { request_id: requestId, peer_id: myPeerId },
          config.csrfToken
        );
      }
    }

    function stopScreenShare() {
      if (videoPeer) {
        try {
          videoPeer.destroy();
        } catch {}
        videoPeer = null;
      }
      if (mediaStream) {
        mediaStream.getTracks().forEach((t) => t.stop());
        mediaStream = null;
      }
      state.sharing = false;
      elBtnStart.style.display = 'inline-flex';
      elBtnStop.style.display = 'none';
      setStreamStatus('Condivisione interrotta.', '#5a6772');
    }

    function cleanupAll() {
      notifyCancelIfNeeded();
      stopScreenShare();
      if (controlConn) {
        try {
          controlConn.close();
        } catch {}
        controlConn = null;
      }
      if (controlPeer) {
        try {
          controlPeer.destroy();
        } catch {}
        controlPeer = null;
      }
      try {
        localStorage.setItem(STORAGE_KEY, '0');
      } catch {}
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage({ source: 'screen-assist', type: 'SESSION_CLOSED' }, '*');
        }
      } catch {}
      if (bc) {
        bc.postMessage({ type: 'SESSION_CLOSED' });
        bc.close();
        bc = null;
      }
    }

    // Initialize control PeerJS
    try {
      controlPeer = createPeer(myPeerId, config.peerjs);
      controlPeer.on('open', () => {
        state.peerReady = true;
        elBtnQueue.disabled = false;
        setBanner('⏳ In attesa di invio richiesta...', 'waiting');
        setStatus('✅ Pronto. Clicca "Richiedi supporto" per metterti in coda.');
      });

      controlPeer.on('connection', (conn) => {
        controlConn = conn;
        state.adminConnected = true;
        const adminName = conn.metadata?.adminName || 'Operatore';
        setBanner(`🟢 Operatore Connesso (${adminName})`, 'online');
        setStatus(`🔗 ${adminName} ha preso in carico la tua sessione.`);

        conn.on('data', (msg) => {
          if (msg === 'abilita-stream') {
            state.streamEnabled = true;
            elStreamBox.style.display = 'block';
            setStreamStatus('✅ L\'operatore ha abilitato la condivisione schermo.', '#137333');
          }
        });

        conn.on('close', () => {
          state.adminConnected = false;
          controlConn = null;
          setBanner('⏳ L\'operatore ha chiuso la connessione', 'waiting');
          setStatus('Puoi inviare una nuova richiesta o chiudere questa finestra.');
          elBtnQueue.disabled = false;
          elBtnQueue.textContent = 'Richiedi supporto';
          state.inQueue = false;
        });
      });

      controlPeer.on('error', (err) => {
        console.error('[screen-assist] Errore PeerJS utente:', err);
        setBanner('❌ Errore di connessione al server di supporto', 'error');
        setStatus(`Errore PeerJS: ${err.message || err.type || 'connessione fallita'}`);
      });
    } catch (err) {
      setBanner('❌ PeerJS non disponibile', 'error');
      setStatus(err.message);
    }

    // Queue request button
    elBtnQueue.addEventListener('click', async () => {
      if (!state.peerReady || state.inQueue) return;
      state.inQueue = true;
      state.cancelled = false;
      elBtnQueue.disabled = true;
      elBtnQueue.textContent = 'Richiesta in coda...';
      setBanner('⏳ In attesa di un operatore...', 'waiting');
      setStatus('🟡 Richiesta inviata al centralino. Resta su questa finestra.');

      try {
        await postJson(
          config.api.request,
          { request_id: requestId, peer_id: myPeerId, name: config.userName },
          config.csrfToken
        );
      } catch (err) {
        console.error('[screen-assist] Errore invio richiesta:', err);
        state.inQueue = false;
        elBtnQueue.disabled = false;
        elBtnQueue.textContent = 'Richiedi supporto';
        setBanner('❌ Errore invio richiesta', 'error');
        setStatus('Impossibile contattare il server. Riprova.');
      }
    });

    // Start screen share
    elBtnStart.addEventListener('click', async () => {
      try {
        setStreamStatus('⏳ Richiesta permessi condivisione schermo...', '#0066cc');
        mediaStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });

        const videoTrack = mediaStream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            stopScreenShare();
          };
        }

        const streamPeerId = `${myPeerId}-stream`;
        videoPeer = createPeer(streamPeerId, config.peerjs);

        videoPeer.on('open', () => {
          state.sharing = true;
          elBtnStart.style.display = 'none';
          elBtnStop.style.display = 'inline-flex';
          setStreamStatus('✅ Trasmissione pronta. L\'operatore può guardare lo schermo.', '#137333');
        });

        videoPeer.on('call', (call) => {
          call.answer(mediaStream);
          setStreamStatus('🎥 LIVE: Schermo condiviso in diretta con l\'operatore!', '#137333');
          call.on('close', () => {
            setStreamStatus('🛑 L\'operatore ha interrotto la visualizzazione.', '#c5221f');
            stopScreenShare();
          });
        });

        videoPeer.on('error', (err) => {
          console.error('[screen-assist] Errore PeerJS video:', err);
          setStreamStatus(`❌ Errore trasmissione: ${err.message || err.type}`, '#c5221f');
        });
      } catch (err) {
        setStreamStatus(`❌ Permesso negato o errore: ${err.message}`, '#c5221f');
      }
    });

    elBtnStop.addEventListener('click', () => stopScreenShare());

    elBtnClose.addEventListener('click', () => {
      state.inQueue = false;
      state.sharing = false;
      state.adminConnected = false;
      cleanupAll();
      window.close();
    });

    window.addEventListener('beforeunload', (e) => {
      if (state.inQueue || state.adminConnected || state.sharing) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    window.addEventListener('pagehide', () => {
      cleanupAll();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();

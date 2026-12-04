(function () {
  'use strict';

  const CHANNEL_NAME = 'screen-assist-sync';
  const STORAGE_KEY = 'screen_assist_session_active';

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCode(raw) {
    const clean = String(raw || '').replace(/\s+/g, '');
    return clean.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
  }

  function getConfig() {
    const raw = window.ScreenAssistConfig || {};
    const baseUrl = String(raw.baseUrl || '/supporto').replace(/\/+$/, '');
    let isSameOrigin = true;
    try {
      isSameOrigin = new URL(baseUrl, window.location.origin).origin === window.location.origin;
    } catch {}

    const metaCsrf = isSameOrigin
      ? document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || ''
      : '';
    const rawPeer = raw.peerjs || {};
    const rawApi = raw.api || {};
    const rawUser = raw.user || {};
    const rawBroadcast = raw.broadcast || {};

    const secure =
      rawPeer.secure !== undefined
        ? Boolean(rawPeer.secure)
        : window.location.protocol === 'https:';

    return {
      baseUrl,
      sessionUrl: raw.sessionUrl || `${baseUrl}/sessione`,
      viewerUrl: String(raw.viewerUrl || `${baseUrl}/apristream`).replace(/\/+$/, ''),
      api: {
        request: rawApi.request || `${baseUrl}/api/richiedi`,
        accept: rawApi.accept || `${baseUrl}/api/prendi-in-carico`,
        cancel: rawApi.cancel || `${baseUrl}/api/annulla`,
      },
      csrfToken: raw.csrfToken || metaCsrf || '',
      authenticated: raw.authenticated !== undefined ? Boolean(raw.authenticated) : true,
      canUser: raw.canUser !== undefined ? Boolean(raw.canUser) : true,
      canAdmin: raw.canAdmin !== undefined ? Boolean(raw.canAdmin) : true,
      user: {
        name: rawUser.name || raw.userName || '',
        email: rawUser.email || raw.userEmail || '',
      },
      requirePin: Boolean(raw.requirePin),
      directOpenOnAccept: Boolean(raw.directOpenOnAccept),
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
      broadcast: {
        channel: rawBroadcast.channel || 'assistenza-global',
        privateChannel: Boolean(rawBroadcast.privateChannel),
      },
    };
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

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.json().catch(() => null);
  }

  function createPeer(id, peerCfg) {
    if (typeof window.Peer !== 'function') {
      throw new Error('PeerJS non caricato (window.Peer mancante).');
    }
    const opts = {
      host: peerCfg.host,
      port: Number(peerCfg.port),
      path: peerCfg.path,
      secure: Boolean(peerCfg.secure),
      key: peerCfg.key || 'peerjs',
      config: { iceServers: peerCfg.iceServers },
    };
    return id ? new window.Peer(id, opts) : new window.Peer(opts);
  }

  function matchesEvent(eventName, target) {
    const clean = String(eventName || '').replace(/^\./, '');
    return clean === target || clean.endsWith(`\\${target}`) || clean.includes(target);
  }

  /* =========================================================================
   * 1. Web Component Utente: <screen-assist-button>
   * ========================================================================= */
  class ScreenAssistButton extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._sessionActive = false;
      this._popupRef = null;
      this._popupCheckTimer = null;
      this._channel = null;
      this._onStorage = this._handleStorage.bind(this);
      this._onMessage = this._handleWindowMessage.bind(this);
    }

    connectedCallback() {
      this._config = getConfig();
      if (this._config.canUser === false) {
        this.shadowRoot.innerHTML = '';
        return;
      }
      this._render();
      this._initSync();
    }

    disconnectedCallback() {
      if (this._channel) {
        try {
          this._channel.close();
        } catch {}
        this._channel = null;
      }
      if (this._popupCheckTimer) {
        clearInterval(this._popupCheckTimer);
        this._popupCheckTimer = null;
      }
      window.removeEventListener('storage', this._onStorage);
      window.removeEventListener('message', this._onMessage);
    }

    _initSync() {
      if (typeof BroadcastChannel !== 'undefined') {
        this._channel = new BroadcastChannel(CHANNEL_NAME);
        this._channel.onmessage = (event) => {
          const type = event.data?.type;
          if (type === 'ACTIVE' || type === 'SESSION_STARTED') {
            this._setActive(true);
          } else if (type === 'SESSION_CLOSED') {
            this._setActive(false);
          }
        };
        this._channel.postMessage({ type: 'PING' });
      }
      window.addEventListener('storage', this._onStorage);
      window.addEventListener('message', this._onMessage);

      // Check localStorage timestamp (< 10s fallback)
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === '1') {
          // Wait briefly for PONG; if no channel, trust storage
          if (!this._channel) this._setActive(true);
        }
      } catch {}
    }

    _handleWindowMessage(e) {
      if (!e.data || e.data.source !== 'screen-assist') return;
      if (e.data.type === 'SESSION_STARTED' || e.data.type === 'ACTIVE') {
        this._setActive(true);
      } else if (e.data.type === 'SESSION_CLOSED') {
        this._setActive(false);
      }
    }

    _handleStorage(e) {
      if (e.key !== STORAGE_KEY) return;
      this._setActive(e.newValue === '1');
    }

    _setActive(active) {
      this._sessionActive = Boolean(active);
      const btn = this.shadowRoot.querySelector('button');
      const labelEl = this.shadowRoot.querySelector('.sa-label');
      if (!btn || !labelEl) return;

      const defaultLabel = this.getAttribute('label') || 'Richiedi supporto';
      const activeLabel = this.getAttribute('active-label') || 'Supporto attivo (apri finestra)';

      labelEl.textContent = this._sessionActive ? activeLabel : defaultLabel;
      btn.classList.toggle('sa-btn--active', this._sessionActive);
      btn.setAttribute('aria-pressed', this._sessionActive ? 'true' : 'false');
    }

    _openPopup() {
      const cfg = getConfig();
      let targetUrl = cfg.sessionUrl;
      const displayUser = cfg.user.name || cfg.user.email || this.getAttribute('user-name') || '';
      if (displayUser) {
        try {
          const u = new URL(targetUrl, window.location.origin);
          if (!u.searchParams.has('name')) {
            u.searchParams.set('name', displayUser);
          }
          targetUrl = u.toString();
        } catch {}
      }

      const features = 'width=500,height=640,resizable=yes,scrollbars=yes';
      // Synchronous window.open inside click handler prevents popup blocking
      const win = window.open(targetUrl, 'screen_assist_session', features);
      if (win) {
        this._popupRef = win;
        this._setActive(true);
        if (this._popupCheckTimer) clearInterval(this._popupCheckTimer);
        this._popupCheckTimer = window.setInterval(() => {
          if (!this._popupRef || this._popupRef.closed) {
            clearInterval(this._popupCheckTimer);
            this._popupCheckTimer = null;
            this._popupRef = null;
            this._setActive(false);
          }
        }, 1500);
        try {
          win.focus();
        } catch {}
      }
    }

    _render() {
      const defaultLabel = this.getAttribute('label') || 'Richiedi supporto';
      this.shadowRoot.innerHTML = `
        <style>
          :host {
            display: inline-block;
            font-family: "Titillium Web", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
          }
          .sa-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            min-height: 48px;
            padding: 0 24px;
            font-family: inherit;
            font-size: 1rem;
            font-weight: 600;
            color: #ffffff;
            background-color: #0066cc;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            text-decoration: none;
            box-sizing: border-box;
            transition: background-color 0.15s ease;
          }
          .sa-btn:hover {
            background-color: #0059b3;
          }
          .sa-btn:focus-visible {
            outline: 3px solid #ffc107;
            outline-offset: 2px;
          }
          .sa-btn--active {
            background-color: #047857;
          }
          .sa-btn--active:hover {
            background-color: #065f46;
          }
          .sa-icon {
            width: 18px;
            height: 18px;
            flex-shrink: 0;
          }
        </style>
        <button type="button" class="sa-btn" aria-pressed="false">
          <svg class="sa-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="12" cy="12" r="10"></circle>
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>
          <span class="sa-label">${escapeHtml(defaultLabel)}</span>
        </button>
      `;

      this.shadowRoot.querySelector('button').addEventListener('click', () => {
        this._openPopup();
      });
    }
  }

  /* =========================================================================
   * 2. Web Component Operatore: <screen-assist-admin>
   * ========================================================================= */
  class ScreenAssistAdmin extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._isOpen = false;
      this._echoAvailable = true;
      this._statusMessage = '';
      this._usersInCoda = [];
      this._connectedUsers = [];
      this._connectingIds = {};
      this._peer = null;
      this._connections = {};
      this._echoRetryTimer = null;
    }

    connectedCallback() {
      this._config = getConfig();
      if (this._config.canAdmin === false) {
        this.shadowRoot.innerHTML = '';
        return;
      }
      this._echoAttempts = 0;
      this._render();
      this._initPeer();
      this._pollEcho();
    }

    disconnectedCallback() {
      if (this._echoRetryTimer) {
        clearTimeout(this._echoRetryTimer);
        this._echoRetryTimer = null;
      }
      this._disconnectAll();
    }

    _pollEcho() {
      if (this._subscribeEcho()) {
        return;
      }
      this._echoAttempts = (this._echoAttempts || 0) + 1;
      if (this._echoAttempts >= 4) {
        this._echoAvailable = false;
        this._renderLists();
      }
      if (this._echoAttempts < 20) {
        this._echoRetryTimer = window.setTimeout(() => this._pollEcho(), 500);
      }
    }

    _getAdminName() {
      return this._config.user.name || this._config.user.email || 'Operatore';
    }

    _initPeer() {
      if (this._peer && !this._peer.destroyed) return;
      if (typeof window.Peer !== 'function') return;
      try {
        this._peer = createPeer(undefined, this._config.peerjs);
        this._peer.on('error', (err) => {
          console.error('[screen-assist] Errore PeerJS operatore:', err);
          this._statusMessage = 'Errore di connessione al server PeerJS.';
          this._renderLists();
        });
      } catch (err) {
        console.error('[screen-assist] Inizializzazione PeerJS fallita:', err);
      }
    }

    _subscribeEcho() {
      if (!window.Echo) {
        return false;
      }

      this._echoAvailable = true;
      const { channel: channelName, privateChannel } = this._config.broadcast;
      const ch = privateChannel
        ? window.Echo.private(channelName)
        : window.Echo.channel(channelName);

      if (typeof ch.error === 'function') {
        ch.error((err) => {
          console.error('[screen-assist] Errore sottoscrizione canale Echo:', err);
          this._statusMessage =
            'Errore autorizzazione canale Echo (verifica BROADCAST_CONNECTION e Broadcast::routes).';
          this._renderLists();
        });
      }

      ch.listenToAll((eventName, data = {}) => {
        if (matchesEvent(eventName, 'NuovaRichiestaSupporto')) {
          const requestId = data.request_id || data.peer_id;
          const peerId = this._config.requirePin ? null : data.peer_id || null;
          const displayName = data.name || 'Utente Ospite';
          if (!requestId) return;

          const existsInQueue = this._usersInCoda.some(
            (u) => u.requestId === requestId || (peerId && u.peerId === peerId)
          );
          const existsActive = this._connectedUsers.some(
            (u) => u.requestId === requestId || (peerId && u.peerId === peerId)
          );

          if (!existsInQueue && !existsActive) {
            this._usersInCoda.push({
              requestId,
              peerId,
              displayName,
              formattedId: peerId ? formatCode(peerId) : null,
            });
            this._renderLists();
          }
          return;
        }

        if (
          matchesEvent(eventName, 'RichiestaPresaInCarico') ||
          matchesEvent(eventName, 'RichiestaAnnullata')
        ) {
          const targetReqId = data.request_id || null;
          const targetPeerId = data.peer_id || null;
          this._usersInCoda = this._usersInCoda.filter((u) => {
            if (targetReqId && u.requestId === targetReqId) return false;
            if (targetPeerId && u.peerId === targetPeerId) return false;
            return true;
          });
          this._renderLists();
        }
      });

      this._renderLists();
      return true;
    }

    _notifyAccept(user) {
      return postJson(
        this._config.api.accept,
        { request_id: user.requestId, peer_id: user.peerId },
        this._config.csrfToken
      ).catch((err) => {
        console.error('[screen-assist] Errore notifica presa in carico:', err);
      });
    }

    _accettaRichiesta(requestId) {
      const user = this._usersInCoda.find((u) => u.requestId === requestId);
      if (!user) return;

      // Mode 1: directOpenOnAccept (1-click)
      if (this._config.directOpenOnAccept && user.peerId && !this._config.requirePin) {
        window.open(`${this._config.viewerUrl}/${encodeURIComponent(user.peerId)}`, '_blank');
        this._notifyAccept(user);
        this._usersInCoda = this._usersInCoda.filter((u) => u.requestId !== user.requestId);
        this._renderLists();
        return;
      }

      // Mode 2a: requirePin (AnyDesk mode)
      if (this._config.requirePin || !user.peerId) {
        this._notifyAccept(user);
        this._usersInCoda = this._usersInCoda.filter((u) => u.requestId !== user.requestId);
        if (!this._connectedUsers.some((u) => u.requestId === user.requestId)) {
          this._connectedUsers.push({ ...user });
        }
        this._renderLists();
        return;
      }

      // Mode 2b: 2-step PeerJS accept
      if (!this._peer || this._peer.destroyed) this._initPeer();
      if (!this._peer) {
        this._statusMessage = 'PeerJS non disponibile.';
        this._renderLists();
        return;
      }

      this._connectingIds[user.requestId] = true;
      this._statusMessage = `Connessione a ${user.displayName} in corso...`;
      this._renderLists();

      const conn = this._peer.connect(user.peerId, {
        metadata: { adminName: this._getAdminName() },
      });

      let opened = false;

      conn.on('open', () => {
        opened = true;
        delete this._connectingIds[user.requestId];
        this._statusMessage = '';
        this._notifyAccept(user);
        this._usersInCoda = this._usersInCoda.filter((u) => u.requestId !== user.requestId);
        if (!this._connectedUsers.some((u) => u.requestId === user.requestId)) {
          this._connectedUsers.push({ ...user });
        }
        this._connections[user.requestId] = conn;
        conn.on('close', () => this._rimuoviUtente(user.requestId));
        conn.on('error', () => this._rimuoviUtente(user.requestId));
        this._renderLists();
      });

      conn.on('error', (err) => {
        console.error('[screen-assist] Errore connessione verso utente:', err);
        delete this._connectingIds[user.requestId];
        if (!opened) {
          this._statusMessage = `Impossibile connettersi a ${user.displayName}.`;
        }
        this._renderLists();
      });
    }

    _abilitaStream(requestId) {
      const user = this._connectedUsers.find((u) => u.requestId === requestId);
      if (!user) return;
      const conn = this._connections[requestId];
      if (conn && conn.open) {
        try {
          conn.send('abilita-stream');
        } catch (err) {
          console.error('[screen-assist] Errore invio abilita-stream:', err);
        }
      }
      const targetUrl =
        !this._config.requirePin && user.peerId
          ? `${this._config.viewerUrl}/${encodeURIComponent(user.peerId)}`
          : this._config.viewerUrl;
      window.open(targetUrl, '_blank');
    }

    _rimuoviUtente(requestId) {
      this._connectedUsers = this._connectedUsers.filter((u) => u.requestId !== requestId);
      if (this._connections[requestId]) {
        try {
          this._connections[requestId].close();
        } catch {}
        delete this._connections[requestId];
      }
      this._renderLists();
    }

    _disconnectAll() {
      Object.keys(this._connections).forEach((id) => {
        try {
          this._connections[id]?.close();
        } catch {}
        delete this._connections[id];
      });
      if (this._peer) {
        try {
          this._peer.destroy();
        } catch {}
        this._peer = null;
      }
    }

    _render() {
      const title = this.getAttribute('header') || 'Richieste di supporto live';
      this.shadowRoot.innerHTML = `
        <style>
          :host {
            display: block;
            font-family: "Titillium Web", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
            color: #1c2024;
            max-width: 480px;
          }
          .sa-panel {
            border: 1px solid #d1d9e0;
            border-radius: 6px;
            overflow: hidden;
            background: #ffffff;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06);
          }
          .sa-toggle {
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 12px 16px;
            margin: 0;
            background: #0066cc;
            color: #ffffff;
            border: none;
            font-family: inherit;
            font-size: 0.95rem;
            font-weight: 700;
            text-align: left;
            cursor: pointer;
          }
          .sa-toggle:hover { background: #0059b3; }
          .sa-toggle:focus-visible { outline: 3px solid #ffc107; outline-offset: -3px; }
          .sa-toggle-left { display: inline-flex; align-items: center; gap: 10px; }
          .sa-symbol { width: 18px; text-align: center; font-size: 1.2rem; line-height: 1; }
          .sa-badge {
            display: inline-flex; align-items: center; justify-content: center;
            min-width: 22px; height: 22px; padding: 0 6px; border-radius: 999px;
            background: #ffc107; color: #1c2024; font-size: 0.78rem; font-weight: 700;
          }
          .sa-body { padding: 16px; background: #ffffff; display: none; }
          .sa-body.open { display: block; }
          .sa-warn {
            padding: 10px 12px; margin-bottom: 12px; border-radius: 4px;
            background: #fff8e1; border-left: 4px solid #f59e0b; color: #78350f; font-size: 0.82rem;
          }
          .sa-status { margin-bottom: 12px; font-size: 0.82rem; color: #0059b3; font-weight: 600; }
          .sa-section + .sa-section { margin-top: 20px; }
          .sa-section-head {
            display: flex; align-items: baseline; gap: 6px;
            padding-bottom: 6px; margin-bottom: 10px; border-bottom: 1px solid #e6e9ec;
          }
          .sa-title { margin: 0; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; }
          .sa-title--queue { color: #b45309; }
          .sa-title--active { color: #475569; }
          .sa-count { font-size: 0.75rem; color: #64748b; }
          .sa-list { display: flex; flex-direction: column; border-radius: 6px; padding: 4px 10px; }
          .sa-list--queue { background: #fffbeb; border: 1px solid #fde68a; }
          .sa-list--active { background: #f8fafc; border: 1px solid #e2e8f0; }
          .sa-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; }
          .sa-row + .sa-row { border-top: 1px solid #e2e8f0; }
          .sa-info { display: flex; flex-direction: column; min-width: 0; }
          .sa-name { font-size: 0.875rem; font-weight: 600; color: #0f172a; word-break: break-word; }
          .sa-code { font-size: 0.78rem; color: #475569; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
          .sa-pin { font-size: 0.78rem; color: #9a3412; font-style: italic; }
          .sa-actions { display: flex; gap: 6px; flex-shrink: 0; }
          .sa-btn {
            font-family: inherit; font-size: 0.78rem; font-weight: 600;
            padding: 6px 12px; border-radius: 4px; border: 1px solid transparent; cursor: pointer; white-space: nowrap;
          }
          .sa-btn--accept { background: #059669; color: #fff; }
          .sa-btn--accept:hover:not(:disabled) { background: #047857; }
          .sa-btn--accept:disabled { background: #cbd5e1; color: #475569; cursor: not-allowed; }
          .sa-btn--stream { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
          .sa-btn--stream:hover { background: #d1fae5; }
          .sa-btn--close { background: #fff1f2; color: #be123c; border-color: #fecdd3; }
          .sa-btn--close:hover { background: #ffe4e6; }
          .sa-empty { margin: 0; padding: 12px 0; text-align: center; font-size: 0.8rem; color: #64748b; font-style: italic; }
        </style>
        <section class="sa-panel" aria-label="Pannello richieste di supporto live">
          <button type="button" class="sa-toggle" aria-expanded="false">
            <span class="sa-toggle-left">
              <span class="sa-symbol" aria-hidden="true">+</span>
              <span>${escapeHtml(title)}</span>
            </span>
            <span class="sa-badge" style="display:none">0</span>
          </button>
          <div class="sa-body">
            <div class="sa-warn" style="display:none">
              Laravel Echo non rilevato (window.Echo). Le richieste in tempo reale non sono attive.
            </div>
            <div class="sa-status" style="display:none" role="status" aria-live="polite"></div>

            <div class="sa-section">
              <div class="sa-section-head">
                <h4 class="sa-title sa-title--queue">RICHIESTE IN CODA</h4>
                <span class="sa-count" data-queue-count>(0)</span>
              </div>
              <div data-queue-container></div>
            </div>

            <div class="sa-section">
              <div class="sa-section-head">
                <h4 class="sa-title sa-title--active">LE TUE SESSIONI ATTIVE</h4>
                <span class="sa-count" data-active-count>(0)</span>
              </div>
              <div data-active-container></div>
            </div>
          </div>
        </section>
      `;

      const toggleBtn = this.shadowRoot.querySelector('.sa-toggle');
      const body = this.shadowRoot.querySelector('.sa-body');
      const symbol = this.shadowRoot.querySelector('.sa-symbol');

      toggleBtn.addEventListener('click', () => {
        this._isOpen = !this._isOpen;
        body.classList.toggle('open', this._isOpen);
        toggleBtn.setAttribute('aria-expanded', this._isOpen ? 'true' : 'false');
        symbol.textContent = this._isOpen ? '−' : '+';
      });

      this.shadowRoot.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const reqId = btn.getAttribute('data-req-id');
        if (action === 'accept') this._accettaRichiesta(reqId);
        if (action === 'stream') this._abilitaStream(reqId);
        if (action === 'close') this._rimuoviUtente(reqId);
      });

      this._renderLists();
    }

    _renderLists() {
      const root = this.shadowRoot;
      if (!root) return;

      const badge = root.querySelector('.sa-badge');
      badge.textContent = String(this._usersInCoda.length);
      badge.style.display = this._usersInCoda.length > 0 ? 'inline-flex' : 'none';

      const warn = root.querySelector('.sa-warn');
      warn.style.display = this._echoAvailable ? 'none' : 'block';

      const status = root.querySelector('.sa-status');
      status.textContent = this._statusMessage;
      status.style.display = this._statusMessage ? 'block' : 'none';

      root.querySelector('[data-queue-count]').textContent = `(${this._usersInCoda.length})`;
      root.querySelector('[data-active-count]').textContent = `(${this._connectedUsers.length})`;

      const queueContainer = root.querySelector('[data-queue-container]');
      if (this._usersInCoda.length === 0) {
        queueContainer.innerHTML = '<p class="sa-empty">Nessuna richiesta di assistenza in sospeso.</p>';
      } else {
        queueContainer.innerHTML = `<div class="sa-list sa-list--queue">${this._usersInCoda
          .map((u) => {
            const busy = Boolean(this._connectingIds[u.requestId]);
            const codeLine =
              !this._config.requirePin && u.formattedId
                ? `<span class="sa-code">Codice: ${escapeHtml(u.formattedId)}</span>`
                : `<span class="sa-pin">PIN richiesto all'utente</span>`;
            return `
              <div class="sa-row">
                <div class="sa-info">
                  <span class="sa-name">${escapeHtml(u.displayName)}</span>
                  ${codeLine}
                </div>
                <button type="button" class="sa-btn sa-btn--accept" data-action="accept" data-req-id="${escapeHtml(u.requestId)}" ${busy ? 'disabled' : ''}>
                  ${busy ? 'Connessione...' : 'Prendi in carico'}
                </button>
              </div>
            `;
          })
          .join('')}</div>`;
      }

      const activeContainer = root.querySelector('[data-active-container]');
      if (this._connectedUsers.length === 0) {
        activeContainer.innerHTML = '<p class="sa-empty">Nessuna sessione attiva.</p>';
      } else {
        activeContainer.innerHTML = `<div class="sa-list sa-list--active">${this._connectedUsers
          .map((u) => {
            const codeLine =
              !this._config.requirePin && u.formattedId
                ? `<span class="sa-code">Codice: ${escapeHtml(u.formattedId)}</span>`
                : `<span class="sa-pin">PIN richiesto all'utente</span>`;
            return `
              <div class="sa-row">
                <div class="sa-info">
                  <span class="sa-name">${escapeHtml(u.displayName)}</span>
                  ${codeLine}
                </div>
                <div class="sa-actions">
                  <button type="button" class="sa-btn sa-btn--stream" data-action="stream" data-req-id="${escapeHtml(u.requestId)}">Abilita Stream</button>
                  <button type="button" class="sa-btn sa-btn--close" data-action="close" data-req-id="${escapeHtml(u.requestId)}">Chiudi</button>
                </div>
              </div>
            `;
          })
          .join('')}</div>`;
      }
    }
  }

  if (!customElements.get('screen-assist-button')) {
    customElements.define('screen-assist-button', ScreenAssistButton);
  }
  if (!customElements.get('screen-assist-admin')) {
    customElements.define('screen-assist-admin', ScreenAssistAdmin);
  }
})();

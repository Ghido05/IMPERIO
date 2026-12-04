const WebSocket = require('ws');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * Controller OBS WebSocket v5 (nativo in OBS 28–32+, zero plugin richiesti).
 * Gestisce connessione automatica, autenticazione SHA-256, elenco scene,
 * cambio scena, stato/controllo registrazione e snapshot anteprima su richiesta.
 */
class ObsController {
  constructor({ configPath, onStateChange }) {
    this.configPath = configPath;
    this.onStateChange = typeof onStateChange === 'function' ? onStateChange : () => {};

    this.config = this.loadConfig();
    this.ws = null;
    this.reconnectTimer = null;
    this.recordSyncTimer = null;
    this.pendingRequests = new Map();
    this.requestSeq = 1;
    this.destroyed = false;

    // Cache breve per GetSourceScreenshot (condivisa tra eventuali più dispositivi)
    this.screenshotCache = { imageData: null, sceneName: '', ts: 0 };
    this.screenshotInFlight = null;

    this.state = {
      connected: false,
      connecting: false,
      authError: '',
      lastError: '',
      currentScene: '',
      scenes: [],
      recording: false,
      recordingPaused: false,
      recordingDurationMs: 0,
      recordingStartedAt: 0,
    };
  }

  loadConfig() {
    const defaults = {
      enabled: true,
      host: '127.0.0.1',
      port: 4455,
      password: '',
    };
    try {
      if (this.configPath && fs.existsSync(this.configPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf-8'));
        return {
          enabled: parsed.enabled !== false,
          host: typeof parsed.host === 'string' && parsed.host.trim() ? parsed.host.trim() : '127.0.0.1',
          port: Number(parsed.port) || 4455,
          password: typeof parsed.password === 'string' ? parsed.password : '',
        };
      }
    } catch (err) {
      console.error('[OBS] Errore lettura configurazione:', err);
    }
    return defaults;
  }

  saveConfig() {
    try {
      if (this.configPath) {
        fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
        fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf-8');
      }
    } catch (err) {
      console.error('[OBS] Errore salvataggio configurazione:', err);
    }
  }

  getPublicState() {
    let liveDurationMs = this.state.recordingDurationMs;
    if (this.state.recording && !this.state.recordingPaused && this.state.recordingStartedAt > 0) {
      liveDurationMs = Math.max(0, Date.now() - this.state.recordingStartedAt);
    }

    return {
      connected: this.state.connected,
      connecting: this.state.connecting,
      authError: this.state.authError,
      lastError: this.state.lastError,
      currentScene: this.state.currentScene,
      scenes: this.state.scenes,
      recording: this.state.recording,
      recordingPaused: this.state.recordingPaused,
      recordingDurationMs: liveDurationMs,
      config: {
        enabled: this.config.enabled,
        host: this.config.host,
        port: this.config.port,
        hasPassword: Boolean(this.config.password),
      },
    };
  }

  emitState() {
    this.onStateChange(this.getPublicState());
  }

  start() {
    this.destroyed = false;
    if (this.config.enabled) {
      this.connect();
    }
  }

  stop() {
    this.destroyed = true;
    this.clearTimers();
    this.closeSocket();
  }

  updateConfig(partial = {}) {
    const next = { ...this.config };
    if (typeof partial.enabled === 'boolean') next.enabled = partial.enabled;
    if (typeof partial.host === 'string' && partial.host.trim()) next.host = partial.host.trim();
    if (partial.port !== undefined) {
      const parsedPort = parseInt(String(partial.port), 10);
      if (!Number.isNaN(parsedPort) && parsedPort > 0 && parsedPort <= 65535) {
        next.port = parsedPort;
      }
    }
    if (typeof partial.password === 'string') {
      // Consente di lasciare invariata la password solo se partial.keepPassword === true
      if (!partial.keepPassword) {
        next.password = partial.password.trim();
      }
    }

    this.config = next;
    this.saveConfig();

    this.state.authError = '';
    this.state.lastError = '';
    this.clearTimers();
    this.closeSocket();

    if (this.config.enabled) {
      this.connect();
    } else {
      this.state.connected = false;
      this.state.connecting = false;
      this.emitState();
    }

    return this.getPublicState();
  }

  clearTimers() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.recordSyncTimer) {
      clearInterval(this.recordSyncTimer);
      this.recordSyncTimer = null;
    }
  }

  closeSocket() {
    for (const [, pending] of this.pendingRequests) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Connessione OBS chiusa'));
    }
    this.pendingRequests.clear();

    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try {
        sock.removeAllListeners();
        sock.on('error', () => {});
        if (sock.readyState === WebSocket.CONNECTING) {
          sock.terminate();
        } else {
          sock.close();
        }
      } catch {}
    }
  }

  scheduleReconnect(delayMs = 4000) {
    if (this.destroyed || !this.config.enabled || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  connect() {
    if (this.destroyed || !this.config.enabled) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.state.connecting = true;
    this.emitState();

    const url = `ws://${this.config.host}:${this.config.port}`;
    let ws;
    try {
      ws = new WebSocket(url, { handshakeTimeout: 3000 });
    } catch (err) {
      this.state.connecting = false;
      this.state.connected = false;
      this.state.lastError = err.message;
      this.emitState();
      this.scheduleReconnect(4000);
      return;
    }

    this.ws = ws;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf-8'));
        this.handleMessage(msg);
      } catch (err) {
        console.error('[OBS] Errore parsing messaggio:', err);
      }
    });

    ws.on('close', (code) => {
      if (this.ws === ws) {
        this.ws = null;
      }
      if (this.recordSyncTimer) {
        clearInterval(this.recordSyncTimer);
        this.recordSyncTimer = null;
      }
      for (const [, pending] of this.pendingRequests) {
        clearTimeout(pending.timer);
        pending.reject(new Error('OBS disconnesso'));
      }
      this.pendingRequests.clear();

      this.state.connected = false;
      this.state.connecting = false;

      if (code === 4009) {
        this.state.authError = 'Password OBS WebSocket errata (controlla in OBS → Strumenti → Impostazioni server WebSocket).';
      } else if (code === 4008) {
        this.state.authError = 'Autenticazione OBS fallita.';
      }

      this.emitState();

      // Se la password è sbagliata, rallenta i tentativi per non spammare OBS
      this.scheduleReconnect(code === 4009 ? 15000 : 4000);
    });

    ws.on('error', (err) => {
      if (!err) return;
      if (err.code === 'ECONNREFUSED') {
        this.state.lastError = `OBS non raggiungibile su ${this.config.host}:${this.config.port} (verifica che OBS sia aperto e Server WebSocket abilitato).`;
      } else {
        this.state.lastError = err.message || 'Errore connessione OBS';
      }
    });
  }

  computeAuth(challenge, salt) {
    const secretHash = crypto
      .createHash('sha256')
      .update(`${this.config.password || ''}${salt}`)
      .digest('base64');
    return crypto
      .createHash('sha256')
      .update(`${secretHash}${challenge}`)
      .digest('base64');
  }

  handleMessage(msg) {
    if (!msg || typeof msg.op !== 'number') return;

    // Op 0: Hello
    if (msg.op === 0) {
      const identifyPayload = {
        rpcVersion: 1,
        // General (1) | Scenes (4) | Outputs (64) = 69
        eventSubscriptions: 69,
      };

      const auth = msg.d?.authentication;
      if (auth && auth.challenge && auth.salt) {
        identifyPayload.authentication = this.computeAuth(auth.challenge, auth.salt);
      }

      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ op: 1, d: identifyPayload }));
      }
      return;
    }

    // Op 2: Identified
    if (msg.op === 2) {
      this.state.connected = true;
      this.state.connecting = false;
      this.state.authError = '';
      this.state.lastError = '';
      this.emitState();
      this.refreshAll().catch(() => {});

      if (this.recordSyncTimer) clearInterval(this.recordSyncTimer);
      this.recordSyncTimer = setInterval(() => {
        if (this.state.connected && this.state.recording) {
          this.refreshRecordStatus().catch(() => {});
        }
      }, 10000);
      return;
    }

    // Op 5: Event
    if (msg.op === 5 && msg.d) {
      const { eventType, eventData } = msg.d;
      if (eventType === 'CurrentProgramSceneChanged' && eventData?.sceneName) {
        this.state.currentScene = eventData.sceneName;
        this.screenshotCache.ts = 0; // invalida cache screenshot al cambio scena
        this.emitState();
      } else if (
        eventType === 'SceneListChanged' ||
        eventType === 'SceneCreated' ||
        eventType === 'SceneRemoved' ||
        eventType === 'SceneNameChanged'
      ) {
        this.refreshSceneList().catch(() => {});
      } else if (eventType === 'RecordStateChanged') {
        const outputState = eventData?.outputState || '';
        if (typeof eventData?.outputActive === 'boolean') {
          this.state.recording = eventData.outputActive;
        }
        if (outputState === 'OBS_WEBSOCKET_OUTPUT_PAUSED') {
          this.state.recordingPaused = true;
        } else if (outputState === 'OBS_WEBSOCKET_OUTPUT_RESUMED') {
          this.state.recordingPaused = false;
        } else if (outputState === 'OBS_WEBSOCKET_OUTPUT_STARTED') {
          this.state.recording = true;
          this.state.recordingPaused = false;
          this.state.recordingDurationMs = 0;
          this.state.recordingStartedAt = Date.now();
        } else if (outputState === 'OBS_WEBSOCKET_OUTPUT_STOPPED') {
          this.state.recording = false;
          this.state.recordingPaused = false;
          this.state.recordingDurationMs = 0;
          this.state.recordingStartedAt = 0;
        }
        this.emitState();
        this.refreshRecordStatus().catch(() => {});
      }
      return;
    }

    // Op 7: RequestResponse
    if (msg.op === 7 && msg.d?.requestId) {
      const pending = this.pendingRequests.get(msg.d.requestId);
      if (pending) {
        this.pendingRequests.delete(msg.d.requestId);
        clearTimeout(pending.timer);
        if (msg.d.requestStatus?.result) {
          pending.resolve(msg.d.responseData || {});
        } else {
          const comment = msg.d.requestStatus?.comment || `OBS error code ${msg.d.requestStatus?.code}`;
          pending.reject(new Error(comment));
        }
      }
    }
  }

  sendRequest(requestType, requestData = undefined, timeoutMs = 4000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.state.connected) {
      return Promise.reject(new Error('OBS non connesso'));
    }

    const requestId = `imp_${this.requestSeq++}_${Date.now()}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error(`Timeout richiesta OBS (${requestType})`));
      }, timeoutMs);

      this.pendingRequests.set(requestId, { resolve, reject, timer });

      const payload = {
        op: 6,
        d: {
          requestType,
          requestId,
          ...(requestData ? { requestData } : {}),
        },
      };

      try {
        this.ws.send(JSON.stringify(payload));
      } catch (err) {
        this.pendingRequests.delete(requestId);
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  async refreshAll() {
    await Promise.allSettled([this.refreshSceneList(), this.refreshRecordStatus()]);
  }

  async refreshSceneList() {
    const res = await this.sendRequest('GetSceneList');
    const rawScenes = Array.isArray(res.scenes) ? res.scenes : [];
    // OBS restituisce le scene dal basso verso l'alto; invertiamo per rispecchiare l'ordine visivo in OBS
    this.state.scenes = [...rawScenes].reverse().map((s) => s.sceneName).filter(Boolean);
    if (typeof res.currentProgramSceneName === 'string') {
      this.state.currentScene = res.currentProgramSceneName;
    }
    this.emitState();
  }

  async refreshRecordStatus() {
    const res = await this.sendRequest('GetRecordStatus');
    this.state.recording = Boolean(res.outputActive);
    this.state.recordingPaused = Boolean(res.outputPaused);
    const dur = Number(res.outputDuration) || 0;
    this.state.recordingDurationMs = dur;
    this.state.recordingStartedAt =
      this.state.recording && !this.state.recordingPaused ? Date.now() - dur : 0;
    this.emitState();
  }

  async setScene(sceneName) {
    if (!sceneName) throw new Error('Nome scena mancante');
    await this.sendRequest('SetCurrentProgramScene', { sceneName });
    this.state.currentScene = sceneName;
    this.screenshotCache.ts = 0;
    this.emitState();
    return this.getPublicState();
  }

  async controlRecord(action) {
    if (action === 'start') {
      await this.sendRequest('StartRecord');
    } else if (action === 'stop') {
      await this.sendRequest('StopRecord');
    } else if (action === 'togglePause') {
      await this.sendRequest('ToggleRecordPause');
    } else {
      await this.sendRequest('ToggleRecord');
    }
    await this.refreshRecordStatus().catch(() => {});
    return this.getPublicState();
  }

  async getProgramScreenshot({ width = 768, height = 432, quality = 62 } = {}) {
    if (!this.state.connected) {
      throw new Error('OBS non connesso');
    }

    const targetScene = this.state.currentScene || this.state.scenes[0];
    if (!targetScene) {
      throw new Error('Nessuna scena attiva in OBS');
    }

    const now = Date.now();
    if (
      this.screenshotCache.imageData &&
      this.screenshotCache.sceneName === targetScene &&
      now - this.screenshotCache.ts < 350
    ) {
      return {
        imageData: this.screenshotCache.imageData,
        sceneName: targetScene,
        ts: this.screenshotCache.ts,
      };
    }

    if (this.screenshotInFlight) {
      return this.screenshotInFlight;
    }

    this.screenshotInFlight = this.sendRequest(
      'GetSourceScreenshot',
      {
        sourceName: targetScene,
        imageFormat: 'jpg',
        imageWidth: width,
        imageHeight: height,
        imageCompressionQuality: quality,
      },
      3500
    )
      .then((res) => {
        const result = {
          imageData: res.imageData || '',
          sceneName: targetScene,
          ts: Date.now(),
        };
        this.screenshotCache = result;
        return result;
      })
      .finally(() => {
        this.screenshotInFlight = null;
      });

    return this.screenshotInFlight;
  }
}

module.exports = { ObsController };

// =========================================================================
// MOTORE AUDIO PROCEDURALE — BATTAGLIA NAVALE (IMPERIO IX)
// Effetti Web Audio sintetizzati in tempo reale (zero file esterni):
// sparo cannone, splash acqua, tesoro isola, forziere bonus, scoglio,
// sonar + fanfara sottomarino, conferma e errore risposta lista.
// Suona SOLO sulla finestra Relatore / Sandbox.
// =========================================================================

class BattleshipSoundFXEngine {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const mode = new URLSearchParams(window.location.search).get('mode');
    if (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'ipad' ||
      mode === 'obs-remote'
    ) {
      return null;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Splash leggero sull'acqua */
  playWaterSplash() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.02);

    const dur = 0.45;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + dur);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);

    // Goccia/plop
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    og.gain.setValueAtTime(0.001, now + 0.02);
    og.gain.linearRampToValueAtTime(0.18, now + 0.04);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now + 0.02);
    osc.stop(now + 0.18);
  }

  /** Scoperta Isola (e doppia fanfara brillante se contiene uno o più forzieri!) */
  playIslandTreasure(hasChest: boolean) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.02);

    const notes = hasChest
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : [440, 554.37, 659.25, 880];

    notes.forEach((freq, i) => {
      const start = now + i * (hasChest ? 0.065 : 0.07);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = hasChest ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(hasChest ? 0.26 : 0.22, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + (hasChest ? 0.75 : 0.5));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + (hasChest ? 0.8 : 0.55));
    });
  }

  /** Impatto sullo scoglio: colpo sordo + discesa di avvertimento */
  playRockPenalty() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.02);

    // Rumble / crunch
    const dur = 0.38;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.22));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + dur);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);

    // Dissonanza discendente
    [196, 138.59].forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, t + 0.45);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(750, t);
      f.frequency.exponentialRampToValueAtTime(160, t + 0.45);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(f);
      f.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  /** Sottomarino trovato (+7.000 punti!): Ping Sonar + Esplosione + Fanfara epica */
  playSubmarineFound() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.02);

    // Doppio ping sonar
    [0, 0.16].forEach((offset) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1320, now + offset);
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.2, now + offset + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.35);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.38);
    });

    // Fanfara trionfale
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093];
    chord.forEach((freq, i) => {
      const t = now + 0.25 + i * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i < 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.5);
    });
  }

  /** Risposta in lista corretta (più squillante per 5 colpi, media per 3, dolce per 2) */
  playListCorrect(shots: number) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.02);
    const notes =
      shots >= 5
        ? [587.33, 739.99, 880, 1174.66, 1479.98]
        : shots >= 3
          ? [523.25, 659.25, 783.99, 1046.5]
          : [440, 554.37, 659.25];

    notes.forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  /** Transizione morbida allo zoom tabellone */
  playBoardZoom() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.02);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.25);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Risposta non in lista */
  playListWrong() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.02);
    [165, 123.47].forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.45);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(800, t);
      f.frequency.exponentialRampToValueAtTime(160, t + 0.45);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(f);
      f.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }
}

export const battleshipSoundFX = new BattleshipSoundFXEngine();

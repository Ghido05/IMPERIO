import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useGameData } from './context/GameDataContext';
import { assetUrl } from './lib/assetUrl';
import { resolveGameSlots, getModuleMeta } from './lib/gameRegistry';
import { useSyncedState } from './hooks/useSyncedState';

interface SpiegazioneData {
  src?: string;
  videoUrl?: string;
  sfondo?: string;
  sfondoSpiegazione?: string;
  titolo?: string;
  sottotitolo?: string;
  slideId?: string;
  audioUrl?: string;
  fase1Titolo?: string;
  fase2Titolo?: string;
  fase3Titolo?: string;
  gioco1Titolo?: string;
  gioco2Titolo?: string;
  gioco3Titolo?: string;
  gioco4Titolo?: string;
  gioco5Titolo?: string;
}

interface SpiegazioneFasiBoardProps {
  interactive?: boolean;
  revealAll?: boolean;
  isPresenter?: boolean;
}

// =========================================================================
// MOTORE EFFETTI SONORI PROCEDURALI (Web Audio API nativo a bassissima latenza)
// =========================================================================
class SoundFXEngine {
  private ctx: AudioContext | null = null;

  public resume() {
    this.getContext();
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioCtx();
      } catch (e) {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Rintocco cristallino "Tin" / Chime metallico brillante per le frecce e le righe delta.
   * Frequenze ottimizzate (1kHz - 2.6kHz) per massima chiarezza e volume pieno.
   */
  playArrowTin() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.05);

    const masterGain = ctx.createGain();
    // Attacco rapido senza click (4ms) e decadimento naturale (360ms) con volume pieno
    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.gain.linearRampToValueAtTime(0.45, now + 0.004);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    masterGain.connect(ctx.destination);

    // Armoniche di campanella / sonaglio metallico nitido (C6, G6, C7, E7)
    const harmonics = [1046.5, 1567.98, 2093.0, 2637.02];
    const weights = [0.55, 0.35, 0.25, 0.12];

    harmonics.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      oscGain.gain.setValueAtTime(weights[idx], now);

      osc.connect(oscGain);
      oscGain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.38);
    });
  }

  /**
   * Suono olografico moderno per l'attivazione dei box di intestazione fase / pill header
   */
  playBoxActivation() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.05);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.16);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(450, now);
    filter.frequency.exponentialRampToValueAtTime(3200, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.30);
  }

  /**
   * Rintocco morbido e luccicante per i pod Monete, Bonus e Avatar Prescelti
   */
  playRewardChime() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.05);

    const notes = [1318.51, 1760.0, 2093.0]; // E6, A6, C7
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);

      gain.gain.setValueAtTime(0.001, now + i * 0.07);
      gain.gain.linearRampToValueAtTime(0.25, now + i * 0.07 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.07 + 0.38);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.40);
    });
  }

  /**
   * Suono profondo ed energico per l'innalzamento dei blocchi del podio
   */
  playPodiumRise() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.05);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(90, now);
    osc.frequency.exponentialRampToValueAtTime(185, now + 0.25);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(850, now + 0.25);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.40);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  /**
   * Accordo trionfale per la rivelazione del Trofeo / Fase finale
   */
  playTrophyVictory() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = Math.max(ctx.currentTime, 0.05);

    // Accordo C Maggiore epico brillante (C5, E5, G5, C6)
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.05);

      gain.gain.setValueAtTime(0.001, now + idx * 0.05);
      gain.gain.linearRampToValueAtTime(0.24, now + idx * 0.05 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.05 + 0.70);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 0.75);
    });
  }
}

const soundFX = new SoundFXEngine();

// Mappatura deterministica dei punti di cue audio per sincronizzazione perfetta
const SFX_CUES = [
  { id: 'fase1_box', time: 2.6, scene: 'fasi' as const, play: () => soundFX.playBoxActivation() },
  { id: 'fase1_a1', time: 6.4, scene: 'fasi' as const, play: () => soundFX.playArrowTin() },
  { id: 'fase1_a2', time: 7.8, scene: 'fasi' as const, play: () => soundFX.playArrowTin() },
  { id: 'fase1_bottom', time: 9.2, scene: 'fasi' as const, play: () => soundFX.playRewardChime() },
  { id: 'fase2_box', time: 11.0, scene: 'fasi' as const, play: () => soundFX.playBoxActivation() },
  { id: 'fase2_a1', time: 14.6, scene: 'fasi' as const, play: () => soundFX.playArrowTin() },
  { id: 'fase2_a2', time: 15.6, scene: 'fasi' as const, play: () => soundFX.playArrowTin() },
  { id: 'fase2_coins', time: 17.3, scene: 'fasi' as const, play: () => soundFX.playRewardChime() },
  { id: 'fase2_bonus', time: 19.5, scene: 'fasi' as const, play: () => soundFX.playRewardChime() },
  { id: 'fase3_box', time: 22.7, scene: 'fasi' as const, play: () => soundFX.playBoxActivation() },
  { id: 'fase3_a1', time: 24.8, scene: 'fasi' as const, play: () => soundFX.playArrowTin() },
  { id: 'fase3_trophy', time: 27.0, scene: 'fasi' as const, play: () => soundFX.playTrophyVictory() },
  { id: 'term_header', time: 29.8, scene: 'termopili' as const, play: () => soundFX.playBoxActivation() },
  { id: 'term_p1', time: 32.8, scene: 'termopili' as const, play: () => soundFX.playPodiumRise() },
  { id: 'term_p1_avatars', time: 34.0, scene: 'termopili' as const, play: () => soundFX.playRewardChime() },
  { id: 'term_p2', time: 37.8, scene: 'termopili' as const, play: () => soundFX.playPodiumRise() },
  { id: 'term_delta_1', time: 41.2, scene: 'termopili' as const, play: () => soundFX.playArrowTin() },
  { id: 'term_delta_2', time: 42.8, scene: 'termopili' as const, play: () => soundFX.playArrowTin() },
  { id: 'term_delta_3', time: 44.5, scene: 'termopili' as const, play: () => soundFX.playArrowTin() },
  { id: 'term_p3', time: 47.4, scene: 'termopili' as const, play: () => soundFX.playPodiumRise() },
  { id: 'term_p3_avatars', time: 48.0, scene: 'termopili' as const, play: () => soundFX.playRewardChime() },
];

export default function SpiegazioneFasiBoard({
  interactive = true,
  revealAll = false,
  isPresenter,
}: SpiegazioneFasiBoardProps) {
  const data = useGameData<SpiegazioneData>();
  const slideId = data?.slideId || 'box0_spiegazione';
  const customSfondo = data?.sfondo || data?.sfondoSpiegazione;
  const [idbTick, setIdbTick] = useState(0);

  useEffect(() => {
    const onIdbLoaded = () => setIdbTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', onIdbLoaded);
    return () => window.removeEventListener('idb-file-loaded', onIdbLoaded);
  }, []);

  const customSfondoUrl = useMemo(
    () => (customSfondo ? assetUrl(customSfondo) : ''),
    [customSfondo, idbTick]
  );

  const isCustomSfondoVideo = useMemo(() => {
    if (!customSfondo) return false;
    const lower = customSfondo.trim().toLowerCase();
    if (lower.startsWith('data:video/')) return true;
    if (lower.startsWith('idb://')) {
      const m = lower.match(/[?&]name=([^&]+)/);
      if (m) {
        try {
          return /\.(mp4|webm|mov|mkv|m4v)$/.test(decodeURIComponent(m[1]).toLowerCase());
        } catch {
          return /\.(mp4|webm|mov|mkv|m4v)$/.test(m[1]);
        }
      }
    }
    return /\.(mp4|webm|mov|mkv|m4v)$/.test(lower.split('?')[0]);
  }, [customSfondo]);

  // File audio pulito solo voce (spiegazione_fasi_audio.mp3)
  const audioSrc = useMemo(() => {
    const rawUrl = data?.audioUrl || '/Audio/spiegazione_fasi_audio.mp3';
    return assetUrl(rawUrl);
  }, [data?.audioUrl]);

  // Configurazione setup condivisa con fallback su localStorage
  const setupConfig = useMemo(() => {
    try {
      const raw = localStorage.getItem('imperio_quiz_setup_config_v1');
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return null;
  }, []);

  const fase1Title = data?.fase1Titolo || setupConfig?.box0?.fase1Titolo || 'PRODROMI DELLO SCONTRO';
  const fase2Title = data?.fase2Titolo || setupConfig?.box0?.fase2Titolo || 'CORSA AGLI EQUIPAGGIAMENTI';
  const fase3Title = data?.fase3Titolo || setupConfig?.box0?.fase3Titolo || 'TERMOPILI APOCALITTICHE';

  // Giochi risolti dinamicamente dal registro modulare (100% retrocompatibile con IMPERIO VIII)
  const resolvedPhaseGames = useMemo(() => {
    const hasCustomSlots = Array.isArray(setupConfig?.gameSlots);
    const slots = setupConfig ? resolveGameSlots(setupConfig) : [];
    if (!hasCustomSlots && slots.length === 5) {
      // Preserva esattamente gli override di box0 / data per IMPERIO VIII
      return {
        fase1: [
          {
            badge: 'G1',
            title:
              data?.gioco1Titolo ||
              setupConfig?.box0?.gioco1Titolo ||
              setupConfig?.gioco1?.titolo ||
              'IL MIO NOME È NESSUNO',
          },
          {
            badge: 'G2',
            title:
              data?.gioco2Titolo ||
              setupConfig?.box0?.gioco2Titolo ||
              setupConfig?.gioco2?.titolo ||
              'GIOCO A CLASSIFICA',
          },
        ],
        fase2: [
          {
            badge: 'G3',
            title:
              data?.gioco3Titolo ||
              setupConfig?.box0?.gioco3Titolo ||
              setupConfig?.gioco3?.titolo ||
              'PASSWORD',
          },
          {
            badge: 'G4',
            title:
              data?.gioco4Titolo ||
              setupConfig?.box0?.gioco4Titolo ||
              setupConfig?.gioco4?.titolo ||
              'FRASE TEMPO',
          },
        ],
        fase3: [
          {
            badge: 'FINALE',
            title:
              data?.gioco5Titolo ||
              setupConfig?.box0?.gioco5Titolo ||
              setupConfig?.gioco5?.titolo ||
              'TERMOPILI APOCALITTICHE',
          },
        ],
      };
    }

    const fase1: Array<{ badge: string; title: string }> = [];
    const fase2: Array<{ badge: string; title: string }> = [];
    const fase3: Array<{ badge: string; title: string }> = [];

    slots.forEach((slot, idx) => {
      const meta = getModuleMeta(slot.moduleType);
      const title = (slot.titolo || meta.name).toUpperCase();
      const phase = slot.phase || meta.defaultPhase;
      const badge = phase === 3 && slot.moduleType === 'finale_squadre' ? 'FINALE' : `G${idx + 1}`;
      if (phase === 1) fase1.push({ badge, title });
      else if (phase === 2) fase2.push({ badge, title });
      else fase3.push({ badge, title });
    });

    return { fase1, fase2, fase3 };
  }, [
    setupConfig,
    data?.gioco1Titolo,
    data?.gioco2Titolo,
    data?.gioco3Titolo,
    data?.gioco4Titolo,
    data?.gioco5Titolo,
  ]);

  // Identificazione modalità Relatore vs Schermo Pubblico
  const isPresenterMode = useMemo(() => {
    if (isPresenter !== undefined) return isPresenter;
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('sandbox') === 'true') return true;
    if (
      params.get('mode') === 'games' ||
      params.get('mode') === 'scores' ||
      params.get('project') === 'true'
    ) {
      return false;
    }
    return true;
  }, [isPresenter]);

  // Sincronizzazione degli stati tra finestre tramite IPC
  const [isPlaying, setIsPlaying] = useSyncedState<boolean>(
    `playstate_${slideId}_playing`,
    false
  );
  const [manualStep, setManualStep] = useSyncedState<number>(
    `playstate_${slideId}_step`,
    revealAll ? 7 : 0
  );
  const [isAllRevealed, setIsAllRevealed] = useSyncedState<boolean>(
    `playstate_${slideId}_revealed`,
    revealAll
  );

  // Scena attiva condivisa tra tutte le finestre ('fasi' per Parte 1, 'termopili' per Parte 2)
  const [activeScene, setActiveScene] = useSyncedState<'fasi' | 'termopili'>(
    `playstate_${slideId}_scene`,
    'fasi'
  );

  // Sincronizzazione del seek temporale tra tutte le finestre
  const [seekTrigger, setSeekTrigger] = useSyncedState<{ time: number; timestamp: number } | null>(
    `playstate_${slideId}_seek`,
    null
  );

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(49.58);
  const shouldMuteAudio = !isPresenterMode;
  const [isMuted, setIsMuted] = useState(shouldMuteAudio);

  useEffect(() => {
    setIsMuted(!isPresenterMode);
  }, [isPresenterMode]);
  const [showControls, setShowControls] = useState(true);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hideControlsTimer = useRef<NodeJS.Timeout | null>(null);
  const playedSoundsRef = useRef<Set<string>>(new Set());
  const isSeekingRef = useRef<boolean>(false);

  // Pulizia e stop immediato dell'audio all'unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
    };
  }, []);

  // Sincronizza audio play/pause con lo stato condiviso isPlaying
  useEffect(() => {
    if (!interactive) return;
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.play().catch((err) => {
        console.warn('Autoplay audio intercettato:', err);
      });
    } else {
      audio.pause();
    }
  }, [isPlaying, interactive]);

  // Commutazione automatica della scena in base al timestamp durante la riproduzione
  useEffect(() => {
    if (isPlaying) {
      if (currentTime >= 29.5 && activeScene !== 'termopili') {
        setActiveScene('termopili');
      } else if (currentTime < 29.5 && activeScene !== 'fasi') {
        setActiveScene('fasi');
      }
    }
  }, [currentTime, isPlaying, activeScene, setActiveScene]);

  // Ricezione del comando di seek sincronizzato da qualsiasi finestra
  useEffect(() => {
    if (!seekTrigger || isNaN(seekTrigger.time)) return;
    const target = Math.max(0, seekTrigger.time);
    isSeekingRef.current = true;
    setCurrentTime(target);
    if (audioRef.current && !isNaN(target)) {
      try {
        audioRef.current.currentTime = target;
      } catch {}
    }
    // Allinea la scena attiva al punto di seek
    if (target >= 29.5) {
      setActiveScene('termopili');
    } else {
      setActiveScene('fasi');
    }

    // Resetta i suoni futuri rispetto al nuovo tempo in modo deterministico
    if (target <= 0.5) {
      playedSoundsRef.current.clear();
    } else {
      const newPlayed = new Set<string>();
      SFX_CUES.forEach((cue) => {
        if (target >= cue.time && playedSoundsRef.current.has(cue.id)) {
          newPlayed.add(cue.id);
        }
      });
      playedSoundsRef.current = newPlayed;
    }

    const timer = setTimeout(() => {
      isSeekingRef.current = false;
    }, 150);
    return () => clearTimeout(timer);
  }, [seekTrigger, setActiveScene]);

  // Aggiornamento tempo audio
  const handleTimeUpdate = () => {
    if (isSeekingRef.current) return;
    if (audioRef.current) {
      const t = audioRef.current.currentTime;
      if (!isNaN(t)) {
        setCurrentTime(t);
      }
      if (audioRef.current.duration && !isNaN(audioRef.current.duration) && audioRef.current.duration > 0) {
        setDuration(audioRef.current.duration);
      }
      if (t >= 49.3) {
        setIsPlaying(false);
        setIsAllRevealed(true);
      }
    }
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
    setIsAllRevealed(true);
  };

  // Visibilità dinamica Parte 1 (Fasi 1, 2, 3 con frecce 2 - 2 - 1)
  const showIntroBoot = !isAllRevealed && ((isPlaying && currentTime <= 2.2) || manualStep === 0);

  const showFase1Card = isAllRevealed || (isPlaying && currentTime >= 2.6) || manualStep >= 1;
  const showFase1Arrow1 = isAllRevealed || (isPlaying && currentTime >= 6.4) || manualStep >= 1;
  const showFase1Arrow2 = isAllRevealed || (isPlaying && currentTime >= 7.8) || manualStep >= 1;
  const showFase1Bottom = isAllRevealed || (isPlaying && currentTime >= 9.2) || manualStep >= 1;

  const showFase2Card = isAllRevealed || (isPlaying && currentTime >= 11.0) || manualStep >= 2;
  const showFase2Arrow1 = isAllRevealed || (isPlaying && currentTime >= 14.6) || manualStep >= 2;
  const showFase2Arrow2 = isAllRevealed || (isPlaying && currentTime >= 15.6) || manualStep >= 2;
  const showFase2Coins = isAllRevealed || (isPlaying && currentTime >= 17.3) || manualStep >= 2;
  const showFase2Bonus = isAllRevealed || (isPlaying && currentTime >= 19.5) || manualStep >= 2;

  const showFase3Card = isAllRevealed || (isPlaying && currentTime >= 22.7) || manualStep >= 3;
  const showFase3Arrow = isAllRevealed || (isPlaying && currentTime >= 24.8) || manualStep >= 3;
  const showFase3Trophy = isAllRevealed || (isPlaying && currentTime >= 27.0) || manualStep >= 3;

  // Visibilità dinamica Parte 2 (Termopili & Regole Podio da pt2.mov)
  const showTermopiliHeader = isAllRevealed || (isPlaying && currentTime >= 29.8) || manualStep >= 4;
  const showPodio1 = isAllRevealed || (isPlaying && currentTime >= 32.8) || manualStep >= 5;
  const showPodio1Avatars = isAllRevealed || (isPlaying && currentTime >= 34.0) || manualStep >= 5;
  const showPodio2 = isAllRevealed || (isPlaying && currentTime >= 37.8) || manualStep >= 6;
  const showDeltaTable = isAllRevealed || (isPlaying && currentTime >= 40.5) || manualStep >= 6;
  const showDeltaRow1 = isAllRevealed || (isPlaying && currentTime >= 41.2) || manualStep >= 6;
  const showDeltaRow2 = isAllRevealed || (isPlaying && currentTime >= 42.8) || manualStep >= 6;
  const showDeltaRow3 = isAllRevealed || (isPlaying && currentTime >= 44.5) || manualStep >= 6;
  const showPodio3 = isAllRevealed || (isPlaying && currentTime >= 47.4) || manualStep >= 7;
  const showPodio3Avatars = isAllRevealed || (isPlaying && currentTime >= 48.0) || manualStep >= 7;

  // Riproduzione procedurale sincronizzata degli effetti sonori durante la voce narrante
  const canPlaySFX = !isMuted && interactive;

  useEffect(() => {
    if (!canPlaySFX || !isPlaying || isAllRevealed) return;

    SFX_CUES.forEach((cue) => {
      if (
        activeScene === cue.scene &&
        currentTime >= cue.time &&
        !playedSoundsRef.current.has(cue.id)
      ) {
        playedSoundsRef.current.add(cue.id);
        cue.play();
      }
    });
  }, [canPlaySFX, isPlaying, isAllRevealed, activeScene, currentTime]);

  // Seek sincronizzato
  const seekTo = useCallback(
    (time: number) => {
      soundFX.resume();
      const targetDuration = (!duration || isNaN(duration) || duration <= 0) ? 49.58 : duration;
      const targetTime = isNaN(time) ? 0 : time;
      const clamped = Math.max(0, Math.min(targetDuration, targetTime));
      isSeekingRef.current = true;
      setCurrentTime(clamped);

      if (clamped <= 0.5) {
        playedSoundsRef.current.clear();
      } else {
        const newPlayed = new Set<string>();
        SFX_CUES.forEach((cue) => {
          if (clamped >= cue.time && playedSoundsRef.current.has(cue.id)) {
            newPlayed.add(cue.id);
          }
        });
        playedSoundsRef.current = newPlayed;
      }

      if (audioRef.current && !isNaN(clamped)) {
        try {
          audioRef.current.currentTime = clamped;
        } catch {}
      }
      if (clamped >= 29.5) {
        setActiveScene('termopili');
      } else {
        setActiveScene('fasi');
      }
      setSeekTrigger({ time: clamped, timestamp: Date.now() });

      setTimeout(() => {
        isSeekingRef.current = false;
      }, 150);
    },
    [duration, setSeekTrigger, setActiveScene]
  );

  // Play / Pausa
  const togglePlay = useCallback(() => {
    if (!interactive) return;
    soundFX.resume();
    // Se la slide è finita o era tutta svelata, riavvia pulito da 0
    if (currentTime >= 48.5 || isAllRevealed) {
      playedSoundsRef.current.clear();
      seekTo(0);
      setIsAllRevealed(false);
      setManualStep(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }, [interactive, currentTime, isAllRevealed, seekTo, setIsAllRevealed, setManualStep, setIsPlaying]);

  // Riavvia dall'inizio
  const restartPlayback = useCallback(() => {
    if (!interactive) return;
    soundFX.resume();
    playedSoundsRef.current.clear();
    seekTo(0);
    setActiveScene('fasi');
    setIsAllRevealed(false);
    setManualStep(0);
    setIsPlaying(true);
  }, [interactive, setIsPlaying, setIsAllRevealed, setManualStep, seekTo, setActiveScene]);

  // Reset all
  const resetAllState = useCallback(() => {
    if (!interactive) return;
    soundFX.resume();
    playedSoundsRef.current.clear();
    if (audioRef.current) {
      audioRef.current.pause();
      try {
        audioRef.current.currentTime = 0;
      } catch {}
    }
    setCurrentTime(0);
    setActiveScene('fasi');
    setIsPlaying(false);
    setIsAllRevealed(false);
    setManualStep(0);
    setSeekTrigger({ time: 0, timestamp: Date.now() });
  }, [interactive, setIsPlaying, setIsAllRevealed, setManualStep, setSeekTrigger, setActiveScene]);

  // Svela tutto immediatamente e ferma la voce narrante
  const revealEverything = useCallback(() => {
    if (!interactive) return;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setIsAllRevealed(true);
    setManualStep(7);
    if (canPlaySFX) {
      soundFX.playTrophyVictory();
    }
  }, [interactive, setIsAllRevealed, setManualStep, setIsPlaying, canPlaySFX]);

  // Salti alle fasi specifiche con seek sincronizzato
  const jumpToFase1 = useCallback(() => {
    setActiveScene('fasi');
    setManualStep(1);
    seekTo(2.6);
  }, [setManualStep, seekTo, setActiveScene]);

  const jumpToFase2 = useCallback(() => {
    setActiveScene('fasi');
    setManualStep(2);
    seekTo(11.0);
  }, [setManualStep, seekTo, setActiveScene]);

  const jumpToFase3 = useCallback(() => {
    setActiveScene('fasi');
    setManualStep(3);
    seekTo(22.7);
  }, [setManualStep, seekTo, setActiveScene]);

  const jumpToTermopiliIntro = useCallback(() => {
    setActiveScene('termopili');
    setManualStep(4);
    seekTo(29.8);
  }, [setManualStep, seekTo, setActiveScene]);

  const jumpToPodio1 = useCallback(() => {
    setActiveScene('termopili');
    setManualStep(5);
    seekTo(32.8);
  }, [setManualStep, seekTo, setActiveScene]);

  const jumpToPodio2Delta = useCallback(() => {
    setActiveScene('termopili');
    setManualStep(6);
    seekTo(37.8);
  }, [setManualStep, seekTo, setActiveScene]);

  const jumpToPodio3 = useCallback(() => {
    setActiveScene('termopili');
    setManualStep(7);
    seekTo(47.4);
  }, [setManualStep, seekTo, setActiveScene]);

  // Passo successivo
  const nextStep = useCallback(() => {
    if (!interactive) return;
    if (manualStep < 7) {
      const next = manualStep + 1;
      setManualStep(next);
      if (next === 1) jumpToFase1();
      else if (next === 2) jumpToFase2();
      else if (next === 3) jumpToFase3();
      else if (next === 4) jumpToTermopiliIntro();
      else if (next === 5) jumpToPodio1();
      else if (next === 6) jumpToPodio2Delta();
      else if (next === 7) jumpToPodio3();
    } else {
      revealEverything();
    }
  }, [
    interactive,
    manualStep,
    setManualStep,
    jumpToFase1,
    jumpToFase2,
    jumpToFase3,
    jumpToTermopiliIntro,
    jumpToPodio1,
    jumpToPodio2Delta,
    jumpToPodio3,
    revealEverything,
  ]);

  // Passo precedente
  const prevStep = useCallback(() => {
    if (!interactive) return;
    if (manualStep > 0) {
      const prev = manualStep - 1;
      setManualStep(prev);
      if (prev === 0) {
        seekTo(0);
        setActiveScene('fasi');
      } else if (prev === 1) jumpToFase1();
      else if (prev === 2) jumpToFase2();
      else if (prev === 3) jumpToFase3();
      else if (prev === 4) jumpToTermopiliIntro();
      else if (prev === 5) jumpToPodio1();
      else if (prev === 6) jumpToPodio2Delta();
    }
  }, [
    interactive,
    manualStep,
    setManualStep,
    seekTo,
    setActiveScene,
    jumpToFase1,
    jumpToFase2,
    jumpToFase3,
    jumpToTermopiliIntro,
    jumpToPodio1,
    jumpToPodio2Delta,
  ]);

  // Gestione Mute
  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  // Keyboard shortcut listener
  useEffect(() => {
    if (!interactive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignora digitazione se in un input
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }

      if (e.code === 'Space' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === '1') {
        e.preventDefault();
        jumpToFase1();
      } else if (e.key === '2') {
        e.preventDefault();
        jumpToFase2();
      } else if (e.key === '3') {
        e.preventDefault();
        jumpToFase3();
      } else if (e.key === '4') {
        e.preventDefault();
        jumpToTermopiliIntro();
      } else if (e.key === '5') {
        e.preventDefault();
        jumpToPodio1();
      } else if (e.key === '6') {
        e.preventDefault();
        jumpToPodio2Delta();
      } else if (e.key === '7') {
        e.preventDefault();
        jumpToPodio3();
      } else if (e.key === 'Tab' || e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setActiveScene((prev) => (prev === 'fasi' ? 'termopili' : 'fasi'));
      } else if (e.key === 'Enter' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        revealEverything();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        restartPlayback();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        nextStep();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        prevStep();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    interactive,
    togglePlay,
    jumpToFase1,
    jumpToFase2,
    jumpToFase3,
    jumpToTermopiliIntro,
    jumpToPodio1,
    jumpToPodio2Delta,
    jumpToPodio3,
    setActiveScene,
    revealEverything,
    restartPlayback,
    toggleMute,
    nextStep,
    prevStep,
  ]);

  // Gestione comparsa controlli su movimento mouse (solo relatore)
  const handleMouseMove = () => {
    if (!isPresenterMode) return;
    setShowControls(true);
    if (hideControlsTimer.current) clearTimeout(hideControlsTimer.current);
    hideControlsTimer.current = setTimeout(() => {
      if (isPlaying) {
        setShowControls(false);
      }
    }, 4500);
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return '00:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      className="relative w-[1920px] h-[1080px] overflow-hidden select-none bg-[#07090f] text-white flex flex-col items-center justify-between font-sans px-12 py-8"
    >
      <style>{`
        @keyframes pulse-glow-red {
          0%, 100% { filter: drop-shadow(0 0 10px rgba(239, 68, 68, 0.4)) drop-shadow(0 0 25px rgba(220, 38, 38, 0.2)); }
          50% { filter: drop-shadow(0 0 22px rgba(239, 68, 68, 0.8)) drop-shadow(0 0 45px rgba(220, 38, 38, 0.4)); }
        }
        @keyframes pulse-glow-green {
          0%, 100% { filter: drop-shadow(0 0 10px rgba(16, 185, 129, 0.4)) drop-shadow(0 0 25px rgba(5, 150, 105, 0.2)); }
          50% { filter: drop-shadow(0 0 22px rgba(16, 185, 129, 0.8)) drop-shadow(0 0 45px rgba(5, 150, 105, 0.4)); }
        }
        @keyframes pulse-glow-blue {
          0%, 100% { filter: drop-shadow(0 0 10px rgba(56, 189, 248, 0.4)) drop-shadow(0 0 25px rgba(2, 132, 199, 0.2)); }
          50% { filter: drop-shadow(0 0 22px rgba(56, 189, 248, 0.8)) drop-shadow(0 0 45px rgba(2, 132, 199, 0.4)); }
        }
        @keyframes card-entry {
          0% {
            opacity: 0;
            transform: translateY(-40px) scale(0.9);
          }
          60% {
            opacity: 1;
            transform: translateY(6px) scale(1.03);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes badge-entry {
          0% {
            opacity: 0;
            transform: translateY(40px) scale(0.85);
          }
          70% {
            opacity: 1;
            transform: translateY(-5px) scale(1.04);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes chevron-pop {
          0% {
            opacity: 0;
            transform: translateY(-20px) scale(0.7);
          }
          70% {
            opacity: 1;
            transform: translateY(3px) scale(1.08);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes podium-rise {
          0% {
            opacity: 0;
            transform: translateY(180px) scale(0.95);
          }
          65% {
            opacity: 1;
            transform: translateY(-10px) scale(1.02);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes avatar-pop {
          0% {
            opacity: 0;
            transform: scale(0.4) translateY(25px);
          }
          70% {
            opacity: 1;
            transform: scale(1.15) translateY(-6px);
          }
          100% {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
        @keyframes delta-slide-in {
          0% {
            opacity: 0;
            transform: translateX(-35px);
          }
          100% {
            opacity: 1;
            transform: translateX(0);
          }
        }
        @keyframes grid-pulse {
          0%, 100% { opacity: 0.12; }
          50% { opacity: 0.24; }
        }
      `}</style>

      {/* Audio Element con voce narrante pulita (spiegazione_fasi_audio.mp3) */}
      {interactive && (
        <audio
          ref={audioRef}
          src={audioSrc}
          muted={isMuted}
          onTimeUpdate={handleTimeUpdate}
          onEnded={handleAudioEnded}
          onSeeked={() => {
            isSeekingRef.current = false;
          }}
          onError={(e) => {
            console.warn('Errore riproduzione audio spiegazione:', e);
            if (audioRef.current && !audioRef.current.src.includes('spiegazione_fasi_audio.mp3')) {
              audioRef.current.src = assetUrl('/Audio/spiegazione_fasi_audio.mp3');
              audioRef.current.load();
              if (isPlaying) {
                audioRef.current.play().catch(() => {});
              }
            }
          }}
          preload="auto"
        />
      )}

      {/* ========================================================================= */}
      {/* SFONDO E CORNICE OLOGRAFICA HUD                                           */}
      {/* ========================================================================= */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {/* Sfondo personalizzato da setup (immagine o video, se specificato) */}
        {customSfondoUrl && (
          <>
            {isCustomSfondoVideo ? (
              <video
                key={customSfondoUrl}
                src={customSfondoUrl}
                autoPlay
                loop
                muted
                playsInline
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <img
                src={customSfondoUrl}
                alt="Sfondo Spiegazione"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            {/* Overlay scuro soffuso semitrasparente per dare profondità e massimo risalto alla grafica */}
            <div className="absolute inset-0 bg-gradient-to-b from-[#07090f]/75 via-[#07090f]/45 to-[#07090f]/80" />
          </>
        )}

        {/* Luci volumetriche ambientali */}
        <div
          className={`absolute -top-24 left-[10%] w-[550px] h-[550px] bg-red-600/15 rounded-full blur-[140px] ${
            customSfondo ? 'opacity-40' : 'opacity-100'
          }`}
        />
        <div
          className={`absolute -top-24 left-[50%] -translate-x-1/2 w-[550px] h-[550px] bg-emerald-600/15 rounded-full blur-[140px] ${
            customSfondo ? 'opacity-40' : 'opacity-100'
          }`}
        />
        <div
          className={`absolute -top-24 right-[10%] w-[550px] h-[550px] bg-sky-600/15 rounded-full blur-[140px] ${
            customSfondo ? 'opacity-40' : 'opacity-100'
          }`}
        />
        <div
          className={`absolute -bottom-32 left-[50%] -translate-x-1/2 w-[900px] h-[400px] bg-indigo-900/15 rounded-full blur-[160px] ${
            customSfondo ? 'opacity-40' : 'opacity-100'
          }`}
        />

        {/* Griglia Blueprint tecnologica */}
        <div
          className={`absolute inset-0 ${customSfondo ? 'opacity-35' : 'opacity-100'}`}
          style={{
            backgroundImage: `
              linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px)
            `,
            backgroundSize: '48px 48px',
            animation: 'grid-pulse 6s ease-in-out infinite',
          }}
        />

        {/* Gradiente radiale centrale solo se non c'è sfondo personalizzato */}
        {!customSfondo && (
          <div className="absolute inset-0 bg-radial from-transparent via-[#07090f]/70 to-[#07090f] opacity-90" />
        )}

        {/* Bracket angolari futuristici */}
        <svg className="absolute inset-0 w-full h-full text-white/10" fill="none">
          <path d="M 40 100 L 40 40 L 100 40" stroke="currentColor" strokeWidth="2" />
          <circle cx="40" cy="40" r="3" fill="currentColor" />
          <path d="M 1880 100 L 1880 40 L 1820 40" stroke="currentColor" strokeWidth="2" />
          <circle cx="1880" cy="40" r="3" fill="currentColor" />
          <path d="M 40 980 L 40 1040 L 100 1040" stroke="currentColor" strokeWidth="2" />
          <circle cx="40" cy="1040" r="3" fill="currentColor" />
          <path d="M 1880 980 L 1880 1040 L 1820 1040" stroke="currentColor" strokeWidth="2" />
          <circle cx="1880" cy="1040" r="3" fill="currentColor" />
        </svg>

        {/* Linea di scansione energetica nei primissimi secondi */}
        {showIntroBoot && (
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-20 flex items-center justify-center pointer-events-none z-30 opacity-80 transition-opacity duration-700">
            <div className="w-full h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_25px_#38bdf8]" />
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* SCENA 1: LE TRE FASI DEL GIOCO (Parte 1: 0s - 29.5s)                     */}
      {/* ========================================================================= */}
      {activeScene === 'fasi' && (
        <div className="relative z-10 w-full h-full flex flex-col items-center justify-between transition-all duration-700">
          {/* HEADER: TITOLO E INTRODUZIONE REGOLAMENTO */}
          <header className="relative w-full max-w-[1780px] flex flex-col items-center shrink-0 pt-2 pb-3">
            <div className="flex items-center gap-3 px-4 py-1.5 rounded-full bg-white/5 border border-white/15 backdrop-blur-md shadow-lg mb-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
              <span className="text-xs font-mono font-black uppercase tracking-[0.25em] text-amber-300">
                IMPERIO VIII • REGOLAMENTO UFFICIALE
              </span>
              <span className="text-white/30 text-xs">|</span>
              <span className="text-xs font-mono font-bold tracking-wider text-white/60">
                PARTE 1: ARCHITETTURA DEL TORNEO
              </span>
            </div>

            <h1 className="text-4xl lg:text-5xl font-black tracking-tight uppercase text-transparent bg-clip-text bg-gradient-to-r from-white via-white/95 to-white/70 drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)] text-center">
              LE TRE FASI DEL GIOCO
            </h1>
            <p className="text-sm font-semibold tracking-widest uppercase text-white/50 mt-1">
              Dalla conquista iniziale dei punti fino alla manche decisiva delle Termopili
            </p>
          </header>

          {/* MAIN CONTENT: LE 3 COLONNE (FASI CON FRECCE 2 - 2 - 1) */}
          <main className="relative w-full max-w-[1780px] flex-1 grid grid-cols-3 gap-12 items-stretch min-h-0 my-2">
            {/* COLONNA 1: FASE 1 - PRODROMI DELLO SCONTRO (2 Frecce - Rosso) */}
            <section
              className={`flex flex-col items-center justify-between rounded-3xl p-7 transition-all duration-700 relative overflow-hidden ${
                showFase1Card
                  ? 'bg-gradient-to-b from-red-950/45 via-red-950/20 to-black/65 border border-red-500/35 shadow-[0_8px_35px_rgba(220,38,38,0.22)] backdrop-blur-md'
                  : 'border border-white/5 bg-white/[0.01]'
              }`}
            >
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-red-500 to-transparent opacity-80" />

              {/* Header Fase 1 */}
              <div
                className={`w-full transition-all duration-700 ${
                  showFase1Card ? 'opacity-100' : 'opacity-0 -translate-y-8 pointer-events-none'
                }`}
                style={{
                  animation: showFase1Card ? 'card-entry 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                }}
              >
                <div className="relative w-full rounded-2xl p-6 bg-gradient-to-br from-red-600 via-rose-700 to-red-800 border-2 border-red-400 text-white shadow-[0_12px_35px_rgba(220,38,38,0.65)] flex flex-col items-center justify-center text-center overflow-hidden min-h-[145px]">
                  <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-white/20 pointer-events-none" />
                  <span className="text-xs font-mono font-black tracking-[0.3em] uppercase text-red-200 bg-red-950/70 px-3 py-0.5 rounded-full border border-red-400/40 mb-1.5 shadow-inner">
                    FASE 1
                  </span>
                  <h2 className="text-2xl lg:text-[27px] font-black uppercase tracking-wide leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                    {fase1Title}
                  </h2>
                  <span className="text-[11px] font-bold uppercase tracking-widest text-red-100/80 mt-1.5">
                    {resolvedPhaseGames.fase1.length}{' '}
                    {resolvedPhaseGames.fase1.length === 1 ? 'Gioco' : 'Giochi'} • Accumulo Punti
                  </span>
                </div>
              </div>

              {/* Frecce Fase 1 (Esattamente 2 Frecce con "Tin" procedurale) */}
              <div
                className="my-auto flex flex-col items-center justify-center py-4"
                style={{
                  animation: showFase1Arrow1 ? 'pulse-glow-red 2.4s ease-in-out infinite' : 'none',
                }}
              >
                <svg width="130" height="200" viewBox="0 0 120 200" fill="none" className="overflow-visible">
                  <defs>
                    <linearGradient id="redArrowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#f87171" />
                      <stop offset="100%" stopColor="#ef4444" />
                    </linearGradient>
                    <filter id="redGlow" x="-30%" y="-30%" width="160%" height="160%">
                      <feGaussianBlur stdDeviation="4" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  {/* Freccia 1 */}
                  <g
                    filter="url(#redGlow)"
                    className={`transition-all duration-500 ${
                      showFase1Arrow1 ? 'opacity-100' : 'opacity-0 translate-y-[-15px]'
                    }`}
                    style={{
                      animation: showFase1Arrow1 ? 'chevron-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                    }}
                  >
                    <path
                      d="M 16 50 L 60 92 L 104 50"
                      stroke="url(#redArrowGrad)"
                      strokeWidth="13"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M 22 50 L 60 86 L 98 50"
                      stroke="#ffffff"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.75"
                    />
                  </g>

                  {/* Freccia 2 */}
                  <g
                    filter="url(#redGlow)"
                    className={`transition-all duration-500 ${
                      showFase1Arrow2 ? 'opacity-100' : 'opacity-0 translate-y-[-15px]'
                    }`}
                    style={{
                      animation: showFase1Arrow2 ? 'chevron-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                    }}
                  >
                    <path
                      d="M 16 115 L 60 157 L 104 115"
                      stroke="url(#redArrowGrad)"
                      strokeWidth="13"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M 22 115 L 60 151 L 98 115"
                      stroke="#ffffff"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.75"
                    />
                  </g>
                </svg>

                {/* Badge dei giochi svelati */}
                <div className="flex flex-col gap-2 items-center mt-3 w-full max-w-[340px]">
                  {resolvedPhaseGames.fase1.length === 0 ? (
                    <div
                      className={`w-full flex items-center justify-center px-3.5 py-1.5 rounded-xl bg-red-950/40 border border-red-500/25 text-xs text-red-200/60 transition-all duration-500 ${
                        showFase1Arrow1 ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                      }`}
                    >
                      Nessun gioco assegnato
                    </div>
                  ) : (
                    resolvedPhaseGames.fase1.map((g, gIdx) => {
                      const isShown = gIdx === 0 ? showFase1Arrow1 : showFase1Arrow2;
                      return (
                        <div
                          key={`${g.badge}_${gIdx}`}
                          className={`w-full flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-xl bg-red-950/70 border border-red-500/50 shadow-[0_4px_16px_rgba(220,38,38,0.35)] transition-all duration-500 ${
                            isShown ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                          }`}
                        >
                          <span className="px-2 py-0.5 rounded-md bg-red-600 text-white font-mono font-black text-xs tracking-wider shadow shrink-0">
                            {g.badge}
                          </span>
                          <span className="text-sm lg:text-[15px] font-black uppercase text-white tracking-wide truncate">
                            {g.title}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Bottom Badge Fase 1: Punti */}
              <div
                className={`w-full transition-all duration-700 ${
                  showFase1Bottom ? 'opacity-100' : 'opacity-0 translate-y-8 pointer-events-none'
                }`}
                style={{
                  animation: showFase1Bottom ? 'badge-entry 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                }}
              >
                <div className="w-full h-[96px] rounded-2xl p-4 bg-gradient-to-r from-red-950/80 via-red-900/60 to-red-950/80 border border-red-500/50 flex items-center justify-between shadow-[0_4px_20px_rgba(220,38,38,0.35)]">
                  <div className="flex items-center gap-3.5">
                    <div className="w-13 h-13 rounded-xl bg-red-500/20 border border-red-400/40 flex items-center justify-center text-red-300 font-mono font-black text-2xl shadow-inner">
                      🎯
                    </div>
                    <div className="flex flex-col">
                      <span className="text-xs font-mono font-bold tracking-widest text-red-300 uppercase">
                        OBIETTIVO FASE
                      </span>
                      <span className="text-lg font-black tracking-wide text-white uppercase">
                        PUNTI IN PALIO
                      </span>
                    </div>
                  </div>
                  <div className="px-3.5 py-1.5 rounded-lg bg-red-500/30 border border-red-400/50 text-red-200 font-mono font-black text-xs">
                    STEP 1 & 2
                  </div>
                </div>
              </div>
            </section>

            {/* COLONNA 2: FASE 2 - CORSA AGLI EQUIPAGGIAMENTI (2 Frecce - Verde) */}
            <section
              className={`flex flex-col items-center justify-between rounded-3xl p-7 transition-all duration-700 relative overflow-hidden ${
                showFase2Card
                  ? 'bg-gradient-to-b from-emerald-950/45 via-emerald-950/20 to-black/65 border border-emerald-500/35 shadow-[0_8px_35px_rgba(16,185,129,0.22)] backdrop-blur-md'
                  : 'border border-white/5 bg-white/[0.01]'
              }`}
            >
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-emerald-500 to-transparent opacity-80" />

              {/* Header Fase 2 */}
              <div
                className={`w-full transition-all duration-700 ${
                  showFase2Card ? 'opacity-100' : 'opacity-0 -translate-y-8 pointer-events-none'
                }`}
                style={{
                  animation: showFase2Card ? 'card-entry 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                }}
              >
                <div className="relative w-full rounded-2xl p-6 bg-gradient-to-br from-emerald-600 via-teal-700 to-emerald-800 border-2 border-emerald-400 text-white shadow-[0_12px_35px_rgba(16,185,129,0.65)] flex flex-col items-center justify-center text-center overflow-hidden min-h-[145px]">
                  <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-white/20 pointer-events-none" />
                  <span className="text-xs font-mono font-black tracking-[0.3em] uppercase text-emerald-200 bg-emerald-950/70 px-3 py-0.5 rounded-full border border-emerald-400/40 mb-1.5 shadow-inner">
                    FASE 2
                  </span>
                  <h2 className="text-2xl lg:text-[27px] font-black uppercase tracking-wide leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                    {fase2Title}
                  </h2>
                  <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-100/80 mt-1.5">
                    {resolvedPhaseGames.fase2.length}{' '}
                    {resolvedPhaseGames.fase2.length === 1 ? 'Gioco' : 'Giochi'} • Punti + Vantaggi Tattici
                  </span>
                </div>
              </div>

              {/* Frecce Fase 2 (Esattamente 2 Frecce con "Tin" procedurale) */}
              <div
                className="my-auto flex flex-col items-center justify-center py-4"
                style={{
                  animation: showFase2Arrow1 ? 'pulse-glow-green 2.4s ease-in-out infinite' : 'none',
                }}
              >
                <svg width="130" height="200" viewBox="0 0 120 200" fill="none" className="overflow-visible">
                  <defs>
                    <linearGradient id="emeraldArrowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="100%" stopColor="#059669" />
                    </linearGradient>
                    <filter id="emeraldGlow" x="-30%" y="-30%" width="160%" height="160%">
                      <feGaussianBlur stdDeviation="4" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  {/* Freccia 1 */}
                  <g
                    filter="url(#emeraldGlow)"
                    className={`transition-all duration-500 ${
                      showFase2Arrow1 ? 'opacity-100' : 'opacity-0 translate-y-[-15px]'
                    }`}
                    style={{
                      animation: showFase2Arrow1 ? 'chevron-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                    }}
                  >
                    <path
                      d="M 16 50 L 60 92 L 104 50"
                      stroke="url(#emeraldArrowGrad)"
                      strokeWidth="13"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M 22 50 L 60 86 L 98 50"
                      stroke="#ffffff"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.75"
                    />
                  </g>

                  {/* Freccia 2 */}
                  <g
                    filter="url(#emeraldGlow)"
                    className={`transition-all duration-500 ${
                      showFase2Arrow2 ? 'opacity-100' : 'opacity-0 translate-y-[-15px]'
                    }`}
                    style={{
                      animation: showFase2Arrow2 ? 'chevron-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                    }}
                  >
                    <path
                      d="M 16 115 L 60 157 L 104 115"
                      stroke="url(#emeraldArrowGrad)"
                      strokeWidth="13"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M 22 115 L 60 151 L 98 115"
                      stroke="#ffffff"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.75"
                    />
                  </g>
                </svg>

                {/* Badge dei giochi svelati */}
                <div className="flex flex-col gap-2 items-center mt-3 w-full max-w-[340px]">
                  {resolvedPhaseGames.fase2.length === 0 ? (
                    <div
                      className={`w-full flex items-center justify-center px-3.5 py-1.5 rounded-xl bg-emerald-950/40 border border-emerald-500/25 text-xs text-emerald-200/60 transition-all duration-500 ${
                        showFase2Arrow1 ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                      }`}
                    >
                      Nessun gioco assegnato
                    </div>
                  ) : (
                    resolvedPhaseGames.fase2.map((g, gIdx) => {
                      const isShown = gIdx === 0 ? showFase2Arrow1 : showFase2Arrow2;
                      return (
                        <div
                          key={`${g.badge}_${gIdx}`}
                          className={`w-full flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-950/70 border border-emerald-500/50 shadow-[0_4px_16px_rgba(16,185,129,0.35)] transition-all duration-500 ${
                            isShown ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                          }`}
                        >
                          <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-mono font-black text-xs tracking-wider shadow shrink-0">
                            {g.badge}
                          </span>
                          <span className="text-sm lg:text-[15px] font-black uppercase text-white tracking-wide truncate">
                            {g.title}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Bottom Badge Fase 2: Punti + Bonus */}
              <div
                className={`w-full h-[96px] grid grid-cols-2 gap-3 transition-all duration-700 ${
                  showFase2Coins || showFase2Bonus ? 'opacity-100' : 'opacity-0 translate-y-8 pointer-events-none'
                }`}
              >
                {/* Pod 1: Punti */}
                <div
                  className={`h-full rounded-2xl px-4 py-3 bg-gradient-to-b from-amber-950/75 to-black/85 border border-amber-500/50 flex items-center gap-3 shadow-[0_4px_18px_rgba(245,158,11,0.25)] transition-all duration-500 ${
                    showFase2Coins ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
                  }`}
                  style={{
                    animation: showFase2Coins ? 'badge-entry 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                  }}
                >
                  <CoinsGraphic className="w-14 h-14 shrink-0 drop-shadow-[0_0_10px_rgba(245,158,11,0.5)]" />
                  <div className="flex flex-col overflow-hidden">
                    <span className="text-[11px] font-mono font-bold tracking-wider text-amber-300 uppercase">
                      MONTEPREMI
                    </span>
                    <span className="text-base font-black tracking-wide text-white uppercase truncate">
                      PUNTI
                    </span>
                  </div>
                </div>

                {/* Pod 2: Bonus Equipaggiamento */}
                <div
                  className={`h-full rounded-2xl px-4 py-3 bg-gradient-to-b from-emerald-950/75 to-black/85 border border-emerald-400/50 flex items-center gap-3 shadow-[0_4px_18px_rgba(52,211,153,0.25)] transition-all duration-500 ${
                    showFase2Bonus ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
                  }`}
                  style={{
                    animation: showFase2Bonus ? 'badge-entry 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) 0.1s forwards' : 'none',
                  }}
                >
                  <BonusGraphic className="w-14 h-14 shrink-0 drop-shadow-[0_0_10px_rgba(52,211,153,0.5)]" />
                  <div className="flex flex-col overflow-hidden">
                    <span className="text-[11px] font-mono font-bold tracking-wider text-emerald-300 uppercase">
                      FINALE
                    </span>
                    <span className="text-base font-black tracking-wide text-emerald-200 uppercase truncate">
                      BONUS
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* COLONNA 3: FASE 3 - TERMOPILI APOCALITTICHE (1 Freccia Finale - Blu/Oro) */}
            <section
              className={`flex flex-col items-center justify-between rounded-3xl p-7 transition-all duration-700 relative overflow-hidden ${
                showFase3Card
                  ? 'bg-gradient-to-b from-sky-950/45 via-sky-950/20 to-black/65 border border-sky-500/35 shadow-[0_8px_35px_rgba(56,189,248,0.22)] backdrop-blur-md'
                  : 'border border-white/5 bg-white/[0.01]'
              }`}
            >
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-sky-400 to-transparent opacity-80" />

              {/* Header Fase 3 */}
              <div
                className={`w-full transition-all duration-700 ${
                  showFase3Card ? 'opacity-100' : 'opacity-0 -translate-y-8 pointer-events-none'
                }`}
                style={{
                  animation: showFase3Card ? 'card-entry 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                }}
              >
                <div className="relative w-full rounded-2xl p-6 bg-gradient-to-br from-sky-600 via-indigo-700 to-blue-900 border-2 border-sky-300 text-white shadow-[0_12px_35px_rgba(56,189,248,0.65)] flex flex-col items-center justify-center text-center overflow-hidden min-h-[145px]">
                  <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-white/20 pointer-events-none" />
                  <span className="text-xs font-mono font-black tracking-[0.3em] uppercase text-sky-200 bg-sky-950/70 px-3 py-0.5 rounded-full border border-sky-400/40 mb-1.5 shadow-inner">
                    FASE 3 • FINALE
                  </span>
                  <h2 className="text-2xl lg:text-[27px] font-black uppercase tracking-wide leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                    {fase3Title}
                  </h2>
                  <span className="text-[11px] font-bold uppercase tracking-widest text-sky-100/80 mt-1.5">
                    Scontro Finale • Decretazione Vincente
                  </span>
                </div>
              </div>

              {/* Freccia Fase 3 (Esattamente 1 Freccia Maestra Finale) */}
              <div
                className="my-auto flex flex-col items-center justify-center py-4"
                style={{
                  animation: showFase3Arrow ? 'pulse-glow-blue 2.4s ease-in-out infinite' : 'none',
                }}
              >
                <svg width="150" height="200" viewBox="0 0 140 200" fill="none" className="overflow-visible">
                  <defs>
                    <linearGradient id="skyArrowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#38bdf8" />
                      <stop offset="50%" stopColor="#818cf8" />
                      <stop offset="100%" stopColor="#6366f1" />
                    </linearGradient>
                    <filter id="skyGlow" x="-30%" y="-30%" width="160%" height="160%">
                      <feGaussianBlur stdDeviation="5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  {/* Freccia Singola Massima */}
                  <g
                    filter="url(#skyGlow)"
                    className={`transition-all duration-600 ${
                      showFase3Arrow ? 'opacity-100' : 'opacity-0 translate-y-[-20px]'
                    }`}
                    style={{
                      animation: showFase3Arrow ? 'chevron-pop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                    }}
                  >
                    <path
                      d="M 18 75 L 70 130 L 122 75"
                      stroke="url(#skyArrowGrad)"
                      strokeWidth="16"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M 26 75 L 70 122 L 114 75"
                      stroke="#ffffff"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.85"
                    />
                  </g>
                </svg>

                {/* Badge della manche finale svelata */}
                <div className="flex flex-col gap-2 items-center mt-3 w-full max-w-[340px]">
                  {resolvedPhaseGames.fase3.length === 0 ? (
                    <div
                      className={`w-full flex items-center justify-center px-4 py-2 rounded-xl bg-sky-950/40 border border-sky-400/25 text-xs text-sky-200/60 transition-all duration-500 ${
                        showFase3Arrow ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                      }`}
                    >
                      Nessun gioco finale assegnato
                    </div>
                  ) : (
                    resolvedPhaseGames.fase3.map((g, gIdx) => (
                      <div
                        key={`${g.badge}_${gIdx}`}
                        className={`w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-sky-950/75 border border-sky-400/60 shadow-[0_4px_18px_rgba(56,189,248,0.4)] transition-all duration-500 ${
                          showFase3Arrow ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                        }`}
                      >
                        <span className="px-2.5 py-0.5 rounded-md bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-mono font-black text-xs tracking-wider shadow shrink-0">
                          {g.badge}
                        </span>
                        <span className="text-sm lg:text-[15px] font-black uppercase text-white tracking-wide truncate">
                          {g.title}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Bottom Badge Fase 3: Trofeo Vincitore */}
              <div
                className={`w-full transition-all duration-700 ${
                  showFase3Trophy ? 'opacity-100' : 'opacity-0 translate-y-8 pointer-events-none'
                }`}
                style={{
                  animation: showFase3Trophy ? 'badge-entry 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                }}
              >
                <div className="w-full h-[96px] rounded-2xl p-4 bg-gradient-to-r from-amber-950/80 via-yellow-900/60 to-amber-950/80 border border-amber-400/60 flex items-center justify-between shadow-[0_4px_25px_rgba(245,158,11,0.45)]">
                  <div className="flex items-center gap-3.5">
                    <TrophyGraphic className="w-13 h-13 shrink-0 drop-shadow-[0_0_15px_rgba(250,204,21,0.6)]" />
                    <div className="flex flex-col">
                      <span className="text-xs font-mono font-bold tracking-widest text-amber-300 uppercase">
                        EPILOGO
                      </span>
                      <span className="text-lg font-black tracking-wide text-yellow-100 uppercase">
                        SQUADRA VINCENTE
                      </span>
                    </div>
                  </div>
                  <div className="px-3.5 py-1.5 rounded-lg bg-amber-500/30 border border-amber-300/60 text-amber-200 font-mono font-black text-xs animate-pulse">
                    VITTORIA
                  </div>
                </div>
              </div>
            </section>
          </main>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SCENA 2: TERMOPILI — IL PODIO DEI PRESCELTI (Parte 2: 30s - 50s da pt2.mov) */}
      {/* ========================================================================= */}
      {activeScene === 'termopili' && (
        <div className="relative z-10 w-full h-full flex flex-col items-center justify-between transition-all duration-700">
          {/* HEADER DELLA PARTE 2: PILL BADGE TERMOPILI & TICKER RIASSUNTIVO */}
          <header className="relative w-full max-w-[1780px] flex flex-col items-center shrink-0 pt-3 pb-2 z-20">
            <div
              className={`transition-all duration-700 flex flex-col items-center ${
                showTermopiliHeader ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-6 pointer-events-none'
              }`}
            >
              {/* Top Tag Ufficiale */}
              <div className="flex items-center gap-2.5 px-4 py-1 rounded-full bg-white/5 border border-emerald-400/30 backdrop-blur-md shadow-md mb-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span className="text-[11px] font-mono font-black uppercase tracking-[0.25em] text-emerald-300">
                  IMPERIO VIII • REGOLAMENTO UFFICIALE
                </span>
                <span className="text-white/30 text-xs">|</span>
                <span className="text-[11px] font-mono font-bold tracking-wider text-white/70">
                  PARTE 2: MANCHE FINALE & PRESCELTI
                </span>
              </div>

              {/* Pill Badge Olografico "TERMOPILI" con ali grafiche */}
              <div className="flex items-center gap-5">
                <div className="hidden md:flex items-center gap-2 opacity-60">
                  <div className="w-14 h-[1px] bg-gradient-to-r from-transparent to-emerald-400" />
                  <div className="w-1.5 h-1.5 rotate-45 border border-emerald-400 bg-emerald-950" />
                </div>

                <div className="px-16 py-2.5 rounded-full bg-gradient-to-r from-teal-950/90 via-emerald-900/90 to-teal-950/90 border-2 border-emerald-400 shadow-[0_0_35px_rgba(52,211,153,0.45)] flex items-center justify-center">
                  <span className="text-3xl lg:text-4xl font-black tracking-[0.25em] text-white uppercase drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                    TERMOPILI
                  </span>
                </div>

                <div className="hidden md:flex items-center gap-2 opacity-60">
                  <div className="w-1.5 h-1.5 rotate-45 border border-emerald-400 bg-emerald-950" />
                  <div className="w-14 h-[1px] bg-gradient-to-l from-transparent to-emerald-400" />
                </div>
              </div>

              <div className="flex items-center gap-2 mt-2">
                <span className="text-xs font-mono font-bold tracking-[0.3em] uppercase text-emerald-300/80">
                  SCONTRO FINALE • REGOLE DI QUALIFICAZIONE & PRESCELTI
                </span>
              </div>
            </div>
          </header>

          {/* STAGE CONTAINER: FRAME OLOGRAFICO CON PODIO E REGOLE */}
          <main className="relative w-full max-w-[1780px] flex-1 flex flex-col justify-end min-h-0 pb-6 px-6">
            {/* Cornice Rettangolare Tech come nel video pt2.mov */}
            <div className="absolute inset-x-6 inset-y-1 rounded-3xl border border-cyan-400/25 bg-gradient-to-b from-cyan-950/20 via-transparent to-black/45 pointer-events-none" />

            {/* Strip HUD Superiore all'interno della cornice */}
            <div className="relative z-10 w-full flex items-center justify-between px-8 pb-3 text-[10px] font-mono font-bold text-cyan-400/50 uppercase tracking-widest pointer-events-none">
              <span className="flex items-center gap-2">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400/70" />
                TABELLONE QUALIFICAZIONE ALLA FASE DECISIVA
              </span>
              <span className="flex items-center gap-2">
                SCHIERAMENTO PRESCELTI AL TAVOLO DELLE TERMOPILI
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400/70" />
              </span>
            </div>

            {/* PALCO PODIO: 3 COLONNE VERTICALI UNIFICATE (2, 1, 3) */}
            <div className="relative z-10 w-full flex items-end justify-center">
              {/* ========================================================= */}
              {/* COLONNA 2: 2° POSTO (ARGENTO - SINISTRA)                  */}
              {/* ========================================================= */}
              <div className="w-[490px] flex flex-col items-center justify-end">
                {/* ZONA SUPERIORE: TABELLA DELTA (CENTRATA SU PODIO 2) */}
                <div className="w-full max-w-[450px] flex flex-col items-center justify-end h-[440px] pb-4">
                  {/* Titolo Delta con spiegazione chiara */}
                  <div
                    className={`transition-all duration-600 mb-4 flex flex-col items-center text-center ${
                      showDeltaTable ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
                    }`}
                  >
                    <div className="px-5 py-1.5 rounded-full bg-slate-800/90 border border-slate-400/60 text-slate-200 font-mono font-black text-xs uppercase tracking-widest shadow-md flex items-center gap-2">
                      <span>📊 CRITERIO DEL DIVARIO PUNTI</span>
                    </div>
                    <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-slate-400/80 mt-1">
                      DISTACCO RISPETTO ALLA 1ª SQUADRA
                    </span>
                  </div>

                  {/* Righe Delta */}
                  <div className="w-full flex flex-col gap-3.5">
                    {/* Riga 1: 6x < 3.000 */}
                    <div
                      className={`flex items-center gap-3 transition-all duration-500 ${
                        showDeltaRow1 ? 'opacity-100' : 'opacity-0 -translate-x-8 pointer-events-none'
                      }`}
                      style={{
                        animation: showDeltaRow1 ? 'delta-slide-in 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                      }}
                    >
                      <div className="w-24 py-2.5 rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-600 border border-blue-400/80 shadow-[0_0_15px_rgba(59,130,246,0.35)] flex items-center justify-center">
                        <span className="text-2xl font-black text-white">6 x</span>
                      </div>
                      <PersonIcon className="w-20 h-20 shrink-0 drop-shadow-[0_0_12px_rgba(56,189,248,0.6)]" />
                      <div className="flex-1 py-2.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 border border-emerald-400/80 shadow-[0_0_15px_rgba(16,185,129,0.35)] flex items-center justify-center">
                        <span className="text-2xl font-black text-white tracking-wide">&lt; 3.000</span>
                      </div>
                    </div>

                    {/* Riga 2: 5x 3.000 - 15.000 */}
                    <div
                      className={`flex items-center gap-3 transition-all duration-500 ${
                        showDeltaRow2 ? 'opacity-100' : 'opacity-0 -translate-x-8 pointer-events-none'
                      }`}
                      style={{
                        animation: showDeltaRow2 ? 'delta-slide-in 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                      }}
                    >
                      <div className="w-24 py-2.5 rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-600 border border-blue-400/80 shadow-[0_0_15px_rgba(59,130,246,0.35)] flex items-center justify-center">
                        <span className="text-2xl font-black text-white">5 x</span>
                      </div>
                      <PersonIcon className="w-20 h-20 shrink-0 drop-shadow-[0_0_12px_rgba(56,189,248,0.6)]" />
                      <div className="flex-1 py-1.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 border border-emerald-400/80 shadow-[0_0_15px_rgba(16,185,129,0.35)] flex flex-col items-center justify-center leading-tight">
                        <span className="text-lg font-black text-white">3.000</span>
                        <span className="text-lg font-black text-white">15.000</span>
                      </div>
                    </div>

                    {/* Riga 3: 4x > 15.000 */}
                    <div
                      className={`flex items-center gap-3 transition-all duration-500 ${
                        showDeltaRow3 ? 'opacity-100' : 'opacity-0 -translate-x-8 pointer-events-none'
                      }`}
                      style={{
                        animation: showDeltaRow3 ? 'delta-slide-in 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                      }}
                    >
                      <div className="w-24 py-2.5 rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-600 border border-blue-400/80 shadow-[0_0_15px_rgba(59,130,246,0.35)] flex items-center justify-center">
                        <span className="text-2xl font-black text-white">4 x</span>
                      </div>
                      <PersonIcon className="w-20 h-20 shrink-0 drop-shadow-[0_0_12px_rgba(56,189,248,0.6)]" />
                      <div className="flex-1 py-2.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 border border-emerald-400/80 shadow-[0_0_15px_rgba(16,185,129,0.35)] flex items-center justify-center">
                        <span className="text-2xl font-black text-white tracking-wide">&gt; 15.000</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ZONA INFERIORE: BLOCCO PODIO 2 (h-[200px]) */}
                <div className="w-full h-[200px] flex items-end">
                  <div
                    className={`w-full h-full transition-all duration-700 flex flex-col items-center justify-center rounded-t-3xl relative overflow-hidden select-none ${
                      showPodio2
                        ? 'border-2 border-slate-300 shadow-[0_0_55px_rgba(148,163,184,0.65)] bg-gradient-to-t from-slate-800 via-slate-700 to-slate-500 ring-2 ring-slate-300/40 opacity-100'
                        : 'opacity-0 pointer-events-none'
                    }`}
                    style={{
                      animation: showPodio2 ? 'podium-rise 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                    }}
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                    <span className="text-[105px] font-black text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.95)] select-none leading-none">
                      2
                    </span>
                    <span className="text-xs font-mono font-black tracking-widest text-slate-200 uppercase mt-1">
                      2ª CLASSIFICATA
                    </span>
                  </div>
                </div>
              </div>

              {/* ========================================================= */}
              {/* COLONNA 1: 1° POSTO (ORO - CENTRO - IL PIÙ ALTO)          */}
              {/* ========================================================= */}
              <div className="w-[540px] flex flex-col items-center justify-end z-20">
                {/* ZONA SUPERIORE: 6 PRESCELTI (2 FILE DA 3 - OMINI GRANDI) */}
                <div className="w-full flex flex-col items-center justify-end h-[360px] pb-4">
                  <div
                    className={`transition-all duration-600 flex flex-col items-center gap-3.5 ${
                      showPodio1Avatars ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
                    }`}
                  >
                    {/* Badge Titolo Campioni 1° Posto */}
                    <div className="flex flex-col items-center gap-1">
                      <div className="px-6 py-1.5 rounded-full bg-gradient-to-r from-amber-500/25 via-amber-400/35 to-amber-500/25 border border-amber-300 text-amber-200 font-mono font-black text-xs uppercase tracking-widest shadow-[0_0_20px_rgba(245,158,11,0.4)] flex items-center gap-2">
                        <span className="text-base leading-none">👑</span>
                        <span>ACCESSO DIRETTO • 6 PRESCELTI</span>
                      </div>
                      <span className="text-[10px] font-mono font-bold tracking-widest uppercase text-amber-300/70">
                        MASSIMO CONTINGENTE QUALIFICATO AL TAVOLO
                      </span>
                    </div>

                    {/* Fila 1 di 3 omini (grandi e ben distanziati) */}
                    <div className="flex items-center gap-7 pt-1">
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                    </div>

                    {/* Fila 2 di 3 omini */}
                    <div className="flex items-center gap-7">
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                    </div>
                  </div>
                </div>

                {/* ZONA INFERIORE: BLOCCO PODIO 1 (h-[280px]) */}
                <div className="w-full h-[280px] flex items-end">
                  <div
                    className={`w-full h-full transition-all duration-700 flex flex-col items-center justify-center rounded-t-3xl relative overflow-hidden select-none ${
                      showPodio1
                        ? 'border-2 border-amber-300 shadow-[0_0_75px_rgba(245,158,11,0.75)] bg-gradient-to-t from-amber-800 via-amber-600 to-amber-500 ring-2 ring-amber-300/50 opacity-100'
                        : 'opacity-0 pointer-events-none'
                    }`}
                    style={{
                      animation: showPodio1 ? 'podium-rise 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                    }}
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                    <span className="text-[135px] font-black text-white drop-shadow-[0_8px_28px_rgba(0,0,0,0.95)] select-none leading-none">
                      1
                    </span>
                    <span className="text-sm font-mono font-black tracking-widest text-amber-100 uppercase mt-1.5">
                      1ª CLASSIFICATA
                    </span>
                  </div>
                </div>
              </div>

              {/* ========================================================= */}
              {/* COLONNA 3: 3° POSTO (BRONZO - DESTRA - IL PIÙ BASSO)      */}
              {/* ========================================================= */}
              <div className="w-[490px] flex flex-col items-center justify-end">
                {/* ZONA SUPERIORE: 3 PRESCELTI (CENTRATI DIRETTAMENTE SU PODIO 3) */}
                <div className="w-full flex flex-col items-center justify-end h-[500px] pb-4">
                  <div
                    className={`transition-all duration-600 flex flex-col items-center gap-3.5 ${
                      showPodio3Avatars ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
                    }`}
                  >
                    {/* Badge Titolo 3° Posto che bilancia lo spazio alto */}
                    <div className="flex flex-col items-center text-center gap-1">
                      <div className="px-5 py-1.5 rounded-full bg-amber-950/60 border border-amber-600/70 text-amber-300 font-mono font-black text-xs uppercase tracking-widest shadow-[0_0_15px_rgba(180,83,9,0.35)] flex items-center gap-2">
                        <span className="text-base leading-none">🥉</span>
                        <span>3 PRESCELTI • CONTINGENTE BASE</span>
                      </div>
                      <span className="text-[10px] font-mono font-bold tracking-widest uppercase text-amber-400/70">
                        QUALIFICAZIONE GARANTITA INDIPENDENTEMENTE DAL DISTACCO
                      </span>
                    </div>

                    {/* 1 Fila da 3 omini (stessa dimensione generosa del 1° posto) */}
                    <div className="flex items-center gap-7 pt-1">
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                      <PersonIcon className="w-22 h-22 drop-shadow-[0_0_15px_rgba(56,189,248,0.7)]" />
                    </div>
                  </div>
                </div>

                {/* ZONA INFERIORE: BLOCCO PODIO 3 (h-[140px]) */}
                <div className="w-full h-[140px] flex items-end">
                  <div
                    className={`w-full h-full transition-all duration-700 flex flex-col items-center justify-center rounded-t-3xl relative overflow-hidden select-none ${
                      showPodio3
                        ? 'border-2 border-amber-600 shadow-[0_0_45px_rgba(180,83,9,0.6)] bg-gradient-to-t from-amber-950 via-amber-900 to-amber-700 ring-2 ring-amber-600/40 opacity-100'
                        : 'opacity-0 pointer-events-none'
                    }`}
                    style={{
                      animation: showPodio3 ? 'podium-rise 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) forwards' : 'none',
                    }}
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-white/15 to-transparent pointer-events-none" />
                    <span className="text-[85px] font-black text-white drop-shadow-[0_5px_18px_rgba(0,0,0,0.95)] select-none leading-none">
                      3
                    </span>
                    <span className="text-[11px] font-mono font-bold tracking-widest text-amber-300 uppercase mt-0.5">
                      3ª CLASSIFICATA
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>
      )}

      {/* Icona Play centrale quando in pausa all'inizio per avviare la voce narrante e le grafiche (visibile SOLO nel relatore) */}
      {isPresenterMode && !isPlaying && manualStep === 0 && !isAllRevealed && interactive && (
        <div
          onClick={togglePlay}
          className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/40 backdrop-blur-[2px] cursor-pointer transition-all duration-300 group"
        >
          <div className="w-28 h-28 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-black flex items-center justify-center pl-2 text-5xl shadow-[0_0_50px_rgba(245,158,11,0.7)] group-hover:scale-110 active:scale-95 transition-transform mb-4">
            ▶
          </div>
          <span className="text-base font-black tracking-widest uppercase text-amber-300 bg-black/70 px-6 py-2 rounded-full border border-amber-400/40 shadow-xl">
            Avvia Spiegazione con Voce Narrante (Spazio)
          </span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. BARRA DI CONTROLLO RELATORE (Visibile solo nel monitor Relatore)       */}
      {/* ========================================================================= */}
      {isPresenterMode && interactive && (
        <nav
          className={`absolute bottom-5 left-1/2 -translate-x-1/2 z-50 transition-all duration-300 ${
            showControls ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
          }`}
        >
          <div className="flex flex-col items-center gap-2 px-6 py-3 rounded-2xl bg-black/85 backdrop-blur-xl border border-white/20 shadow-[0_12px_45px_rgba(0,0,0,0.85)] text-white">
            {/* RIGA 1: SELETTORE SCENA (TAB PARTE 1 / PARTE 2) */}
            <div className="flex items-center gap-3 pb-1 border-b border-white/10 w-full justify-center">
              <span className="text-[10px] font-mono font-bold tracking-widest uppercase text-white/40">
                SCENA ATTIVA:
              </span>
              <button
                type="button"
                onClick={() => {
                  setActiveScene('fasi');
                  if (currentTime >= 29.5) seekTo(0);
                }}
                className={`px-4 py-1 rounded-lg text-xs font-black uppercase transition-all cursor-pointer ${
                  activeScene === 'fasi'
                    ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-[0_0_15px_rgba(239,68,68,0.7)]'
                    : 'bg-white/10 text-white/70 hover:bg-white/20'
                }`}
              >
                📋 1. Fasi del Torneo (0s - 29s)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveScene('termopili');
                  if (currentTime < 29.5) seekTo(29.8);
                }}
                className={`px-4 py-1 rounded-lg text-xs font-black uppercase transition-all cursor-pointer ${
                  activeScene === 'termopili'
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.7)]'
                    : 'bg-white/10 text-white/70 hover:bg-white/20'
                }`}
              >
                🏆 2. Termopili & Podio (30s - 50s)
              </button>
            </div>

            {/* RIGA 2: CONTROLLI TIMELINE & AUDIO */}
            <div className="flex items-center gap-3">
              {/* Play / Pausa */}
              <button
                type="button"
                onClick={togglePlay}
                className="w-9 h-9 rounded-xl bg-amber-500 hover:bg-amber-400 text-black flex items-center justify-center font-black text-sm shadow-md transition-transform active:scale-95 cursor-pointer"
                title={isPlaying ? 'Pausa (Spazio o K)' : 'Avvia Voce Narrante (Spazio o K)'}
              >
                {isPlaying ? '⏸' : '▶'}
              </button>

              {/* Riavvia */}
              <button
                type="button"
                onClick={restartPlayback}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-sm font-bold border border-white/15 cursor-pointer transition-colors"
                title="Riavvia dall'inizio (R)"
              >
                ↺
              </button>

              {/* Reset Totale */}
              <button
                type="button"
                onClick={resetAllState}
                className="w-9 h-9 rounded-xl bg-red-950/70 hover:bg-red-900 border border-red-500/50 text-red-200 flex items-center justify-center text-xs font-black cursor-pointer transition-colors"
                title="Azzera tutto a schermata pulita"
              >
                ■
              </button>

              {/* Scrubber Temporale */}
              <div className="flex items-center gap-2 px-2">
                <span className="text-xs font-mono font-bold text-white/70 w-10 text-right">
                  {formatTime(currentTime)}
                </span>
                <div
                  className="w-48 h-2.5 bg-white/15 rounded-full overflow-hidden cursor-pointer relative"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const clickX = e.clientX - rect.left;
                    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
                    seekTo(ratio * duration);
                  }}
                >
                  <div
                    className="h-full bg-gradient-to-r from-red-500 via-emerald-400 to-sky-400 transition-all duration-100"
                    style={{ width: `${Math.min(100, (currentTime / duration) * 100)}%` }}
                  />
                </div>
                <span className="text-xs font-mono font-bold text-white/50 w-10">
                  {formatTime(duration)}
                </span>
              </div>

              <div className="h-6 w-[1px] bg-white/20" />

              {/* Salti Rapidi Fasi Torneo (Parte 1) */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={jumpToFase1}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase transition-all cursor-pointer ${
                    activeScene === 'fasi' && manualStep === 1
                      ? 'bg-red-600 text-white shadow-[0_0_10px_rgba(239,68,68,0.7)]'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                  title="Fase 1 (Tasto 1)"
                >
                  F1
                </button>
                <button
                  type="button"
                  onClick={jumpToFase2}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase transition-all cursor-pointer ${
                    activeScene === 'fasi' && manualStep === 2
                      ? 'bg-emerald-600 text-white shadow-[0_0_10px_rgba(16,185,129,0.7)]'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                  title="Fase 2 (Tasto 2)"
                >
                  F2
                </button>
                <button
                  type="button"
                  onClick={jumpToFase3}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase transition-all cursor-pointer ${
                    activeScene === 'fasi' && manualStep === 3
                      ? 'bg-sky-600 text-white shadow-[0_0_10px_rgba(2,132,199,0.7)]'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                  title="Fase 3 (Tasto 3)"
                >
                  F3
                </button>
              </div>

              <div className="h-6 w-[1px] bg-white/20" />

              {/* Salti Rapidi Podio Termopili (Parte 2) */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={jumpToPodio1}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase transition-all cursor-pointer ${
                    activeScene === 'termopili' && manualStep === 5
                      ? 'bg-amber-600 text-white shadow-[0_0_10px_rgba(245,158,11,0.7)]'
                      : 'bg-amber-950/60 text-amber-200 hover:bg-amber-900/80 border border-amber-600/40'
                  }`}
                  title="1° Podio Oro: 6 Prescelti (Tasto 5)"
                >
                  1° Oro
                </button>
                <button
                  type="button"
                  onClick={jumpToPodio2Delta}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase transition-all cursor-pointer ${
                    activeScene === 'termopili' && manualStep === 6
                      ? 'bg-slate-600 text-white shadow-[0_0_10px_rgba(148,163,184,0.7)]'
                      : 'bg-slate-900/60 text-slate-200 hover:bg-slate-800/80 border border-slate-500/40'
                  }`}
                  title="2° Podio Argento: Delta Regole (Tasto 6)"
                >
                  2° Delta
                </button>
                <button
                  type="button"
                  onClick={jumpToPodio3}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase transition-all cursor-pointer ${
                    activeScene === 'termopili' && manualStep === 7
                      ? 'bg-amber-800 text-white shadow-[0_0_10px_rgba(180,83,9,0.7)]'
                      : 'bg-amber-950/60 text-amber-300 hover:bg-amber-900/80 border border-amber-800/40'
                  }`}
                  title="3° Podio Bronzo: 3 Prescelti (Tasto 7)"
                >
                  3° Bronzo
                </button>
              </div>

              <div className="h-6 w-[1px] bg-white/20" />

              {/* Svela Tutto */}
              <button
                type="button"
                onClick={revealEverything}
                className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                  isAllRevealed
                    ? 'bg-white text-black shadow-[0_0_15px_rgba(255,255,255,0.7)]'
                    : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
                }`}
                title="Mostra tutti gli elementi svelati (S o Invio)"
              >
                Tutto Svelato
              </button>

              {/* Mute Audio */}
              <button
                type="button"
                onClick={toggleMute}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-sm font-bold border border-white/15 cursor-pointer transition-colors"
                title={isMuted ? 'Riattiva Voce Narrante (M)' : 'Silenzia Voce Narrante (M)'}
              >
                {isMuted ? '🔇' : '🔊'}
              </button>
            </div>
          </div>
        </nav>
      )}
    </div>
  );
}

// =========================================================================
// GRAFICA VETTORIALE AD ALTA DEFINIZIONE (SVG nativo ultra-dettagliato)
// =========================================================================

/**
 * Avatar Prescelto Olografico (Sagoma testa + spalle con contorno neon e fill scuro)
 * Ispirato al design del video pt2.mov
 */
function PersonIcon({ className = 'w-24 h-24' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      style={{ filter: 'drop-shadow(0 0 10px rgba(56,189,248,0.55))' }}
    >
      {/* Testa Circolare con bordo neon ciano */}
      <circle
        cx="32"
        cy="18"
        r="11"
        fill="#07090f"
        stroke="#38bdf8"
        strokeWidth="3.6"
      />

      {/* Busto Sagomato con spalle arrotondate */}
      <path
        d="M 12 55 C 12 41.5, 19 36, 32 36 C 45 36, 52 41.5, 52 55 C 52 57.5, 49 57.5, 46 57.5 L 18 57.5 C 15 57.5, 12 57.5, 12 55 Z"
        fill="#07090f"
        stroke="#38bdf8"
        strokeWidth="3.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Monete d'Oro cesellate con riflessi dorati 3D
 */
function CoinsGraphic({ className = 'w-20 h-20' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className}>
      <defs>
        <linearGradient id="goldEdge" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="40%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#854d0e" />
        </linearGradient>
        <linearGradient id="goldFace" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="60%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#ca8a04" />
        </linearGradient>
        <linearGradient id="goldRim" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ca8a04" />
          <stop offset="50%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#a16207" />
        </linearGradient>
      </defs>

      {/* Pila 1 */}
      <g>
        <path d="M 16 46 C 16 54 52 54 52 46 L 52 53 C 52 61 16 61 16 53 Z" fill="url(#goldEdge)" />
        <ellipse cx="34" cy="46" rx="18" ry="7" fill="url(#goldFace)" stroke="url(#goldRim)" strokeWidth="1" />

        <path d="M 16 38 C 16 46 52 46 52 38 L 52 45 C 52 53 16 53 16 45 Z" fill="url(#goldEdge)" />
        <ellipse cx="34" cy="38" rx="18" ry="7" fill="url(#goldFace)" stroke="url(#goldRim)" strokeWidth="1" />

        <path d="M 16 30 C 16 38 52 38 52 30 L 52 37 C 52 45 16 45 16 37 Z" fill="url(#goldEdge)" />
        <ellipse cx="34" cy="30" rx="18" ry="7" fill="url(#goldFace)" stroke="url(#goldRim)" strokeWidth="1" />

        <ellipse cx="34" cy="22" rx="18" ry="7" fill="url(#goldFace)" stroke="url(#goldRim)" strokeWidth="1.2" />
        <ellipse cx="34" cy="22" rx="13" ry="4.8" fill="none" stroke="#854d0e" strokeWidth="0.9" strokeDasharray="2 1.5" />
        <circle cx="34" cy="22" r="2.5" fill="#854d0e" />
      </g>

      {/* Pila 2 */}
      <g>
        <path d="M 46 72 C 46 80 86 80 86 72 L 86 79 C 86 87 46 87 46 79 Z" fill="url(#goldEdge)" />
        <ellipse cx="66" cy="72" rx="20" ry="7.5" fill="url(#goldFace)" stroke="url(#goldRim)" strokeWidth="1" />

        <path d="M 46 64 C 46 72 86 72 86 64 L 86 71 C 86 79 46 79 46 71 Z" fill="url(#goldEdge)" />
        <ellipse cx="66" cy="64" rx="20" ry="7.5" fill="url(#goldFace)" stroke="url(#goldRim)" strokeWidth="1" />

        <path d="M 46 56 C 46 64 86 64 86 56 L 86 63 C 86 71 46 71 46 63 Z" fill="url(#goldEdge)" />
        <ellipse cx="66" cy="56" rx="20" ry="7.5" fill="url(#goldFace)" stroke="url(#goldRim)" strokeWidth="1" />

        <ellipse cx="66" cy="48" rx="20" ry="7.5" fill="url(#goldFace)" stroke="url(#goldRim)" strokeWidth="1.2" />
        <ellipse cx="66" cy="48" rx="14.5" ry="5.2" fill="none" stroke="#854d0e" strokeWidth="1" strokeDasharray="2 1.5" />
        <text x="66" y="51" textAnchor="middle" fill="#854d0e" fontSize="7" fontWeight="900" fontFamily="sans-serif">PT</text>
      </g>
    </svg>
  );
}

/**
 * Icona Bonus Equipaggiamento (Prescelti con Mirino Tattico)
 */
function BonusGraphic({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className}>
      <defs>
        <linearGradient id="emeraldBonusGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a7f3d0" />
          <stop offset="50%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>

      <circle cx="28" cy="40" r="8" fill="#10b981" opacity="0.8" />
      <path d="M 14 66 C 14 55 42 55 42 66 Z" fill="#10b981" opacity="0.8" />

      <circle cx="72" cy="40" r="8" fill="#10b981" opacity="0.8" />
      <path d="M 58 66 C 58 55 86 55 86 66 Z" fill="#10b981" opacity="0.8" />

      <circle cx="50" cy="35" r="10" fill="url(#emeraldBonusGrad)" />
      <path d="M 30 68 C 30 53 70 53 70 68 Z" fill="url(#emeraldBonusGrad)" />

      <circle
        cx="50"
        cy="42"
        r="24"
        stroke="#6ee7b7"
        strokeWidth="3.5"
        strokeDasharray="4 2.5"
      />
      <line x1="22" y1="42" x2="28" y2="42" stroke="#6ee7b7" strokeWidth="3" strokeLinecap="round" />
      <line x1="72" y1="42" x2="78" y2="42" stroke="#6ee7b7" strokeWidth="3" strokeLinecap="round" />
      <line x1="50" y1="14" x2="50" y2="20" stroke="#6ee7b7" strokeWidth="3" strokeLinecap="round" />
      <line x1="50" y1="64" x2="50" y2="70" stroke="#6ee7b7" strokeWidth="3" strokeLinecap="round" />

      <line x1="68" y1="60" x2="85" y2="77" stroke="#34d399" strokeWidth="5" strokeLinecap="round" />
      <circle cx="85" cy="77" r="2.5" fill="#a7f3d0" />
    </svg>
  );
}

/**
 * Trofeo Trionfale delle Termopili
 */
function TrophyGraphic({ className = 'w-20 h-20' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className}>
      <defs>
        <linearGradient id="trophyGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="35%" stopColor="#fde047" />
          <stop offset="70%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#a16207" />
        </linearGradient>
        <linearGradient id="cupShine" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      <path
        d="M 28 22 L 72 22 C 72 48, 62 58, 50 58 C 38 58, 28 48, 28 22 Z"
        fill="url(#trophyGold)"
        stroke="#fef08a"
        strokeWidth="1.5"
      />
      <path
        d="M 33 24 L 43 24 C 41 42, 37 46, 35 48 C 33 44, 32 34, 33 24 Z"
        fill="url(#cupShine)"
      />

      <path
        d="M 28 26 C 14 26, 13 46, 29 48"
        stroke="url(#trophyGold)"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path
        d="M 72 26 C 86 26, 87 46, 71 48"
        stroke="url(#trophyGold)"
        strokeWidth="4.5"
        strokeLinecap="round"
      />

      <path d="M 45 58 L 55 58 L 55 72 L 45 72 Z" fill="url(#trophyGold)" />
      <rect x="42" y="70" width="16" height="4" rx="2" fill="#ca8a04" />

      <path d="M 30 74 L 70 74 L 74 86 L 26 86 Z" fill="url(#trophyGold)" stroke="#ca8a04" strokeWidth="1" />
      <rect x="34" y="76" width="32" height="7" rx="1.5" fill="#78350f" opacity="0.6" />
      <circle cx="50" cy="79.5" r="1.5" fill="#fef08a" />

      <path
        d="M 50 30 L 52 35 L 57 35 L 53 38 L 54.5 43 L 50 40 L 45.5 43 L 47 38 L 43 35 L 48 35 Z"
        fill="#ffffff"
        opacity="0.9"
      />
    </svg>
  );
}

import { useEffect, useId } from 'react';
import { assetUrl } from './assetUrl';

export const TIMER_SFX_PATHS = {
  tick: '/Audio/Effetti sonori/ticchettio_timer.mp3',
  gong: '/Audio/Effetti sonori/gong_timer.mp3',
  explosion: '/Audio/Effetti sonori/esplosione_bomba.mp3',
} as const;

const DEFAULT_TICK_VOLUME = 0.6;

function isSecondarySilentWindow(): boolean {
  if (typeof window === 'undefined') return true;
  const mode = new URLSearchParams(window.location.search).get('mode');
  return (
    mode === 'games' ||
    mode === 'scores' ||
    mode === 'ipad' ||
    mode === 'broadcast' ||
    mode === 'broadcast-hud' ||
    mode === 'obs-remote'
  );
}

const activeTickOwners = new Set<string>();
let sharedTickAudio: HTMLAudioElement | null = null;
let lastGongPlayedAt = 0;
let lastExplosionPlayedAt = 0;

function getSharedTickAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  const resolved = assetUrl(TIMER_SFX_PATHS.tick);
  if (!resolved) return null;
  if (!sharedTickAudio) {
    sharedTickAudio = new Audio(resolved);
    sharedTickAudio.loop = true;
    sharedTickAudio.preload = 'auto';
  }
  return sharedTickAudio;
}

export function startTimerTicking(ownerId: string, volume = DEFAULT_TICK_VOLUME): void {
  if (isSecondarySilentWindow()) return;
  const wasEmpty = activeTickOwners.size === 0;
  activeTickOwners.add(ownerId);
  const audio = getSharedTickAudio();
  if (!audio) return;
  audio.loop = true;
  audio.volume = Math.max(0, Math.min(1, volume));
  if (wasEmpty) {
    try {
      audio.currentTime = 0;
    } catch {}
  }
  if (audio.paused) {
    audio.play().catch(() => {});
  }
}

export function stopTimerTicking(ownerId: string): void {
  activeTickOwners.delete(ownerId);
  if (activeTickOwners.size === 0 && sharedTickAudio) {
    try {
      sharedTickAudio.pause();
      sharedTickAudio.currentTime = 0;
    } catch {}
  }
}

export function stopAllTimerTicking(): void {
  activeTickOwners.clear();
  if (sharedTickAudio) {
    try {
      sharedTickAudio.pause();
      sharedTickAudio.currentTime = 0;
    } catch {}
  }
}

/**
 * Riproduce il ticchettio meccanico finché il timer è attivo nella finestra controller/relatore,
 * arrestandolo automaticamente alla scadenza, allo stop manuale o all'unmount del componente.
 */
export function useTimerTicking(isActive: boolean, enabled: boolean, volume = DEFAULT_TICK_VOLUME): void {
  const ownerId = useId();
  useEffect(() => {
    if (isActive && enabled) {
      startTimerTicking(ownerId, volume);
    } else {
      stopTimerTicking(ownerId);
    }
    return () => {
      stopTimerTicking(ownerId);
    };
  }, [isActive, enabled, ownerId, volume]);
}

function playFallbackSynthGong(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [220, 277, 330, 440].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.015);
      gain.gain.setValueAtTime(0.14 / (i + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.015);
      osc.stop(now + 1.9);
    });
    setTimeout(() => ctx.close().catch(() => {}), 2100);
  } catch {}
}

/**
 * Suono gong reale allo scadere dei timer (solo su finestra controller/relatore/sandbox).
 */
export function playTimerGongSound(volume = 1.0): void {
  if (isSecondarySilentWindow()) return;
  const now = Date.now();
  if (now - lastGongPlayedAt < 250) return;
  lastGongPlayedAt = now;

  if (sharedTickAudio && !sharedTickAudio.paused && activeTickOwners.size === 0) {
    try {
      sharedTickAudio.pause();
      sharedTickAudio.currentTime = 0;
    } catch {}
  }

  try {
    const resolved = assetUrl(TIMER_SFX_PATHS.gong);
    if (!resolved) {
      playFallbackSynthGong();
      return;
    }
    const audio = new Audio(resolved);
    audio.volume = Math.max(0, Math.min(1, volume));
    audio.play().catch(() => {
      playFallbackSynthGong();
    });
  } catch {
    playFallbackSynthGong();
  }
}

/**
 * Esplosione bomba reale (secondi 7-8 tagliati), usata in Gioco 3 quando esce la parola bomba.
 */
export function playBombExplosionSound(volume = 1.0, onFallback?: () => void): void {
  if (isSecondarySilentWindow()) return;
  const now = Date.now();
  if (now - lastExplosionPlayedAt < 250) return;
  lastExplosionPlayedAt = now;

  try {
    const resolved = assetUrl(TIMER_SFX_PATHS.explosion);
    if (!resolved) {
      onFallback?.();
      return;
    }
    const audio = new Audio(resolved);
    audio.volume = Math.max(0, Math.min(1, volume));
    audio.play().catch(() => {
      onFallback?.();
    });
  } catch {
    onFallback?.();
  }
}

import { assetUrl, idbBlobUrlCache } from './assetUrl';
import { dataURItoBlob, getLargeFile } from './idbStore';
import { resolveGameSlots, getModuleMeta } from './gameRegistry';
import type { NadiaQuestionItem, QuizSetupState } from '../views/QuizSetupView';

export type ScalettaSourceKind = 'fixed' | 'video' | 'audio' | 'estimate' | 'custom' | 'empty';

export interface ScalettaItem {
  id: string;
  boxNum: number;
  icon: string;
  title: string;
  subtitle?: string;
  durationSec: number;
  defaultDurationSec: number;
  sourceKind: ScalettaSourceKind;
  sourceLabel: string;
  startSec: number;
  endSec: number;
  isNadia?: boolean;
  note?: string;
}

export interface ScalettaSection {
  id: string;
  boxNum: number;
  title: string;
  subtitle: string;
  note?: string;
  accentClass: string;
  badgeText: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  items: ScalettaItem[];
}

export interface ScalettaResult {
  startTimeStr: string;
  startSec: number;
  endSec: number;
  totalDurationSec: number;
  sections: ScalettaSection[];
  videosReadCount: number;
  videosExpectedCount: number;
}

export interface ScalettaOptions {
  startTime: string; // "HH:MM", default "20:30"
  breakMinutes?: number;
  customDurations?: Record<string, number>;
  itemNotes?: Record<string, string>;
  box0Note?: string;
  pausaNote?: string;
}

export interface ScalettaConfig {
  isGenerated: boolean;
  startTime: string;
  breakMinutes: number;
  mediaDurations: Record<string, number>;
  customDurations: Record<string, number>;
  itemNotes?: Record<string, string>;
  box0Note?: string;
  pausaNote?: string;
  savedAt?: string;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|svg|webp|bmp|avif)($|\?)/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|mkv|m4v|ogv)($|\?)/i;
const AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|aac|flac)($|\?)/i;

function extractRefFilename(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed.startsWith('idb://')) {
    const match = trimmed.match(/[?&]name=([^&]+)/);
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }
  }
  return trimmed.split('?')[0];
}

export function isLikelyImageRef(rawPath: string | undefined | null): boolean {
  if (!rawPath || typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/')) return true;
  return IMAGE_EXT_RE.test(extractRefFilename(trimmed));
}

export function isLikelyVideoRef(rawPath: string | undefined | null): boolean {
  if (!rawPath || typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim();
  if (!trimmed || isLikelyImageRef(trimmed)) return false;
  if (trimmed.startsWith('data:video/')) return true;
  if (trimmed.startsWith('data:audio/')) return false;
  if (VIDEO_EXT_RE.test(extractRefFilename(trimmed))) return true;
  return trimmed.toLowerCase().includes('/video/');
}

export function isLikelyAudioRef(rawPath: string | undefined | null): boolean {
  if (!rawPath || typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim();
  if (!trimmed || isLikelyImageRef(trimmed)) return false;
  if (trimmed.startsWith('data:audio/')) return true;
  if (AUDIO_EXT_RE.test(extractRefFilename(trimmed))) return true;
  return trimmed.toLowerCase().includes('/audio/');
}

async function resolvePlayableUrl(rawPath: string): Promise<string> {
  const trimmed = rawPath.trim();
  if (!trimmed) return '';

  const direct = assetUrl(trimmed);
  if (direct) return direct;

  if (trimmed.startsWith('idb://')) {
    const cleanKey = trimmed.replace('idb://', '').split('?')[0];
    try {
      const val = await getLargeFile(cleanKey);
      if (val instanceof Blob || (typeof val === 'string' && val.startsWith('data:'))) {
        const blob = val instanceof Blob ? val : dataURItoBlob(val);
        const blobUrl = URL.createObjectURL(blob);
        idbBlobUrlCache.set(trimmed, blobUrl);
        idbBlobUrlCache.set(`idb://${cleanKey}`, blobUrl);
        return blobUrl;
      }
    } catch {
      return '';
    }
  }

  return '';
}

/**
 * Legge i metadati di un file video o audio per ottenere la durata reale in secondi.
 */
export async function probeMediaDurationSeconds(
  rawPath: string | undefined | null,
  kind: 'video' | 'audio'
): Promise<number | null> {
  if (!rawPath || typeof rawPath !== 'string' || !rawPath.trim()) return null;
  if (isLikelyImageRef(rawPath)) return null;

  const playableUrl = await resolvePlayableUrl(rawPath);
  if (!playableUrl) return null;

  return new Promise<number | null>((resolve) => {
    let settled = false;
    const el = document.createElement(kind);
    el.preload = 'metadata';

    const cleanup = () => {
      el.onloadedmetadata = null;
      el.onerror = null;
      try {
        el.removeAttribute('src');
        el.load();
      } catch {
        // ignore cleanup error
      }
    };

    const finish = (val: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      cleanup();
      resolve(val);
    };

    const timerId = window.setTimeout(() => finish(null), 5000);

    el.onloadedmetadata = () => {
      const d = el.duration;
      if (Number.isFinite(d) && d > 0) {
        finish(Math.round(d));
      } else {
        finish(null);
      }
    };

    el.onerror = () => finish(null);
    el.src = playableUrl;
  });
}

/**
 * Raccoglie tutti i media (video e audio spiegazioni) configurati nel setup
 * e legge in parallelo le loro durate reali.
 */
export async function probeAllSetupMediaDurations(
  state: QuizSetupState
): Promise<Record<string, number>> {
  const targets = new Map<string, 'video' | 'audio'>();

  const registerVideo = (ref: string | undefined | null) => {
    if (ref && ref.trim() && isLikelyVideoRef(ref)) {
      targets.set(ref.trim(), 'video');
    }
  };
  const registerAudio = (ref: string | undefined | null) => {
    if (ref && ref.trim() && isLikelyAudioRef(ref)) {
      targets.set(ref.trim(), 'audio');
    }
  };

  // Box 0 videos & audio
  registerVideo(state.box0?.videoPreSigla);
  registerVideo(state.box0?.videoSigla);
  registerVideo(state.box0?.videoSpiegazione);
  registerVideo(state.box0?.introduzioneNadia?.video);
  registerAudio(state.box0?.audioSpiegazione || '/Audio/Spiegazioni/spiegazione_fasi_audio.mp3');
  registerAudio(state.box0?.introduzioneNadia?.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_nadia.mp3');

  // Box 1..N explanation videos / audios (dinamici da gameSlots)
  const defaultAudioByModule: Record<string, string> = {
    nessuno: '/Audio/Spiegazioni/Spiegazione_box1.mp3',
    classifiche: '/Audio/Spiegazioni/Spiegazione_box2.mp3',
    password: '/Audio/Spiegazioni/Spiegazione_box3.mp3',
    frase_tempo: '/Audio/Spiegazioni/Spiegazione_box4.mp3',
    finale_squadre: '/Audio/Spiegazioni/Spiegazione_box5.mp3',
  };
  for (const slot of resolveGameSlots(state)) {
    const d = (slot.data || {}) as any;
    registerVideo(d.videoSpiegazione);
    registerAudio(d.audioSpiegazione || defaultAudioByModule[slot.moduleType]);
    if (slot.moduleType === 'custom_quiz' && Array.isArray(d.domande)) {
      for (const q of d.domande) {
        registerVideo(q?.mediaUrl);
        registerAudio(q?.mediaUrl);
      }
    }
  }

  const entries = Array.from(targets.entries());
  const results = await Promise.all(
    entries.map(async ([ref, kind]) => {
      const sec = await probeMediaDurationSeconds(ref, kind);
      return [ref, sec] as const;
    })
  );

  const durations: Record<string, number> = {};
  for (const [ref, sec] of results) {
    if (sec !== null && sec > 0) {
      durations[ref] = sec;
    }
  }
  return durations;
}

export function parseStartTimeToSeconds(startTime: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((startTime || '').trim());
  if (!match) return 20 * 3600 + 30 * 60; // Default 20:30
  const hh = Math.min(23, Math.max(0, parseInt(match[1], 10)));
  const mm = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  return hh * 3600 + mm * 60;
}

export function formatClockTime(totalSec: number, withSeconds = false): string {
  const normalized = ((Math.round(totalSec) % 86400) + 86400) % 86400;
  const hh = Math.floor(normalized / 3600);
  const mm = Math.floor((normalized % 3600) / 60);
  const ss = normalized % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (withSeconds && ss > 0) {
    return `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
  }
  return `${pad(hh)}:${pad(mm)}`;
}

export function formatDurationCompact(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const hh = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = sec % 60;
  if (hh > 0) {
    return ss > 0 ? `${hh}h ${mm}m ${ss}s` : `${hh}h ${String(mm).padStart(2, '0')}m`;
  }
  if (mm > 0) {
    return ss > 0 ? `${mm}m ${String(ss).padStart(2, '0')}s` : `${mm} min`;
  }
  return `${ss}s`;
}

export function formatDurationClock(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const mm = Math.floor(sec / 60);
  const ss = sec % 60;
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

function getSortedNadiaList(state: QuizSetupState) {
  return [...(state.nadia?.domande || [])]
    .filter((d) => (d.domanda && d.domanda.trim()) || (d.rispostaCorretta && d.rispostaCorretta.trim()))
    .sort(
      (a, b) =>
        Number(a.targetBox) * 1000 +
        Number(a.targetQuestion) -
        (Number(b.targetBox) * 1000 + Number(b.targetQuestion))
    )
    .map((nd, idx) => ({ nd, nadiaNum: idx + 1 }));
}

function getMediaName(rawPath: string | undefined): string {
  if (!rawPath) return '';
  const name = extractRefFilename(rawPath);
  const parts = name.split('/');
  return parts[parts.length - 1] || name;
}

export function buildScaletta(
  state: QuizSetupState,
  mediaDurations: Record<string, number>,
  options: ScalettaOptions
): ScalettaResult {
  const startTimeStr = options.startTime || '20:30';
  const startSec = parseStartTimeToSeconds(startTimeStr);
  const customDurations = options.customDurations || {};
  const itemNotes = options.itemNotes || {};
  let cursorSec = startSec;
  let videosReadCount = 0;
  let videosExpectedCount = 0;

  const pushItem = (
    items: ScalettaItem[],
    draft: Omit<ScalettaItem, 'startSec' | 'endSec' | 'defaultDurationSec'>
  ) => {
    const defaultDurationSec = Math.max(0, Math.round(draft.durationSec));
    const override = customDurations[draft.id];
    const hasOverride = typeof override === 'number' && Number.isFinite(override) && override >= 0;
    const finalDur = hasOverride ? Math.round(override) : defaultDurationSec;
    const itemStart = cursorSec;
    const itemEnd = cursorSec + finalDur;
    cursorSec = itemEnd;
    const rawNote = draft.boxNum === 0 ? itemNotes[draft.id] : undefined;
    const trimmedNote = typeof rawNote === 'string' ? rawNote.trim() : '';

    items.push({
      ...draft,
      durationSec: finalDur,
      defaultDurationSec,
      sourceKind: hasOverride ? 'custom' : draft.sourceKind,
      sourceLabel: hasOverride ? `Modificato (base ${formatDurationClock(defaultDurationSec)})` : draft.sourceLabel,
      startSec: itemStart,
      endSec: itemEnd,
      note: trimmedNote || draft.note || undefined,
    });
  };

  const resolveVideoItemDuration = (
    rawRef: string | undefined | null,
    fallbackEstimateSec: number,
    emptyLabel: string
  ): { durationSec: number; sourceKind: ScalettaSourceKind; sourceLabel: string; subtitle?: string } => {
    const trimmed = (rawRef || '').trim();
    if (!trimmed || !isLikelyVideoRef(trimmed)) {
      return {
        durationSec: 0,
        sourceKind: 'empty',
        sourceLabel: emptyLabel,
      };
    }
    videosExpectedCount += 1;
    const realSec = mediaDurations[trimmed];
    if (typeof realSec === 'number' && realSec > 0) {
      videosReadCount += 1;
      return {
        durationSec: realSec,
        sourceKind: 'video',
        sourceLabel: `Video reale (${formatDurationClock(realSec)})`,
        subtitle: getMediaName(trimmed),
      };
    }
    return {
      durationSec: fallbackEstimateSec,
      sourceKind: 'estimate',
      sourceLabel: 'Stima (durata video non letta)',
      subtitle: getMediaName(trimmed),
    };
  };

  const resolveExplanationTiming = (
    videoRef: string | undefined | null,
    audioRef: string | undefined | null,
    extraTalkSec: number,
    fallbackTotalSec: number
  ): { durationSec: number; sourceKind: ScalettaSourceKind; sourceLabel: string } => {
    const trimmedVideo = (videoRef || '').trim();
    if (trimmedVideo && isLikelyVideoRef(trimmedVideo)) {
      videosExpectedCount += 1;
      const vSec = mediaDurations[trimmedVideo];
      if (typeof vSec === 'number' && vSec > 0) {
        videosReadCount += 1;
        return {
          durationSec: vSec + extraTalkSec,
          sourceKind: 'video',
          sourceLabel:
            extraTalkSec > 0
              ? `Video ${formatDurationClock(vSec)} + ${extraTalkSec}s commento`
              : `Video reale (${formatDurationClock(vSec)})`,
        };
      }
    }
    const trimmedAudio = (audioRef || '').trim();
    if (trimmedAudio && isLikelyAudioRef(trimmedAudio)) {
      const aSec = mediaDurations[trimmedAudio];
      if (typeof aSec === 'number' && aSec > 0) {
        return {
          durationSec: aSec + extraTalkSec,
          sourceKind: 'audio',
          sourceLabel: `Audio ${formatDurationClock(aSec)} + ${extraTalkSec}s intro`,
        };
      }
    }
    return {
      durationSec: fallbackTotalSec,
      sourceKind: 'estimate',
      sourceLabel: 'Stima spiegazione',
    };
  };

  const sections: ScalettaSection[] = [];
  const nadiaList = getSortedNadiaList(state);
  const placedNadia = new Set<number>();

  const appendNadiaForSlot = (items: ScalettaItem[], boxNum: number, questionNum: number) => {
    nadiaList.forEach(({ nd, nadiaNum }: { nd: NadiaQuestionItem; nadiaNum: number }, idx) => {
      if (!placedNadia.has(idx) && Number(nd.targetBox) === boxNum && Number(nd.targetQuestion) === questionNum) {
        placedNadia.add(idx);
        pushItem(items, {
          id: `nadia_${nd.id || `${boxNum}_${questionNum}_${nadiaNum}`}`,
          boxNum,
          icon: '✨',
          title: `Mille e una Nadia #${nadiaNum}`,
          subtitle: nd.domanda ? nd.domanda.slice(0, 72) + (nd.domanda.length > 72 ? '…' : '') : 'Domanda speciale jolly',
          durationSec: 90,
          sourceKind: 'estimate',
          sourceLabel: 'Stima evento Nadia (1:30)',
          isNadia: true,
        });
      }
    });
  };

  const appendRemainingNadiaForBox = (items: ScalettaItem[], boxNum: number) => {
    nadiaList.forEach(({ nd, nadiaNum }, idx) => {
      if (!placedNadia.has(idx) && Number(nd.targetBox) === boxNum) {
        placedNadia.add(idx);
        pushItem(items, {
          id: `nadia_${nd.id || `${boxNum}_extra_${nadiaNum}`}`,
          boxNum,
          icon: '✨',
          title: `Mille e una Nadia #${nadiaNum}`,
          subtitle: nd.domanda ? nd.domanda.slice(0, 72) + (nd.domanda.length > 72 ? '…' : '') : 'Domanda speciale jolly',
          durationSec: 90,
          sourceKind: 'estimate',
          sourceLabel: 'Stima evento Nadia (1:30)',
          isNadia: true,
        });
      }
    });
  };

  // ==================== BOX 0 — INTRODUZIONE ====================
  {
    const b0Start = cursorSec;
    const items: ScalettaItem[] = [];

    // 1. Scenetta -> 10 minuti fissi
    pushItem(items, {
      id: 'box0_scenetta',
      boxNum: 0,
      icon: '🎭',
      title: '1. Scenetta iniziale',
      subtitle: state.box0?.scenetta?.titolo || 'IMPERIO VIII — Regolamento & Delta Punti',
      durationSec: 10 * 60,
      sourceKind: 'fixed',
      sourceLabel: 'Regola setup (10 min)',
    });

    // 2. Video Pre-Sigla -> leggi durata video
    const preSiglaInfo = resolveVideoItemDuration(state.box0?.videoPreSigla, 120, 'Nessun video impostato');
    pushItem(items, {
      id: 'box0_presigla',
      boxNum: 0,
      icon: '🎞️',
      title: '2. Video Pre-Sigla',
      subtitle: preSiglaInfo.subtitle || (preSiglaInfo.durationSec === 0 ? 'Opzionale non configurato' : undefined),
      durationSec: preSiglaInfo.durationSec,
      sourceKind: preSiglaInfo.sourceKind,
      sourceLabel: preSiglaInfo.sourceLabel,
    });

    // 3. Video Sigla Ufficiale -> leggi durata video
    const siglaInfo = resolveVideoItemDuration(state.box0?.videoSigla, 150, 'Nessun video impostato');
    pushItem(items, {
      id: 'box0_sigla',
      boxNum: 0,
      icon: '🎵',
      title: '3. Video Sigla Ufficiale',
      subtitle: siglaInfo.subtitle || (siglaInfo.durationSec === 0 ? 'Non configurato' : undefined),
      durationSec: siglaInfo.durationSec,
      sourceKind: siglaInfo.sourceKind,
      sourceLabel: siglaInfo.sourceLabel,
    });

    // 4 & 5. Presentazione Squadre + Prova Pulsantiera -> 3 minuti totali (2:00 + 1:00)
    pushItem(items, {
      id: 'box0_squadre',
      boxNum: 0,
      icon: '👥',
      title: '4. Presentazione Squadre & Coppa',
      subtitle: (state.punteggi?.nomiSquadre || ['Squadra 1', 'Squadra 2', 'Squadra 3']).join(' • '),
      durationSec: 120,
      sourceKind: 'fixed',
      sourceLabel: 'Regola setup (2:00 di 3:00 totali)',
    });

    pushItem(items, {
      id: 'box0_pulsantiera',
      boxNum: 0,
      icon: '🚨',
      title: '5. Prova Pulsantiera',
      subtitle: 'Test reattività dei 3 pulsanti',
      durationSec: 60,
      sourceKind: 'fixed',
      sourceLabel: 'Regola setup (1:00 di 3:00 totali)',
    });

    // 6. Spiegazione Fasi del Quiz
    const b0Spieg = resolveExplanationTiming(
      state.box0?.videoSpiegazione,
      state.box0?.audioSpiegazione || '/Audio/Spiegazioni/spiegazione_fasi_audio.mp3',
      25,
      80
    );
    pushItem(items, {
      id: 'box0_spiegazione',
      boxNum: 0,
      icon: '📢',
      title: '6. Spiegazione Fasi Quiz & Podio',
      subtitle: 'Presentazione delle 3 fasi e delta omini',
      durationSec: b0Spieg.durationSec,
      sourceKind: b0Spieg.sourceKind,
      sourceLabel: b0Spieg.sourceLabel,
    });

    // 7. Introduzione Nadia -> se video configurato leggi durata video
    const nadiaVideoRef = (state.box0?.introduzioneNadia?.video || '').trim();
    if (nadiaVideoRef && isLikelyVideoRef(nadiaVideoRef)) {
      const nvInfo = resolveVideoItemDuration(nadiaVideoRef, 45, 'Video Nadia');
      pushItem(items, {
        id: 'box0_nadia',
        boxNum: 0,
        icon: '✨',
        title: '7. Introduzione Nadia (Video)',
        subtitle: nvInfo.subtitle || 'Regole Jolly del Sultano',
        durationSec: nvInfo.durationSec,
        sourceKind: nvInfo.sourceKind,
        sourceLabel: nvInfo.sourceLabel,
      });
    } else {
      const naInfo = resolveExplanationTiming(
        undefined,
        state.box0?.introduzioneNadia?.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_nadia.mp3',
        25,
        60
      );
      pushItem(items, {
        id: 'box0_nadia',
        boxNum: 0,
        icon: '✨',
        title: '7. Introduzione Nadia',
        subtitle: 'Spiegazione Jolly del Sultano',
        durationSec: naInfo.durationSec,
        sourceKind: naInfo.sourceKind,
        sourceLabel: naInfo.sourceLabel,
      });
    }

    const box0NoteTrimmed = (options.box0Note || '').trim();
    sections.push({
      id: 'section_box0',
      boxNum: 0,
      title: 'BOX 0 — Apertura, Sigle & Regolamento',
      subtitle: '7 passaggi introduttivi della serata',
      note: box0NoteTrimmed || undefined,
      accentClass: 'border-indigo-500/40 bg-indigo-950/20',
      badgeText: 'Introduzione',
      startSec: b0Start,
      endSec: cursorSec,
      durationSec: cursorSec - b0Start,
      items,
    });
  }

  // ==================== BOX 1..N DINAMICI (REGISTRO MODULARE) ====================
  const resolvedSlots = resolveGameSlots(state);
  const breakMinutes = Math.max(0, Math.round(options.breakMinutes || 0));
  const pausaNoteTrimmed = (options.pausaNote || '').trim();

  // Posizione della pausa intermedia: prima del primo slot di Fase 2 (in IMPERIO VIII cade esattamente tra Box 2 e Box 3)
  let breakBeforeSlotIdx = -1;
  if (breakMinutes > 0 && resolvedSlots.length > 0) {
    const firstPhase2Idx = resolvedSlots.findIndex((s) => s.phase === 2);
    if (firstPhase2Idx > 0) {
      breakBeforeSlotIdx = firstPhase2Idx;
    } else if (resolvedSlots.length >= 2) {
      breakBeforeSlotIdx = Math.ceil(resolvedSlots.length / 2);
    } else {
      breakBeforeSlotIdx = resolvedSlots.length;
    }
  }

  const pushBreakSection = () => {
    const pStart = cursorSec;
    const pItems: ScalettaItem[] = [];
    pushItem(pItems, {
      id: 'pausa_intermedia',
      boxNum: 99,
      icon: '☕',
      title: 'Pausa tra Fase 1 e Fase 2',
      subtitle: pausaNoteTrimmed || 'Intervallo libero / aggiornamento classifica',
      durationSec: breakMinutes * 60,
      sourceKind: 'fixed',
      sourceLabel: `Pausa impostata (${breakMinutes} min)`,
    });
    sections.push({
      id: 'section_pausa',
      boxNum: 99,
      title: 'PAUSA INTERMEDIA',
      subtitle: `${breakMinutes} minuti di pausa`,
      note: pausaNoteTrimmed || undefined,
      accentClass: 'border-amber-500/40 bg-amber-950/15',
      badgeText: 'Pausa',
      startSec: pStart,
      endSec: cursorSec,
      durationSec: cursorSec - pStart,
      items: pItems,
    });
  };

  const phaseTitleFor = (phase: 1 | 2 | 3) => {
    if (phase === 1) return state.box0?.fase1Titolo || 'Fase 1';
    if (phase === 2) return state.box0?.fase2Titolo || 'Fase 2';
    return state.box0?.fase3Titolo || 'Fase Finale';
  };
  const phaseBadgeFor = (phase: 1 | 2 | 3) => {
    if (phase === 1) return 'Fase 1';
    if (phase === 2) return 'Fase 2';
    return 'Finale';
  };
  const accentForModule: Record<string, string> = {
    nessuno: 'border-[#d24726]/40 bg-[#d24726]/5',
    classifiche: 'border-purple-500/40 bg-purple-950/15',
    password: 'border-pink-500/40 bg-pink-950/15',
    frase_tempo: 'border-cyan-500/40 bg-cyan-950/15',
    finale_squadre: 'border-sky-500/40 bg-sky-950/15',
    cruciverba: 'border-teal-500/40 bg-teal-950/15',
    custom_quiz: 'border-amber-500/40 bg-amber-950/15',
    battaglia_navale: 'border-sky-500/40 bg-sky-950/15',
  };

  resolvedSlots.forEach((slot, slotIdx) => {
    if (breakBeforeSlotIdx === slotIdx) {
      pushBreakSection();
    }

    const boxNum = slotIdx + 1;
    const meta = getModuleMeta(slot.moduleType);
    const slotData = (slot.data || {}) as any;
    const slotTitle = slot.titolo || slotData.titolo || meta.name;
    const phase = slot.phase || meta.defaultPhase;
    const boxStart = cursorSec;
    const items: ScalettaItem[] = [];

    if (slot.moduleType === 'nessuno') {
      const spieg = resolveExplanationTiming(
        slotData.videoSpiegazione,
        slotData.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_box1.mp3',
        25,
        60
      );
      pushItem(items, {
        id: `box${boxNum}_spiegazione`,
        boxNum,
        icon: '🗺️',
        title: `Mappa & Spiegazione Box ${boxNum}`,
        subtitle: slotTitle,
        durationSec: spieg.durationSec,
        sourceKind: spieg.sourceKind,
        sourceLabel: spieg.sourceLabel,
      });

      const qKeys = Object.keys(slotData.questions || {})
        .map(Number)
        .filter((n) => !Number.isNaN(n) && n >= 1)
        .sort((a, b) => a - b);
      const activeKeys = qKeys.length > 0 ? qKeys : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

      for (const qNum of activeKeys) {
        const q = slotData.questions?.[qNum];
        const isMusic = !q || q.tipo === 'canzone';
        const titleDetail = isMusic
          ? q?.canzone?.titolo || 'Canzone'
          : q?.immagine?.soluzione || 'Immagine';
        pushItem(items, {
          id: `box${boxNum}_q${qNum}`,
          boxNum,
          icon: isMusic ? '🎵' : '🖼️',
          title: `Domanda ${qNum} (${isMusic ? 'Musicale' : 'Immagine'})`,
          subtitle: titleDetail,
          durationSec: isMusic ? 120 : 105,
          sourceKind: 'estimate',
          sourceLabel: isMusic ? 'Stima canzone (2:00)' : 'Stima immagine (1:45)',
        });
        appendNadiaForSlot(items, boxNum, qNum);
      }
      appendRemainingNadiaForBox(items, boxNum);

      sections.push({
        id: `section_box${boxNum}`,
        boxNum,
        title: `BOX ${boxNum} — ${slotTitle}`,
        subtitle: `${phaseTitleFor(phase)} • ${activeKeys.length} domande`,
        accentClass: accentForModule.nessuno,
        badgeText: phaseBadgeFor(phase),
        startSec: boxStart,
        endSec: cursorSec,
        durationSec: cursorSec - boxStart,
        items,
      });
    } else if (slot.moduleType === 'classifiche') {
      const spieg = resolveExplanationTiming(
        slotData.videoSpiegazione,
        slotData.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_box2.mp3',
        25,
        60
      );
      pushItem(items, {
        id: `box${boxNum}_spiegazione`,
        boxNum,
        icon: '🗺️',
        title: `Mappa & Spiegazione Box ${boxNum}`,
        subtitle: slotTitle,
        durationSec: spieg.durationSec,
        sourceKind: spieg.sourceKind,
        sourceLabel: spieg.sourceLabel,
      });

      const qKeys = Object.keys(slotData.questions || {})
        .map(Number)
        .filter((n) => !Number.isNaN(n) && n >= 1)
        .sort((a, b) => a - b);
      const activeKeys = qKeys.length > 0 ? qKeys : [1, 2, 3, 4, 5, 6];

      for (const qNum of activeKeys) {
        const q = slotData.questions?.[qNum];
        const isMusic = !q || q.tipo === 'canzone';
        const detail = isMusic
          ? q?.canzone?.titolo || q?.canzone?.domanda || 'Classifica Musicale'
          : q?.immagine?.soluzioneTesto || q?.immagine?.domanda || 'Classifica Immagine';
        pushItem(items, {
          id: `box${boxNum}_q${qNum}`,
          boxNum,
          icon: isMusic ? '🎼' : '📊',
          title: `Domanda ${qNum} (${isMusic ? 'Class. Musicale' : 'Class. Immagine'})`,
          subtitle: detail,
          durationSec: 150,
          sourceKind: 'estimate',
          sourceLabel: isMusic ? 'Stima 7 strumenti (2:30)' : 'Stima 10 indizi (2:30)',
        });
        appendNadiaForSlot(items, boxNum, qNum);
      }
      appendRemainingNadiaForBox(items, boxNum);

      sections.push({
        id: `section_box${boxNum}`,
        boxNum,
        title: `BOX ${boxNum} — ${slotTitle}`,
        subtitle: `${phaseTitleFor(phase)} • ${activeKeys.length} domande`,
        accentClass: accentForModule.classifiche,
        badgeText: phaseBadgeFor(phase),
        startSec: boxStart,
        endSec: cursorSec,
        durationSec: cursorSec - boxStart,
        items,
      });
    } else if (slot.moduleType === 'password') {
      const spieg = resolveExplanationTiming(
        slotData.videoSpiegazione,
        slotData.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_box3.mp3',
        30,
        60
      );
      pushItem(items, {
        id: `box${boxNum}_spiegazione`,
        boxNum,
        icon: '🗺️',
        title: `Mappa & Spiegazione Box ${boxNum}`,
        subtitle: slotTitle,
        durationSec: spieg.durationSec,
        sourceKind: spieg.sourceKind,
        sourceLabel: spieg.sourceLabel,
      });

      for (const mancheNum of [1, 2, 3]) {
        const q = slotData.questions?.[mancheNum];
        const themeHint = q?.parolaBomba ? `Bomba: ${q.parolaBomba}` : 'Parole + Bussolotti';
        pushItem(items, {
          id: `box${boxNum}_m${mancheNum}`,
          boxNum,
          icon: '🔑',
          title: `Manche ${mancheNum} (Griglia + Bussolotti)`,
          subtitle: themeHint,
          durationSec: 360,
          sourceKind: 'estimate',
          sourceLabel: 'Stima manche + bussolotti (6:00)',
        });
        appendNadiaForSlot(items, boxNum, mancheNum);
      }
      appendRemainingNadiaForBox(items, boxNum);

      sections.push({
        id: `section_box${boxNum}`,
        boxNum,
        title: `BOX ${boxNum} — ${slotTitle}`,
        subtitle: `${phaseTitleFor(phase)} • 3 manches`,
        accentClass: accentForModule.password,
        badgeText: phaseBadgeFor(phase),
        startSec: boxStart,
        endSec: cursorSec,
        durationSec: cursorSec - boxStart,
        items,
      });
    } else if (slot.moduleType === 'frase_tempo') {
      const spieg = resolveExplanationTiming(
        slotData.videoSpiegazione,
        slotData.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_box4.mp3',
        25,
        60
      );
      pushItem(items, {
        id: `box${boxNum}_spiegazione`,
        boxNum,
        icon: '🗺️',
        title: `Mappa & Spiegazione Box ${boxNum}`,
        subtitle: slotTitle,
        durationSec: spieg.durationSec,
        sourceKind: spieg.sourceKind,
        sourceLabel: spieg.sourceLabel,
      });

      const frasi = slotData.frasi || [];
      const frasiCount = Math.max(1, frasi.length);
      for (let i = 0; i < frasiCount; i++) {
        const f = frasi[i] as any;
        const testo = typeof f === 'string' ? f : f?.testo || `Frase ${i + 1}`;
        const bonus = typeof f === 'object' && f?.bonus ? ` • Bonus: ${f.bonus}` : '';
        pushItem(items, {
          id: `box${boxNum}_q${i + 1}`,
          boxNum,
          icon: '⏱️',
          title: `Frase ${i + 1}`,
          subtitle: `${testo.slice(0, 48)}${testo.length > 48 ? '…' : ''}${bonus}`,
          durationSec: 75,
          sourceKind: 'estimate',
          sourceLabel: 'Stima timer 30s + conferma (1:15)',
        });
        appendNadiaForSlot(items, boxNum, i + 1);
      }
      appendRemainingNadiaForBox(items, boxNum);

      sections.push({
        id: `section_box${boxNum}`,
        boxNum,
        title: `BOX ${boxNum} — ${slotTitle}`,
        subtitle: `${phaseTitleFor(phase)} • ${frasiCount} frasi`,
        accentClass: accentForModule.frase_tempo,
        badgeText: phaseBadgeFor(phase),
        startSec: boxStart,
        endSec: cursorSec,
        durationSec: cursorSec - boxStart,
        items,
      });
    } else if (slot.moduleType === 'finale_squadre') {
      const spieg = resolveExplanationTiming(
        slotData.videoSpiegazione,
        slotData.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_box5.mp3',
        45,
        120
      );
      pushItem(items, {
        id: `box${boxNum}_spiegazione`,
        boxNum,
        icon: '🗺️',
        title: 'Mappa & Spiegazione Finale',
        subtitle: 'Regole omini, dado, bonus Arco/Scudo/Switch',
        durationSec: spieg.durationSec,
        sourceKind: spieg.sourceKind,
        sourceLabel: spieg.sourceLabel,
      });

      const numDomandeFinale = Math.max(
        1,
        slotData.domande?.length || slotData.numeroDomande || 15
      );
      pushItem(items, {
        id: `box${boxNum}_domande_finale`,
        boxNum,
        icon: '⚔️',
        title: `Scontro Finale (${numDomandeFinale} domande + dadi & bonus)`,
        subtitle: `~1:15 a domanda tra lettura, prenotazione, tiro dado e uso bonus`,
        durationSec: numDomandeFinale * 75,
        sourceKind: 'estimate',
        sourceLabel: `Stima ${numDomandeFinale} × 1:15`,
      });
      appendRemainingNadiaForBox(items, boxNum);

      pushItem(items, {
        id: `box${boxNum}_premiazione`,
        boxNum,
        icon: '🏆',
        title: 'Classifica Finale & Premiazione Coppa',
        subtitle: 'Proclamazione squadra vincitrice e saluti finali',
        durationSec: 180,
        sourceKind: 'estimate',
        sourceLabel: 'Stima premiazione (3:00)',
      });

      pushItem(items, {
        id: `box${boxNum}_titoli_coda`,
        boxNum,
        icon: '🎬',
        title: 'Titoli di Coda',
        subtitle:
          slotData.titoliDiCoda?.modalita === 'video'
            ? 'Video titoli di coda personalizzato'
            : 'Titoli di coda automatici dal Setup',
        durationSec: 60,
        sourceKind: 'estimate',
        sourceLabel: 'Stima titoli di coda (1:00)',
      });

      sections.push({
        id: `section_box${boxNum}`,
        boxNum,
        title: `BOX ${boxNum} — ${slotTitle}`,
        subtitle: `${phaseTitleFor(phase)} • ${numDomandeFinale} domande + premiazione`,
        accentClass: accentForModule.finale_squadre,
        badgeText: phaseBadgeFor(phase),
        startSec: boxStart,
        endSec: cursorSec,
        durationSec: cursorSec - boxStart,
        items,
      });
    } else if (slot.moduleType === 'cruciverba') {
      const spieg = resolveExplanationTiming(
        slotData.videoSpiegazione,
        slotData.audioSpiegazione,
        20,
        45
      );
      pushItem(items, {
        id: `box${boxNum}_spiegazione`,
        boxNum,
        icon: '🗺️',
        title: `Mappa & Spiegazione Box ${boxNum}`,
        subtitle: slotTitle,
        durationSec: spieg.durationSec,
        sourceKind: spieg.sourceKind,
        sourceLabel: spieg.sourceLabel,
      });

      const livelli = Array.isArray(slotData.livelli) ? slotData.livelli : [];
      const count = Math.max(1, livelli.length);
      for (let i = 0; i < count; i++) {
        const lv = livelli[i];
        const wordsCount = Array.isArray(lv?.parole)
          ? lv.parole.filter((entry: any) => (typeof entry === 'string' ? entry : entry?.parola)?.trim()).length
          : 0;
        pushItem(items, {
          id: `box${boxNum}_q${i + 1}`,
          boxNum,
          icon: '🧩',
          title: `Cruciverba Livello ${i + 1}`,
          subtitle: lv?.tema ? `${lv.tema} (${wordsCount} parole)` : `${wordsCount} parole`,
          durationSec: 180,
          sourceKind: 'estimate',
          sourceLabel: 'Stima cruciverba (3:00)',
        });
        appendNadiaForSlot(items, boxNum, i + 1);
      }
      appendRemainingNadiaForBox(items, boxNum);

      sections.push({
        id: `section_box${boxNum}`,
        boxNum,
        title: `BOX ${boxNum} — ${slotTitle}`,
        subtitle: `${phaseTitleFor(phase)} • ${count} ${count === 1 ? 'livello' : 'livelli'}`,
        accentClass: accentForModule.cruciverba,
        badgeText: phaseBadgeFor(phase),
        startSec: boxStart,
        endSec: cursorSec,
        durationSec: cursorSec - boxStart,
        items,
      });
    } else if (slot.moduleType === 'custom_quiz') {
      const spieg = resolveExplanationTiming(
        slotData.videoSpiegazione,
        slotData.audioSpiegazione,
        20,
        45
      );
      pushItem(items, {
        id: `box${boxNum}_spiegazione`,
        boxNum,
        icon: '🗺️',
        title: `Mappa & Spiegazione Box ${boxNum}`,
        subtitle: slotTitle,
        durationSec: spieg.durationSec,
        sourceKind: spieg.sourceKind,
        sourceLabel: spieg.sourceLabel,
      });

      const domande = Array.isArray(slotData.domande) ? slotData.domande : [];
      const count = Math.max(1, domande.length);
      for (let i = 0; i < count; i++) {
        const q = domande[i];
        const kindLabel = q?.modalita === 'open' ? 'Aperta' : 'Scelta multipla';
        const qText = (q?.domanda || `Domanda ${i + 1}`).trim();
        const mediaDur = q?.mediaUrl && mediaDurations[q.mediaUrl] ? mediaDurations[q.mediaUrl] : 0;
        const estSec = Math.max(90, (q?.timerSecondi || 0) + mediaDur + 45);
        pushItem(items, {
          id: `box${boxNum}_q${i + 1}`,
          boxNum,
          icon: '🎯',
          title: `Domanda ${i + 1} (${kindLabel})`,
          subtitle: qText.slice(0, 64) + (qText.length > 64 ? '…' : ''),
          durationSec: estSec,
          sourceKind: 'estimate',
          sourceLabel: `Stima domanda (${formatDurationClock(estSec)})`,
        });
        appendNadiaForSlot(items, boxNum, i + 1);
      }
      appendRemainingNadiaForBox(items, boxNum);

      sections.push({
        id: `section_box${boxNum}`,
        boxNum,
        title: `BOX ${boxNum} — ${slotTitle}`,
        subtitle: `${phaseTitleFor(phase)} • ${count} ${count === 1 ? 'domanda' : 'domande'}`,
        accentClass: accentForModule.custom_quiz,
        badgeText: phaseBadgeFor(phase),
        startSec: boxStart,
        endSec: cursorSec,
        durationSec: cursorSec - boxStart,
        items,
      });
    } else if (slot.moduleType === 'battaglia_navale') {
      const spieg = resolveExplanationTiming(
        slotData.videoSpiegazione,
        slotData.audioSpiegazione,
        25,
        45
      );
      pushItem(items, {
        id: `box${boxNum}_spiegazione`,
        boxNum,
        icon: '🗺️',
        title: `Mappa & Spiegazione Box ${boxNum}`,
        subtitle: slotTitle,
        durationSec: spieg.durationSec,
        sourceKind: spieg.sourceKind,
        sourceLabel: spieg.sourceLabel,
      });

      const manches = Array.isArray(slotData.manches) ? slotData.manches : [];
      const count = Math.max(1, manches.length);
      for (let i = 0; i < count; i++) {
        const m = manches[i];
        const qText = (m?.domanda || `Manche ${i + 1}`).trim();
        pushItem(items, {
          id: `box${boxNum}_q${i + 1}`,
          boxNum,
          icon: '⚓',
          title: `Battaglia Navale — Manche ${i + 1}`,
          subtitle: qText.slice(0, 64) + (qText.length > 64 ? '…' : ''),
          durationSec: 480,
          sourceKind: 'estimate',
          sourceLabel: 'Stima manche (8:00)',
        });
        appendNadiaForSlot(items, boxNum, i + 1);
      }
      appendRemainingNadiaForBox(items, boxNum);

      sections.push({
        id: `section_box${boxNum}`,
        boxNum,
        title: `BOX ${boxNum} — ${slotTitle}`,
        subtitle: `${phaseTitleFor(phase)} • ${count} ${count === 1 ? 'manche' : 'manche'}`,
        accentClass: accentForModule.battaglia_navale,
        badgeText: phaseBadgeFor(phase),
        startSec: boxStart,
        endSec: cursorSec,
        durationSec: cursorSec - boxStart,
        items,
      });
    }
  });

  if (breakBeforeSlotIdx === resolvedSlots.length && breakMinutes > 0) {
    pushBreakSection();
  }

  return {
    startTimeStr,
    startSec,
    endSec: cursorSec,
    totalDurationSec: cursorSec - startSec,
    sections,
    videosReadCount,
    videosExpectedCount,
  };
}

export function buildScalettaPlainText(scaletta: ScalettaResult): string {
  const lines: string[] = [];
  lines.push(`IMPERIO VIII — SCALETTA DELLA SERATA`);
  lines.push(
    `Inizio: ${formatClockTime(scaletta.startSec)} | Fine stimata: ${formatClockTime(scaletta.endSec)} | Durata totale: ${formatDurationCompact(scaletta.totalDurationSec)}`
  );
  lines.push('');

  for (const sec of scaletta.sections) {
    lines.push(
      `[${formatClockTime(sec.startSec)} – ${formatClockTime(sec.endSec)}] ${sec.title} (${formatDurationCompact(sec.durationSec)})`
    );
    if (sec.note) {
      lines.push(`  📝 Note: ${sec.note.replace(/\s*\n\s*/g, ' | ')}`);
    }
    for (const item of sec.items) {
      lines.push(
        `  • ${formatClockTime(item.startSec)} → ${formatClockTime(item.endSec)} (${formatDurationClock(item.durationSec)}) ${item.title}${item.subtitle ? ` — ${item.subtitle}` : ''}`
      );
      if (item.note) {
        lines.push(`     📝 ${item.note.replace(/\s*\n\s*/g, ' | ')}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function buildScalettaPrintHtml(scaletta: ScalettaResult): string {
  const esc = (s: string | undefined) =>
    (s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const sectionsHtml = scaletta.sections
    .map(
      (sec) => `
      <div class="sec">
        <div class="sec-head">
          <div>
            <span class="badge">${esc(sec.badgeText)}</span>
            <strong>${esc(sec.title)}</strong>
          </div>
          <div class="sec-time">
            ${formatClockTime(sec.startSec)} → ${formatClockTime(sec.endSec)}
            <span>(${formatDurationCompact(sec.durationSec)})</span>
          </div>
        </div>
        ${sec.note ? `<div class="sec-note"><strong>📝 Note:</strong> ${esc(sec.note).replace(/\n/g, '<br/>')}</div>` : ''}
        <table>
          <thead>
            <tr>
              <th style="width:110px">Orario</th>
              <th style="width:72px">Durata</th>
              <th>Attività</th>
              <th style="width:190px">Origine tempo</th>
            </tr>
          </thead>
          <tbody>
            ${sec.items
              .map(
                (it) => `
              <tr class="${it.isNadia ? 'nadia-row' : ''}">
                <td class="mono">${formatClockTime(it.startSec)} – ${formatClockTime(it.endSec)}</td>
                <td class="mono">${formatDurationClock(it.durationSec)}</td>
                <td>
                  <strong>${esc(it.icon)} ${esc(it.title)}</strong>
                  ${it.subtitle ? `<div class="sub">${esc(it.subtitle)}</div>` : ''}
                  ${it.note ? `<div class="item-note">📝 ${esc(it.note).replace(/\n/g, '<br/>')}</div>` : ''}
                </td>
                <td class="src">${esc(it.sourceLabel)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>IMPERIO VIII — Scaletta della Serata</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #18181b; margin: 24px; font-size: 11px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #d24726; padding-bottom: 12px; margin-bottom: 18px; }
    .header h1 { margin: 0; font-size: 20px; color: #111827; }
    .header p { margin: 3px 0 0; color: #52525b; font-size: 11px; }
    .summary { display: flex; gap: 12px; font-size: 11px; }
    .pill { background: #f4f4f5; border: 1px solid #d4d4d8; border-radius: 6px; padding: 6px 10px; }
    .sec { margin-bottom: 16px; page-break-inside: avoid; }
    .sec-head { display: flex; justify-content: space-between; align-items: center; background: #18181b; color: #fff; padding: 7px 10px; border-radius: 6px 6px 0 0; font-size: 12px; }
    .sec-note { background: #fffbeb; border: 1px solid #d4d4d8; border-top: none; padding: 6px 10px; font-size: 10.5px; color: #78350f; }
    .badge { display: inline-block; background: #d24726; color: #fff; font-size: 9px; text-transform: uppercase; padding: 2px 6px; border-radius: 4px; margin-right: 8px; }
    .sec-time { font-family: ui-monospace, SFMono-Regular, monospace; font-weight: 700; }
    .sec-time span { font-weight: 400; opacity: 0.75; margin-left: 6px; font-size: 10px; }
    table { width: 100%; border-collapse: collapse; border: 1px solid #d4d4d8; }
    th, td { border-bottom: 1px solid #e4e4e7; padding: 5px 8px; text-align: left; vertical-align: top; }
    th { background: #f4f4f5; font-size: 10px; text-transform: uppercase; color: #52525b; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; white-space: nowrap; font-weight: 600; }
    .sub { color: #52525b; font-size: 10px; margin-top: 2px; }
    .item-note { margin-top: 3px; padding: 3px 6px; background: #eef2ff; border-left: 2px solid #6366f1; color: #312e81; font-size: 9.5px; border-radius: 3px; }
    .src { color: #52525b; font-size: 10px; }
    .nadia-row { background: #fffbeb; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>IMPERIO VIII — Scaletta della Serata</h1>
      <p>Generata automaticamente dal Setup • Ora inizio: ${esc(scaletta.startTimeStr)}</p>
    </div>
    <div class="summary">
      <div class="pill"><strong>Inizio:</strong> ${formatClockTime(scaletta.startSec)}</div>
      <div class="pill"><strong>Fine stimata:</strong> ${formatClockTime(scaletta.endSec)}</div>
      <div class="pill"><strong>Durata totale:</strong> ${formatDurationCompact(scaletta.totalDurationSec)}</div>
    </div>
  </div>
  ${sectionsHtml}
</body>
</html>`;
}

export function buildScalettaFromSetupState(state: QuizSetupState | null | undefined): ScalettaResult | null {
  const cfg = state?.scaletta;
  if (!state || !cfg?.isGenerated) return null;
  return buildScaletta(state, cfg.mediaDurations || {}, {
    startTime: cfg.startTime || '20:30',
    breakMinutes: cfg.breakMinutes || 0,
    customDurations: cfg.customDurations || {},
    itemNotes: cfg.itemNotes || {},
    box0Note: cfg.box0Note || '',
    pausaNote: cfg.pausaNote || '',
  });
}

export function resolveCurrentScalettaItemId(params: {
  activeBox: number;
  activeQuestion: number;
  nadiaActive?: boolean;
  nadiaQuestionId?: string;
  scaletta: ScalettaResult | null;
}): string | null {
  const { activeBox, activeQuestion, nadiaActive, nadiaQuestionId, scaletta } = params;
  if (!scaletta) return null;

  const allItems = scaletta.sections.flatMap((s) => s.items);
  const hasId = (id: string) => allItems.some((it) => it.id === id);

  if (nadiaActive && nadiaQuestionId) {
    const nadiaId = `nadia_${nadiaQuestionId}`;
    if (hasId(nadiaId)) return nadiaId;
  }

  if (activeBox === 0) {
    const box0Ids: Record<number, string> = {
      1: 'box0_scenetta',
      2: 'box0_presigla',
      3: 'box0_sigla',
      4: 'box0_squadre',
      5: 'box0_pulsantiera',
      6: 'box0_spiegazione',
      7: 'box0_nadia',
    };
    const id = box0Ids[activeQuestion];
    if (id && hasId(id)) return id;
  }

  if (activeQuestion === 0) {
    const spId = `box${activeBox}_spiegazione`;
    if (hasId(spId)) return spId;
  }

  const qId = `box${activeBox}_q${activeQuestion}`;
  if (hasId(qId)) return qId;

  const mId = `box${activeBox}_m${activeQuestion}`;
  if (hasId(mId)) return mId;

  if (activeQuestion === 2 && hasId(`box${activeBox}_titoli_coda`)) {
    return `box${activeBox}_titoli_coda`;
  }
  if (activeQuestion === 1 && hasId(`box${activeBox}_domande_finale`)) {
    return `box${activeBox}_domande_finale`;
  }
  if (hasId(`box${activeBox}_spiegazione`)) {
    return `box${activeBox}_spiegazione`;
  }

  const section = scaletta.sections.find((s) => s.boxNum === activeBox);
  if (section && section.items.length > 0) {
    return section.items[0].id;
  }

  return allItems[0]?.id || null;
}

export interface ScalettaTimingStatus {
  clockStr: string;
  clockWithSecStr: string;
  deltaSec: number; // >0 = ritardo, <0 = anticipo, 0 = in orario
  status: 'late' | 'early' | 'ontime';
  deltaLabel: string;
  currentItem: ScalettaItem | null;
  projectedEndSec: number;
}

export function formatDelayCompact(deltaSec: number): string {
  const abs = Math.abs(Math.round(deltaSec));
  if (abs < 10) return 'IN ORARIO';
  const sign = deltaSec > 0 ? '+' : '-';
  const hh = Math.floor(abs / 3600);
  const mm = Math.floor((abs % 3600) / 60);
  const ss = abs % 60;
  if (hh > 0) {
    return `${sign}${hh}h ${String(mm).padStart(2, '0')}m`;
  }
  return `${sign}${mm}:${String(ss).padStart(2, '0')}`;
}

export function computeScalettaTimingStatus(params: {
  scaletta: ScalettaResult;
  currentItemId: string | null;
  nowDate?: Date;
  itemEnteredAtMs?: number | null;
}): ScalettaTimingStatus {
  const { scaletta, currentItemId, itemEnteredAtMs } = params;
  const now = params.nowDate || new Date();

  const hh = now.getHours();
  const mm = now.getMinutes();
  const ss = now.getSeconds();
  const pad = (n: number) => String(n).padStart(2, '0');
  const clockStr = `${pad(hh)}:${pad(mm)}`;
  const clockWithSecStr = `${pad(hh)}:${pad(mm)}:${pad(ss)}`;

  const rawNowSec = hh * 3600 + mm * 60 + ss;
  // Gestisce il passaggio dopo la mezzanotte se la serata è iniziata nel pomeriggio/sera
  const adjustedNowSec =
    scaletta.startSec >= 12 * 3600 && rawNowSec < scaletta.startSec - 6 * 3600
      ? rawNowSec + 86400
      : rawNowSec;

  const allItems = scaletta.sections.flatMap((s) => s.items);
  const currentItem =
    (currentItemId ? allItems.find((it) => it.id === currentItemId) : null) ||
    allItems[0] ||
    null;

  if (!currentItem) {
    return {
      clockStr,
      clockWithSecStr,
      deltaSec: 0,
      status: 'ontime',
      deltaLabel: 'IN ORARIO',
      currentItem: null,
      projectedEndSec: scaletta.endSec,
    };
  }

  let deltaSec = 0;
  const validEnteredAt =
    typeof itemEnteredAtMs === 'number' &&
    Number.isFinite(itemEnteredAtMs) &&
    itemEnteredAtMs > 0 &&
    now.getTime() - itemEnteredAtMs >= -5000 &&
    now.getTime() - itemEnteredAtMs < 12 * 3600 * 1000;

  if (validEnteredAt) {
    const elapsedInItemSec = Math.max(0, Math.floor((now.getTime() - itemEnteredAtMs!) / 1000));
    const plannedTargetSec = Math.min(currentItem.startSec + elapsedInItemSec, currentItem.endSec);
    deltaSec = adjustedNowSec - plannedTargetSec;
  } else {
    if (adjustedNowSec < currentItem.startSec) {
      deltaSec = adjustedNowSec - currentItem.startSec;
    } else if (adjustedNowSec <= currentItem.endSec) {
      deltaSec = 0;
    } else {
      deltaSec = adjustedNowSec - currentItem.endSec;
    }
  }

  const status: 'late' | 'early' | 'ontime' =
    deltaSec >= 15 ? 'late' : deltaSec <= -15 ? 'early' : 'ontime';

  return {
    clockStr,
    clockWithSecStr,
    deltaSec,
    status,
    deltaLabel: formatDelayCompact(deltaSec),
    currentItem,
    projectedEndSec: scaletta.endSec + deltaSec,
  };
}

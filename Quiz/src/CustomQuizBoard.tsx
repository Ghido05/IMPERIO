import { useEffect, useMemo, useRef, useState } from 'react';
import { useGameData } from './context/GameDataContext';
import { assetUrl } from './lib/assetUrl';
import { useSyncedState } from './hooks/useSyncedState';
import { box2SuspenseSoundFX } from './lib/box2SuspenseSoundFX';
import type { CustomQuizQuestionMode } from './lib/gameRegistry';

export interface CustomQuizSlideData {
  slideId?: string;
  titoloGioco?: string;
  sottotitoloGioco?: string;
  modalita: CustomQuizQuestionMode;
  domanda: string;
  categoria?: string;
  opzioni?: string[];
  rispostaCorrettaIdx?: number;
  rispostaAperta?: string;
  indizi?: string[];
  mediaUrl?: string;
  sfondo?: string;
  punti?: number;
  timerSecondi?: number;
  notePresentatore?: string;
  questionNumber?: number;
  totalQuestions?: number;
}

interface CustomQuizBoardProps {
  interactive?: boolean;
  revealAll?: boolean;
  isPresenter?: boolean;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

function detectMediaKind(url: string | undefined | null): 'video' | 'audio' | 'image' | null {
  if (!url || !url.trim()) return null;
  const clean = url.trim().toLowerCase().split('?')[0];
  if (clean.startsWith('data:video/') || /\.(mp4|webm|mov|mkv|m4v|ogv)$/.test(clean)) return 'video';
  if (clean.startsWith('data:audio/') || /\.(mp3|wav|m4a|ogg|aac|flac)$/.test(clean)) return 'audio';
  if (clean.startsWith('idb://')) {
    const m = url.match(/[?&]name=([^&]+)/);
    if (m) {
      const name = decodeURIComponent(m[1]).toLowerCase();
      if (/\.(mp4|webm|mov|mkv|m4v|ogv)$/.test(name)) return 'video';
      if (/\.(mp3|wav|m4a|ogg|aac|flac)$/.test(name)) return 'audio';
    }
  }
  return 'image';
}

export default function CustomQuizBoard({
  interactive = true,
  revealAll = false,
  isPresenter,
}: CustomQuizBoardProps) {
  const data = useGameData<CustomQuizSlideData>();
  const slideId = data?.slideId || 'custom_quiz_sandbox';

  const isPresenterMode = useMemo(() => {
    if (isPresenter !== undefined) return isPresenter;
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('sandbox') === 'true') return true;
    const mode = params.get('mode');
    if (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'ipad' ||
      mode === 'obs-remote'
    ) {
      return false;
    }
    return true;
  }, [isPresenter]);

  const canPlayAudio = interactive && isPresenterMode;

  const modalita: CustomQuizQuestionMode = data?.modalita === 'open' ? 'open' : 'multiple_choice';
  const validOptions = useMemo(() => {
    const raw = Array.isArray(data?.opzioni) ? data.opzioni : [];
    return raw
      .map((text, idx) => ({ letter: OPTION_LETTERS[idx] || String(idx + 1), text: (text || '').trim(), idx }))
      .filter((o) => o.text.length > 0);
  }, [data?.opzioni]);

  const validIndizi = useMemo(() => {
    const raw = Array.isArray(data?.indizi) ? data.indizi : [];
    return raw.map((t) => (t || '').trim()).filter((t) => t.length > 0);
  }, [data?.indizi]);

  // Step massimo:
  // - multiple_choice: 0 = domanda+media, 1 = opzioni A/B/C/D, 2 = soluzione evidenziata
  // - open: 0 = domanda+media, 1..N = indizi progressivi, N+1 = soluzione
  const solutionStep = modalita === 'multiple_choice' ? 2 : validIndizi.length + 1;

  const [step, setStep] = useSyncedState<number>(`playstate_${slideId}_step`, 0);
  const [mediaPlaying, setMediaPlaying] = useSyncedState<boolean>(`playstate_${slideId}_media_playing`, false);
  const [bookedTeam] = useSyncedState<number | null>(`playstate_${slideId}_booked_team`, null);
  const [assignedTeam] = useSyncedState<number | null>(`playstate_${slideId}_assigned_team`, null);

  const initialTimer = Math.max(0, Number(data?.timerSecondi) || 0);
  const [timerLeft, setTimerLeft] = useSyncedState<number>(`playstate_${slideId}_timer_left`, initialTimer);
  const [timerRunning, setTimerRunning] = useSyncedState<boolean>(`playstate_${slideId}_timer_running`, false);

  const [idbTick, setIdbTick] = useState(0);
  useEffect(() => {
    const onLoaded = () => setIdbTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', onLoaded);
    return () => window.removeEventListener('idb-file-loaded', onLoaded);
  }, []);

  const resolvedBg = useMemo(() => (data?.sfondo ? assetUrl(data.sfondo) : ''), [data?.sfondo, idbTick]);
  const resolvedMedia = useMemo(() => (data?.mediaUrl ? assetUrl(data.mediaUrl) : ''), [data?.mediaUrl, idbTick]);
  const mediaKind = useMemo(() => detectMediaKind(data?.mediaUrl), [data?.mediaUrl]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Sync audio playback (solo Relatore)
  useEffect(() => {
    if (!canPlayAudio || mediaKind !== 'audio' || !resolvedMedia) return;
    if (!audioRef.current || audioRef.current.src !== resolvedMedia) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(resolvedMedia);
      audio.onended = () => setMediaPlaying(false);
      audioRef.current = audio;
    }
    const audio = audioRef.current;
    if (mediaPlaying) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
    return () => {
      audio.pause();
    };
  }, [canPlayAudio, mediaKind, resolvedMedia, mediaPlaying, setMediaPlaying]);

  // Sync video playback
  useEffect(() => {
    if (!interactive || mediaKind !== 'video' || !videoRef.current) return;
    const vid = videoRef.current;
    vid.muted = !canPlayAudio;
    if (mediaPlaying) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [interactive, mediaKind, canPlayAudio, mediaPlaying]);

  // Timer countdown (guidato solo dal Relatore)
  useEffect(() => {
    if (!interactive || !isPresenterMode || !timerRunning || initialTimer <= 0) return;
    const interval = window.setInterval(() => {
      setTimerLeft((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0) {
          setTimerRunning(false);
          box2SuspenseSoundFX.playErrorReveal();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [interactive, isPresenterMode, timerRunning, initialTimer, setTimerLeft, setTimerRunning]);

  // Scorciatoie tastiera globali
  useEffect(() => {
    if (!interactive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setStep((s) => Math.min(solutionStep, s + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStep((s) => Math.max(0, s - 1));
      } else if (e.key === 'Enter' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setStep(solutionStep);
      } else if ((e.key === 'm' || e.key === 'M') && resolvedMedia && (mediaKind === 'audio' || mediaKind === 'video')) {
        e.preventDefault();
        setMediaPlaying((p) => !p);
      } else if ((e.key === 't' || e.key === 'T') && initialTimer > 0) {
        e.preventDefault();
        setTimerRunning((r) => !r);
      } else if ((e.key === 'r' || e.key === 'R') && initialTimer > 0) {
        e.preventDefault();
        setTimerRunning(false);
        setTimerLeft(initialTimer);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [interactive, solutionStep, resolvedMedia, mediaKind, initialTimer, setStep, setMediaPlaying, setTimerRunning, setTimerLeft]);

  const effectiveStep = revealAll ? solutionStep : step;
  const isSolutionShown = effectiveStep >= solutionStep;
  const showOptions = modalita === 'multiple_choice' && effectiveStep >= 1;
  const revealedCluesCount = modalita === 'open' ? Math.min(validIndizi.length, effectiveStep) : 0;

  const teamColors = [
    { bg: 'bg-sky-500/20 border-sky-400 text-sky-200', label: 'SQUADRA 1' },
    { bg: 'bg-rose-500/20 border-rose-400 text-rose-200', label: 'SQUADRA 2' },
    { bg: 'bg-amber-500/20 border-amber-400 text-amber-200', label: 'SQUADRA 3' },
  ];

  const displayTeamNames = useMemo(() => {
    try {
      const raw = localStorage.getItem('playstate_team_names');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === 3) return parsed;
      }
    } catch {}
    return ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];
  }, [bookedTeam, assignedTeam]);

  const activeTeamBanner = assignedTeam || bookedTeam;

  return (
    <div className="relative w-full min-h-screen bg-[#0c0e14] text-white flex flex-col justify-between overflow-hidden select-none p-12">
      {/* Sfondo opzionale */}
      {resolvedBg ? (
        <>
          <img
            src={resolvedBg}
            alt="Sfondo"
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/55 to-black/85 pointer-events-none" />
        </>
      ) : (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 20% 15%, rgba(210,71,38,0.18), transparent 45%), radial-gradient(circle at 80% 85%, rgba(59,130,246,0.15), transparent 50%)',
          }}
        />
      )}

      {/* Header superiore */}
      <div className="relative z-10 flex items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="px-5 py-2 rounded-xl bg-[#d24726] text-white text-xl font-black uppercase tracking-widest shadow-lg">
            {data?.titoloGioco || 'QUIZ PERSONALIZZATO'}
          </div>
          {data?.categoria && (
            <span className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-lg font-bold text-amber-300 uppercase tracking-wider">
              {data.categoria}
            </span>
          )}
          {data?.questionNumber && (
            <span className="text-lg font-mono font-bold text-white/50">
              #{data.questionNumber}
              {data.totalQuestions ? ` / ${data.totalQuestions}` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          {Number(data?.punti) > 0 && (
            <div className="px-5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-2xl font-mono font-black">
              +{Number(data.punti).toLocaleString('it-IT')} PT
            </div>
          )}
          {initialTimer > 0 && (
            <div
              className={`px-6 py-2 rounded-xl border text-3xl font-mono font-black tabular-nums ${
                timerLeft <= 5 && timerLeft > 0
                  ? 'bg-red-600/30 border-red-400 text-red-200'
                  : timerLeft === 0
                    ? 'bg-red-900/50 border-red-500 text-red-300'
                    : 'bg-white/10 border-white/20 text-white'
              }`}
            >
              ⏱ {String(timerLeft).padStart(2, '0')}s
            </div>
          )}
        </div>
      </div>

      {/* Contenuto centrale */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-8 my-6 max-w-[1640px] w-full mx-auto">
        {/* Domanda */}
        <div className="w-full rounded-3xl bg-black/55 border border-white/15 backdrop-blur-md px-12 py-8 text-center shadow-2xl">
          <p className="text-4xl lg:text-5xl font-black leading-tight tracking-tight text-white">
            {data?.domanda?.trim() || 'Domanda non ancora compilata nel Setup'}
          </p>
        </div>

        {/* Media allegato opzionale */}
        {resolvedMedia && mediaKind === 'image' && (
          <div className="max-h-[340px] rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl bg-black/60">
            <img src={resolvedMedia} alt="Media domanda" className="max-h-[340px] w-auto object-contain" />
          </div>
        )}

        {resolvedMedia && mediaKind === 'video' && (
          <div className="max-h-[360px] rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl bg-black">
            <video
              ref={videoRef}
              src={resolvedMedia}
              className="max-h-[360px] w-auto object-contain"
              playsInline
              onEnded={() => setMediaPlaying(false)}
            />
          </div>
        )}

        {resolvedMedia && mediaKind === 'audio' && (
          <div className="inline-flex items-center gap-4 px-8 py-4 rounded-2xl bg-white/10 border border-white/20 backdrop-blur">
            <span className="text-3xl">{mediaPlaying ? '🔊' : '🎵'}</span>
            <div className="text-left">
              <div className="text-lg font-bold text-white">
                {mediaPlaying ? 'Traccia audio in riproduzione...' : 'Traccia audio pronta'}
              </div>
              <div className="text-sm text-white/50 font-mono">Premi M per riprodurre / mettere in pausa</div>
            </div>
          </div>
        )}

        {/* Modalità Scelta Multipla A / B / C / D */}
        {modalita === 'multiple_choice' && showOptions && (
          <div className="w-full grid grid-cols-2 gap-5">
            {validOptions.map((opt) => {
              const isCorrect = opt.idx === (data?.rispostaCorrettaIdx ?? 0);
              let tileClass = 'bg-white/10 border-white/20 text-white';
              if (isSolutionShown) {
                tileClass = isCorrect
                  ? 'bg-emerald-600/35 border-emerald-400 text-emerald-100 scale-[1.02] shadow-lg shadow-emerald-500/20'
                  : 'bg-white/5 border-white/10 text-white/35';
              }
              return (
                <div
                  key={opt.idx}
                  className={`flex items-center gap-5 px-7 py-5 rounded-2xl border-2 transition-all duration-300 ${tileClass}`}
                >
                  <span
                    className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl font-black shrink-0 ${
                      isSolutionShown && isCorrect
                        ? 'bg-emerald-500 text-black'
                        : 'bg-[#d24726] text-white'
                    }`}
                  >
                    {opt.letter}
                  </span>
                  <span className="text-3xl font-bold leading-snug text-left">{opt.text}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Modalità Domanda Aperta con Indizi Progressivi */}
        {modalita === 'open' && validIndizi.length > 0 && revealedCluesCount > 0 && (
          <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4">
            {validIndizi.slice(0, revealedCluesCount).map((indizio, i) => (
              <div
                key={i}
                className="flex items-center gap-4 px-6 py-4 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-left"
              >
                <span className="px-3 py-1 rounded-lg bg-amber-500 text-black font-black text-lg shrink-0">
                  INDIZIO {i + 1}
                </span>
                <span className="text-2xl font-bold text-amber-100">{indizio}</span>
              </div>
            ))}
          </div>
        )}

        {/* Banner Soluzione per Domanda Aperta */}
        {modalita === 'open' && isSolutionShown && (
          <div className="w-full rounded-3xl bg-emerald-600/30 border-2 border-emerald-400 px-10 py-6 text-center shadow-2xl">
            <div className="text-sm font-black uppercase tracking-[0.25em] text-emerald-300 mb-2">
              Soluzione
            </div>
            <div className="text-5xl font-black text-white tracking-wide">
              {data?.rispostaAperta?.trim() || '—'}
            </div>
          </div>
        )}
      </div>

      {/* Footer stato prenotazione & controlli rapidi */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div>
          {activeTeamBanner && activeTeamBanner >= 1 && activeTeamBanner <= 3 && (
            <div
              className={`inline-flex items-center gap-3 px-6 py-3 rounded-2xl border-2 text-2xl font-black ${
                teamColors[activeTeamBanner - 1].bg
              }`}
            >
              <span>{assignedTeam ? '🏆 PUNTI ASSEGNATI A:' : '🔔 PRENOTATA:'}</span>
              <span>{displayTeamNames[activeTeamBanner - 1] || teamColors[activeTeamBanner - 1].label}</span>
            </div>
          )}
        </div>

        {isPresenterMode && (
          <div className="text-sm text-white/45 font-mono bg-black/50 px-4 py-2 rounded-xl border border-white/10">
            → / Spazio: Step ({effectiveStep}/{solutionStep}) · S / Invio: Soluzione
            {resolvedMedia && (mediaKind === 'audio' || mediaKind === 'video') ? ' · M: Media' : ''}
            {initialTimer > 0 ? ' · T: Timer · R: Reset Timer' : ''}
          </div>
        )}
      </div>
    </div>
  );
}

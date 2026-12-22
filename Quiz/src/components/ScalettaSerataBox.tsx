import { useEffect, useMemo, useRef, useState } from 'react';
import type { QuizSetupState } from '../views/QuizSetupView';
import {
  buildScaletta,
  buildScalettaPlainText,
  buildScalettaPrintHtml,
  formatClockTime,
  formatDurationClock,
  formatDurationCompact,
  probeAllSetupMediaDurations,
  type ScalettaConfig,
  type ScalettaSourceKind,
} from '../lib/scalettaUtils';

interface ScalettaSerataBoxProps {
  state: QuizSetupState;
  value?: ScalettaConfig;
  onChange: (nextConfig: ScalettaConfig) => void;
  onSave: (nextConfig: ScalettaConfig, toastMsg?: string) => Promise<void>;
  onQuietPersist?: (nextConfig: ScalettaConfig) => void;
  onOpenPrintWindow: (htmlDoc: string) => void;
  onToast: (msg: string) => void;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

const DEFAULT_SCALETTA_CONFIG: ScalettaConfig = {
  isGenerated: false,
  startTime: '20:30',
  breakMinutes: 0,
  mediaDurations: {},
  customDurations: {},
  itemNotes: {},
  box0Note: '',
  pausaNote: '',
};

function SourceBadge({ kind, label }: { kind: ScalettaSourceKind; label: string }) {
  const styles: Record<ScalettaSourceKind, string> = {
    fixed: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    video: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    audio: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    estimate: 'bg-slate-500/15 text-slate-300 border-slate-500/25',
    custom: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    empty: 'bg-white/5 text-white/40 border-white/10',
  };
  return (
    <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap ${styles[kind]}`}>
      {label}
    </span>
  );
}

export default function ScalettaSerataBox({
  state,
  value,
  onChange,
  onSave,
  onQuietPersist,
  onOpenPrintWindow,
  onToast,
  collapsed,
  onCollapsedChange,
}: ScalettaSerataBoxProps) {
  const config: ScalettaConfig = useMemo(
    () => ({
      ...DEFAULT_SCALETTA_CONFIG,
      ...(value || {}),
      mediaDurations: value?.mediaDurations || {},
      customDurations: value?.customDurations || {},
      itemNotes: value?.itemNotes || {},
    }),
    [value]
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const isCollapsed = collapsed !== undefined ? collapsed : internalCollapsed;
  const setCollapsed = (next: boolean) => {
    setInternalCollapsed(next);
    onCollapsedChange?.(next);
  };
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [expandedBoxes, setExpandedBoxes] = useState<Record<number, boolean>>({ 0: true, 99: true });
  const quietSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (quietSaveTimerRef.current !== null) {
        window.clearTimeout(quietSaveTimerRef.current);
      }
    };
  }, []);

  const updateConfig = (patch: Partial<ScalettaConfig>) => {
    const nextConfig: ScalettaConfig = {
      ...config,
      ...patch,
    };
    onChange(nextConfig);

    if (nextConfig.isGenerated && onQuietPersist) {
      setHasUnsavedEdits(true);
      if (quietSaveTimerRef.current !== null) {
        window.clearTimeout(quietSaveTimerRef.current);
      }
      quietSaveTimerRef.current = window.setTimeout(() => {
        const stamped: ScalettaConfig = {
          ...nextConfig,
          savedAt: new Date().toISOString(),
        };
        onQuietPersist(stamped);
        setHasUnsavedEdits(false);
      }, 750);
    }
  };

  const handleGenerate = async () => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      const durations = await probeAllSetupMediaDurations(state);
      const nextConfig: ScalettaConfig = {
        ...config,
        isGenerated: true,
        mediaDurations: durations,
        savedAt: new Date().toISOString(),
      };
      setCollapsed(false);
      await onSave(nextConfig, '📅 Scaletta della serata generata e salvata!');
      setHasUnsavedEdits(false);
    } catch (err) {
      console.error('Errore generazione scaletta:', err);
      const nextConfig: ScalettaConfig = {
        ...config,
        isGenerated: true,
        savedAt: new Date().toISOString(),
      };
      setCollapsed(false);
      await onSave(nextConfig, '⚠️ Scaletta generata con stime e salvata');
      setHasUnsavedEdits(false);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExplicitSave = async () => {
    if (isSaving) return;
    if (quietSaveTimerRef.current !== null) {
      window.clearTimeout(quietSaveTimerRef.current);
      quietSaveTimerRef.current = null;
    }
    setIsSaving(true);
    try {
      const nextConfig: ScalettaConfig = {
        ...config,
        isGenerated: true,
        savedAt: new Date().toISOString(),
      };
      await onSave(nextConfig, '💾 Scaletta salvata e sincronizzata con iPad!');
      setHasUnsavedEdits(false);
    } finally {
      setIsSaving(false);
    }
  };

  const scaletta = useMemo(() => {
    if (!config.isGenerated) return null;
    return buildScaletta(state, config.mediaDurations, {
      startTime: config.startTime,
      breakMinutes: config.breakMinutes,
      customDurations: config.customDurations,
      itemNotes: config.itemNotes,
      box0Note: config.box0Note,
      pausaNote: config.pausaNote,
    });
  }, [config, state]);

  const toggleBox = (boxNum: number) => {
    setExpandedBoxes((prev) => ({ ...prev, [boxNum]: !prev[boxNum] }));
  };

  const allExpanded = useMemo(() => {
    if (!scaletta) return false;
    return scaletta.sections.every((s) => Boolean(expandedBoxes[s.boxNum]));
  }, [scaletta, expandedBoxes]);

  const handleToggleAll = () => {
    if (!scaletta) return;
    const nextVal = !allExpanded;
    const next: Record<number, boolean> = {};
    scaletta.sections.forEach((s) => {
      next[s.boxNum] = nextVal;
    });
    setExpandedBoxes(next);
  };

  const handleDurationChangeMinutes = (itemId: string, minutesVal: number) => {
    const safeMin = Math.max(0, Math.min(180, Number.isFinite(minutesVal) ? minutesVal : 0));
    updateConfig({
      customDurations: {
        ...config.customDurations,
        [itemId]: Math.round(safeMin * 60),
      },
    });
  };

  const handleItemNoteChange = (itemId: string, nextNote: string) => {
    updateConfig({
      itemNotes: {
        ...(config.itemNotes || {}),
        [itemId]: nextNote,
      },
    });
  };

  const handleCopyText = async () => {
    if (!scaletta) return;
    const text = buildScalettaPlainText(scaletta);
    try {
      await navigator.clipboard.writeText(text);
      onToast('📋 Scaletta copiata negli appunti!');
    } catch {
      onToast('❌ Impossibile copiare negli appunti');
    }
  };

  const handlePrintPdf = () => {
    if (!scaletta) return;
    onOpenPrintWindow(buildScalettaPrintHtml(scaletta));
  };

  const savedTimeLabel = useMemo(() => {
    if (!config.savedAt) return null;
    const d = new Date(config.savedAt);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  }, [config.savedAt]);

  // Stato iniziale: nessuna scaletta ancora generata
  if (!config.isGenerated || !scaletta) {
    if (isCollapsed) {
      return (
        <div
          onClick={() => setCollapsed(false)}
          className="w-full bg-gradient-to-r from-[#1a1c2e] via-[#1f1930] to-[#231926] hover:from-[#20233a] hover:via-[#261e3b] hover:to-[#2b1e2e] rounded-2xl border-2 border-amber-500/40 px-6 py-4 shadow-xl shadow-amber-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 p-[2px] shrink-0">
              <div className="w-full h-full bg-[#151221] rounded-[10px] flex items-center justify-center text-lg">
                {isLoading ? '⏳' : '📅'}
              </div>
            </div>
            <div>
              <h3 className="text-base font-black text-white tracking-wide flex flex-wrap items-center gap-2">
                SCALETTA DELLA SERATA
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Inizio {config.startTime || '20:30'}
                </span>
              </h3>
              <p className="text-xs text-slate-400">Scheda ridotta — clicca per espandere o generare la scaletta</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleGenerate();
              }}
              disabled={isLoading}
              className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 text-xs font-extrabold uppercase tracking-wider shadow-md shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {isLoading ? '⏳ Lettura...' : '⚡ Genera'}
            </button>
            <button
              type="button"
              aria-expanded={false}
              onClick={(e) => {
                e.stopPropagation();
                setCollapsed(false);
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer whitespace-nowrap"
              title="Espandi pannello scaletta"
            >
              ▼ Espandi
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={handleGenerate}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleGenerate();
          }
        }}
        className="w-full text-left bg-gradient-to-r from-[#1a1c2e] via-[#1f1930] to-[#231926] hover:from-[#20233a] hover:via-[#261e3b] hover:to-[#2b1e2e] rounded-2xl border-2 border-amber-500/40 hover:border-amber-400/70 p-6 shadow-xl shadow-amber-950/20 transition-all cursor-pointer group select-none"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 p-[2px] shadow-lg shadow-amber-500/20 shrink-0 group-hover:scale-105 transition-transform">
              <div className="w-full h-full bg-[#151221] rounded-[10px] flex items-center justify-center text-2xl">
                {isLoading ? '⏳' : '📅'}
              </div>
            </div>
            <div>
              <h3 className="text-lg font-black text-white tracking-wide flex items-center gap-2">
                SCALETTA DELLA SERATA
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Inizio {config.startTime || '20:30'}
                </span>
              </h3>
              <p className="text-xs text-slate-300/80 mt-1">
                Clicca su questo box per calcolare automaticamente gli orari di tutta la serata (Box 0 con scenetta 10 min, durata reale dei video, presentazione + pulsante 3 min, e stime per Box 1–5). Una volta generata resterà salvata.
              </p>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            <span className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 group-hover:from-amber-400 group-hover:to-orange-400 text-zinc-950 text-xs font-extrabold uppercase tracking-wider shadow-lg shadow-amber-500/25 transition-all">
              {isLoading ? 'Lettura video in corso...' : '⚡ Genera e Salva Scaletta'}
            </span>
            <button
              type="button"
              aria-expanded={true}
              onClick={(e) => {
                e.stopPropagation();
                setCollapsed(true);
              }}
              className="px-3 py-2 text-xs font-semibold rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/10 transition-all cursor-pointer whitespace-nowrap"
              title="Riduci pannello scaletta"
            >
              ▲ Riduci
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Stato salvato ma compattato dall'utente
  if (isCollapsed) {
    return (
      <div
        onClick={() => setCollapsed(false)}
        className="w-full bg-gradient-to-r from-[#1a1c2e] via-[#1f1930] to-[#231926] hover:from-[#20233a] hover:via-[#261e3b] hover:to-[#2b1e2e] rounded-2xl border-2 border-amber-500/40 px-6 py-4 shadow-xl shadow-amber-950/20 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer select-none transition-all"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 p-[2px] shrink-0">
            <div className="w-full h-full bg-[#151221] rounded-[10px] flex items-center justify-center text-lg">
              📅
            </div>
          </div>
          <div>
            <h3 className="text-base font-black text-white tracking-wide flex flex-wrap items-center gap-2">
              SCALETTA DELLA SERATA
              <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                ✓ Salvata{savedTimeLabel ? ` (${savedTimeLabel})` : ''}
              </span>
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-black/40 text-amber-300 border border-white/10">
                {formatClockTime(scaletta.startSec)} → {formatClockTime(scaletta.endSec)} ({formatDurationCompact(scaletta.totalDurationSec)})
              </span>
            </h3>
            <p className="text-xs text-slate-300/75 mt-0.5">
              Scaletta salvata e sincronizzata con l&apos;iPad. Clicca per aprire e modificare orari o note.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void handleGenerate();
            }}
            disabled={isLoading}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer disabled:opacity-50"
          >
            {isLoading ? '⏳ Lettura...' : '🔄 Ricalcola Video'}
          </button>
          <button
            type="button"
            aria-expanded={false}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed(false);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 text-xs font-extrabold uppercase tracking-wider shadow-lg shadow-amber-500/25 transition-all cursor-pointer whitespace-nowrap"
          >
            ▼ Apri Scaletta
          </button>
        </div>
      </div>
    );
  }

  const hasCustomOverrides = Object.keys(config.customDurations).length > 0;

  return (
    <div className="bg-[#171722] rounded-2xl border-2 border-amber-500/40 p-6 shadow-2xl space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 p-[2px] shrink-0">
            <div className="w-full h-full bg-[#151221] rounded-[10px] flex items-center justify-center text-lg">
              📅
            </div>
          </div>
          <div>
            <h3 className="text-lg font-black text-white tracking-wide flex flex-wrap items-center gap-2">
              SCALETTA DELLA SERATA
              <span
                className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full border ${
                  hasUnsavedEdits
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {hasUnsavedEdits
                  ? '● Salvataggio...'
                  : `✓ Salvata${savedTimeLabel ? ` (${savedTimeLabel})` : ''}`}
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              {scaletta.videosExpectedCount > 0
                ? `Durata reale letta per ${scaletta.videosReadCount}/${scaletta.videosExpectedCount} video configurati`
                : 'Nessun video configurato'}
              {' • '}Le modifiche restano salvate automaticamente e si sincronizzano con l&apos;iPad.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExplicitSave}
            disabled={isSaving}
            className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 shadow-md shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-50"
          >
            {isSaving ? '⏳ Salvataggio...' : '💾 Salva Scaletta'}
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isLoading}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 transition-all cursor-pointer disabled:opacity-50"
          >
            {isLoading ? '⏳ Lettura...' : '🔄 Ricalcola'}
          </button>
          <button
            type="button"
            onClick={handleToggleAll}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer"
          >
            {allExpanded ? '▲ Compatta Box 1–5' : '▼ Espandi Tutto'}
          </button>
          <button
            type="button"
            onClick={handleCopyText}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer"
          >
            📋 Copia Testo
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 transition-all cursor-pointer"
          >
            🖨️ Stampa / PDF
          </button>
          <button
            type="button"
            aria-expanded={true}
            onClick={() => setCollapsed(true)}
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/10 transition-all cursor-pointer"
            title="Riduci pannello scaletta (mantiene i dati salvati)"
          >
            ▲ Riduci
          </button>
        </div>
      </div>

      {/* Controlli & Riepilogo Orari */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-black/30 rounded-xl border border-white/10 p-3 flex flex-col justify-between">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            🕒 Ora Inizio Serata
          </label>
          <input
            type="time"
            value={config.startTime}
            onChange={(e) => updateConfig({ startTime: e.target.value || '20:30' })}
            className="mt-1 bg-[#141417] border border-amber-500/40 rounded-lg px-2.5 py-1 text-base font-black text-amber-300 focus:outline-none focus:border-amber-400 w-full"
          />
        </div>

        <div className="bg-black/30 rounded-xl border border-white/10 p-3 flex flex-col justify-between">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            ☕ Pausa Intermedia (min)
          </label>
          <div className="mt-1 flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={60}
              step={5}
              value={config.breakMinutes}
              onChange={(e) =>
                updateConfig({
                  breakMinutes: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                })
              }
              className="bg-[#141417] border border-white/15 rounded-lg px-2.5 py-1 text-base font-bold text-white focus:outline-none focus:border-amber-400 w-20"
            />
            <span className="text-[11px] text-slate-400">tra Fase 1 e 2</span>
          </div>
        </div>

        <div className="bg-black/30 rounded-xl border border-white/10 p-3 flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            🏁 Fine Stimata
          </span>
          <div className="mt-1 text-2xl font-black text-emerald-400 font-mono">
            {formatClockTime(scaletta.endSec)}
          </div>
        </div>

        <div className="bg-black/30 rounded-xl border border-white/10 p-3 flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            ⏱️ Durata Totale
          </span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-black text-white">
              {formatDurationCompact(scaletta.totalDurationSec)}
            </span>
            {hasCustomOverrides && (
              <button
                type="button"
                onClick={() => updateConfig({ customDurations: {} })}
                className="text-[10px] text-amber-300 hover:text-amber-200 underline cursor-pointer"
              >
                Ripristina stime
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Box di Testo rapidi per Box 0 e Pausa Intermedia */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-indigo-950/25 rounded-xl border border-indigo-500/35 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="scaletta-box0-note"
              className="text-[11px] font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5"
            >
              <span>🎭</span> Box 0 — Testo / Note Scaletta
            </label>
            <span className="text-[10px] text-indigo-200/60">Visibile in scaletta, copia e PDF</span>
          </div>
          <textarea
            id="scaletta-box0-note"
            rows={2}
            value={config.box0Note || ''}
            onChange={(e) => updateConfig({ box0Note: e.target.value })}
            placeholder="Scrivi qui appunti, scaletta della scenetta, ordine interventi o cose da ricordare nel Box 0..."
            className="w-full bg-black/40 border border-indigo-500/25 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400 leading-relaxed resize-y"
          />
        </div>

        <div className="bg-amber-950/20 rounded-xl border border-amber-500/35 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="scaletta-pausa-note"
              className="text-[11px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5"
            >
              <span>☕</span> Pausa — Testo / Note Scaletta
            </label>
            <span className="text-[10px] text-amber-200/60">
              {config.breakMinutes > 0
                ? `${config.breakMinutes} min tra Fase 1 e 2`
                : 'Imposta i minuti sopra per mostrarla in timeline'}
            </span>
          </div>
          <textarea
            id="scaletta-pausa-note"
            rows={2}
            value={config.pausaNote || ''}
            onChange={(e) => updateConfig({ pausaNote: e.target.value })}
            placeholder="Scrivi qui cosa succede nella pausa (es. rinfresco, foto di gruppo, musica di sottofondo, aggiornamento classifica)..."
            className="w-full bg-black/40 border border-amber-500/25 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 leading-relaxed resize-y"
          />
        </div>
      </div>

      {/* Sezioni della Scaletta */}
      <div className="space-y-3">
        {scaletta.sections.map((sec) => {
          const isOpen = Boolean(expandedBoxes[sec.boxNum]);
          return (
            <div key={sec.id} className={`rounded-xl border ${sec.accentClass} overflow-hidden`}>
              <button
                type="button"
                onClick={() => toggleBox(sec.boxNum)}
                className="w-full px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs text-white/60 w-4">{isOpen ? '▼' : '▶'}</span>
                  <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-black/40 text-white/80 border border-white/10">
                    {sec.badgeText}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-white">{sec.title}</div>
                    <div className="text-[11px] text-white/60">
                      {sec.subtitle}
                      {sec.note ? ` • 📝 ${sec.note}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 pl-7 sm:pl-0">
                  <span className="text-xs font-semibold text-white/70">
                    {formatDurationCompact(sec.durationSec)}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-black/50 border border-white/10 font-mono text-xs font-bold text-amber-300">
                    {formatClockTime(sec.startSec)} → {formatClockTime(sec.endSec)}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-white/10 bg-black/30 divide-y divide-white/5">
                  {sec.note && (
                    <div className="px-4 py-2.5 bg-white/[0.03] text-xs text-amber-100/90 flex items-start gap-2">
                      <span className="shrink-0">📝</span>
                      <span className="whitespace-pre-wrap leading-relaxed">{sec.note}</span>
                    </div>
                  )}
                  {sec.items.map((item) => {
                    const minsValue = Number((item.durationSec / 60).toFixed(2));
                    const isBox0Row = sec.boxNum === 0;
                    const itemNoteValue = config.itemNotes?.[item.id] ?? '';
                    return (
                      <div
                        key={item.id}
                        className={`px-4 py-2.5 ${isBox0Row ? 'space-y-2' : ''} ${
                          item.isNadia ? 'bg-amber-500/5' : ''
                        }`}
                      >
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                          <div className="flex items-start md:items-center gap-3 min-w-0">
                            <span className="font-mono text-xs font-bold text-amber-200/90 bg-black/40 px-2 py-1 rounded border border-white/10 shrink-0">
                              {formatClockTime(item.startSec)} – {formatClockTime(item.endSec)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                                <span>{item.icon}</span>
                                <span className="truncate">{item.title}</span>
                              </div>
                              {item.subtitle && (
                                <div className="text-[11px] text-slate-400 truncate">
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0 pl-2">
                            <SourceBadge kind={item.sourceKind} label={item.sourceLabel} />
                            <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-2 py-1">
                              <span className="font-mono text-xs font-bold text-white w-11 text-right">
                                {formatDurationClock(item.durationSec)}
                              </span>
                              <span className="text-[10px] text-white/30">|</span>
                              <input
                                type="number"
                                min={0}
                                max={180}
                                step={0.5}
                                aria-label={`Durata in minuti per ${item.title}`}
                                title="Modifica durata in minuti"
                                value={minsValue}
                                onChange={(e) =>
                                  handleDurationChangeMinutes(item.id, parseFloat(e.target.value || '0'))
                                }
                                className="w-12 bg-transparent text-[11px] text-amber-300 font-semibold text-right focus:outline-none"
                              />
                              <span className="text-[10px] text-white/40">m</span>
                            </div>
                          </div>
                        </div>

                        {isBox0Row && (
                          <div className="md:pl-[108px]">
                            <textarea
                              rows={1}
                              aria-label={`Testo scaletta per ${item.title}`}
                              value={itemNoteValue}
                              onChange={(e) => handleItemNoteChange(item.id, e.target.value)}
                              placeholder={`Scrivi qui il testo / note per "${item.title}"...`}
                              className="w-full bg-black/40 border border-indigo-500/30 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400 leading-relaxed resize-y min-h-[32px]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

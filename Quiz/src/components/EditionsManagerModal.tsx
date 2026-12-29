import React, { useEffect, useRef, useState } from 'react';
import {
  formatEditionBytes,
  type EditionMeta,
  type NewEditionMode,
} from '../lib/editionTypes';

export interface CreateEditionFormPayload {
  name: string;
  year: number;
  description: string;
  mode: NewEditionMode;
  sourceEditionId?: string;
  locked: boolean;
  activate: boolean;
}

interface EditionsManagerModalProps {
  isOpen: boolean;
  initialView?: 'list' | 'create';
  editions: EditionMeta[];
  activeEditionId: string | null;
  rootDir: string;
  busyAction: string | null;
  onClose: () => void;
  onActivate: (editionId: string) => Promise<void>;
  onCreate: (payload: CreateEditionFormPayload) => Promise<void>;
  onDuplicate: (sourceEdition: EditionMeta, newName: string) => Promise<void>;
  onUpdateMeta: (
    editionId: string,
    updates: { name?: string; year?: number; description?: string; locked?: boolean }
  ) => Promise<void>;
  onDelete: (edition: EditionMeta) => Promise<void>;
  onPruneMedia: (edition: EditionMeta) => Promise<void>;
  onExportPackage: (edition: EditionMeta) => Promise<void>;
  onImportPackage: () => Promise<void>;
  onOpenFolder: (editionId?: string) => Promise<void>;
}

function suggestNextEditionName(editions: EditionMeta[]): string {
  const romans: [string, string][] = [
    ['VIII', 'IX'],
    ['IX', 'X'],
    ['X', 'XI'],
    ['XI', 'XII'],
    ['XII', 'XIII'],
    ['VII', 'VIII'],
  ];
  for (const ed of editions) {
    for (const [cur, next] of romans) {
      const regex = new RegExp(`\\b${cur}\\b`, 'i');
      if (regex.test(ed.name)) {
        const candidate = ed.name.replace(regex, next);
        if (!editions.some((e) => e.name.toLowerCase() === candidate.toLowerCase())) {
          return candidate;
        }
      }
    }
  }
  return `IMPERIO ${new Date().getFullYear() + 1}`;
}

export default function EditionsManagerModal({
  isOpen,
  initialView = 'list',
  editions,
  activeEditionId,
  rootDir,
  busyAction,
  onClose,
  onActivate,
  onCreate,
  onDuplicate,
  onUpdateMeta,
  onDelete,
  onPruneMedia,
  onExportPackage,
  onImportPackage,
  onOpenFolder,
}: EditionsManagerModalProps) {
  const [view, setView] = useState<'list' | 'create'>(initialView);
  const [newName, setNewName] = useState('');
  const [newYear, setNewYear] = useState<number>(new Date().getFullYear() + 1);
  const [newDescription, setNewDescription] = useState('');
  const [newMode, setNewMode] = useState<NewEditionMode>('template');
  const [sourceEditionId, setSourceEditionId] = useState<string>('');
  const [newLocked, setNewLocked] = useState(false);
  const [activateOnCreate, setActivateOnCreate] = useState(true);

  const [editingMetaId, setEditingMetaId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editYear, setEditYear] = useState<number>(new Date().getFullYear());
  const [editDesc, setEditDesc] = useState('');

  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [duplicateName, setDuplicateName] = useState('');

  const wasOpenRef = useRef(false);

  const getEditionTotalQuestions = (ed: EditionMeta) => {
    const s = ed.stats;
    if (!s) return 0;
    return (
      (s.gioco1Count || 0) +
      (s.gioco2Count || 0) +
      (s.gioco3Count || 0) +
      (s.gioco4Count || 0) +
      (s.gioco5Count || 0) +
      (s.nadiaCount || 0)
    );
  };

  // Inizializza il form SOLO all'apertura del modale (mai durante refresh asincroni di `editions`)
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setView(initialView);
      setNewName(suggestNextEditionName(editions));
      setNewYear(new Date().getFullYear() + 1);
      setNewDescription('');
      setNewMode('template');
      const richestEdition =
        editions.find((e) => e.id === activeEditionId && getEditionTotalQuestions(e) > 0) ||
        editions.find((e) => getEditionTotalQuestions(e) > 0) ||
        editions.find((e) => e.id === activeEditionId) ||
        editions[0];
      setSourceEditionId(richestEdition?.id || '');
      setNewLocked(false);
      setActivateOnCreate(true);
      setEditingMetaId(null);
      setDuplicatingId(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialView, editions, activeEditionId]);

  useEffect(() => {
    if (!sourceEditionId && editions.length > 0) {
      const richest =
        editions.find((e) => getEditionTotalQuestions(e) > 0) ||
        editions.find((e) => e.id === activeEditionId) ||
        editions[0];
      if (richest) setSourceEditionId(richest.id);
    }
  }, [editions, activeEditionId, sourceEditionId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busyAction, onClose]);

  if (!isOpen) return null;

  const totalStorageBytes = editions.reduce((acc, ed) => acc + (ed.stats?.mediaSizeBytes || 0), 0);
  const isBusy = Boolean(busyAction);

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || isBusy) return;
    await onCreate({
      name: newName.trim(),
      year: newYear,
      description: newDescription.trim(),
      mode: newMode,
      sourceEditionId: newMode === 'from-current' ? sourceEditionId || activeEditionId || undefined : undefined,
      locked: newMode === 'from-current' ? newLocked : false,
      activate: newMode === 'from-current' ? activateOnCreate : true,
    });
    setView('list');
  };

  const startEditMeta = (ed: EditionMeta) => {
    setDuplicatingId(null);
    setEditingMetaId(ed.id);
    setEditName(ed.name);
    setEditYear(ed.year || new Date().getFullYear());
    setEditDesc(ed.description || '');
  };

  const saveEditMeta = async (editionId: string) => {
    if (!editName.trim() || isBusy) return;
    await onUpdateMeta(editionId, {
      name: editName.trim(),
      year: editYear,
      description: editDesc.trim(),
    });
    setEditingMetaId(null);
  };

  const startDuplicate = (ed: EditionMeta) => {
    setEditingMetaId(null);
    setDuplicatingId(ed.id);
    setDuplicateName(`${ed.name} — Copia`);
  };

  const confirmDuplicate = async (ed: EditionMeta) => {
    if (!duplicateName.trim() || isBusy) return;
    await onDuplicate(ed, duplicateName.trim());
    setDuplicatingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#16161a] border border-white/10 shadow-2xl overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-4 bg-[#1b1b20]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <svg
                className="w-5 h-5 text-[#e85a38] shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                viewBox="0 0 24 24"
              >
                <path d="M21 8v13H3V8" />
                <path d="M1 3h22v5H1z" />
                <path d="M10 12h4" />
              </svg>
              <h2 className="text-base font-bold text-zinc-100 tracking-tight">
                Archivio Edizioni &amp; Preset
              </h2>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-white/5 border border-white/10 text-zinc-300">
                {editions.length} {editions.length === 1 ? 'edizione' : 'edizioni'} · {formatEditionBytes(totalStorageBytes)}
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1 truncate" title={rootDir}>
              Cartella archivio locale (esclusa da Git): <span className="font-mono text-zinc-300">{rootDir || 'IMPERIO/Edizioni'}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onOpenFolder()}
              title="Apri la cartella Edizioni nel Finder"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200 border border-white/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              <svg className="w-4 h-4 stroke-[1.75]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
              Finder
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onImportPackage()}
              title="Importa un pacchetto .imperio salvato in precedenza"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200 border border-white/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              <svg className="w-4 h-4 stroke-[1.75]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Importa .imperio
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => setView(view === 'create' ? 'list' : 'create')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-40 ${
                view === 'create'
                  ? 'bg-white/10 hover:bg-white/15 text-zinc-100 border border-white/15'
                  : 'bg-[#d24726] hover:bg-[#e85a38] text-white'
              }`}
            >
              {view === 'create' ? (
                <>← Torna all&apos;archivio</>
              ) : (
                <>
                  <svg className="w-4 h-4 stroke-[1.75]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  Nuova Edizione
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              aria-label="Chiudi"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
            >
              <svg className="w-4 h-4 stroke-[1.75]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Busy progress bar */}
        {busyAction && (
          <div className="px-6 py-2.5 bg-[#d24726]/15 border-b border-[#d24726]/30 flex items-center gap-3 text-xs text-orange-200 font-medium">
            <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-orange-300 border-t-transparent animate-spin shrink-0" />
            <span>{busyAction}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {view === 'create' ? (
            <form onSubmit={handleSubmitCreate} className="space-y-6">
              <div>
                <h3 className="text-sm font-bold text-zinc-100">Crea una nuova edizione o archivia uno snapshot</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Ogni edizione salva i propri file audio, immagini e video in una sottocartella isolata dentro <span className="font-mono text-zinc-300">Edizioni/</span>, senza sovrascrivere i preset esistenti.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Nome Edizione *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Es. IMPERIO IX"
                    className="w-full px-3 py-2.5 rounded-lg bg-[#111114] border border-white/15 focus:border-[#d24726] focus:outline-none text-sm text-zinc-100 placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Anno
                  </label>
                  <input
                    type="number"
                    min={1990}
                    max={2100}
                    value={newYear}
                    onChange={(e) => setNewYear(Number(e.target.value) || new Date().getFullYear())}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#111114] border border-white/15 focus:border-[#d24726] focus:outline-none text-sm font-mono text-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Descrizione (opzionale)
                </label>
                <input
                  type="text"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Es. Serata natalizia 2027 — nuove domande e nuove canzoni"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#111114] border border-white/15 focus:border-[#d24726] focus:outline-none text-sm text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div className="space-y-3">
                <span className="block text-xs font-semibold text-zinc-300">
                  Punto di partenza
                </span>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setNewMode('template');
                      setNewLocked(false);
                      setActivateOnCreate(true);
                    }}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      newMode === 'template'
                        ? 'bg-[#d24726]/12 border-[#d24726] text-zinc-100'
                        : 'bg-[#111114] border-white/10 hover:border-white/25 text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-bold text-zinc-100">Da Template Base</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Consigliata
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Azzera tutte le domande, risposte, indizi, frasi, password, Nadia, squadre e media dell&apos;anno scorso. Mantiene solo sfondi default dei box e audio spiegazioni base.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNewMode('blank');
                      setNewLocked(false);
                      setActivateOnCreate(true);
                    }}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      newMode === 'blank'
                        ? 'bg-[#d24726]/12 border-[#d24726] text-zinc-100'
                        : 'bg-[#111114] border-white/10 hover:border-white/25 text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-bold text-zinc-100">Completamente Vuota</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-white/5 text-zinc-400 border border-white/10">
                        0%
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Tabula rasa totale: azzera al 100% domande, testi, sfondi, sigle, transizioni e spiegazioni audio. Ideale se vuoi cambiare grafica e struttura.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNewMode('from-current');
                      setNewLocked(true);
                    }}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      newMode === 'from-current'
                        ? 'bg-[#d24726]/12 border-[#d24726] text-zinc-100'
                        : 'bg-[#111114] border-white/10 hover:border-white/25 text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-bold text-zinc-100">Copia / Archivia Edizione</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        Backup
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Crea una copia completa e autonoma di un&apos;edizione esistente (con tutte le domande e i suoi file media) come nuovo preset.
                    </p>
                  </button>
                </div>

                {newMode === 'from-current' && (
                  <div className="p-4 rounded-xl bg-[#111114] border border-white/10 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                        Edizione sorgente da copiare / archiviare:
                      </label>
                      <select
                        value={sourceEditionId}
                        onChange={(e) => setSourceEditionId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#18181d] border border-white/15 focus:border-[#d24726] focus:outline-none text-xs text-zinc-100"
                      >
                        {editions.map((ed) => {
                          const totalQ = getEditionTotalQuestions(ed);
                          return (
                            <option key={ed.id} value={ed.id}>
                              {ed.name} ({totalQ} domande · {ed.stats?.mediaFilesCount || 0} media · {formatEditionBytes(ed.stats?.mediaSizeBytes)})
                              {ed.id === activeEditionId ? ' — Attiva' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div className="flex flex-wrap items-center gap-6">
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newLocked}
                          onChange={(e) => setNewLocked(e.target.checked)}
                          className="rounded border-white/20 bg-[#111114] accent-[#d24726]"
                        />
                        Proteggi subito in sola lettura (Preset)
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activateOnCreate}
                          onChange={(e) => setActivateOnCreate(e.target.checked)}
                          className="rounded border-white/20 bg-[#111114] accent-[#d24726]"
                        />
                        Passa subito a questa edizione dopo il salvataggio
                      </label>
                    </div>
                  </div>
                )}

                {/* Riepilogo concreto di cosa verrà creato */}
                <div className="px-3.5 py-2.5 rounded-lg bg-white/[0.03] border border-white/10 text-xs text-zinc-300 flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[#e85a38] font-bold shrink-0">
                    Anteprima:
                  </span>
                  <span>
                    {newMode === 'template' &&
                      '10 slot vuoti G1 · 6 slot vuoti G2 · 3 manche vuote G3 · 1 frase G4 · 15 slot G5 · Sfondi e audio spiegazioni standard già pronti.'}
                    {newMode === 'blank' &&
                      'Tabula rasa totale: 0 sfondi · 0 audio · 0 video · 0 domande Nadia · 0 frasi G4 · 0 domande G5 · 1 solo slot vuoto in G1 e G2 · titoli vuoti.'}
                    {newMode === 'from-current' && (() => {
                      const src = editions.find((e) => e.id === sourceEditionId);
                      return src
                        ? `Copia integrale di "${src.name}": ${getEditionTotalQuestions(src)} domande e ${src.stats?.mediaFilesCount || 0} file media (${formatEditionBytes(src.stats?.mediaSizeBytes)}).`
                        : 'Copia integrale della configurazione attiva corrente.';
                    })()}
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 flex items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setView('list')}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isBusy || !newName.trim()}
                  className="px-5 py-2 text-xs font-bold rounded-lg bg-[#d24726] hover:bg-[#e85a38] text-white transition-colors cursor-pointer disabled:opacity-40"
                >
                  {newMode === 'from-current' ? 'Archivia Backup Edizione' : 'Crea e Apri Nuova Edizione'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {editions.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-white/15 rounded-xl">
                  <p className="text-sm font-semibold text-zinc-200">Nessuna edizione in archivio</p>
                  <p className="text-xs text-zinc-400 mt-1">
                    Crea la tua prima edizione o archivia il quiz corrente come preset.
                  </p>
                </div>
              ) : (
                editions.map((ed) => {
                  const isActive = ed.id === activeEditionId;
                  const isEditingThis = editingMetaId === ed.id;
                  const isDuplicatingThis = duplicatingId === ed.id;
                  const s = ed.stats || {
                    gioco1Count: 0,
                    gioco2Count: 0,
                    gioco3Count: 0,
                    gioco4Count: 0,
                    gioco5Count: 0,
                    nadiaCount: 0,
                    mediaFilesCount: 0,
                    mediaSizeBytes: 0,
                  };

                  return (
                    <div
                      key={ed.id}
                      className={`p-4 rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-[#1d1d23] border-[#d24726]/60'
                          : 'bg-[#121216] border-white/10 hover:border-white/20'
                      }`}
                    >
                      {isEditingThis ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="sm:col-span-3 px-3 py-2 rounded-lg bg-[#0d0d10] border border-white/15 focus:border-[#d24726] focus:outline-none text-sm text-zinc-100"
                              placeholder="Nome edizione"
                            />
                            <input
                              type="number"
                              value={editYear}
                              onChange={(e) => setEditYear(Number(e.target.value) || new Date().getFullYear())}
                              className="px-3 py-2 rounded-lg bg-[#0d0d10] border border-white/15 focus:border-[#d24726] focus:outline-none text-sm font-mono text-zinc-100"
                            />
                          </div>
                          <input
                            type="text"
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#0d0d10] border border-white/15 focus:border-[#d24726] focus:outline-none text-xs text-zinc-200"
                            placeholder="Descrizione"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingMetaId(null)}
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 cursor-pointer"
                            >
                              Annulla
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || !editName.trim()}
                              onClick={() => void saveEditMeta(ed.id)}
                              className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-[#d24726] hover:bg-[#e85a38] text-white cursor-pointer disabled:opacity-40"
                            >
                              Salva dettagli
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-bold text-zinc-100">{ed.name}</h3>
                                {ed.year && (
                                  <span className="text-xs font-mono text-zinc-400">{ed.year}</span>
                                )}
                                {isActive && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                                    Attiva
                                  </span>
                                )}
                                {ed.locked ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/35">
                                    <svg className="w-3 h-3 stroke-[2]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                                    </svg>
                                    Preset protetto
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-white/5 text-zinc-400 border border-white/10">
                                    Modificabile
                                  </span>
                                )}
                              </div>

                              {ed.description && (
                                <p className="text-xs text-zinc-400 mt-1">{ed.description}</p>
                              )}

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[11px] font-mono text-zinc-400">
                                <span>
                                  G1:{s.gioco1Count} · G2:{s.gioco2Count} · G3:{s.gioco3Count} · G4:{s.gioco4Count} · G5:{s.gioco5Count} · Nadia:{s.nadiaCount}
                                </span>
                                <span className="text-zinc-300">
                                  {s.mediaFilesCount} media ({formatEditionBytes(s.mediaSizeBytes)})
                                </span>
                                <span>
                                  Aggiornata: {new Date(ed.updatedAt).toLocaleDateString('it-IT')}
                                </span>
                              </div>
                            </div>

                            {/* Primary Open button */}
                            <div className="flex items-center gap-2 shrink-0">
                              {!isActive && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void onActivate(ed.id)}
                                  className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#d24726] hover:bg-[#e85a38] text-white transition-colors cursor-pointer disabled:opacity-40"
                                >
                                  Apri Edizione
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Duplicate inline bar */}
                          {isDuplicatingThis && (
                            <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={duplicateName}
                                onChange={(e) => setDuplicateName(e.target.value)}
                                placeholder="Nome copia..."
                                className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-[#0d0d10] border border-white/15 focus:border-[#d24726] focus:outline-none text-xs text-zinc-100"
                              />
                              <button
                                type="button"
                                onClick={() => setDuplicatingId(null)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 cursor-pointer"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || !duplicateName.trim()}
                                onClick={() => void confirmDuplicate(ed)}
                                className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-[#d24726] hover:bg-[#e85a38] text-white cursor-pointer disabled:opacity-40"
                              >
                                Conferma Duplicazione
                              </button>
                            </div>
                          )}

                          {/* Secondary actions row */}
                          <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void onUpdateMeta(ed.id, { locked: !ed.locked })}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                                ed.locked
                                  ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 border-amber-500/30'
                                  : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10'
                              }`}
                            >
                              {ed.locked ? 'Sblocca modifiche' : 'Blocca come Preset'}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startDuplicate(ed)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer disabled:opacity-40"
                            >
                              Duplica
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEditMeta(ed)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer disabled:opacity-40"
                            >
                              Rinomina
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void onExportPackage(ed)}
                              title="Esporta questa edizione in un singolo file .imperio portatile"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer disabled:opacity-40"
                            >
                              Esporta .imperio
                            </button>

                            {!ed.locked && s.mediaFilesCount > 0 && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void onPruneMedia(ed)}
                                title="Rimuove dalla cartella media i file sostituiti o non più usati nel quiz"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer disabled:opacity-40"
                              >
                                Pulisci media orfani
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void onOpenFolder(ed.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-zinc-200 border border-white/10 transition-colors cursor-pointer disabled:opacity-40"
                            >
                              Cartella
                            </button>

                            <button
                              type="button"
                              disabled={isBusy || ed.locked || editions.length <= 1}
                              onClick={() => void onDelete(ed)}
                              title={
                                ed.locked
                                  ? 'Sblocca prima il preset per eliminarlo'
                                  : editions.length <= 1
                                    ? 'Non puoi eliminare l’unica edizione presente'
                                    : 'Elimina definitivamente questa edizione e i suoi file media'
                              }
                              className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-red-950/40 hover:bg-red-950/70 text-red-300 border border-red-800/40 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              Elimina
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

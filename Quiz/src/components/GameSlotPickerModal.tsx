import { useEffect, useState } from 'react';
import {
  GAME_MODULE_CATALOG,
  type GameModuleCatalogItem,
  type GameSlot,
  countSlotFilledQuestions,
} from '../lib/gameRegistry';

interface GameSlotPickerModalProps {
  isOpen: boolean;
  mode: 'add' | 'change';
  targetBoxNum?: number;
  currentSlot?: GameSlot | null;
  onClose: () => void;
  onConfirm: (selection: { catalogId: string; customTitle: string; phase: 1 | 2 | 3 }) => void;
}

export default function GameSlotPickerModal({
  isOpen,
  mode,
  targetBoxNum,
  currentSlot,
  onClose,
  onConfirm,
}: GameSlotPickerModalProps) {
  const [selectedId, setSelectedId] = useState<string>('nessuno');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [phase, setPhase] = useState<1 | 2 | 3>(1);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'change' && currentSlot) {
      const found = GAME_MODULE_CATALOG.find((c) => c.moduleType === currentSlot.moduleType);
      setSelectedId(found?.id || 'nessuno');
      setCustomTitle('');
      setPhase(currentSlot.phase);
    } else {
      setSelectedId('custom_multiple_choice');
      setCustomTitle('');
      setPhase(1);
    }
  }, [isOpen, mode, currentSlot]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedItem =
    GAME_MODULE_CATALOG.find((c) => c.id === selectedId) || GAME_MODULE_CATALOG[0];

  const filledCount = mode === 'change' && currentSlot ? countSlotFilledQuestions(currentSlot) : 0;

  const classicItems = GAME_MODULE_CATALOG.filter((c) => c.group === 'classic');
  const extraItems = GAME_MODULE_CATALOG.filter((c) => c.group === 'extra');
  const customNewItems = GAME_MODULE_CATALOG.filter((c) => c.group === 'custom_new');

  const handleSelectItem = (item: GameModuleCatalogItem) => {
    setSelectedId(item.id);
    if (mode === 'add') {
      setPhase(item.defaultPhase);
    }
  };

  const renderCard = (item: GameModuleCatalogItem) => {
    const isSelected = selectedId === item.id;
    const isCurrent =
      mode === 'change' &&
      currentSlot &&
      currentSlot.moduleType === item.moduleType &&
      item.group !== 'custom_new';
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectItem(item)}
        className={`text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col gap-1.5 ${
          isSelected
            ? 'bg-[#d24726]/15 border-[#d24726] text-zinc-100'
            : 'bg-[#111115] border-white/10 hover:border-white/25 text-zinc-300'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-zinc-100 flex items-center gap-2">
            <span className="text-base leading-none">{item.emoji}</span>
            <span>{item.name}</span>
          </span>
          {isCurrent && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-white/10 text-zinc-300">
              Attuale
            </span>
          )}
        </div>
        <span className="text-[11px] font-semibold text-zinc-400">{item.subtitle}</span>
        <p className="text-[11px] text-zinc-400 leading-relaxed">{item.description}</p>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#16161a] border border-white/10 shadow-2xl overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 bg-[#1b1b20] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-zinc-100">
              {mode === 'change'
                ? `Cambia gioco in BOX ${targetBoxNum ?? ''}`
                : 'Aggiungi o crea un nuovo gioco'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {mode === 'change'
                ? 'Scegli quale modulo di gioco usare in questa scheda del torneo.'
                : 'Inserisci un gioco classico, il Cruciverba, oppure crea un nuovo gioco personalizzato da zero.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-zinc-100 inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 stroke-[1.75]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {mode === 'change' && filledCount > 0 && (
            <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
              Attenzione: questo Box contiene già <strong>{filledCount}</strong> elementi compilati. Cambiando tipo di gioco i dati di questa scheda verranno sostituiti con la struttura vuota del nuovo gioco scelto.
            </div>
          )}

          {/* Sezione 1: Crea Nuovo Gioco Personalizzato */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#e85a38]">
                Crea un Nuovo Gioco Personalizzato
              </h3>
              <span className="text-[11px] text-zinc-400">
                Scelta Multipla A/B/C/D · Domanda Aperta · Audio / Video / Immagine · Pulsantiera
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {customNewItems.map(renderCard)}
            </div>
          </div>

          {/* Sezione 2: Giochi Classici di IMPERIO */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Giochi Classici di IMPERIO
              </h3>
              <span className="text-[11px] text-zinc-400">
                Puoi usarli in qualsiasi posizione o anche ripeterli più volte
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {classicItems.map(renderCard)}
            </div>
          </div>

          {/* Sezione 3: Altri Giochi Pronti */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
              Altri Giochi Pronti
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {extraItems.map(renderCard)}
            </div>
          </div>

          {/* Opzioni Titolo personalizzato & Fase */}
          <div className="p-4 rounded-xl bg-[#111115] border border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                Titolo della scheda (opzionale)
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={selectedItem.name.replace(/^Nuovo Gioco:\s*/i, '')}
                className="w-full px-3 py-2 rounded-lg bg-[#18181d] border border-white/15 focus:border-[#d24726] focus:outline-none text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                Fase del Torneo
              </label>
              <select
                value={phase}
                onChange={(e) => setPhase(Number(e.target.value) as 1 | 2 | 3)}
                className="w-full px-3 py-2 rounded-lg bg-[#18181d] border border-white/15 focus:border-[#d24726] focus:outline-none text-xs text-zinc-100"
              >
                <option value={1}>Fase 1</option>
                <option value={2}>Fase 2</option>
                <option value={3}>Fase 3 (Finale)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/10 bg-[#1b1b20] flex items-center justify-between gap-4">
          <div className="text-xs text-zinc-400">
            Selezionato: <strong className="text-zinc-100">{selectedItem.emoji} {customTitle.trim() || selectedItem.name}</strong>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={() =>
                onConfirm({
                  catalogId: selectedItem.id,
                  customTitle: customTitle.trim(),
                  phase,
                })
              }
              className="px-5 py-2 text-xs font-bold rounded-lg bg-[#d24726] hover:bg-[#e85a38] text-white transition-colors cursor-pointer"
            >
              {mode === 'change' ? 'Applica Nuovo Gioco' : 'Aggiungi al Torneo'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

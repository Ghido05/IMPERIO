import React from 'react';
import {
  createEmptyBattagliaNavaleManche,
  type BattagliaNavaleMancheItem,
  type BattagliaNavaleSlotSetup,
} from '../lib/gameRegistry';

interface BattagliaNavaleSlotEditorProps {
  data: BattagliaNavaleSlotSetup;
  onChange: (next: BattagliaNavaleSlotSetup) => void;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>, onLoad: (url: string) => void) => void;
}

export default function BattagliaNavaleSlotEditor({
  data,
  onChange,
  onFileUpload,
}: BattagliaNavaleSlotEditorProps) {
  const manches: BattagliaNavaleMancheItem[] =
    Array.isArray(data?.manches) && data.manches.length > 0
      ? data.manches
      : [createEmptyBattagliaNavaleManche()];

  const selectedIdx = Math.min(Math.max(0, data?.selectedManche ?? 0), manches.length - 1);
  const current = manches[selectedIdx];

  const submarinePoints = Number(data?.submarinePoints ?? 7000);
  const islandMinPoints = Number(data?.islandMinPoints ?? 1000);
  const islandMaxPoints = Number(data?.islandMaxPoints ?? 3000);
  const islandCount = Number(data?.islandCount ?? 30);
  const rockPenalty = Number(data?.rockPenalty ?? 1000);
  const rockCount = Number(data?.rockCount ?? 20);
  const waterCount = Math.max(0, 100 - 1 - islandCount - rockCount);

  const updateCurrent = (updater: (m: BattagliaNavaleMancheItem) => BattagliaNavaleMancheItem) => {
    const nextManches = manches.map((m, idx) => (idx === selectedIdx ? updater(m) : m));
    onChange({ ...data, manches: nextManches, selectedManche: selectedIdx });
  };

  const addManche = () => {
    const nextManches = [...manches, createEmptyBattagliaNavaleManche()];
    onChange({ ...data, manches: nextManches, selectedManche: nextManches.length - 1 });
  };

  const removeManche = (idxToRemove: number) => {
    if (manches.length <= 1) return;
    const nextManches = manches.filter((_, i) => i !== idxToRemove);
    onChange({
      ...data,
      manches: nextManches,
      selectedManche: Math.min(selectedIdx, nextManches.length - 1),
    });
  };

  const lista10 = Array.from({ length: 10 }, (_, i) => current.lista10?.[i] ?? '');

  const renderPositionRow = (pos: number) => {
    const isYellow = pos >= 9;
    const isGreen = pos >= 6 && pos <= 8;
    const shots = isYellow ? 5 : isGreen ? 3 : 2;
    const badgeClass = isYellow
      ? 'bg-amber-400/20 text-amber-200 border-amber-400/40'
      : isGreen
        ? 'bg-emerald-400/20 text-emerald-200 border-emerald-400/40'
        : 'bg-sky-400/20 text-sky-200 border-sky-400/40';
    return (
      <div key={pos} className="flex items-center gap-2">
        <span
          className={`w-10 shrink-0 text-center py-1.5 rounded-lg border text-xs font-black tabular-nums ${badgeClass}`}
        >
          #{pos}
        </span>
        <input
          type="text"
          value={lista10[pos - 1]}
          onChange={(e) => {
            const nextLista = [...lista10];
            nextLista[pos - 1] = e.target.value;
            updateCurrent((m) => ({ ...m, lista10: nextLista }));
          }}
          placeholder={`Risposta posizione ${pos}...`}
          className="flex-1 bg-black/40 border border-white/10 focus:border-sky-400 focus:outline-none rounded-lg px-3 py-1.5 text-xs text-white"
        />
        <span className="w-16 shrink-0 text-center text-[10px] font-bold uppercase text-white/60">
          {shots} colpi
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Impostazioni Generali */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Titolo Gioco</label>
          <input
            type="text"
            value={data?.titolo ?? 'Battaglia Navale'}
            onChange={(e) => onChange({ ...data, titolo: e.target.value })}
            placeholder="Battaglia Navale"
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-sky-400 focus:outline-none text-xs text-white font-bold"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Sottotitolo</label>
          <input
            type="text"
            value={data?.sottotitolo ?? 'Domande Liste & Caccia al Sottomarino'}
            onChange={(e) => onChange({ ...data, sottotitolo: e.target.value })}
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-sky-400 focus:outline-none text-xs text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Sfondo Generale</label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={data?.sfondoGenerale || ''}
              onChange={(e) => onChange({ ...data, sfondoGenerale: e.target.value })}
              placeholder="Sfondo oceanico predefinito"
              className="flex-1 bg-[#141417] border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white"
            />
            <label className="px-2.5 py-2 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded-lg cursor-pointer shrink-0">
              Sfoglia
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onFileUpload(e, (url) => onChange({ ...data, sfondoGenerale: url }))}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Regole Griglia 10×10 */}
      <div className="p-4 rounded-xl bg-sky-950/20 border border-sky-500/25 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-sky-300 uppercase tracking-wider">
            ⚓ Composizione Griglia 10×10 (100 caselle totali)
          </span>
          <span className="text-[11px] font-mono text-sky-200/80">
            1 Sottomarino • {islandCount} Isole • {rockCount} Scogli • {waterCount} Acqua
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[10px] font-semibold text-amber-300 mb-1">
              Sottomarino (pt)
            </label>
            <input
              type="number"
              step={500}
              min={0}
              value={submarinePoints}
              onChange={(e) => onChange({ ...data, submarinePoints: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-emerald-300 mb-1">
              N° Isole
            </label>
            <input
              type="number"
              min={1}
              max={80}
              value={islandCount}
              onChange={(e) => onChange({ ...data, islandCount: Math.max(1, Math.min(80, Number(e.target.value) || 1)) })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-emerald-300 mb-1">
              Isola Min (pt)
            </label>
            <input
              type="number"
              step={500}
              min={0}
              value={islandMinPoints}
              onChange={(e) => onChange({ ...data, islandMinPoints: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-emerald-300 mb-1">
              Isola Max (pt)
            </label>
            <input
              type="number"
              step={500}
              min={0}
              value={islandMaxPoints}
              onChange={(e) => onChange({ ...data, islandMaxPoints: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-rose-300 mb-1">
              N° Scogli
            </label>
            <input
              type="number"
              min={0}
              max={Math.max(0, 99 - islandCount)}
              value={rockCount}
              onChange={(e) =>
                onChange({
                  ...data,
                  rockCount: Math.max(0, Math.min(99 - islandCount, Number(e.target.value) || 0)),
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-rose-300 mb-1">
              Penalità Scoglio
            </label>
            <input
              type="number"
              step={500}
              min={0}
              value={rockPenalty}
              onChange={(e) => onChange({ ...data, rockPenalty: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white"
            />
          </div>
        </div>
      </div>

      {/* Audio Spiegazione / Transizione */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2">
          <label className="block text-[11px] font-bold text-sky-300 uppercase tracking-wider">
            Audio Spiegazione
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={data?.audioSpiegazione || ''}
              onChange={(e) => onChange({ ...data, audioSpiegazione: e.target.value })}
              placeholder="Opzionale..."
              className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
            />
            <label className="px-2.5 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0">
              Sfoglia
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => onFileUpload(e, (url) => onChange({ ...data, audioSpiegazione: url }))}
              />
            </label>
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2">
          <label className="block text-[11px] font-bold text-sky-300 uppercase tracking-wider">
            Video Spiegazione
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={data?.videoSpiegazione || ''}
              onChange={(e) => onChange({ ...data, videoSpiegazione: e.target.value })}
              placeholder="Opzionale..."
              className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
            />
            <label className="px-2.5 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0">
              Sfoglia
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => onFileUpload(e, (url) => onChange({ ...data, videoSpiegazione: url }))}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Selezione Manche */}
      <div className="flex flex-wrap items-center gap-2">
        {manches.map((m, idx) => (
          <button
            key={m.id || idx}
            type="button"
            onClick={() => onChange({ ...data, manches, selectedManche: idx })}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              idx === selectedIdx
                ? 'bg-sky-500 text-slate-950 border-sky-300'
                : 'bg-white/5 hover:bg-white/10 text-zinc-200 border-white/10'
            }`}
          >
            Manche #{idx + 1}
          </button>
        ))}
        <button
          type="button"
          onClick={addManche}
          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/40 transition-colors cursor-pointer"
        >
          ＋ Aggiungi Manche
        </button>
        {manches.length > 1 && (
          <button
            type="button"
            onClick={() => removeManche(selectedIdx)}
            className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-950/40 hover:bg-red-950/70 text-red-300 border border-red-800/40 transition-colors cursor-pointer"
          >
            Elimina Manche #{selectedIdx + 1}
          </button>
        )}
      </div>

      {/* Editor Manche Selezionata */}
      <div className="p-4 rounded-xl bg-black/30 border border-white/10 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Domanda Lista (Manche #{selectedIdx + 1})
            </label>
            <input
              type="text"
              value={current.domanda}
              onChange={(e) => updateCurrent((m) => ({ ...m, domanda: e.target.value }))}
              placeholder="Es. 10 città italiane famose sul mare"
              className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-sky-400 focus:outline-none text-xs text-white font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Categoria (opzionale)
            </label>
            <input
              type="text"
              value={current.categoria || ''}
              onChange={(e) => updateCurrent((m) => ({ ...m, categoria: e.target.value }))}
              placeholder="Es. GEOGRAFIA"
              className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-sky-400 focus:outline-none text-xs text-white"
            />
          </div>
        </div>

        {/* Lista 10 posizioni (raggruppate per fascia colore come Scalata dei Cristalli) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
              🟡 Fascia Gialla (Pos. 9–10) → 5 colpi
            </div>
            {[10, 9].map(renderPositionRow)}
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300 pt-2">
              🟢 Fascia Verde (Pos. 6–8) → 3 colpi
            </div>
            {[8, 7, 6].map(renderPositionRow)}
          </div>
          <div className="space-y-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">
              🔵 Fascia Blu (Pos. 1–5) → 2 colpi
            </div>
            {[5, 4, 3, 2, 1].map(renderPositionRow)}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Sfondo specifico manche (opzionale)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={current.sfondo || ''}
                onChange={(e) => updateCurrent((m) => ({ ...m, sfondo: e.target.value }))}
                placeholder="Usa sfondo generale"
                className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
              />
              <label className="px-2.5 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0">
                Sfoglia
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onFileUpload(e, (url) => updateCurrent((m) => ({ ...m, sfondo: url })))}
                />
              </label>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Note Presentatore
            </label>
            <input
              type="text"
              value={current.notePresentatore || ''}
              onChange={(e) => updateCurrent((m) => ({ ...m, notePresentatore: e.target.value }))}
              placeholder="Eventuali appunti per il conduttore..."
              className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

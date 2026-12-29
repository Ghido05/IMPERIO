import React from 'react';
import { assetUrl } from '../lib/assetUrl';
import {
  createEmptyCruciverbaLevel,
  type CruciverbaLevelSetup,
  type CruciverbaSlotSetup,
} from '../lib/gameRegistry';

interface CruciverbaSlotEditorProps {
  data: CruciverbaSlotSetup;
  onChange: (next: CruciverbaSlotSetup) => void;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>, onLoad: (url: string) => void) => void;
}

export default function CruciverbaSlotEditor({
  data,
  onChange,
  onFileUpload,
}: CruciverbaSlotEditorProps) {
  const livelli: CruciverbaLevelSetup[] =
    Array.isArray(data?.livelli) && data.livelli.length > 0
      ? data.livelli
      : [createEmptyCruciverbaLevel(1)];
  const selectedIdx = Math.min(Math.max(0, data?.selectedLevel ?? 0), livelli.length - 1);
  const currentLevel = livelli[selectedIdx];

  const updateLevel = (updater: (lv: CruciverbaLevelSetup) => CruciverbaLevelSetup) => {
    const nextLivelli = livelli.map((lv, idx) => (idx === selectedIdx ? updater(lv) : lv));
    onChange({ ...data, livelli: nextLivelli, selectedLevel: selectedIdx });
  };

  const addLevel = () => {
    const nextLivelli = [...livelli, createEmptyCruciverbaLevel(livelli.length + 1)];
    onChange({ ...data, livelli: nextLivelli, selectedLevel: nextLivelli.length - 1 });
  };

  const removeLevel = (idxToRemove: number) => {
    if (livelli.length <= 1) return;
    const nextLivelli = livelli.filter((_, i) => i !== idxToRemove);
    onChange({
      ...data,
      livelli: nextLivelli,
      selectedLevel: Math.min(selectedIdx, nextLivelli.length - 1),
    });
  };

  return (
    <div className="space-y-6">
      {/* Titolo & Sottotitolo + Media generali */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Titolo Gioco</label>
          <input
            type="text"
            value={data?.titolo ?? ''}
            onChange={(e) => onChange({ ...data, titolo: e.target.value })}
            placeholder="Cruciverba"
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-cyan-400 focus:outline-none text-xs text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Sottotitolo</label>
          <input
            type="text"
            value={data?.sottotitolo ?? ''}
            onChange={(e) => onChange({ ...data, sottotitolo: e.target.value })}
            placeholder="Parole Crociate Interattive"
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-cyan-400 focus:outline-none text-xs text-white"
          />
        </div>
      </div>

      {/* Sfondo Generale + Audio Spiegazione / Transizione */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2">
          <label className="block text-[11px] font-bold text-cyan-300 uppercase tracking-wider">
            Sfondo Generale
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={data?.sfondoGenerale || ''}
              onChange={(e) => onChange({ ...data, sfondoGenerale: e.target.value })}
              placeholder="Nessuno sfondo"
              className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
            />
            <label className="px-2.5 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0">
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

        <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2">
          <label className="block text-[11px] font-bold text-cyan-300 uppercase tracking-wider">
            Audio Spiegazione
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={data?.audioSpiegazione || ''}
              onChange={(e) => onChange({ ...data, audioSpiegazione: e.target.value })}
              placeholder="Audio spiegazione regole..."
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
          <label className="block text-[11px] font-bold text-cyan-300 uppercase tracking-wider">
            Audio Transizione Mappa
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={data?.audioTransizione || ''}
              onChange={(e) => onChange({ ...data, audioTransizione: e.target.value })}
              placeholder="Audio transizione..."
              className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
            />
            <label className="px-2.5 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0">
              Sfoglia
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => onFileUpload(e, (url) => onChange({ ...data, audioTransizione: url }))}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Selettore Livelli */}
      <div className="flex flex-wrap items-center gap-2">
        {livelli.map((lv, idx) => (
          <button
            key={lv.id || idx}
            type="button"
            onClick={() => onChange({ ...data, livelli, selectedLevel: idx })}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              idx === selectedIdx
                ? 'bg-cyan-500 text-black border-cyan-400'
                : 'bg-white/5 hover:bg-white/10 text-zinc-200 border-white/10'
            }`}
          >
            Livello #{idx + 1} {lv.tema ? `— ${lv.tema}` : ''}
          </button>
        ))}
        <button
          type="button"
          onClick={addLevel}
          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition-colors cursor-pointer"
        >
          ＋ Aggiungi Livello
        </button>
        {livelli.length > 1 && (
          <button
            type="button"
            onClick={() => removeLevel(selectedIdx)}
            className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-950/40 hover:bg-red-950/70 text-red-300 border border-red-800/40 transition-colors cursor-pointer"
          >
            Elimina Livello #{selectedIdx + 1}
          </button>
        )}
      </div>

      {/* Editor Livello Attivo */}
      <div className="p-4 rounded-xl bg-black/30 border border-white/10 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Tema del Cruciverba (Livello #{selectedIdx + 1})
            </label>
            <input
              type="text"
              value={currentLevel.tema || ''}
              onChange={(e) => updateLevel((lv) => ({ ...lv, tema: e.target.value }))}
              placeholder="Es. PIANETI, CINEMA, STORIA..."
              className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-cyan-400 focus:outline-none text-xs font-bold uppercase text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Sfondo Livello (opzionale)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={currentLevel.sfondo || ''}
                onChange={(e) => updateLevel((lv) => ({ ...lv, sfondo: e.target.value }))}
                placeholder="Usa sfondo generale..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs text-white"
              />
              <label className="px-3 py-2 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded-lg cursor-pointer shrink-0">
                Sfoglia
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    onFileUpload(e, (url) => updateLevel((lv) => ({ ...lv, sfondo: url })))
                  }
                />
              </label>
            </div>
            {currentLevel.sfondo && (
              <img
                src={assetUrl(currentLevel.sfondo)}
                alt="Sfondo livello"
                className="mt-2 h-16 w-28 object-cover rounded border border-white/15"
              />
            )}
          </div>
        </div>

        {/* Lista Parole + Definizioni */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-200">
              Parole da incrociare ({currentLevel.parole.length})
            </span>
            <button
              type="button"
              onClick={() =>
                updateLevel((lv) => ({
                  ...lv,
                  parole: [...lv.parole, { parola: '', definizione: '' }],
                }))
              }
              className="px-3 py-1 text-xs font-bold rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 cursor-pointer"
            >
              ＋ Aggiungi Parola
            </button>
          </div>

          <div className="space-y-2">
            {currentLevel.parole.map((entry, wIdx) => (
              <div key={wIdx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                <div className="md:col-span-4 flex items-center gap-2">
                  <span className="text-[11px] font-mono text-zinc-400 w-6 text-right shrink-0">
                    #{wIdx + 1}
                  </span>
                  <input
                    type="text"
                    value={entry.parola}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().replace(/[^A-ZÀÈÉÌÒÙ]/gi, '');
                      updateLevel((lv) => ({
                        ...lv,
                        parole: lv.parole.map((p, i) => (i === wIdx ? { ...p, parola: val } : p)),
                      }));
                    }}
                    placeholder="PAROLA"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-cyan-400 focus:outline-none text-xs font-mono font-bold uppercase text-white"
                  />
                </div>
                <div className="md:col-span-7">
                  <input
                    type="text"
                    value={entry.definizione || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateLevel((lv) => ({
                        ...lv,
                        parole: lv.parole.map((p, i) => (i === wIdx ? { ...p, definizione: val } : p)),
                      }));
                    }}
                    placeholder="Definizione / indizio mostrato durante il turno (opzionale)..."
                    className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-cyan-400 focus:outline-none text-xs text-zinc-200"
                  />
                </div>
                <div className="md:col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={currentLevel.parole.length <= 1}
                    onClick={() =>
                      updateLevel((lv) => ({
                        ...lv,
                        parole: lv.parole.filter((_, i) => i !== wIdx),
                      }))
                    }
                    className="px-2.5 py-2 text-xs font-semibold rounded-lg bg-red-950/40 hover:bg-red-950/70 text-red-300 border border-red-800/40 disabled:opacity-30 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Note Presentatore */}
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
            Note Presentatore (visibili in regia e nel PDF)
          </label>
          <textarea
            rows={2}
            value={currentLevel.notePresentatore || ''}
            onChange={(e) => updateLevel((lv) => ({ ...lv, notePresentatore: e.target.value }))}
            placeholder="Curiosità o appunti per il presentatore..."
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs text-zinc-200"
          />
        </div>
      </div>
    </div>
  );
}

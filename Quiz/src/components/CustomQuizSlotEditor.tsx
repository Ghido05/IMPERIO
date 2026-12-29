import React from 'react';
import { assetUrl } from '../lib/assetUrl';
import {
  createEmptyCustomQuizQuestion,
  type CustomQuizQuestionItem,
  type CustomQuizSlotSetup,
} from '../lib/gameRegistry';

interface CustomQuizSlotEditorProps {
  data: CustomQuizSlotSetup;
  onChange: (next: CustomQuizSlotSetup) => void;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>, onLoad: (url: string) => void) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export default function CustomQuizSlotEditor({
  data,
  onChange,
  onFileUpload,
}: CustomQuizSlotEditorProps) {
  const puntiDefault = Number(data?.puntiDefault) || 1000;
  const timerDefault = Number(data?.timerDefault) || 0;
  const domande: CustomQuizQuestionItem[] =
    Array.isArray(data?.domande) && data.domande.length > 0
      ? data.domande
      : [createEmptyCustomQuizQuestion('multiple_choice', puntiDefault, timerDefault)];

  const selectedIdx = Math.min(Math.max(0, data?.selectedQuestion ?? 0), domande.length - 1);
  const currentQ = domande[selectedIdx];

  const updateCurrentQ = (updater: (q: CustomQuizQuestionItem) => CustomQuizQuestionItem) => {
    const nextDomande = domande.map((q, idx) => (idx === selectedIdx ? updater(q) : q));
    onChange({ ...data, domande: nextDomande, selectedQuestion: selectedIdx });
  };

  const addQuestion = () => {
    const nextQ = createEmptyCustomQuizQuestion(currentQ.modalita, puntiDefault, timerDefault);
    const nextDomande = [...domande, nextQ];
    onChange({ ...data, domande: nextDomande, selectedQuestion: nextDomande.length - 1 });
  };

  const removeQuestion = (idxToRemove: number) => {
    if (domande.length <= 1) return;
    const nextDomande = domande.filter((_, i) => i !== idxToRemove);
    onChange({
      ...data,
      domande: nextDomande,
      selectedQuestion: Math.min(selectedIdx, nextDomande.length - 1),
    });
  };

  const isVideo = Boolean(currentQ.mediaUrl && /\.(mp4|webm|mov|mkv|m4v)($|\?)/i.test(currentQ.mediaUrl));
  const isAudio = Boolean(currentQ.mediaUrl && /\.(mp3|wav|m4a|ogg|aac|flac)($|\?)/i.test(currentQ.mediaUrl));

  return (
    <div className="space-y-6">
      {/* Impostazioni Generali del Gioco Personalizzato */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Titolo Gioco</label>
          <input
            type="text"
            value={data?.titolo ?? ''}
            onChange={(e) => onChange({ ...data, titolo: e.target.value })}
            placeholder="Es. Quiz Lampo / Vero o Falso / Cultura Generale"
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-[#d24726] focus:outline-none text-xs text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Sottotitolo</label>
          <input
            type="text"
            value={data?.sottotitolo ?? ''}
            onChange={(e) => onChange({ ...data, sottotitolo: e.target.value })}
            placeholder="Descrizione breve..."
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-[#d24726] focus:outline-none text-xs text-white"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Punti Base</label>
            <input
              type="number"
              min={0}
              step={100}
              value={puntiDefault}
              onChange={(e) => onChange({ ...data, puntiDefault: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Timer (s)</label>
            <input
              type="number"
              min={0}
              max={300}
              value={timerDefault}
              onChange={(e) => onChange({ ...data, timerDefault: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs font-mono text-white"
            />
          </div>
        </div>
      </div>

      {/* Regole sulla Mappa + Media Generali */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2">
          <label className="block text-[11px] font-bold text-orange-300 uppercase tracking-wider">
            Regole (mostrate su Mappa)
          </label>
          <textarea
            rows={2}
            value={data?.regoleDescrizione || ''}
            onChange={(e) => onChange({ ...data, regoleDescrizione: e.target.value })}
            placeholder="Breve spiegazione del regolamento del tuo gioco..."
            className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
          />
        </div>

        <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2">
          <label className="block text-[11px] font-bold text-orange-300 uppercase tracking-wider">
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
          <label className="block text-[11px] font-bold text-orange-300 uppercase tracking-wider">
            Audio Spiegazione / Transizione
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={data?.audioSpiegazione || ''}
              onChange={(e) => onChange({ ...data, audioSpiegazione: e.target.value })}
              placeholder="Audio spiegazione..."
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
      </div>

      {/* Barra Selezione Domande */}
      <div className="flex flex-wrap items-center gap-2">
        {domande.map((q, idx) => (
          <button
            key={q.id || idx}
            type="button"
            onClick={() => onChange({ ...data, domande, selectedQuestion: idx })}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              idx === selectedIdx
                ? 'bg-[#d24726] text-white border-[#e85a38]'
                : 'bg-white/5 hover:bg-white/10 text-zinc-200 border-white/10'
            }`}
          >
            #{idx + 1} {q.modalita === 'multiple_choice' ? 'A/B/C/D' : 'Aperta'}
          </button>
        ))}
        <button
          type="button"
          onClick={addQuestion}
          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#d24726]/20 hover:bg-[#d24726]/30 text-orange-200 border border-[#d24726]/40 transition-colors cursor-pointer"
        >
          ＋ Aggiungi Domanda
        </button>
        {domande.length > 1 && (
          <button
            type="button"
            onClick={() => removeQuestion(selectedIdx)}
            className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-950/40 hover:bg-red-950/70 text-red-300 border border-red-800/40 transition-colors cursor-pointer"
          >
            Elimina Domanda #{selectedIdx + 1}
          </button>
        )}
      </div>

      {/* Editor Domanda Attiva */}
      <div className="p-4 rounded-xl bg-black/30 border border-white/10 space-y-4">
        {/* Tipo + Categoria + Punti + Timer */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Modalità Domanda #{selectedIdx + 1}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateCurrentQ((q) => ({ ...q, modalita: 'multiple_choice' }))}
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  currentQ.modalita === 'multiple_choice'
                    ? 'bg-[#d24726] text-white border-[#e85a38]'
                    : 'bg-[#141417] text-zinc-400 border-white/10 hover:text-white'
                }`}
              >
                🎯 Scelta Multipla A/B/C/D
              </button>
              <button
                type="button"
                onClick={() => updateCurrentQ((q) => ({ ...q, modalita: 'open' }))}
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  currentQ.modalita === 'open'
                    ? 'bg-[#d24726] text-white border-[#e85a38]'
                    : 'bg-[#141417] text-zinc-400 border-white/10 hover:text-white'
                }`}
              >
                💡 Domanda Aperta & Indizi
              </button>
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Categoria</label>
            <input
              type="text"
              value={currentQ.categoria || ''}
              onChange={(e) => updateCurrentQ((q) => ({ ...q, categoria: e.target.value }))}
              placeholder="Es. Cinema, Sport, Musica..."
              className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs text-white"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Punti</label>
            <input
              type="number"
              min={0}
              step={100}
              value={currentQ.punti}
              onChange={(e) => updateCurrentQ((q) => ({ ...q, punti: Number(e.target.value) || 0 }))}
              className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs font-mono text-white"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Timer (s)</label>
            <input
              type="number"
              min={0}
              max={300}
              value={currentQ.timerSecondi}
              onChange={(e) => updateCurrentQ((q) => ({ ...q, timerSecondi: Number(e.target.value) || 0 }))}
              className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs font-mono text-white"
            />
          </div>
        </div>

        {/* Testo Domanda */}
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Testo della Domanda</label>
          <textarea
            rows={2}
            value={currentQ.domanda}
            onChange={(e) => updateCurrentQ((q) => ({ ...q, domanda: e.target.value }))}
            placeholder="Scrivi qui la domanda che apparirà sullo schermo pubblico..."
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 focus:border-[#d24726] focus:outline-none text-sm font-semibold text-white"
          />
        </div>

        {/* Media allegato + Sfondo */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-zinc-300">
              Media Allegato (Immagine, Audio o Video — opzionale)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={currentQ.mediaUrl || ''}
                onChange={(e) => updateCurrentQ((q) => ({ ...q, mediaUrl: e.target.value }))}
                placeholder="Nessun file allegato"
                className="flex-1 px-3 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs text-white"
              />
              <label className="px-3 py-2 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded-lg cursor-pointer shrink-0">
                Carica Media
                <input
                  type="file"
                  accept="image/*,audio/*,video/*"
                  className="hidden"
                  onChange={(e) =>
                    onFileUpload(e, (url) => updateCurrentQ((q) => ({ ...q, mediaUrl: url })))
                  }
                />
              </label>
              {currentQ.mediaUrl && (
                <button
                  type="button"
                  onClick={() => updateCurrentQ((q) => ({ ...q, mediaUrl: '' }))}
                  className="px-2.5 py-2 text-xs font-semibold rounded-lg bg-red-950/40 text-red-300 border border-red-800/40 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            {currentQ.mediaUrl && !isVideo && !isAudio && (
              <img
                src={assetUrl(currentQ.mediaUrl)}
                alt="Anteprima media"
                className="h-20 w-auto rounded-lg border border-white/15 object-cover"
              />
            )}
            {currentQ.mediaUrl && isAudio && (
              <audio controls src={assetUrl(currentQ.mediaUrl)} className="w-full h-8" />
            )}
            {currentQ.mediaUrl && isVideo && (
              <video controls src={assetUrl(currentQ.mediaUrl)} className="h-24 rounded-lg border border-white/15" />
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-zinc-300">
              Sfondo Specifico Domanda (opzionale)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={currentQ.sfondo || ''}
                onChange={(e) => updateCurrentQ((q) => ({ ...q, sfondo: e.target.value }))}
                placeholder="Usa sfondo generale del gioco..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs text-white"
              />
              <label className="px-3 py-2 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded-lg cursor-pointer shrink-0">
                Sfoglia
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    onFileUpload(e, (url) => updateCurrentQ((q) => ({ ...q, sfondo: url })))
                  }
                />
              </label>
            </div>
          </div>
        </div>

        {/* Opzioni Scelta Multipla oppure Soluzione + Indizi */}
        {currentQ.modalita === 'multiple_choice' ? (
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-zinc-300">
              Opzioni di Risposta (seleziona quella esatta; lascia vuote C o D per Vero/Falso o 3 opzioni)
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {OPTION_LETTERS.map((letter, idx) => {
                const isCorrect = currentQ.rispostaCorrettaIdx === idx;
                return (
                  <div
                    key={letter}
                    className={`flex items-center gap-2 p-2 rounded-lg border ${
                      isCorrect
                        ? 'bg-emerald-500/15 border-emerald-500/50'
                        : 'bg-[#141417] border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => updateCurrentQ((q) => ({ ...q, rispostaCorrettaIdx: idx }))}
                      title="Imposta come risposta corretta"
                      className={`w-8 h-8 rounded-md text-xs font-black shrink-0 cursor-pointer transition-colors ${
                        isCorrect
                          ? 'bg-emerald-500 text-black'
                          : 'bg-white/10 hover:bg-white/20 text-zinc-300'
                      }`}
                    >
                      {letter}
                    </button>
                    <input
                      type="text"
                      value={currentQ.opzioni[idx] || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateCurrentQ((q) => {
                          const nextOpts: [string, string, string, string] = [
                            q.opzioni[0] || '',
                            q.opzioni[1] || '',
                            q.opzioni[2] || '',
                            q.opzioni[3] || '',
                          ];
                          nextOpts[idx] = val;
                          return { ...q, opzioni: nextOpts };
                        });
                      }}
                      placeholder={`Testo opzione ${letter}${isCorrect ? ' (ESATTA)' : ''}...`}
                      className="flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-emerald-300 mb-1.5">
                Soluzione Esatta
              </label>
              <input
                type="text"
                value={currentQ.rispostaAperta}
                onChange={(e) => updateCurrentQ((q) => ({ ...q, rispostaAperta: e.target.value }))}
                placeholder="Risposta corretta mostrata allo svelamento..."
                className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-emerald-500/40 focus:border-emerald-400 focus:outline-none text-sm font-bold text-white"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-zinc-300">
                  Indizi progressivi opzionali ({(currentQ.indizi || []).length})
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentQ((q) => ({ ...q, indizi: [...(q.indizi || []), ''] }))
                  }
                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 cursor-pointer"
                >
                  ＋ Aggiungi Indizio
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {(currentQ.indizi || []).map((ind, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-amber-300 w-7 shrink-0">#{idx + 1}</span>
                    <input
                      type="text"
                      value={ind}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateCurrentQ((q) => ({
                          ...q,
                          indizi: (q.indizi || []).map((x, i) => (i === idx ? val : x)),
                        }));
                      }}
                      placeholder={`Indizio ${idx + 1}...`}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#141417] border border-white/15 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateCurrentQ((q) => ({
                          ...q,
                          indizi: (q.indizi || []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="px-2 py-1.5 text-xs rounded-lg bg-white/5 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Note Presentatore */}
        <div>
          <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
            Note Presentatore (curiosità per regia e PDF)
          </label>
          <textarea
            rows={2}
            value={currentQ.notePresentatore || ''}
            onChange={(e) => updateCurrentQ((q) => ({ ...q, notePresentatore: e.target.value }))}
            placeholder="Spiegazione o curiosità da leggere dopo la risposta..."
            className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/15 text-xs text-zinc-200"
          />
        </div>
      </div>
    </div>
  );
}

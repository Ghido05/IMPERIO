import type {
  Gioco1Question,
  Gioco2Question,
  Gioco3Question,
  NadiaQuestionItem,
  QuizSetupState,
} from '../views/QuizSetupView';
import { getNadiaCorrectLetter, getNadiaQuestionOrder } from './nadiaUtils';
import { resolveGameSlots, getModuleMeta, countSlotFilledQuestions } from './gameRegistry';

function escapeHtml(val: string | undefined | null): string {
  if (!val) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fileLabel(val: string | undefined | null): string {
  if (!val || val.trim() === '') return '';
  const trimmed = val.trim();
  if (trimmed.startsWith('idb://')) {
    try {
      const match = trimmed.match(/[?&]name=([^&]+)/);
      if (match) return decodeURIComponent(match[1]);
    } catch {
      /* ignore */
    }
    return 'File locale (idb)';
  }
  if (trimmed.startsWith('data:')) return '(file incorporato)';
  const parts = trimmed.split('/');
  return parts[parts.length - 1] || trimmed;
}

function isMissing(val: string | undefined | null, missingFiles: Set<string>): boolean {
  if (!val || !val.trim()) return false;
  return missingFiles.has(val) || missingFiles.has(val.trim());
}

type AssetStatus = 'ok' | 'missing' | 'empty';

function getAssetStatus(val: string | undefined | null, missingFiles: Set<string>): AssetStatus {
  if (!val || !val.trim()) return 'empty';
  if (isMissing(val, missingFiles)) return 'missing';
  return 'ok';
}

function statusBadge(status: AssetStatus, labelOverride?: string): string {
  if (status === 'missing') {
    return `<span class="badge badge-missing">${escapeHtml(labelOverride || 'MANCANTE')}</span>`;
  }
  if (status === 'empty') {
    return `<span class="badge badge-empty">${escapeHtml(labelOverride || 'VUOTO')}</span>`;
  }
  return `<span class="badge badge-ok">${escapeHtml(labelOverride || 'OK')}</span>`;
}

function renderMediaRow(label: string, val: string | undefined | null, missingFiles: Set<string>, note = ''): string {
  const status = getAssetStatus(val, missingFiles);
  const name = status === 'empty' ? '—' : fileLabel(val);
  return `<tr>
    <td class="col-check"><span class="box"></span></td>
    <td class="col-label">${escapeHtml(label)}</td>
    <td class="col-file">${escapeHtml(name)}</td>
    <td class="col-status">${statusBadge(status)}</td>
    <td class="col-note">${escapeHtml(note)}</td>
  </tr>`;
}

function renderGeneralMediaSection(
  title: string,
  items: Array<{ label: string; value?: string }>,
  missingFiles: Set<string>
): string {
  const configured = items.filter((i) => i.value && i.value.trim() !== '');
  if (configured.length === 0) {
    return `<div class="sub-box empty-sub">${escapeHtml(title)}: nessun media generale impostato.</div>`;
  }
  return `<div class="sub-box">
    <div class="sub-title">${escapeHtml(title)}</div>
    <table class="check-table compact">
      <thead>
        <tr>
          <th class="col-check">OK</th>
          <th class="col-label">Elemento</th>
          <th class="col-file">File</th>
          <th class="col-status">Stato</th>
          <th class="col-note">Note</th>
        </tr>
      </thead>
      <tbody>
        ${items.map((item) => renderMediaRow(item.label, item.value, missingFiles)).join('')}
      </tbody>
    </table>
  </div>`;
}

function checkGioco1Question(q: Gioco1Question, missingFiles: Set<string>): {
  tipoLabel: string;
  title: string;
  details: string;
  status: AssetStatus;
  missingCount: number;
  emptyCount: number;
} {
  const tipo = q.tipo || 'canzone';
  if (tipo === 'canzone') {
    const c = q.canzone;
    const audios = c.audioFiles || [];
    const filledAudios = audios.filter((f) => f && f.trim()).length;
    const missingAudios = audios.filter((f) => isMissing(f, missingFiles)).length;
    const solMissing = isMissing(c.soluzioneAudio, missingFiles) ? 1 : 0;
    const sfondoMissing = isMissing(q.sfondo, missingFiles) ? 1 : 0;
    const filledIndizi = (c.indizi || []).filter((v) => v && v.trim()).length;
    const missingCount = missingAudios + solMissing + sfondoMissing;
    const emptyCount = (c.soluzioneAudio?.trim() ? 0 : 1) + Math.max(0, 5 - filledAudios);
    const status: AssetStatus = missingCount > 0 ? 'missing' : (emptyCount > 0 || !c.titolo?.trim() ? 'empty' : 'ok');
    return {
      tipoLabel: 'Canzone',
      title: c.titolo?.trim() || '— (senza titolo)',
      details: `Audio: ${filledAudios}/5 • Sol. audio: ${c.soluzioneAudio?.trim() ? 'sì' : 'no'} • Indizi: ${filledIndizi}/4${q.sfondo?.trim() ? ' • Sfondo' : ''}`,
      status,
      missingCount,
      emptyCount,
    };
  }
  const im = q.immagine;
  const imgMissing = isMissing(im.immagineJpg, missingFiles) ? 1 : 0;
  const audMissing = isMissing(im.confermaAudio, missingFiles) ? 1 : 0;
  const sfondoMissing = isMissing(q.sfondo, missingFiles) ? 1 : 0;
  const filledIndizi = (im.indizi || []).filter((v) => v && v.trim()).length;
  const missingCount = imgMissing + audMissing + sfondoMissing;
  const emptyCount = (im.immagineJpg?.trim() ? 0 : 1) + (im.confermaAudio?.trim() ? 0 : 1);
  const status: AssetStatus = missingCount > 0 ? 'missing' : (emptyCount > 0 || !im.soluzione?.trim() ? 'empty' : 'ok');
  return {
    tipoLabel: 'Immagine',
    title: im.soluzione?.trim() || '— (senza soluzione)',
    details: `Immagine: ${im.immagineJpg?.trim() ? 'sì' : 'no'} • Audio conf.: ${im.confermaAudio?.trim() ? 'sì' : 'no'} • Indizi: ${filledIndizi}/4${q.sfondo?.trim() ? ' • Sfondo' : ''}`,
    status,
    missingCount,
    emptyCount,
  };
}

function checkGioco2Question(q: Gioco2Question, missingFiles: Set<string>): {
  tipoLabel: string;
  title: string;
  details: string;
  status: AssetStatus;
  missingCount: number;
  emptyCount: number;
} {
  const tipo = q.tipo || 'canzone';
  if (tipo === 'canzone') {
    const c = q.canzone;
    const audios = c.audioFiles || [];
    const filledAudios = audios.filter((f) => f && f.trim()).length;
    const missingAudios = audios.filter((f) => isMissing(f, missingFiles)).length;
    const solMissing = isMissing(c.soluzioneAudio, missingFiles) ? 1 : 0;
    const sfondoMissing = isMissing(q.sfondo, missingFiles) ? 1 : 0;
    const filledRisposte = (c.risposte || []).filter((v) => v && v.trim()).length;
    const missingCount = missingAudios + solMissing + sfondoMissing;
    const emptyCount = (c.soluzioneAudio?.trim() ? 0 : 1) + Math.max(0, 7 - filledAudios);
    const status: AssetStatus = missingCount > 0 ? 'missing' : (emptyCount > 0 || !c.titolo?.trim() ? 'empty' : 'ok');
    return {
      tipoLabel: 'Class. Musicale',
      title: c.titolo?.trim() || c.artista?.trim() || '— (senza titolo)',
      details: `Stems: ${filledAudios}/7 • Risposte: ${filledRisposte}/7 • Sol. audio: ${c.soluzioneAudio?.trim() ? 'sì' : 'no'}${q.sfondo?.trim() ? ' • Sfondo' : ''}`,
      status,
      missingCount,
      emptyCount,
    };
  }
  const im = q.immagine;
  const imgMissing = isMissing(im.immagineJpg, missingFiles) ? 1 : 0;
  const solMissing = isMissing(im.soluzioneAudio, missingFiles) ? 1 : 0;
  const sfondoMissing = isMissing(q.sfondo, missingFiles) ? 1 : 0;
  const filledList = (im.lista10 || []).filter((v) => v && v.trim()).length;
  const missingCount = imgMissing + solMissing + sfondoMissing;
  const emptyCount = (im.immagineJpg?.trim() ? 0 : 1) + (im.soluzioneAudio?.trim() ? 0 : 1);
  const status: AssetStatus = missingCount > 0 ? 'missing' : (emptyCount > 0 || !im.soluzioneTesto?.trim() ? 'empty' : 'ok');
  return {
    tipoLabel: 'Class. Immagine',
    title: im.soluzioneTesto?.trim() || '— (senza soluzione)',
    details: `Immagine: ${im.immagineJpg?.trim() ? 'sì' : 'no'} • Indizi: ${filledList}/10 • Sol. audio: ${im.soluzioneAudio?.trim() ? 'sì' : 'no'}${q.sfondo?.trim() ? ' • Sfondo' : ''}`,
    status,
    missingCount,
    emptyCount,
  };
}

function checkGioco3Manche(q: Gioco3Question, missingFiles: Set<string>): {
  status: AssetStatus;
  details: string;
  wordSummary: string;
} {
  const s1 = (q.squadra1 || []).filter((w) => w.parola?.trim()).length;
  const s2 = (q.squadra2 || []).filter((w) => w.parola?.trim()).length;
  const s3 = (q.squadra3 || []).filter((w) => w.parola?.trim()).length;
  const nulle = (q.paroleNulle || []).filter((w) => w && w.trim()).length;
  const sugg = (q.suggerimenti || []).filter((w) => w && w.trim()).length;
  const hasMissing =
    isMissing(q.sfondo, missingFiles) ||
    isMissing(q.musicaIntro, missingFiles) ||
    isMissing(q.bussolotti?.immagine_premio, missingFiles) ||
    isMissing(q.bussolotti?.immagine_premio_squadra1, missingFiles) ||
    isMissing(q.bussolotti?.immagine_premio_squadra2, missingFiles) ||
    isMissing(q.bussolotti?.immagine_premio_squadra3, missingFiles);
  const completeWords = s1 === 3 && s2 === 3 && s3 === 3 && !!q.parolaBomba?.trim();
  const status: AssetStatus = hasMissing ? 'missing' : (completeWords ? 'ok' : 'empty');
  return {
    status,
    wordSummary: `Parole: S1 ${s1}/3 · S2 ${s2}/3 · S3 ${s3}/3 | Bomba: ${q.parolaBomba?.trim() ? 'sì' : 'no'} | Nulle: ${nulle}/2 | Sugg.: ${sugg}/14`,
    details: `Sfondo: ${q.sfondo?.trim() ? fileLabel(q.sfondo) : '—'} • Intro audio: ${q.musicaIntro?.trim() ? fileLabel(q.musicaIntro) : '—'}`,
  };
}

function hasG1Content(q: Gioco1Question | undefined): boolean {
  if (!q) return false;
  if ((q.tipo || 'canzone') === 'canzone') {
    return Boolean(
      q.canzone?.titolo?.trim() ||
        q.canzone?.soluzioneAudio?.trim() ||
        q.canzone?.audioFiles?.some((v) => v?.trim()) ||
        q.canzone?.indizi?.some((v) => v?.trim())
    );
  }
  return Boolean(
    q.immagine?.soluzione?.trim() ||
      q.immagine?.immagineJpg?.trim() ||
      q.immagine?.confermaAudio?.trim() ||
      q.immagine?.indizi?.some((v) => v?.trim())
  );
}

function hasG2Content(q: Gioco2Question | undefined): boolean {
  if (!q) return false;
  if ((q.tipo || 'canzone') === 'canzone') {
    return Boolean(
      q.canzone?.titolo?.trim() ||
        q.canzone?.artista?.trim() ||
        q.canzone?.soluzioneAudio?.trim() ||
        q.canzone?.audioFiles?.some((v) => v?.trim()) ||
        q.canzone?.indizi?.some((v) => v?.trim())
    );
  }
  return Boolean(
    q.immagine?.soluzioneTesto?.trim() ||
      q.immagine?.immagineJpg?.trim() ||
      q.immagine?.soluzioneAudio?.trim() ||
      q.immagine?.lista10?.some((v) => v?.trim())
  );
}

export function buildCheckPdfHtml(state: QuizSetupState, missingFiles: Set<string> = new Set()): string {
  const squadreNomi = state.punteggi?.nomiSquadre || ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];
  const missingList = Array.from(missingFiles);
  const resolvedSlots = resolveGameSlots(state);

  const nadiaDomande: NadiaQuestionItem[] = (state.nadia?.domande || []).filter(
    (d) => d.domanda?.trim() || d.rispostaCorretta?.trim()
  );

  // KPI dinamici: File mancanti + box attivi (fino a 4 o riassunto) + Nadia
  const totalQuestionsAllSlots = resolvedSlots.reduce(
    (acc, s) => acc + countSlotFilledQuestions(s),
    0
  );

  const missingAlertHtml =
    missingList.length > 0
      ? `<div class="alert-missing">
          <div class="alert-title">ATTENZIONE: ${missingList.length} file locali mancanti in IndexedDB</div>
          <ul>
            ${missingList.map((f) => `<li>${escapeHtml(fileLabel(f))}</li>`).join('')}
          </ul>
        </div>`
      : `<div class="alert-ok">Nessun file mancante rilevato in IndexedDB al momento della generazione del PDF.</div>`;

  // Box 0 items
  const b0 = state.box0;
  const box0Rows = [
    { label: 'Scenetta — Sfondo', value: b0?.scenetta?.sfondo },
    { label: 'Video Pre-Sigla', value: b0?.videoPreSigla },
    { label: 'Video Sigla', value: b0?.videoSigla },
    { label: 'Presentazione Squadre — Sfondo', value: b0?.presentazioneSquadre?.sfondo },
    { label: 'Presentazione Squadre — Musica ingresso', value: b0?.presentazioneSquadre?.musicaIngresso },
    { label: 'Prova Pulsantiera — Sfondo', value: b0?.provaPulsantiera?.sfondo },
    { label: 'Intro Nadia — Video', value: b0?.introduzioneNadia?.video },
    { label: 'Intro Nadia — Sfondo', value: b0?.introduzioneNadia?.sfondo },
    { label: 'Intro Nadia — Audio stacchetto', value: b0?.introduzioneNadia?.audioStacchetto },
    { label: 'Intro Nadia — Audio spiegazione', value: b0?.introduzioneNadia?.audioSpiegazione },
    { label: 'Spiegazione Generale — Sfondo', value: b0?.sfondoSpiegazione },
    { label: 'Spiegazione Generale — Video', value: b0?.videoSpiegazione },
    { label: 'Spiegazione Generale — Audio', value: b0?.audioSpiegazione },
  ];

  // Sezioni dinamiche per tutti gli slot configurati (BOX 1..N)
  const dynamicGameSectionsHtml = resolvedSlots
    .map((slot, slotIdx) => {
      const boxNum = slotIdx + 1;
      const sectionNum = boxNum + 1;
      const meta = getModuleMeta(slot.moduleType);
      const slotData = (slot.data || {}) as any;
      const slotTitle = slot.titolo || slotData.titolo || meta.name;

      const commonMedia = [
        { label: 'Sfondo generale', value: slotData.sfondoGenerale },
        { label: 'Video spiegazione', value: slotData.videoSpiegazione },
        { label: 'Sfondo spiegazione', value: slotData.sfondoSpiegazione },
        { label: 'Audio spiegazione', value: slotData.audioSpiegazione },
        { label: 'Audio transizione', value: slotData.audioTransizione },
      ];

      if (slot.moduleType === 'nessuno') {
        const keys = Object.keys(slotData.questions || {})
          .map(Number)
          .filter((n) => !Number.isNaN(n) && n >= 1)
          .sort((a, b) => a - b);
        const active = keys.filter((k) => hasG1Content(slotData.questions[k]));
        const rows = active
          .map((k) => {
            const info = checkGioco1Question(slotData.questions[k], missingFiles);
            return `<tr>
              <td class="col-check"><span class="box"></span></td>
              <td class="col-num">${k}</td>
              <td class="col-type">${escapeHtml(info.tipoLabel)}</td>
              <td class="col-main">
                <strong>${escapeHtml(info.title)}</strong>
                <div class="row-sub">${escapeHtml(info.details)}</div>
              </td>
              <td class="col-status">${statusBadge(info.status, info.status === 'empty' ? 'INCOMPLETO' : undefined)}</td>
              <td class="col-note"></td>
            </tr>`;
          })
          .join('');
        return `<section>
          <h2>${sectionNum}. BOX ${boxNum} — ${escapeHtml(slotTitle)} (${active.length} domande)</h2>
          ${renderGeneralMediaSection(`Risorse generali Box ${boxNum}`, commonMedia, missingFiles)}
          ${
            active.length > 0
              ? `<table class="check-table compact">
                  <thead>
                    <tr>
                      <th class="col-check">OK</th>
                      <th class="col-num">#</th>
                      <th class="col-type">Tipo</th>
                      <th class="col-main">Titolo / Soluzione &amp; Media</th>
                      <th class="col-status">Stato</th>
                      <th class="col-note">Note</th>
                    </tr>
                  </thead>
                  <tbody>${rows}</tbody>
                </table>`
              : `<div class="empty-sub">Nessuna domanda configurata in Box ${boxNum}.</div>`
          }
        </section>`;
      }

      if (slot.moduleType === 'classifiche') {
        const keys = Object.keys(slotData.questions || {})
          .map(Number)
          .filter((n) => !Number.isNaN(n) && n >= 1)
          .sort((a, b) => a - b);
        const active = keys.filter((k) => hasG2Content(slotData.questions[k]));
        const rows = active
          .map((k) => {
            const info = checkGioco2Question(slotData.questions[k], missingFiles);
            return `<tr>
              <td class="col-check"><span class="box"></span></td>
              <td class="col-num">${k}</td>
              <td class="col-type">${escapeHtml(info.tipoLabel)}</td>
              <td class="col-main">
                <strong>${escapeHtml(info.title)}</strong>
                <div class="row-sub">${escapeHtml(info.details)}</div>
              </td>
              <td class="col-status">${statusBadge(info.status, info.status === 'empty' ? 'INCOMPLETO' : undefined)}</td>
              <td class="col-note"></td>
            </tr>`;
          })
          .join('');
        return `<section>
          <h2>${sectionNum}. BOX ${boxNum} — ${escapeHtml(slotTitle)} (${active.length} domande)</h2>
          ${renderGeneralMediaSection(`Risorse generali Box ${boxNum}`, commonMedia, missingFiles)}
          ${
            active.length > 0
              ? `<table class="check-table compact">
                  <thead>
                    <tr>
                      <th class="col-check">OK</th>
                      <th class="col-num">#</th>
                      <th class="col-type">Tipo</th>
                      <th class="col-main">Titolo / Soluzione &amp; Media</th>
                      <th class="col-status">Stato</th>
                      <th class="col-note">Note</th>
                    </tr>
                  </thead>
                  <tbody>${rows}</tbody>
                </table>`
              : `<div class="empty-sub">Nessuna domanda configurata in Box ${boxNum}.</div>`
          }
        </section>`;
      }

      if (slot.moduleType === 'password') {
        const activeCount = [1, 2, 3].filter((i) => {
          const q = slotData.questions?.[i];
          return Boolean(
            q &&
              (q.squadra1?.some((w: any) => w.parola?.trim()) ||
                q.squadra2?.some((w: any) => w.parola?.trim()) ||
                q.squadra3?.some((w: any) => w.parola?.trim()) ||
                q.parolaBomba?.trim())
          );
        }).length;
        const rows = [1, 2, 3]
          .map((i) => {
            const q = slotData.questions?.[i];
            if (!q) {
              return `<tr>
                <td class="col-check"><span class="box"></span></td>
                <td class="col-num">M${i}</td>
                <td class="col-main"><em>Manche non configurata</em></td>
                <td class="col-status">${statusBadge('empty', 'VUOTA')}</td>
                <td class="col-note"></td>
              </tr>`;
            }
            const info = checkGioco3Manche(q, missingFiles);
            return `<tr>
              <td class="col-check"><span class="box"></span></td>
              <td class="col-num">M${i}</td>
              <td class="col-main">
                <strong>${escapeHtml(info.wordSummary)}</strong>
                <div class="row-sub">${escapeHtml(info.details)}</div>
              </td>
              <td class="col-status">${statusBadge(info.status, info.status === 'empty' ? 'INCOMPLETA' : undefined)}</td>
              <td class="col-note"></td>
            </tr>`;
          })
          .join('');
        return `<section>
          <h2>${sectionNum}. BOX ${boxNum} — ${escapeHtml(slotTitle)} (${activeCount}/3 manche)</h2>
          ${renderGeneralMediaSection(`Risorse generali Box ${boxNum}`, commonMedia, missingFiles)}
          <table class="check-table compact">
            <thead>
              <tr>
                <th class="col-check">OK</th>
                <th class="col-num">M</th>
                <th class="col-main">Dettaglio Manche &amp; Media</th>
                <th class="col-status">Stato</th>
                <th class="col-note">Note</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </section>`;
      }

      if (slot.moduleType === 'frase_tempo') {
        const frasi = slotData.frasi || [];
        const rows = frasi
          .map((f: any, idx: number) => {
            const item = (typeof f === 'string' ? { testo: f, indizio: '', bonus: '', punti: 1000 } : f) as any;
            const hasText = Boolean(item.testo?.trim());
            const hasIndizio = Boolean(item.indizio?.trim());
            const hasBonus = Boolean(item.bonus?.trim());
            const status: AssetStatus = hasText ? 'ok' : 'empty';
            return `<tr>
              <td class="col-check"><span class="box"></span></td>
              <td class="col-num">${idx + 1}</td>
              <td class="col-main">
                <strong>${escapeHtml(item.testo) || '— (frase vuota)'}</strong>
                <div class="row-sub">Indizio: ${hasIndizio ? 'sì' : 'no'} • Bonus: ${hasBonus ? escapeHtml(item.bonus) : 'no'} • Punti: ${item.punti ?? 1000}</div>
              </td>
              <td class="col-status">${statusBadge(status, hasText ? 'OK' : 'VUOTA')}</td>
              <td class="col-note"></td>
            </tr>`;
          })
          .join('');
        return `<section>
          <h2>${sectionNum}. BOX ${boxNum} — ${escapeHtml(slotTitle)} (${frasi.length} frasi)</h2>
          ${renderGeneralMediaSection(`Risorse generali Box ${boxNum}`, commonMedia, missingFiles)}
          ${
            frasi.length > 0
              ? `<table class="check-table compact">
                  <thead>
                    <tr>
                      <th class="col-check">OK</th>
                      <th class="col-num">#</th>
                      <th class="col-main">Frase &amp; Impostazioni</th>
                      <th class="col-status">Stato</th>
                      <th class="col-note">Note</th>
                    </tr>
                  </thead>
                  <tbody>${rows}</tbody>
                </table>`
              : `<div class="empty-sub">Nessuna frase inserita in Box ${boxNum}.</div>`
          }
        </section>`;
      }

      if (slot.moduleType === 'finale_squadre') {
        const domandeG5 = slotData.domande || [];
        const g5Passato = domandeG5.filter((d: any) => d.tempo === 'passato').length;
        const g5Presente = domandeG5.filter((d: any) => d.tempo === 'presente').length;
        const g5Futuro = domandeG5.filter((d: any) => d.tempo === 'futuro').length;
        const g5Incomplete = domandeG5.filter((d: any) => !d.testo?.trim() || !d.risposta?.trim()).length;
        return `<section>
          <h2>${sectionNum}. BOX ${boxNum} — ${escapeHtml(slotTitle)} (${domandeG5.length} domande)</h2>
          ${renderGeneralMediaSection(
            `Risorse generali Box ${boxNum}`,
            [...commonMedia, { label: 'Audio coppa / vincitrice', value: slotData.audioCoppa }],
            missingFiles
          )}
          <div class="summary-card">
            <div>
              <span class="box" style="margin-right:6px"></span>
              <strong>Domande totali:</strong> ${domandeG5.length}
              &nbsp;•&nbsp; Passato: <strong>${g5Passato}</strong>
              &nbsp;•&nbsp; Presente: <strong>${g5Presente}</strong>
              &nbsp;•&nbsp; Futuro: <strong>${g5Futuro}</strong>
              &nbsp;•&nbsp; Incomplete (senza testo o risposta): <strong>${g5Incomplete}</strong>
            </div>
            <div>${statusBadge(g5Incomplete > 0 || domandeG5.length === 0 ? 'empty' : 'ok', g5Incomplete > 0 ? 'DA COMPLETARE' : domandeG5.length === 0 ? 'VUOTO' : 'OK')}</div>
          </div>
        </section>`;
      }

      if (slot.moduleType === 'cruciverba') {
        const livelli = Array.isArray(slotData.livelli) ? slotData.livelli : [];
        const rows = livelli
          .map((lv: any, idx: number) => {
            const entries: Array<any> = Array.isArray(lv.parole) ? lv.parole : [];
            const words = entries.filter((entry) => (typeof entry === 'string' ? entry : entry?.parola)?.trim());
            const defs = entries.filter((entry) => typeof entry === 'object' && entry?.definizione?.trim());
            const hasMissing = isMissing(lv.sfondo, missingFiles);
            const status: AssetStatus = hasMissing ? 'missing' : words.length >= 2 ? 'ok' : 'empty';
            return `<tr>
              <td class="col-check"><span class="box"></span></td>
              <td class="col-num">L${idx + 1}</td>
              <td class="col-main">
                <strong>${escapeHtml(lv.tema) || `Livello ${idx + 1}`}</strong>
                <div class="row-sub">Parole: ${words.length} • Definizioni: ${defs.length}${lv.sfondo ? ` • Sfondo: ${escapeHtml(fileLabel(lv.sfondo))}` : ''}</div>
              </td>
              <td class="col-status">${statusBadge(status, status === 'empty' ? 'POCHE PAROLE' : undefined)}</td>
              <td class="col-note"></td>
            </tr>`;
          })
          .join('');
        return `<section>
          <h2>${sectionNum}. BOX ${boxNum} — ${escapeHtml(slotTitle)} (${livelli.length} livelli)</h2>
          ${renderGeneralMediaSection(`Risorse generali Box ${boxNum}`, commonMedia, missingFiles)}
          ${
            livelli.length > 0
              ? `<table class="check-table compact">
                  <thead>
                    <tr>
                      <th class="col-check">OK</th>
                      <th class="col-num">L</th>
                      <th class="col-main">Livello Cruciverba &amp; Parole</th>
                      <th class="col-status">Stato</th>
                      <th class="col-note">Note</th>
                    </tr>
                  </thead>
                  <tbody>${rows}</tbody>
                </table>`
              : `<div class="empty-sub">Nessun livello cruciverba configurato in Box ${boxNum}.</div>`
          }
        </section>`;
      }

      if (slot.moduleType === 'battaglia_navale') {
        const manches = Array.isArray(slotData.manches) ? slotData.manches : [];
        const rows = manches
          .map((m: any, idx: number) => {
            const hasMissing = isMissing(m?.sfondo, missingFiles);
            const filledItems = Array.isArray(m?.lista10)
              ? m.lista10.filter((w: string) => Boolean(w?.trim())).length
              : 0;
            const complete = Boolean(m?.domanda?.trim()) && filledItems >= 10;
            const status: AssetStatus = hasMissing ? 'missing' : complete ? 'ok' : 'empty';
            return `<tr>
              <td class="col-check"><span class="box"></span></td>
              <td class="col-num">${idx + 1}</td>
              <td class="col-type">Manche</td>
              <td class="col-main">
                <strong>${escapeHtml(m?.domanda) || '— (domanda vuota)'}</strong>
                <div class="row-sub">Risposte compilate: ${filledItems}/10 • Griglia: 1 sottomarino, ${slotData.islandCount ?? 30} isole, ${slotData.rockCount ?? 20} scogli</div>
              </td>
              <td class="col-status">${statusBadge(status, status === 'empty' ? 'INCOMPLETA' : undefined)}</td>
              <td class="col-note"></td>
            </tr>`;
          })
          .join('');
        return `<section>
          <h2>${sectionNum}. BOX ${boxNum} — ${escapeHtml(slotTitle)} (${manches.length} manche)</h2>
          ${renderGeneralMediaSection(`Risorse generali Box ${boxNum}`, commonMedia, missingFiles)}
          ${
            manches.length > 0
              ? `<table class="check-table compact">
                  <thead>
                    <tr>
                      <th class="col-check">OK</th>
                      <th class="col-num">#</th>
                      <th class="col-type">Tipo</th>
                      <th class="col-main">Domanda Lista</th>
                      <th class="col-status">Stato</th>
                      <th class="col-note">Note</th>
                    </tr>
                  </thead>
                  <tbody>${rows}</tbody>
                </table>`
              : `<div class="empty-sub">Nessuna manche configurata in Box ${boxNum}.</div>`
          }
        </section>`;
      }

      // custom_quiz
      const domande = Array.isArray(slotData.domande) ? slotData.domande : [];
      const rows = domande
        .map((q: any, idx: number) => {
          const isOpen = q.modalita === 'open';
          const hasMissing = isMissing(q.mediaUrl, missingFiles) || isMissing(q.sfondo, missingFiles);
          const hasAnswer = isOpen
            ? Boolean(q.rispostaAperta?.trim())
            : Array.isArray(q.opzioni) && q.opzioni.filter((o: string) => o?.trim()).length >= 2;
          const complete = Boolean(q.domanda?.trim()) && hasAnswer;
          const status: AssetStatus = hasMissing ? 'missing' : complete ? 'ok' : 'empty';
          return `<tr>
            <td class="col-check"><span class="box"></span></td>
            <td class="col-num">${idx + 1}</td>
            <td class="col-type">${isOpen ? 'Aperta' : 'Multipla'}</td>
            <td class="col-main">
              <strong>${escapeHtml(q.domanda) || '— (domanda vuota)'}</strong>
              <div class="row-sub">Punti: ${q.punti ?? slotData.puntiDefault ?? 1000}${q.timerSecondi ? ` • Timer: ${q.timerSecondi}s` : ''}${q.mediaUrl ? ` • Media: ${escapeHtml(fileLabel(q.mediaUrl))}` : ''}</div>
            </td>
            <td class="col-status">${statusBadge(status, status === 'empty' ? 'INCOMPLETA' : undefined)}</td>
            <td class="col-note"></td>
          </tr>`;
        })
        .join('');
      return `<section>
        <h2>${sectionNum}. BOX ${boxNum} — ${escapeHtml(slotTitle)} (${domande.length} domande)</h2>
        ${renderGeneralMediaSection(`Risorse generali Box ${boxNum}`, commonMedia, missingFiles)}
        ${
          domande.length > 0
            ? `<table class="check-table compact">
                <thead>
                  <tr>
                    <th class="col-check">OK</th>
                    <th class="col-num">#</th>
                    <th class="col-type">Tipo</th>
                    <th class="col-main">Domanda &amp; Media</th>
                    <th class="col-status">Stato</th>
                    <th class="col-note">Note</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>`
            : `<div class="empty-sub">Nessuna domanda configurata in Box ${boxNum}.</div>`
        }
      </section>`;
    })
    .join('');

  const nadiaSectionNum = resolvedSlots.length + 2;
  const notesSectionNum = resolvedSlots.length + 3;

  // Sezione Nadia
  const nadiaRows = nadiaDomande
    .map((nd, idx) => {
      const correctLetter = getNadiaCorrectLetter(getNadiaQuestionOrder(nd));
      const complete = Boolean(
        nd.domanda?.trim() &&
          nd.rispostaCorretta?.trim() &&
          nd.risposta2?.trim() &&
          nd.risposta3?.trim()
      );
      return `<tr>
        <td class="col-check"><span class="box"></span></td>
        <td class="col-num">#${idx + 1}</td>
        <td class="col-type">Box ${nd.targetBox} / D${nd.targetQuestion}</td>
        <td class="col-main">
          <strong>${escapeHtml(nd.domanda) || '—'}</strong>
          <div class="row-sub">Risposta esatta: <strong>${escapeHtml(correctLetter)}</strong> — ${escapeHtml(nd.rispostaCorretta) || '—'}</div>
        </td>
        <td class="col-status">${statusBadge(complete ? 'ok' : 'empty', complete ? 'OK' : 'INCOMPLETA')}</td>
        <td class="col-note"></td>
      </tr>`;
    })
    .join('');

  const hasMax = Boolean(state.max?.sfondo?.trim() || state.max?.audio?.trim());
  const maxSectionHtml = hasMax
    ? `<div class="sub-box" style="margin-top:4mm">
        <div class="sub-title">MAX (Slot Box ${state.max?.targetBox ?? 2} / Domanda ${state.max?.targetQuestion ?? 3})</div>
        <table class="check-table compact">
          <thead>
            <tr>
              <th class="col-check">OK</th>
              <th class="col-label">Elemento</th>
              <th class="col-file">File</th>
              <th class="col-status">Stato</th>
              <th class="col-note">Note</th>
            </tr>
          </thead>
          <tbody>
            ${renderMediaRow('Sfondo Max', state.max?.sfondo, missingFiles)}
            ${renderMediaRow('Audio Max (avvio automatico)', state.max?.audio, missingFiles)}
          </tbody>
        </table>
      </div>`
    : '';

  const generatedDate = new Date().toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const technicalChecks = [
    ['PC principale', 'Alimentatore collegato, standby/sospensione e notifiche disattivati'],
    ['Finestre & Proiezione', 'Finestra Relatore, Schermo Pubblico (16:9 fit) e Punteggi aperti e sincronizzati'],
    ['Pulsantiere (1, 2, 3)', `Collegamento USB/Serial testato su: ${squadreNomi.join(' / ')} + reset scatto`],
    ['Audio & Mixer', 'Uscita audio verso impianto OK, volumi bilanciati, test tasto M (play/pausa)'],
    ['Microfoni', 'Microfoni presentatore e sala testati, batterie cariche / ricambi pronti'],
    ['iPad / OBS / Rete', 'Se previsti: connessione locale stabile, OBS/scene e telecomando sincronizzati'],
    ['Materiale Cartaceo', 'Cartoncini Mille e una Nadia, Password e PDF Risposte stampati e ordinati'],
    ['Backup & Reset', 'Impostazioni salvate, backup pronto, prova "Resetta Partita" prima dell\'inizio'],
  ];

  const slotKpiCardsHtml =
    resolvedSlots.length <= 4
      ? resolvedSlots
          .map(
            (s, i) => `<div class="kpi">
              <div class="kpi-val">${countSlotFilledQuestions(s)}</div>
              <div class="kpi-lbl">Box ${i + 1}</div>
            </div>`
          )
          .join('')
      : `<div class="kpi">
          <div class="kpi-val">${resolvedSlots.length}</div>
          <div class="kpi-lbl">Giochi (Box)</div>
        </div>
        <div class="kpi">
          <div class="kpi-val">${totalQuestionsAllSlots}</div>
          <div class="kpi-lbl">Domande / Manche</div>
        </div>`;

  const kpiColumns = resolvedSlots.length <= 4 ? resolvedSlots.length + 2 : 4;

  return `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8"/>
  <title>IMPERIO — Checklist Verifica 26</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 9.5pt; color: #18181b; background: #fff; line-height: 1.35; }
    .header { border-bottom: 3px solid #d24726; padding-bottom: 6mm; margin-bottom: 5mm; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
    .header h1 { font-size: 20pt; font-weight: 900; color: #d24726; letter-spacing: 1.5px; }
    .header .subtitle { font-size: 10pt; font-weight: 700; color: #27272a; margin-top: 2px; }
    .header .meta-right { text-align: right; font-size: 8pt; color: #52525b; }
    .sign-meta { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 4mm; font-size: 8.5pt; color: #3f3f46; }
    .sign-meta div { border: 1px solid #d4d4d8; border-radius: 4px; padding: 5px 8px; background: #fafafa; }
    .kpi-grid { display: grid; grid-template-columns: repeat(${kpiColumns}, 1fr); gap: 6px; margin-bottom: 4mm; }
    .kpi { border: 1px solid #d4d4d8; border-radius: 5px; padding: 6px 4px; text-align: center; background: #f8fafc; }
    .kpi.kpi-danger { border-color: #dc2626; background: #fef2f2; }
    .kpi.kpi-ok { border-color: #16a34a; background: #f0fdf4; }
    .kpi .kpi-val { font-size: 13pt; font-weight: 900; color: #18181b; }
    .kpi.kpi-danger .kpi-val { color: #b91c1c; }
    .kpi.kpi-ok .kpi-val { color: #15803d; }
    .kpi .kpi-lbl { font-size: 7pt; text-transform: uppercase; letter-spacing: 0.4px; color: #52525b; margin-top: 1px; }
    .alert-missing { border: 2px solid #dc2626; background: #fef2f2; color: #7f1d1d; border-radius: 6px; padding: 7px 10px; margin-bottom: 5mm; page-break-inside: avoid; }
    .alert-missing .alert-title { font-weight: 800; font-size: 9.5pt; margin-bottom: 3px; }
    .alert-missing ul { margin-left: 16px; font-size: 8.5pt; }
    .alert-ok { border: 1px solid #86efac; background: #f0fdf4; color: #166534; border-radius: 5px; padding: 5px 10px; margin-bottom: 5mm; font-size: 8.5pt; font-weight: 700; }
    section { margin-bottom: 5.5mm; }
    h2 { font-size: 10pt; font-weight: 800; color: #fff; background: #18181b; padding: 4px 9px; border-radius: 4px; margin-bottom: 2.5mm; border-left: 4px solid #d24726; page-break-after: avoid; break-after: avoid; }
    .sub-box { margin-bottom: 3mm; }
    .sub-title { font-size: 8.2pt; font-weight: 800; color: #52525b; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 1.5mm; }
    .empty-sub { font-size: 8.2pt; color: #71717a; font-style: italic; padding: 3px 0; }
    table.check-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; table-layout: fixed; }
    table.check-table.compact { font-size: 8pt; }
    table.check-table th { background: #f4f4f5; color: #3f3f46; font-size: 7.4pt; text-transform: uppercase; letter-spacing: 0.3px; padding: 4px 5px; border: 1px solid #d4d4d8; text-align: left; }
    table.check-table td { padding: 4px 5px; border: 1px solid #e4e4e7; vertical-align: middle; word-break: break-word; }
    table.check-table tr { page-break-inside: avoid; break-inside: avoid; }
    table.check-table tbody tr:nth-child(even) td { background: #fafafa; }
    .col-check { width: 28px; text-align: center !important; }
    .col-num { width: 34px; text-align: center !important; font-weight: 700; }
    .col-type { width: 82px; font-size: 7.6pt; color: #3f3f46; }
    .col-label { width: 175px; font-weight: 600; }
    .col-file { width: auto; color: #3f3f46; font-size: 7.8pt; }
    .col-main { width: auto; }
    .col-status { width: 74px; text-align: center !important; }
    .col-note { width: 115px; }
    .row-sub { font-size: 7.4pt; color: #52525b; margin-top: 1px; }
    .box { display: inline-block; width: 12px; height: 12px; border: 1.5px solid #27272a; border-radius: 2px; background: #fff; vertical-align: middle; }
    .badge { display: inline-block; padding: 1.5px 5px; border-radius: 999px; font-size: 6.8pt; font-weight: 800; letter-spacing: 0.3px; white-space: nowrap; }
    .badge-ok { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .badge-missing { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
    .badge-empty { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
    .summary-card { border: 1px solid #d4d4d8; border-radius: 5px; padding: 7px 9px; background: #fafafa; font-size: 8.5pt; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .notes-lines { border: 1px solid #d4d4d8; border-radius: 5px; padding: 6px 10px; background: #fff; }
    .note-line { height: 7mm; border-bottom: 1px dashed #d4d4d8; }
    .note-line:last-child { border-bottom: none; }
    .sign-footer { margin-top: 5mm; border: 1.5px solid #27272a; border-radius: 6px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center; font-size: 9pt; page-break-inside: avoid; }
    .sign-footer .opts { display: flex; gap: 16px; font-weight: 700; }
    .sign-footer .opts span { display: inline-flex; align-items: center; gap: 5px; }
    @media print {
      .header, h2, .kpi, .alert-missing, .alert-ok, .badge, table.check-table th {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>IMPERIO — CHECK 26</h1>
      <div class="subtitle">Checklist Tecnica e Verifica Contenuti Pre-Serata</div>
    </div>
    <div class="meta-right">
      <div>Generato il ${escapeHtml(generatedDate)}</div>
      <div>Squadre: <strong>${squadreNomi.map((n) => escapeHtml(n)).join(' · ')}</strong></div>
    </div>
  </div>

  <div class="sign-meta">
    <div><strong>Data prove:</strong> ______ / ______ / 2026</div>
    <div><strong>Operatore:</strong> ________________________</div>
    <div><strong>PC / Sala:</strong> _________________________</div>
  </div>

  <div class="kpi-grid">
    <div class="kpi ${missingList.length > 0 ? 'kpi-danger' : 'kpi-ok'}">
      <div class="kpi-val">${missingList.length}</div>
      <div class="kpi-lbl">File mancanti</div>
    </div>
    ${slotKpiCardsHtml}
    <div class="kpi">
      <div class="kpi-val">${nadiaDomande.length}</div>
      <div class="kpi-lbl">Nadia</div>
    </div>
  </div>

  ${missingAlertHtml}

  <section>
    <h2>0. CHECK TECNICO PRE-SERATA (Hardware, Finestre, Audio, Pulsantiere)</h2>
    <table class="check-table">
      <thead>
        <tr>
          <th class="col-check">OK</th>
          <th class="col-label">Area</th>
          <th class="col-main">Cosa verificare</th>
          <th class="col-note">Note / Problemi</th>
        </tr>
      </thead>
      <tbody>
        ${technicalChecks
          .map(
            ([area, desc]) => `<tr>
              <td class="col-check"><span class="box"></span></td>
              <td class="col-label">${escapeHtml(area)}</td>
              <td class="col-main">${escapeHtml(desc)}</td>
              <td class="col-note"></td>
            </tr>`
          )
          .join('')}
      </tbody>
    </table>
  </section>

  <section>
    <h2>1. BOX 0 — Apertura, Sigle e Introduzione</h2>
    <table class="check-table compact">
      <thead>
        <tr>
          <th class="col-check">OK</th>
          <th class="col-label">Elemento</th>
          <th class="col-file">File</th>
          <th class="col-status">Stato</th>
          <th class="col-note">Note</th>
        </tr>
      </thead>
      <tbody>
        ${box0Rows.map((row) => renderMediaRow(row.label, row.value, missingFiles)).join('')}
      </tbody>
    </table>
  </section>

  ${dynamicGameSectionsHtml}

  <section>
    <h2>${nadiaSectionNum}. MILLE E UNA NADIA (${nadiaDomande.length} domande)${hasMax ? ' &amp; MAX' : ''}</h2>
    ${renderGeneralMediaSection(
      'Media Mille e una Nadia',
      [
        { label: 'Sfondo unico', value: state.nadia?.sfondo },
        { label: 'Musica stacchetto', value: state.nadia?.musicaStacchetto },
        { label: 'Canzone vittoria', value: state.nadia?.canzoneStacchetto },
      ],
      missingFiles
    )}
    ${
      nadiaDomande.length > 0
        ? `<table class="check-table compact">
            <thead>
              <tr>
                <th class="col-check">OK</th>
                <th class="col-num">#</th>
                <th class="col-type">Posizione</th>
                <th class="col-main">Domanda &amp; Lettera esatta</th>
                <th class="col-status">Stato</th>
                <th class="col-note">Note</th>
              </tr>
            </thead>
            <tbody>${nadiaRows}</tbody>
          </table>`
        : `<div class="empty-sub">Nessuna domanda Nadia configurata.</div>`
    }
    ${maxSectionHtml}
  </section>

  <section>
    <h2>${notesSectionNum}. NOTE FINALI PROVE DEL 26 &amp; ESITO</h2>
    <div class="notes-lines">
      <div class="note-line"></div>
      <div class="note-line"></div>
      <div class="note-line"></div>
      <div class="note-line"></div>
      <div class="note-line"></div>
    </div>
    <div class="sign-footer">
      <div class="opts">
        <span><span class="box"></span> TUTTO PRONTO PER IL 26</span>
        <span><span class="box"></span> INTERVENTI NECESSARI</span>
      </div>
      <div><strong>Firma:</strong> ___________________________</div>
    </div>
  </section>
</body>
</html>`;
}

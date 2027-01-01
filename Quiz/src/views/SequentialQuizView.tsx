import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import SlideCanvas from '../components/SlideCanvas';
import ClassificaGenerale_Board from '../ClassificaGenerale_Board';
import PresenterPreviewPanel from '../components/PresenterPreviewPanel';
import DjLaunchpadPanel from '../components/DjLaunchpadPanel';
import ObsBroadcastModal from '../components/ObsBroadcastModal';
import { INITIAL_OBS_STATE, formatObsDuration, type ObsState } from '../lib/obsTypes';
import QRCode from 'qrcode';
import { ScoreProvider, useScores } from '../context/ScoreContext';
import type { Slide } from '../App';
import { normalizeFraseTempoItem } from '../lib/fraseTempoUtils';
import { getNadiaQuestionOrder } from '../lib/nadiaUtils';
import {
  getDefaultSetupState,
  createDefaultGioco1Question,
  createDefaultGioco2Question,
  createDefaultMaxSetup,
  createDefaultTitoliDiCodaSetup,
} from './QuizSetupView';
import type { QuizSetupState } from './QuizSetupView';
import { loadSetupStateDb } from '../lib/quizDb';
import { useSyncedState } from '../hooks/useSyncedState';
import { cloneDefaultData } from '../lib/defaultGameData';
import { triggerFadeOutBroadcast } from '../lib/audioTracker';
import WebSerialManager from '../components/WebSerialManager';
import { sendSerialReset } from '../lib/webSerial';
import { sanitizeSetupStateWithKnownAssets, assetUrl } from '../lib/assetUrl';
import { playTeamBookingSound } from '../lib/teamBookingSound';
import { box2SuspenseSoundFX } from '../lib/box2SuspenseSoundFX';
import {
  PASSWORD_STARTER_IDX_KEY,
  PASSWORD_STARTER_LOCKED_KEY,
  getPasswordBox3StarterIdx,
  getPasswordTurnSequence,
} from '../lib/passwordUtils';
import {
  buildScalettaFromSetupState,
  resolveCurrentScalettaItemId,
} from '../lib/scalettaUtils';
import {
  getModuleMeta,
  getSlotQuestionCount,
  resolveGameSlots,
  type CruciverbaSlotSetup,
  type CustomQuizSlotSetup,
  type BattagliaNavaleSlotSetup,
} from '../lib/gameRegistry';

function syncLocalStorageKeyNow(key: string, value: unknown) {
  const stringified = JSON.stringify(value);
  localStorage.setItem(key, stringified);
  window.dispatchEvent(new CustomEvent('local-storage-update', {
    detail: { key, value: stringified }
  }));
}

function clearNadiaStorageNow() {
  syncLocalStorageKeyNow('playstate_nadia_active', false);
  syncLocalStorageKeyNow('playstate_nadia_question_id', '');
  syncLocalStorageKeyNow('playstate_nadia_step', 0);
  syncLocalStorageKeyNow('playstate_nadia_solution_shown', false);
  syncLocalStorageKeyNow('playstate_nadia_booked_team', null);
  syncLocalStorageKeyNow('playstate_nadia_assigned_team', null);
  syncLocalStorageKeyNow('playstate_nadia_excluded_teams', []);
  syncLocalStorageKeyNow('playstate_nadia_eliminated_options', []);
}

function clearMaxStorageNow() {
  syncLocalStorageKeyNow('playstate_max_active', false);
}

function blurFocusedButton() {
  const el = document.activeElement as HTMLElement | null;
  if (el && el.tagName === 'BUTTON') {
    el.blur();
  }
}

export function getSlideForBoxQuestion(
  setupState: QuizSetupState,
  boxNum: number,
  questionNum: number
): Slide {
  if (boxNum === 0) {
    if (questionNum === 1) {
      return {
        id: 'box0_scenetta',
        type: 'scenetta',
        data: {
          sfondo: setupState.box0?.scenetta?.sfondo || '',
          titolo: setupState.box0?.scenetta?.titolo || 'IMPERIO VIII',
          sottotitolo: setupState.box0?.scenetta?.sottotitolo || 'I Prodromi dello Scontro',
          testo: setupState.box0?.scenetta?.testo || '',
          notePresentatore: setupState.box0?.scenetta?.notePresentatore || '',
        },
      };
    }
    if (questionNum === 2) {
      return {
        id: 'box0_presigla',
        type: 'video',
        data: {
          src: setupState.box0?.videoPreSigla || '',
          videoUrl: setupState.box0?.videoPreSigla || '',
          titolo: 'VIDEO PRE-SIGLA',
          sottotitolo: 'Imperio VIII — Pre-Sigla',
          slideId: 'box0_presigla',
          notePresentatore: setupState.box0?.videoPreSiglaNote ?? 'Video Pre-Sigla prima dell’apertura ufficiale',
        },
      };
    }
    if (questionNum === 3) {
      return {
        id: 'box0_sigla',
        type: 'video',
        data: {
          src: setupState.box0?.videoSigla || '',
          videoUrl: setupState.box0?.videoSigla || '',
          titolo: 'SIGLA UFFICIALE',
          sottotitolo: 'Imperio VIII — Sigla di Apertura',
          slideId: 'box0_sigla',
          notePresentatore: setupState.box0?.videoSiglaNote ?? 'Sigla ufficiale di inizio torneo',
        },
      };
    }
    if (questionNum === 4) {
      return {
        id: 'box0_squadre',
        type: 'presentazione_squadre',
        data: {
          titolo: setupState.box0?.presentazioneSquadre?.titolo || 'PRESENTAZIONE SQUADRE',
          sottotitolo: setupState.box0?.presentazioneSquadre?.sottotitolo || 'I contendenti di IMPERIO',
          sfondo: setupState.box0?.presentazioneSquadre?.sfondo || '',
          musicaIngresso: setupState.box0?.presentazioneSquadre?.musicaIngresso || '/Audio/strumenti/0_4_ALL I WANT FOR CHRISTMAS (COPPA).mp3',
          slideId: 'box0_squadre',
          notePresentatore: setupState.box0?.presentazioneSquadre?.notePresentatore || 'Presentazione ufficiale delle tre squadre e ingresso solenne della Coppa.',
        },
      };
    }
    if (questionNum === 5) {
      return {
        id: 'box0_pulsantiera',
        type: 'prova_pulsantiera',
        data: {
          titolo: setupState.box0?.provaPulsantiera?.titolo || 'PROVA PULSANTIERA',
          sottotitolo: setupState.box0?.provaPulsantiera?.sottotitolo || 'Test di reattività e prenotazione',
          sfondo: setupState.box0?.provaPulsantiera?.sfondo || '',
          slideId: 'box0_pulsantiera',
          notePresentatore: setupState.box0?.provaPulsantiera?.notePresentatore || 'Test dei 3 pulsanti digitali / fisici prima di iniziare le sfide.',
        },
      };
    }
    if (questionNum === 6) {
      const customSfondo = setupState.box0?.sfondoSpiegazione || setupState.box0?.videoSpiegazione || '';
      return {
        id: 'box0_spiegazione',
        type: 'spiegazione_fasi' as any,
        data: {
          sfondo: customSfondo,
          sfondoSpiegazione: customSfondo,
          src: customSfondo,
          audioUrl: setupState.box0?.audioSpiegazione || '/Audio/spiegazione_fasi_audio.mp3',
          titolo: 'SPIEGAZIONE FASI DEL QUIZ',
          sottotitolo: 'Regolamento Generale del Torneo',
          fase1Titolo: setupState.box0?.fase1Titolo,
          fase2Titolo: setupState.box0?.fase2Titolo,
          fase3Titolo: setupState.box0?.fase3Titolo,
          gioco1Titolo: setupState.box0?.gioco1Titolo || setupState.gioco1?.titolo,
          gioco2Titolo: setupState.box0?.gioco2Titolo || setupState.gioco2?.titolo,
          gioco3Titolo: setupState.box0?.gioco3Titolo || setupState.gioco3?.titolo,
          gioco4Titolo: setupState.box0?.gioco4Titolo || setupState.gioco4?.titolo,
          gioco5Titolo: setupState.box0?.gioco5Titolo || setupState.gioco5?.titolo,
          slideId: 'box0_spiegazione',
          notePresentatore: 'Animazione esplicativa del regolamento globale e delle 3 fasi',
        },
      };
    }
    return {
      id: 'box0_nadia',
      type: 'introduzione_nadia',
      data: {
        titolo: setupState.box0?.introduzioneNadia?.titolo || 'MILLE E UNA NADIA',
        sottotitolo: setupState.box0?.introduzioneNadia?.sottotitolo || 'Il Jolly del Sultano — Regole e Meccanica',
        video: setupState.box0?.introduzioneNadia?.video || '',
        videoUrl: setupState.box0?.introduzioneNadia?.video || '',
        sfondo: setupState.box0?.introduzioneNadia?.sfondo || '',
        audioStacchetto: setupState.box0?.introduzioneNadia?.audioStacchetto || '/Audio/strumenti/0_MilleeunaNadia_versionelunga.mp3',
        audioSpiegazione: setupState.box0?.introduzioneNadia?.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_nadia.mp3',
        slideId: 'box0_nadia',
        notePresentatore: setupState.box0?.introduzioneNadia?.notePresentatore || 'Introduzione di Nadia, spiegazione del gettone e delle modalità di invocazione.',
      },
    };
  }

  const gameSlots = resolveGameSlots(setupState);
  const slot = boxNum >= 1 ? gameSlots[boxNum - 1] : undefined;
  if (!slot) {
    return { id: `box${boxNum}_q${questionNum}`, type: 'empty' };
  }
  const slotMeta = getModuleMeta(slot.moduleType);
  const slotData = slot.data || {};
  const slotTitle = slot.titolo || slotData.titolo || slotMeta.name;

  // Mappa dell'Isola e Video Spiegazione specifico per ciascun gioco (prima della domanda 1)
  if (questionNum === 0) {
    const defaultSfondiByModule: Record<string, string> = {
      nessuno: '/Mappa/spiegazione_box1_ambientazione.jpg',
      classifiche: '/Icone/sfondi/sfondo_box2_cristalli.jpg',
      password: '/Icone/sfondi/sfondo_box3_forzieri.jpg',
      frase_tempo: '/Icone/sfondi/sfondo_box4_orologi_tempo.jpg',
      finale_squadre: '/Icone/sfondi/sfondo_box5_arena_acqua.jpg',
      cruciverba: '',
      custom_quiz: '',
      battaglia_navale: '',
    };
    const defaultAudiosByModule: Record<string, string> = {
      nessuno: '/Audio/Spiegazioni/Spiegazione_box1.mp3',
      classifiche: '/Audio/Spiegazioni/Spiegazione_box2.mp3',
      password: '/Audio/Spiegazioni/Spiegazione_box3.mp3',
      frase_tempo: '/Audio/Spiegazioni/Spiegazione_box4.mp3',
      finale_squadre: '/Audio/Spiegazioni/Spiegazione_box5.mp3',
      cruciverba: '',
      custom_quiz: '',
      battaglia_navale: '',
    };
    const rawSf = slotData.sfondoSpiegazione;
    const currentSfondo =
      rawSf === ''
        ? ''
        : rawSf && !/\.(m4a|mp3|wav|ogg|aac)($|\?)/i.test(rawSf)
          ? rawSf
          : defaultSfondiByModule[slot.moduleType] || '';
    const currentVideo = slotData.videoSpiegazione || '';
    const currentAudio =
      slotData.audioSpiegazione !== undefined
        ? slotData.audioSpiegazione
        : defaultAudiosByModule[slot.moduleType] || '';
    const currentTransitionAudio =
      slotData.audioTransizione !== undefined
        ? slotData.audioTransizione
        : '/Audio/strumenti/0_1_2_3_4_5YO CONTIGO TU CONMIGO BREVE.mp3';

    return {
      id: `box${boxNum}_mappa_spiegazione`,
      type: 'mappa_torneo',
      data: {
        boxNum,
        moduleType: slot.moduleType,
        phase: slot.phase,
        regoleDescrizione: slotData.regoleDescrizione || slotMeta.description,
        src: currentVideo,
        videoUrl: currentVideo,
        sfondoSpiegazione: currentSfondo,
        audioSpiegazione: currentAudio,
        audioTransizione: currentTransitionAudio,
        titolo: `BOX ${boxNum} — ${slotTitle}`,
        titoloGioco: slotTitle,
        sottotitolo: slot.sottotitolo || slotData.sottotitolo || `Mappa dell'Isola e Spiegazione Regole`,
        slideId: `box${boxNum}_mappa_spiegazione`,
        notePresentatore: `Mappa dell'Isola e Spiegazione per BOX ${boxNum} — ${slotTitle}`,
      },
    };
  }

  if (slot.moduleType === 'nessuno') {
    const q1 = slotData.questions?.[questionNum] || createDefaultGioco1Question();
    const sf = q1.sfondo || slotData.sfondoGenerale || '/Icone/sfondi/sfondo_box1_foresta_musicale.jpg';
    if (q1.tipo === 'canzone') {
      const data = {
        titoloGioco: slotTitle,
        indizi: [
          { id: 1, color: '#009200', text: q1.canzone.indizi[0] || '' },
          { id: 2, color: '#FF0000', text: q1.canzone.indizi[1] || '' },
          { id: 3, color: '#0000FF', text: q1.canzone.indizi[2] || '' },
          { id: 4, color: '#FE7507', text: q1.canzone.indizi[3] || '' },
        ],
        strumenti: [
          { step: 1, nome: 'Strumento 1', icona: 'nessuno_musicale/Icona di base.svg', audio: q1.canzone.audioFiles[0] || '', posizione: 'top-[33.98%] left-[1.87%]' },
          { step: 3, nome: 'Strumento 2', icona: 'nessuno_musicale/Icona di base.svg', audio: q1.canzone.audioFiles[1] || '', posizione: 'top-[49.25%] left-[21.09%]' },
          { step: 5, nome: 'Strumento 3', icona: 'nessuno_musicale/Icona di base.svg', audio: q1.canzone.audioFiles[2] || '', posizione: 'top-[18.56%] left-[48.12%]' },
          { step: 7, nome: 'Strumento 4', icona: 'nessuno_musicale/Icona di base.svg', audio: q1.canzone.audioFiles[3] || '', posizione: 'top-[49.25%] left-[71.87%]' },
          { step: 9, nome: 'Strumento 5', icona: 'nessuno_musicale/Icona di base.svg', audio: q1.canzone.audioFiles[4] || '', posizione: 'top-[79.94%] left-[91.51%]' },
        ],
        soluzione: {
          titolo: q1.canzone.titolo || 'Titolo',
          artista: (q1.canzone as any).artista || '',
          anno: q1.canzone.anno || '',
          audio: q1.canzone.soluzioneAudio || '',
        },
        sfondo: sf,
        notePresentatore: q1.notePresentatore || '',
      };
      return { id: `box${boxNum}_q${questionNum}`, type: 'music', data };
    } else {
      const data = {
        titoloGioco: slotTitle,
        sfondo: sf,
        immagineSegreta: q1.immagine.immagineJpg || '',
        audio: q1.immagine.confermaAudio || '',
        indizi: [
          { step: 1, testo: q1.immagine.indizi[0] || '', colore: '#fe7507', icona: '' },
          { step: 2, testo: q1.immagine.indizi[1] || '', colore: '#fe7507', icona: '' },
          { step: 3, testo: q1.immagine.indizi[2] || '', colore: '#fe7507', icona: '' },
          { step: 4, testo: q1.immagine.indizi[3] || '', colore: '#fe7507', icona: '' },
        ],
        soluzione: {
          titolo: q1.immagine.soluzione || 'Soluzione Immagine',
          categoria: q1.immagine.categoria || '',
          anno: '',
        },
        griglia: { colonne: 10, righe: 10, puntoFocale: { colonna: 5, riga: 5 }, seme: q1.immagine.grigliaSeme ?? 1 },
        notePresentatore: q1.notePresentatore || '',
      };
      return { id: `box${boxNum}_q${questionNum}`, type: 'img', data };
    }
  }

  if (slot.moduleType === 'classifiche') {
    const q2 = slotData.questions?.[questionNum] || createDefaultGioco2Question();
    const sf = q2.sfondo || slotData.sfondoGenerale || '/Icone/sfondi/sfondo_box2_cristalli.jpg';
    if (q2.tipo === 'canzone') {
      const data = {
        titolo: q2.canzone.domanda || q2.canzone.titolo || 'Classifica Musicale',
        sfondo: sf,
        immagineSegreta: '',
        soluzioneTesto: q2.canzone.titolo || 'Soluzione',
        soluzione: {
          titolo: q2.canzone.titolo || 'Soluzione',
          artista: q2.canzone.artista || '',
          anno: q2.canzone.info || '',
        },
        canzoneFinale: q2.canzone.soluzioneAudio || '',
        elementi: [0, 1, 2, 3, 4, 5, 6].map((i) => ({
          posizione: i + 1,
          testo: q2.canzone.risposte[i] || `Strumento ${i + 1}`,
          audio: q2.canzone.audioFiles[i] || '',
          frase: q2.canzone.indizi[i] || '',
        })),
        notePresentatore: q2.notePresentatore || '',
      };
      return { id: `box${boxNum}_q${questionNum}`, type: 'classifica_musicale', data };
    } else {
      const data = {
        titolo: q2.immagine.domanda || q2.immagine.soluzioneTesto || 'Classifica Immagine',
        categoria: q2.immagine.categoria || '',
        soluzioneTesto: q2.immagine.soluzioneTesto || '',
        soluzione: {
          titolo: q2.immagine.soluzioneTesto || 'Soluzione',
          categoria: q2.immagine.categoria || '',
        },
        sfondo: sf,
        immagineSegreta: q2.immagine.immagineJpg || '',
        audio: q2.immagine.soluzioneAudio || '',
        elementi: (q2.immagine.lista10 || []).map((txt: string, i: number) => ({
          posizione: i + 1,
          testo: txt || `Voce ${i + 1}`,
        })),
        notePresentatore: q2.notePresentatore || '',
      };
      return { id: `box${boxNum}_q${questionNum}`, type: 'classifica', data };
    }
  }

  if (slot.moduleType === 'password') {
    const defaultData = cloneDefaultData('password_squadre') as any;
    const setupManches = [1, 2, 3].map((num) => {
      const q = slotData.questions?.[num];
      if (!q) return null;
      const defManche = defaultData.manches?.[num - 1] || {};
      const rawSuggerimenti = (q.suggerimenti && Array.isArray(q.suggerimenti)) ? q.suggerimenti : [];
      const legacySuggerimenti = [
        ...(q.squadra1?.[0]?.indizi || []),
        ...(q.squadra2?.[0]?.indizi || []),
        ...(q.squadra3?.[0]?.indizi || []),
        ...(q.squadra1?.[1]?.indizi || []),
        ...(q.squadra2?.[1]?.indizi || []),
        ...(q.squadra3?.[1]?.indizi || []),
        ...(q.squadra1?.[2]?.indizi || []),
        ...(q.squadra2?.[2]?.indizi || []),
        ...(q.squadra3?.[2]?.indizi || []),
      ].filter(Boolean);
      const chosenList = rawSuggerimenti.some(Boolean)
        ? rawSuggerimenti
        : (legacySuggerimenti.length > 0 ? legacySuggerimenti : (defManche.suggerimenti || []));
      const suggerimenti = chosenList.map((s: string) => (s || '').toUpperCase().trim()).filter(Boolean);

      const defaultSfondi = [
        '/Icone/sfondi/3_1_superereoi.png',
        '/Icone/sfondi/3_2_dolci.jpg',
        '/Icone/sfondi/3_3_programmiTV.jpg',
      ];
      const defaultMusica = [
        '/Audio/strumenti/3_1_supereroi.mp3',
        '/Audio/strumenti/3_2_intro_FRAGOLE PANNA CHAMPAGNE (SONG DOLCI).mp3',
        '/Audio/strumenti/3_3MEDLEY PROGRAMMI TELEVISIVI.mp3',
      ];
      const defaultSfondo = defaultSfondi[num - 1] || '/Icone/sfondi/3_1_superereoi.png';
      const defaultMusicaIntro = defaultMusica[num - 1] || '';

      const effectiveSfondo =
        q.sfondo === undefined
          ? (slotData.sfondoGenerale || defaultSfondo)
          : q.sfondo.toLowerCase().includes('password')
            ? (slotData.sfondoGenerale || defaultSfondo)
            : (q.sfondo || slotData.sfondoGenerale || '');
      const effectiveMusicaIntro =
        q.musicaIntro !== undefined && q.musicaIntro !== null
          ? q.musicaIntro
          : defaultMusicaIntro;

      return {
        sfondo: effectiveSfondo,
        musicaIntro: effectiveMusicaIntro,
        squadra1: [q.squadra1[0].parola, q.squadra1[1].parola, q.squadra1[2].parola].map((w: string) => w.toUpperCase()),
        squadra2: [q.squadra2[0].parola, q.squadra2[1].parola, q.squadra2[2].parola].map((w: string) => w.toUpperCase()),
        squadra3: [q.squadra3[0].parola, q.squadra3[1].parola, q.squadra3[2].parola].map((w: string) => w.toUpperCase()),
        altre: [q.parolaBomba, q.paroleNulle[0], q.paroleNulle[1]].map((w: string) => w.toUpperCase()),
        suggerimenti,
        bussolotti: (() => {
          const oldB = defaultData.manches[num - 1]?.bussolotti || {
            immagine_premio: "/Icone/premio_bonus.png",
            posizione_premio_2_posto: 0,
            posizione_premio_3_posto: 4
          };

          const immagine_premio = q.bussolotti?.immagine_premio || oldB.immagine_premio || "/Icone/premio_bonus.png";
          let schede_2_posto = q.bussolotti?.schede_2_posto;
          if (!schede_2_posto) {
            schede_2_posto = ['vuoto', 'vuoto', 'vuoto'];
            const pos2 = oldB.posizione_premio_2_posto ?? 0;
            schede_2_posto[pos2] = 'bonus';
          }
          let schede_3_posto = q.bussolotti?.schede_3_posto;
          if (!schede_3_posto) {
            schede_3_posto = ['vuoto', 'vuoto', 'vuoto', 'vuoto', 'bonus'];
            const pos3 = oldB.posizione_premio_3_posto ?? 4;
            schede_3_posto[pos3] = 'bonus';
          }
          const immagine_premio_squadra1 = q.bussolotti?.immagine_premio_squadra1 || oldB.immagine_premio_squadra1 || '';
          const immagine_premio_squadra2 = q.bussolotti?.immagine_premio_squadra2 || oldB.immagine_premio_squadra2 || '';
          const immagine_premio_squadra3 = q.bussolotti?.immagine_premio_squadra3 || oldB.immagine_premio_squadra3 || '';
          return {
            immagine_premio,
            immagine_premio_squadra1,
            immagine_premio_squadra2,
            immagine_premio_squadra3,
            schede_2_posto,
            schede_3_posto
          };
        })(),
        notePresentatore: q.notePresentatore || '',
      };
    }).filter(Boolean);

    const data = {
      manches: setupManches.length > 0 ? setupManches : defaultData.manches,
      notePresentatore: slotData.questions?.[questionNum]?.notePresentatore || '',
      sfondoSpiegazione: slotData.sfondoSpiegazione || '/Icone/sfondi/sfondo_box3_forzieri.jpg',
    };
    return { id: 'password_squadre', type: 'password_squadre', data };
  }

  if (slot.moduleType === 'frase_tempo') {
    const defaultData = cloneDefaultData('gioco_frase_tempo') as any;
    const frasi = (slotData.frasi && slotData.frasi.length > 0)
      ? slotData.frasi.map((frase: any) => {
          const item = normalizeFraseTempoItem(frase);
          return {
            ...item,
            sfondo: item.sfondo || slotData.sfondoGenerale || ''
          };
        })
      : defaultData.frasi.map((frase: any) => {
          const item = normalizeFraseTempoItem(frase);
          return {
            ...item,
            sfondo: item.sfondo || slotData.sfondoGenerale || ''
          };
        });
    return {
      id: `box${boxNum}_q${questionNum}`,
      type: 'gioco_frase_tempo',
      data: { ...defaultData, frasi, currentPhraseIndex: questionNum - 1 }
    };
  }

  if (slot.moduleType === 'finale_squadre') {
    if (questionNum === 2) {
      const tc = slotData.titoliDiCoda || createDefaultTitoliDiCodaSetup();
      if (tc.modalita === 'video') {
        return {
          id: `box${boxNum}_titoli_coda`,
          type: 'video',
          data: {
            src: tc.videoUrl || '',
            videoUrl: tc.videoUrl || '',
            titolo: tc.titolo || 'TITOLI DI CODA',
            sottotitolo: tc.sottotitolo || 'Ringraziamenti & Collaboratori',
            slideId: `box${boxNum}_titoli_coda`,
            notePresentatore: 'Video Titoli di Coda di fine serata',
          },
        };
      }
      return {
        id: `box${boxNum}_titoli_coda`,
        type: 'titoli_coda',
        data: {
          ...tc,
          slideId: `box${boxNum}_titoli_coda`,
          notePresentatore: 'Titoli di Coda automatici generati dal Setup',
        },
      };
    }

    return {
      id: 'finale_squadre',
      type: 'finale_squadre',
      data: {
        title: slotTitle,
        subtitle: slot.sottotitolo || slotData.sottotitolo || `Box ${boxNum}`,
        sfondo: slotData.sfondoGenerale !== undefined ? slotData.sfondoGenerale : '/sfondo_finale_acqua.jpg',
        numeroDomande: slotData.numeroDomande ?? (slotData.domande?.length || 15),
        domande: slotData.domande || [],
        audioCoppa: slotData.audioCoppa || ''
      }
    };
  }

  if (slot.moduleType === 'cruciverba') {
    const crucData = slotData as CruciverbaSlotSetup;
    const rawLevels = Array.isArray(crucData?.livelli) ? crucData.livelli : [];
    const mappedLevels = rawLevels.map((lv) => {
      const entries = Array.isArray(lv.parole) ? lv.parole : [];
      return {
        tema: lv.tema || slotTitle,
        sfondo: lv.sfondo || crucData.sfondoGenerale || '',
        parole: entries.map((e: any) => (typeof e === 'string' ? e : e?.parola || '')).filter((w: string) => w.trim().length > 0),
        definizioni: entries
          .filter((e: any) => (typeof e === 'string' ? e : e?.parola || '').trim().length > 0)
          .map((e: any) => (typeof e === 'string' ? '' : e?.definizione || '')),
      };
    });
    const levelIdx = Math.max(0, Math.min(questionNum - 1, Math.max(0, mappedLevels.length - 1)));
    const notePresentatore = rawLevels[levelIdx]?.notePresentatore || '';
    return {
      id: `box${boxNum}_q${questionNum}`,
      type: 'cruciverba',
      data: {
        slideId: `box${boxNum}_q${questionNum}`,
        startLevelIndex: levelIdx,
        livelli: mappedLevels,
        notePresentatore,
      },
    };
  }

  if (slot.moduleType === 'custom_quiz') {
    const cqData = slotData as CustomQuizSlotSetup;
    const domande = Array.isArray(cqData?.domande) ? cqData.domande : [];
    const qItem = domande[Math.max(0, Math.min(questionNum - 1, Math.max(0, domande.length - 1)))];
    return {
      id: `box${boxNum}_q${questionNum}`,
      type: 'custom_quiz',
      data: {
        slideId: `box${boxNum}_q${questionNum}`,
        titoloGioco: slotTitle,
        sottotitoloGioco: slot.sottotitolo || cqData.sottotitolo || '',
        modalita: qItem?.modalita || 'multiple_choice',
        domanda: qItem?.domanda || '',
        categoria: qItem?.categoria || '',
        opzioni: qItem?.opzioni || ['', '', '', ''],
        rispostaCorrettaIdx: qItem?.rispostaCorrettaIdx ?? 0,
        rispostaAperta: qItem?.rispostaAperta || '',
        indizi: qItem?.indizi || [],
        mediaUrl: qItem?.mediaUrl || '',
        sfondo: qItem?.sfondo || cqData.sfondoGenerale || '',
        punti: qItem?.punti ?? cqData.puntiDefault ?? 1000,
        timerSecondi: qItem?.timerSecondi ?? cqData.timerDefault ?? 0,
        notePresentatore: qItem?.notePresentatore || '',
        questionNumber: questionNum,
        totalQuestions: Math.max(1, domande.length),
      },
    };
  }

  if (slot.moduleType === 'battaglia_navale') {
    const bnData = slotData as BattagliaNavaleSlotSetup;
    const manches = Array.isArray(bnData?.manches) ? bnData.manches : [];
    const mItem = manches[Math.max(0, Math.min(questionNum - 1, Math.max(0, manches.length - 1)))];
    return {
      id: `box${boxNum}_q${questionNum}`,
      type: 'battaglia_navale',
      data: {
        slideId: `box${boxNum}_q${questionNum}`,
        titoloGioco: slotTitle,
        sottotitoloGioco: slot.sottotitolo || bnData.sottotitolo || '',
        domanda: mItem?.domanda || '',
        categoria: mItem?.categoria || '',
        lista10: Array.isArray(mItem?.lista10) ? mItem.lista10 : ['', '', '', '', '', '', '', '', '', ''],
        sfondo: mItem?.sfondo || bnData.sfondoGenerale || '',
        notePresentatore: mItem?.notePresentatore || '',
        rules: {
          submarinePoints: bnData?.submarinePoints ?? 7000,
          islandMinPoints: bnData?.islandMinPoints ?? 1000,
          islandMaxPoints: bnData?.islandMaxPoints ?? 3000,
          islandCount: bnData?.islandCount ?? 30,
          rockPenalty: bnData?.rockPenalty ?? 1000,
          rockCount: bnData?.rockCount ?? 20,
        },
        questionNumber: questionNum,
        totalQuestions: Math.max(1, manches.length),
      },
    };
  }

  return { id: `box${boxNum}_q${questionNum}`, type: 'empty' };
}

interface SequentialQuizViewProps {
  onGoToSetup: () => void;
}

export default function SequentialQuizView({ onGoToSetup }: SequentialQuizViewProps) {
  return (
    <ScoreProvider>
      <SequentialQuizContent onGoToSetup={onGoToSetup} />
    </ScoreProvider>
  );
}

function SequentialQuizContent({ onGoToSetup }: SequentialQuizViewProps) {
  const { scores, addScore } = useScores();
  const [setupState, setSetupState] = useState<QuizSetupState>(getDefaultSetupState());
  const [activeBox, setActiveBox] = useState<number>(() => {
    const saved = localStorage.getItem('playstate_active_box');
    return saved !== null ? parseInt(saved, 10) : 0;
  });
  const [activeQuestion, setActiveQuestion] = useState<number>(() => {
    const saved = localStorage.getItem('playstate_active_question');
    return saved !== null ? parseInt(saved, 10) : 1;
  });
  const [showLegend, setShowLegend] = useState(false);
  const [showIpadModal, setShowIpadModal] = useState(false);
  const [showObsModal, setShowObsModal] = useState(false);
  const [scoresPanelTab, setScoresPanelTab] = useState<'scores' | 'launchpad'>('scores');
  const [serverUrl, setServerUrl] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [ipadStatus, setIpadStatus] = useState({
    ipadConnected: false,
    ipadCount: 0,
    broadcastConnected: false,
    broadcastCount: 0,
  });
  const [obsState, setObsState] = useState<ObsState>(INITIAL_OBS_STATE);
  const [obsHeaderDurationMs, setObsHeaderDurationMs] = useState(0);
  const obsDurationAnchorRef = useRef<{ baseMs: number; at: number }>({ baseMs: 0, at: Date.now() });

  // Get server URL and listen to iPad / OBS connection status from main process
  useEffect(() => {
    const isElectron = (window as any).electron !== undefined;
    if (isElectron) {
      const electron = (window as any).electron;
      electron.getServerUrl().then((url: string) => {
        setServerUrl(url);
      });
      if (electron.getBroadcastInfo) {
        electron.getBroadcastInfo().then((info: any) => {
          if (info) {
            setIpadStatus((prev) => ({
              ...prev,
              broadcastConnected: Boolean(info.broadcastConnected),
              broadcastCount: Number(info.broadcastCount) || 0,
            }));
          }
        }).catch(() => {});
      }
      if (electron.getObsState) {
        electron.getObsState().then((st: ObsState) => {
          if (st) setObsState(st);
        }).catch(() => {});
      }

      const unsubscribeIpad = electron.onIpadConnectionStatus(
        (status: {
          ipadConnected: boolean;
          ipadCount: number;
          broadcastConnected?: boolean;
          broadcastCount?: number;
        }) => {
          setIpadStatus({
            ipadConnected: Boolean(status.ipadConnected),
            ipadCount: Number(status.ipadCount) || 0,
            broadcastConnected: Boolean(status.broadcastConnected),
            broadcastCount: Number(status.broadcastCount) || 0,
          });
        }
      );
      const unsubscribeObs = electron.onObsStateUpdate?.((st: ObsState) => {
        if (st) setObsState(st);
      });

      return () => {
        unsubscribeIpad();
        if (unsubscribeObs) unsubscribeObs();
      };
    }
  }, []);

  useEffect(() => {
    obsDurationAnchorRef.current = {
      baseMs: obsState.recordingDurationMs || 0,
      at: Date.now(),
    };
    setObsHeaderDurationMs(obsState.recordingDurationMs || 0);
  }, [obsState.recordingDurationMs, obsState.recording, obsState.recordingPaused]);

  useEffect(() => {
    if (!obsState.connected || !obsState.recording || obsState.recordingPaused) return;
    const id = setInterval(() => {
      const { baseMs, at } = obsDurationAnchorRef.current;
      setObsHeaderDurationMs(baseMs + (Date.now() - at));
    }, 1000);
    return () => clearInterval(id);
  }, [obsState.connected, obsState.recording, obsState.recordingPaused]);

  const handleQuickObsScene = useCallback((sceneName: string) => {
    const electron = (window as any).electron;
    if (!electron?.setObsScene) return;
    electron.setObsScene(sceneName).then((res: any) => {
      if (res?.state) setObsState(res.state);
    }).catch(() => {});
  }, []);

  // Generate QR Code when server URL is available
  useEffect(() => {
    if (serverUrl) {
      QRCode.toDataURL(`${serverUrl}/?mode=ipad`, { width: 256, margin: 2 })
        .then(url => {
          setQrCodeDataUrl(url);
        })
        .catch(err => {
          console.error("Error generating QR code:", err);
        });
    }
  }, [serverUrl]);

  const [, setActivePhraseIndex] = useSyncedState<number>(`playstate_gioco_frase_tempo_index`, 0);
  const [maximizedPanel, setMaximizedPanel] = useState<'none' | 'left' | 'right'>('none');

  const [, setPasswordManche] = useState<number>(() => {
    const stored = localStorage.getItem('password_current_manche');
    return stored ? parseInt(stored) : 0;
  });

  const gameSlots = useMemo(() => resolveGameSlots(setupState), [setupState]);
  const totalBoxes = gameSlots.length;
  const activeSlot = activeBox >= 1 ? gameSlots[activeBox - 1] || null : null;
  const activeModule = activeSlot?.moduleType || null;

  useEffect(() => {
    const handleStorageChange = () => {
      const stored = localStorage.getItem('password_current_manche');
      if (stored !== null) {
        const mancheVal = parseInt(stored);
        setPasswordManche(mancheVal);
        if (activeModule === 'password' && activeQuestion > 0 && activeQuestion !== mancheVal + 1) {
          if (localStorage.getItem('playstate_nadia_active') === 'true') {
            clearNadiaStorageNow();
          }
          setActiveQuestion(mancheVal + 1);
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('local-storage-update', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('local-storage-update', handleStorageChange);
    };
  }, [activeModule, activeQuestion]);

  // Sincronizza activeQuestion -> password_current_manche quando si cliccano i quadratini in un Box Password
  useEffect(() => {
    if (activeModule === 'password' && activeQuestion > 0) {
      const targetManche = activeQuestion - 1;
      const stored = localStorage.getItem('password_current_manche');
      const currentStoredManche = stored !== null ? parseInt(stored, 10) : -1;
      if (stored === null || currentStoredManche !== targetManche) {
        handlePasswordMancheSelect(targetManche);
      }
    }
  }, [activeModule, activeQuestion]);

  // Prima dell'avvio effettivo di un Box Password, mantiene allineata la squadra di partenza con la squadra in svantaggio
  useEffect(() => {
    if (activeModule !== 'password' || activeQuestion <= 0) return;
    if (localStorage.getItem(PASSWORD_STARTER_LOCKED_KEY) === 'true') return;
    const mancheIndex = activeQuestion - 1;
    if (localStorage.getItem(`password_current_team_m${mancheIndex}`)) return;

    const starterIdx = getPasswordBox3StarterIdx(scores, true);
    const firstTeam = getPasswordTurnSequence(mancheIndex, starterIdx)[0].toString();
    if (localStorage.getItem('password_current_team') !== firstTeam) {
      localStorage.setItem('password_current_team', firstTeam);
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('local-storage-update', {
        detail: { key: 'password_current_team', value: firstTeam }
      }));
    }
  }, [activeBox, activeQuestion, scores]);

  const handlePasswordMancheSelect = (mancheIndex: number) => {
    setPasswordManche(mancheIndex);
    localStorage.setItem('password_current_manche', mancheIndex.toString());

    const isStarterLocked = localStorage.getItem(PASSWORD_STARTER_LOCKED_KEY) === 'true';
    const starterIdx = getPasswordBox3StarterIdx(scores, !isStarterLocked);
    const turnSeq = getPasswordTurnSequence(mancheIndex, starterIdx);
    
    // Team
    const savedTeam = localStorage.getItem(`password_current_team_m${mancheIndex}`) || turnSeq[0].toString();
    localStorage.setItem('password_current_team', savedTeam);

    // Excluded
    const savedExcluded = localStorage.getItem(`password_excluded_teams_m${mancheIndex}`) || JSON.stringify([]);
    localStorage.setItem('password_excluded_teams', savedExcluded);

    // Winners
    const savedWinners = localStorage.getItem(`password_winners_order_m${mancheIndex}`) || JSON.stringify([]);
    localStorage.setItem('password_winners_order', savedWinners);

    // Suggestion & Timers
    const savedSugg = localStorage.getItem(`password_chosen_suggestion_m${mancheIndex}`) || '';
    localStorage.setItem('password_chosen_suggestion', savedSugg);
    localStorage.setItem('password_prescelto_timer_end', '0');

    // Bussolotti
    const savedBStatus = localStorage.getItem(`password_bussolotti_status_m${mancheIndex}`) || JSON.stringify({ 1: 'pending', 2: 'pending', 3: 'pending' });
    localStorage.setItem('password_bussolotti_status', savedBStatus);
    const savedBActive = localStorage.getItem(`password_active_bussolotti_m${mancheIndex}`) || 'null';
    localStorage.setItem('password_active_bussolotti', savedBActive);

    // Grid
    const savedGrid = localStorage.getItem(`password_grid_state_m${mancheIndex}`);
    if (savedGrid) {
      localStorage.setItem('password_grid_state', savedGrid);
    } else {
      localStorage.removeItem('password_grid_state');
    }

    // Dispatch degli eventi per aggiornare la finestra corrente
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'password_current_manche', value: mancheIndex.toString() }
    }));

    // Broadcast per le altre finestre (Electron)
    if ((window as any).electron?.broadcastState) {
      const keysToBroadcast = [
        'password_current_manche',
        'password_current_team',
        PASSWORD_STARTER_IDX_KEY,
        PASSWORD_STARTER_LOCKED_KEY,
        'password_excluded_teams',
        'password_winners_order',
        'password_chosen_suggestion',
        'password_suggestion_timer_end',
        'password_prescelto_timer_end',
        'password_bussolotti_status',
        'password_active_bussolotti',
        'password_bussolotto_score_revealed',
        'password_grid_state',
        `password_grid_state_m${mancheIndex}`,
        `password_current_team_m${mancheIndex}`,
        `password_excluded_teams_m${mancheIndex}`,
        `password_winners_order_m${mancheIndex}`,
        `password_chosen_suggestion_m${mancheIndex}`,
        `password_suggestion_timer_end_m${mancheIndex}`,
        `password_bussolotti_status_m${mancheIndex}`,
        `password_active_bussolotti_m${mancheIndex}`,
        `password_bussolotto_score_revealed_m${mancheIndex}`
      ];
      keysToBroadcast.forEach(k => {
        const val = localStorage.getItem(k);
        (window as any).electron.broadcastState({
          localStorageUpdate: { key: k, value: val }
        });
      });
    }
  };

  useEffect(() => {
    localStorage.setItem('playstate_active_box', activeBox.toString());
    localStorage.setItem('playstate_active_question', activeQuestion.toString());
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'playstate_active_box',
      newValue: activeBox.toString()
    }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'playstate_active_question',
      newValue: activeQuestion.toString()
    }));
  }, [activeBox, activeQuestion]);

  // Load configuration from Shared File, IndexedDB & LocalStorage on mount
  useEffect(() => {
    async function loadData() {
      const isElectron = (window as any).electron !== undefined;
      let loaded: any = null;
      if (isElectron) {
        try {
          const fromSharedFile = await (window as any).electron.readSetupFile();
          if (fromSharedFile) {
            loaded = fromSharedFile;
          }
        } catch (err) {
          console.warn('Errore lettura dev setup file:', err);
        }
      }
      if (!loaded) {
        const fromDb = await loadSetupStateDb();
        if (fromDb) {
          loaded = fromDb;
        } else {
          const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
          if (saved) {
            try {
              loaded = JSON.parse(saved);
            } catch (e) {
              console.error('Error parsing local setup:', e);
            }
          }
        }
      }
      if (loaded) {
        const sanitized = sanitizeSetupStateWithKnownAssets(loaded);
        setSetupState(sanitized);
        const loadedTeamNames = sanitized.punteggi?.nomiSquadre;
        if (Array.isArray(loadedTeamNames) && loadedTeamNames.length === 3) {
          syncLocalStorageKeyNow('playstate_team_names', loadedTeamNames);
        }
        try {
          localStorage.setItem('imperio_quiz_setup_config_v1', JSON.stringify(sanitized));
        } catch {
          // LocalStorage può superare la quota se ci sono asset grandi: i nomi squadra sono comunque sincronizzati via playstate_team_names
        }
        if (isElectron && (window as any).electron?.broadcastState) {
          (window as any).electron.broadcastState({
            setupStateUpdate: sanitized,
            teamNames: loadedTeamNames,
          });
          const currentScoresRaw = localStorage.getItem('imperio_quiz_scores');
          if (currentScoresRaw) {
            (window as any).electron.broadcastState({
              localStorageUpdate: { key: 'imperio_quiz_scores', value: currentScoresRaw },
            });
          }
        }
      }
    }
    loadData();

    // Listen for storage changes to reload setup
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'imperio_quiz_setup_config_v1') {
        loadData();
      }
    };
    window.addEventListener('storage', handleStorageChange);

    // Listen for custom broadcast updates (Electron)
    const isElectron = (window as any).electron !== undefined;
    let unsubscribe: (() => void) | undefined;
    if (isElectron) {
      unsubscribe = (window as any).electron.onStateUpdate((state: any) => {
        if (state && state.setupStateUpdate) {
          setSetupState(sanitizeSetupStateWithKnownAssets(state.setupStateUpdate));
        }
      });
    }

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const activeSlide = useMemo(
    () => getSlideForBoxQuestion(setupState, activeBox, activeQuestion),
    [setupState, activeBox, activeQuestion]
  );

  // Broadcast current active slide to GamesView (Public screen)
  useEffect(() => {
    localStorage.setItem('playstate_active_slide_id', activeSlide.id);
    localStorage.setItem('playstate_active_slide_type', activeSlide.type);
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'playstate_active_slide_id', value: activeSlide.id }
    }));
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'playstate_active_slide_type', value: activeSlide.type }
    }));

    const currentTeamNames = setupState.punteggi?.nomiSquadre || ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];
    syncLocalStorageKeyNow('playstate_team_names', currentTeamNames);
    const isElectron = (window as any).electron !== undefined;
    if (isElectron) {
      (window as any).electron.broadcastState({
        activeSlideId: activeSlide.id,
        activeSlide,
        nadiaSetup: setupState.nadia,
        maxSetup: setupState.max || createDefaultMaxSetup(),
        teamNames: currentTeamNames,
      });
    }
  }, [activeSlide, activeBox, activeQuestion, setupState.punteggi?.nomiSquadre, setupState.nadia, setupState.max]);



  // Stati per Mille e una Nadia e Max
  const [nadiaActive] = useSyncedState<boolean>('playstate_nadia_active', false);
  const [maxActive] = useSyncedState<boolean>('playstate_max_active', false);
  const [nadiaQuestionId] = useSyncedState<string>('playstate_nadia_question_id', '');
  const [nadiaStep, setNadiaStep] = useSyncedState<number>('playstate_nadia_step', 0);
  const [nadiaSolutionShown, setNadiaSolutionShown] = useSyncedState<boolean>('playstate_nadia_solution_shown', false);
  const [nadiaBookedTeam, setNadiaBookedTeam] = useSyncedState<number | null>('playstate_nadia_booked_team', null);
  const [nadiaAssignedTeam, setNadiaAssignedTeam] = useSyncedState<number | null>('playstate_nadia_assigned_team', null);
  const [, setNadiaErrorTrigger] = useSyncedState<number>('playstate_nadia_error_trigger', 0);
  const [nadiaExcludedTeams, setNadiaExcludedTeams] = useSyncedState<number[]>('playstate_nadia_excluded_teams', []);

  const scalettaSnapshot = useMemo(
    () => buildScalettaFromSetupState(setupState),
    [setupState]
  );

  // Sincronizza lo snapshot leggero della scaletta salvata per l'iPad (evita limiti quota di localStorage)
  useEffect(() => {
    if (scalettaSnapshot) {
      syncLocalStorageKeyNow('playstate_scaletta_snapshot', scalettaSnapshot);
    } else if (localStorage.getItem('playstate_scaletta_snapshot') !== null) {
      localStorage.removeItem('playstate_scaletta_snapshot');
      window.dispatchEvent(new CustomEvent('local-storage-update', {
        detail: { key: 'playstate_scaletta_snapshot', value: null }
      }));
    }
  }, [scalettaSnapshot]);

  // Registra il timestamp di ingresso nello step corrente della scaletta per il calcolo ritardo su iPad
  useEffect(() => {
    const resolvedId = resolveCurrentScalettaItemId({
      activeBox,
      activeQuestion,
      nadiaActive,
      nadiaQuestionId,
      scaletta: scalettaSnapshot,
    });
    const stepKey = resolvedId || `box${activeBox}_q${activeQuestion}`;
    let existingKey: string | null = null;
    try {
      const raw = localStorage.getItem('playstate_scaletta_step_key');
      existingKey = raw ? JSON.parse(raw) : null;
    } catch {
      existingKey = localStorage.getItem('playstate_scaletta_step_key');
    }
    const existingEnteredAt = localStorage.getItem('playstate_scaletta_step_entered_at');
    if (existingKey !== stepKey || !existingEnteredAt) {
      syncLocalStorageKeyNow('playstate_scaletta_step_key', stepKey);
      syncLocalStorageKeyNow('playstate_scaletta_step_entered_at', Date.now());
    }
  }, [activeBox, activeQuestion, nadiaActive, nadiaQuestionId, scalettaSnapshot]);
  const nadiaAudioRef = useRef<HTMLAudioElement | null>(null);
  const nadiaAudioTokenRef = useRef<number>(0);
  const preloadedJingleAudioRef = useRef<{ url: string; audio: HTMLAudioElement } | null>(null);
  const preloadedVictoryAudioRef = useRef<{ url: string; audio: HTMLAudioElement } | null>(null);
  const [nadiaIdbTick, setNadiaIdbTick] = useState(0);
  const [nadiaAudioPlaying, setNadiaAudioPlaying] = useState(false);

  const maxAudioRef = useRef<HTMLAudioElement | null>(null);
  const maxAudioTokenRef = useRef<number>(0);
  const preloadedMaxAudioRef = useRef<{ url: string; audio: HTMLAudioElement } | null>(null);

  // Transizione cinematica Box 1: da Spiegazione a Domanda 1
  const [, setIsBox1Transitioning] = useSyncedState<boolean>('playstate_box1_transition', false);

  const teamNames = setupState.punteggi?.nomiSquadre || ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];

  // Trova se per lo slot corrente (Box + Domanda/Frase) c'è una domanda di Nadia assegnata o il tasto Max
  const currentSlotQuestionNum = activeQuestion;
  const nadiaQuestionForCurrentSlot = (setupState.nadia?.domande || []).find(
    (d) => d.targetBox === activeBox && d.targetQuestion === currentSlotQuestionNum
  );
  const effectiveMaxSetup = setupState.max || createDefaultMaxSetup();
  const isMaxForCurrentSlot =
    Number(effectiveMaxSetup.targetBox) === activeBox &&
    Number(effectiveMaxSetup.targetQuestion) === currentSlotQuestionNum;

  const triggerNadiaError = () => {
    box2SuspenseSoundFX.resume();
    const timestamp = Date.now();
    setNadiaErrorTrigger(timestamp);
  };

  useEffect(() => {
    const onIdbLoaded = () => setNadiaIdbTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', onIdbLoaded);
    return () => window.removeEventListener('idb-file-loaded', onIdbLoaded);
  }, []);

  // Precarica sigla e canzone vittoria di Nadia per evitare latenze o mancate riproduzioni al cambio traccia
  useEffect(() => {
    const jingleUrl = setupState.nadia?.musicaStacchetto ? assetUrl(setupState.nadia.musicaStacchetto) : '';
    if (jingleUrl && preloadedJingleAudioRef.current?.url !== jingleUrl) {
      try {
        const audio = new Audio(jingleUrl);
        audio.preload = 'auto';
        audio.load();
        preloadedJingleAudioRef.current = { url: jingleUrl, audio };
      } catch {}
    } else if (!jingleUrl) {
      preloadedJingleAudioRef.current = null;
    }

    const victoryUrl = setupState.nadia?.canzoneStacchetto ? assetUrl(setupState.nadia.canzoneStacchetto) : '';
    if (victoryUrl && preloadedVictoryAudioRef.current?.url !== victoryUrl) {
      try {
        const audio = new Audio(victoryUrl);
        audio.preload = 'auto';
        audio.load();
        preloadedVictoryAudioRef.current = { url: victoryUrl, audio };
      } catch {}
    } else if (!victoryUrl) {
      preloadedVictoryAudioRef.current = null;
    }

    const maxAudioUrl = effectiveMaxSetup.audio?.trim() ? assetUrl(effectiveMaxSetup.audio) : '';
    if (maxAudioUrl && preloadedMaxAudioRef.current?.url !== maxAudioUrl) {
      try {
        const audio = new Audio(maxAudioUrl);
        audio.preload = 'auto';
        audio.load();
        preloadedMaxAudioRef.current = { url: maxAudioUrl, audio };
      } catch {}
    } else if (!maxAudioUrl) {
      preloadedMaxAudioRef.current = null;
    }
  }, [setupState.nadia?.musicaStacchetto, setupState.nadia?.canzoneStacchetto, effectiveMaxSetup.audio, nadiaIdbTick]);

  const stopNadiaAudio = useCallback(() => {
    nadiaAudioTokenRef.current += 1;
    const current = nadiaAudioRef.current;
    nadiaAudioRef.current = null;
    if (current) {
      // Stacca gli handler prima di pause() per evitare che l'evento asincrono pause sovrascriva lo stato della nuova traccia
      current.onplay = null;
      current.onpause = null;
      current.onended = null;
      current.onerror = null;
      try {
        current.pause();
        current.currentTime = 0;
      } catch {}
    }
    setNadiaAudioPlaying(false);
  }, []);

  const playNadiaTrack = useCallback((
    rawUrl: string | undefined,
    preloadedRef: React.MutableRefObject<{ url: string; audio: HTMLAudioElement } | null>,
    label: string
  ) => {
    if (!rawUrl) return;
    stopNadiaAudio();
    const myToken = ++nadiaAudioTokenRef.current;

    const attachAudioListeners = (audio: HTMLAudioElement) => {
      audio.onplay = () => {
        if (nadiaAudioTokenRef.current === myToken && nadiaAudioRef.current === audio) {
          setNadiaAudioPlaying(true);
        }
      };
      audio.onpause = () => {
        if (nadiaAudioTokenRef.current === myToken && nadiaAudioRef.current === audio) {
          setNadiaAudioPlaying(false);
        }
      };
      audio.onended = () => {
        if (nadiaAudioTokenRef.current === myToken && nadiaAudioRef.current === audio) {
          setNadiaAudioPlaying(false);
        }
      };
      audio.onerror = () => {
        if (nadiaAudioTokenRef.current === myToken && nadiaAudioRef.current === audio) {
          setNadiaAudioPlaying(false);
        }
      };
    };

    const startWithUrl = (resolvedUrl: string) => {
      if (!resolvedUrl || nadiaAudioTokenRef.current !== myToken) return;
      try {
        const preloaded = preloadedRef.current;
        const canReusePreloaded = Boolean(
          preloaded &&
          preloaded.url === resolvedUrl &&
          !preloaded.audio.error &&
          !preloaded.audio.ended &&
          preloaded.audio.readyState >= 2
        );
        const audio = canReusePreloaded ? preloaded!.audio : new Audio(resolvedUrl);
        if (!canReusePreloaded) {
          audio.preload = 'auto';
        }
        audio.volume = 1;
        audio.muted = false;
        try {
          audio.currentTime = 0;
        } catch {}

        attachAudioListeners(audio);
        nadiaAudioRef.current = audio;

        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch((err) => {
            if (nadiaAudioTokenRef.current !== myToken) return;
            console.warn(`Primo tentativo ${label} fallito, eseguo fallback:`, err);
            audio.onplay = null;
            audio.onpause = null;
            audio.onended = null;
            audio.onerror = null;

            const fallback = new Audio(resolvedUrl);
            fallback.preload = 'auto';
            fallback.volume = 1;
            fallback.muted = false;
            attachAudioListeners(fallback);
            nadiaAudioRef.current = fallback;

            let retried = false;
            const retryPlay = () => {
              if (retried || nadiaAudioTokenRef.current !== myToken || nadiaAudioRef.current !== fallback) return;
              retried = true;
              fallback.volume = 1;
              fallback.muted = false;
              fallback.play().catch((e2) => console.log(`Autoplay ${label}:`, e2));
            };
            fallback.addEventListener('canplay', retryPlay, { once: true });
            try {
              fallback.load();
            } catch {}
            setTimeout(retryPlay, 120);
          });
        }
      } catch (e) {
        console.warn(`Errore riproduzione ${label}:`, e);
      }
    };

    const resolved = assetUrl(rawUrl);
    if (resolved) {
      startWithUrl(resolved);
    } else if (rawUrl.startsWith('idb://')) {
      const onIdbReady = () => {
        if (nadiaAudioTokenRef.current !== myToken) {
          window.removeEventListener('idb-file-loaded', onIdbReady);
          return;
        }
        const lateUrl = assetUrl(rawUrl);
        if (lateUrl) {
          window.removeEventListener('idb-file-loaded', onIdbReady);
          startWithUrl(lateUrl);
        }
      };
      window.addEventListener('idb-file-loaded', onIdbReady);
      setTimeout(() => window.removeEventListener('idb-file-loaded', onIdbReady), 5000);
    }
  }, [stopNadiaAudio]);

  const playNadiaJingle = useCallback(() => {
    playNadiaTrack(setupState.nadia?.musicaStacchetto, preloadedJingleAudioRef, 'sigla Nadia');
  }, [setupState.nadia?.musicaStacchetto, playNadiaTrack]);

  const toggleNadiaJingle = useCallback(() => {
    if (!setupState.nadia?.musicaStacchetto) return;
    if (nadiaAudioRef.current && !nadiaAudioRef.current.paused) {
      nadiaAudioRef.current.pause();
      setNadiaAudioPlaying(false);
    } else {
      playNadiaJingle();
    }
  }, [setupState.nadia?.musicaStacchetto, playNadiaJingle]);

  const playNadiaVictoryAudio = useCallback(() => {
    playNadiaTrack(setupState.nadia?.canzoneStacchetto, preloadedVictoryAudioRef, 'canzone vittoria Nadia');
  }, [setupState.nadia?.canzoneStacchetto, playNadiaTrack]);

  const toggleNadiaVictoryAudio = useCallback(() => {
    const songUrl = setupState.nadia?.canzoneStacchetto;
    if (!songUrl) return;
    if (nadiaAudioRef.current && !nadiaAudioRef.current.paused) {
      nadiaAudioRef.current.pause();
      setNadiaAudioPlaying(false);
    } else {
      playNadiaVictoryAudio();
    }
  }, [setupState.nadia?.canzoneStacchetto, playNadiaVictoryAudio]);

  const stopMaxAudio = useCallback(() => {
    maxAudioTokenRef.current += 1;
    const current = maxAudioRef.current;
    maxAudioRef.current = null;
    if (current) {
      current.onplay = null;
      current.onpause = null;
      current.onended = null;
      current.onerror = null;
      try {
        current.pause();
        current.currentTime = 0;
      } catch {}
    }
  }, []);

  const playMaxAudio = useCallback(() => {
    const rawUrl = effectiveMaxSetup.audio;
    if (!rawUrl || !rawUrl.trim()) return;

    stopMaxAudio();
    const myToken = ++maxAudioTokenRef.current;

    const attachAudioListeners = (audio: HTMLAudioElement) => {
      audio.onended = () => {
        if (maxAudioTokenRef.current === myToken && maxAudioRef.current === audio) {
          try { audio.currentTime = 0; } catch {}
        }
      };
    };

    const startWithUrl = (resolvedUrl: string) => {
      if (!resolvedUrl || maxAudioTokenRef.current !== myToken) return;
      try {
        const preloaded = preloadedMaxAudioRef.current;
        const canReusePreloaded = Boolean(
          preloaded &&
          preloaded.url === resolvedUrl &&
          !preloaded.audio.error &&
          !preloaded.audio.ended &&
          preloaded.audio.readyState >= 2
        );
        const audio = canReusePreloaded ? preloaded!.audio : new Audio(resolvedUrl);
        if (!canReusePreloaded) {
          audio.preload = 'auto';
        }
        audio.volume = 1;
        audio.muted = false;
        try {
          audio.currentTime = 0;
        } catch {}

        attachAudioListeners(audio);
        maxAudioRef.current = audio;

        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch((err) => {
            if (maxAudioTokenRef.current !== myToken) return;
            console.warn('Primo tentativo audio Max fallito, eseguo fallback:', err);
            audio.onended = null;

            const fallback = new Audio(resolvedUrl);
            fallback.preload = 'auto';
            fallback.volume = 1;
            fallback.muted = false;
            attachAudioListeners(fallback);
            maxAudioRef.current = fallback;

            let retried = false;
            const retryPlay = () => {
              if (retried || maxAudioTokenRef.current !== myToken || maxAudioRef.current !== fallback) return;
              retried = true;
              fallback.volume = 1;
              fallback.muted = false;
              fallback.play().catch((e2) => console.warn('Errore riproduzione audio Max:', e2));
            };
            fallback.addEventListener('canplay', retryPlay, { once: true });
            try {
              fallback.load();
            } catch {}
            setTimeout(retryPlay, 120);
          });
        }
      } catch (err) {
        console.warn('Errore creazione audio Max:', err);
      }
    };

    const resolved = assetUrl(rawUrl);
    if (resolved) {
      startWithUrl(resolved);
    } else if (rawUrl.startsWith('idb://')) {
      const onIdbReady = () => {
        if (maxAudioTokenRef.current !== myToken) {
          window.removeEventListener('idb-file-loaded', onIdbReady);
          return;
        }
        const lateUrl = assetUrl(rawUrl);
        if (lateUrl) {
          window.removeEventListener('idb-file-loaded', onIdbReady);
          startWithUrl(lateUrl);
        }
      };
      window.addEventListener('idb-file-loaded', onIdbReady);
      setTimeout(() => window.removeEventListener('idb-file-loaded', onIdbReady), 5000);
    }
  }, [effectiveMaxSetup.audio, stopMaxAudio]);

  const toggleMaxAudio = useCallback(() => {
    const rawUrl = effectiveMaxSetup.audio;
    if (!rawUrl || !rawUrl.trim()) return;

    if (maxAudioRef.current && !maxAudioRef.current.paused) {
      maxAudioRef.current.pause();
      return;
    }

    // Se l'audio è già caricato ed era in pausa a metà, riprendi da lì
    if (maxAudioRef.current && maxAudioRef.current.paused && !maxAudioRef.current.ended && maxAudioRef.current.currentTime > 0) {
      maxAudioRef.current.play().catch((err) => {
        console.warn('Errore ripresa audio Max:', err);
      });
      return;
    }

    playMaxAudio();
  }, [effectiveMaxSetup.audio, playMaxAudio]);

  // Se cambia l'audio configurato per Max, ferma eventuale riproduzione precedente
  useEffect(() => {
    stopMaxAudio();
  }, [effectiveMaxSetup.audio, stopMaxAudio]);

  // Pulizia audio all'unmount della vista
  useEffect(() => {
    return () => {
      stopNadiaAudio();
      stopMaxAudio();
    };
  }, [stopNadiaAudio, stopMaxAudio]);

  const handleAssignNadiaPoints = useCallback((teamNum: number) => {
    if (nadiaAssignedTeam !== null) return;
    // Quando c'è Mille e una Nadia la risposta corretta dà SEMPRE 1000 punti
    addScore(teamNum - 1, 1000);
    setNadiaAssignedTeam(teamNum);
    setNadiaBookedTeam(null);
    setNadiaSolutionShown(true);
    sendSerialReset();
    playNadiaVictoryAudio();
  }, [nadiaAssignedTeam, addScore, setNadiaAssignedTeam, setNadiaBookedTeam, setNadiaSolutionShown, playNadiaVictoryAudio]);

  const handleResetNadiaPoints = () => {
    if (nadiaAssignedTeam !== null) {
      addScore(nadiaAssignedTeam - 1, -1000);
      setNadiaAssignedTeam(null);
      setNadiaBookedTeam(null);
      sendSerialReset();
    }
  };

  const handleCancelNadiaBooking = (withError = false) => {
    const teamToExclude = nadiaBookedTeam;
    if (withError) {
      triggerNadiaError();
    }
    setNadiaBookedTeam(null);
    sendSerialReset();

    if (teamToExclude !== null && withError) {
      const savedExcl = localStorage.getItem('playstate_nadia_excluded_teams');
      let currentExcl: number[] = [];
      try {
        if (savedExcl) currentExcl = JSON.parse(savedExcl);
      } catch (e) {}
      if (!currentExcl.includes(teamToExclude)) {
        const nextExcl = [...currentExcl, teamToExclude];
        setNadiaExcludedTeams(nextExcl);
        localStorage.setItem('playstate_nadia_excluded_teams', JSON.stringify(nextExcl));
        window.dispatchEvent(new CustomEvent('local-storage-update', {
          detail: { key: 'playstate_nadia_excluded_teams', value: JSON.stringify(nextExcl) }
        }));
        if ((window as any).electron?.broadcastState) {
          (window as any).electron.broadcastState({
            localStorageUpdate: { key: 'playstate_nadia_excluded_teams', value: JSON.stringify(nextExcl) }
          });
        }
      }
    }
  };

  const handleBookTeamNadia = (teamNum: number) => {
    if (nadiaExcludedTeams.includes(teamNum)) return;
    if (nadiaAssignedTeam === null && nadiaBookedTeam === null && nadiaStep >= 4 && !nadiaSolutionShown) {
      setNadiaBookedTeam(teamNum);
      playTeamBookingSound();
    }
  };

  const handleTriggerNadia = () => {
    if (!nadiaQuestionForCurrentSlot) return;
    blurFocusedButton();
    if (maxActive || localStorage.getItem('playstate_max_active') === 'true') {
      stopMaxAudio();
      clearMaxStorageNow();
    }
    const qId = nadiaQuestionForCurrentSlot.id;
    const orderKey = `playstate_nadia_order_${qId}`;

    // Usa l'ordine fisso configurato nel Setup (o fallback deterministico stabile)
    const order = getNadiaQuestionOrder(nadiaQuestionForCurrentSlot);
    syncLocalStorageKeyNow(orderKey, order);

    // Sincronizzazione atomica e immediata: prima i dati della domanda, poi l'attivazione overlay
    syncLocalStorageKeyNow('playstate_nadia_question_id', qId);
    syncLocalStorageKeyNow('playstate_nadia_step', 0);
    syncLocalStorageKeyNow('playstate_nadia_solution_shown', false);
    syncLocalStorageKeyNow('playstate_nadia_booked_team', null);
    syncLocalStorageKeyNow('playstate_nadia_assigned_team', null);
    syncLocalStorageKeyNow('playstate_nadia_eliminated_options', []);
    syncLocalStorageKeyNow('playstate_nadia_excluded_teams', []);
    syncLocalStorageKeyNow('playstate_nadia_active', true);

    sendSerialReset();
    playNadiaJingle();
  };

  const handleNadiaOptionClick = (origIdx: number, isCorrect: boolean) => {
    if (nadiaBookedTeam === null) return;
    if (isCorrect) {
      handleAssignNadiaPoints(nadiaBookedTeam);
    } else {
      const teamToExclude = nadiaBookedTeam;
      handleCancelNadiaBooking(true);
      
      const savedElim = localStorage.getItem('playstate_nadia_eliminated_options');
      const currentElim = savedElim ? JSON.parse(savedElim) : [];
      const nextElim = [...currentElim, origIdx];
      localStorage.setItem('playstate_nadia_eliminated_options', JSON.stringify(nextElim));
      window.dispatchEvent(new CustomEvent('local-storage-update', {
        detail: { key: 'playstate_nadia_eliminated_options', value: JSON.stringify(nextElim) }
      }));
      
      const savedExcl = localStorage.getItem('playstate_nadia_excluded_teams');
      const currentExcl = savedExcl ? JSON.parse(savedExcl) : [];
      const nextExcl = [...currentExcl, teamToExclude];
      setNadiaExcludedTeams(nextExcl);

      if ((window as any).electron?.broadcastState) {
        (window as any).electron.broadcastState({
          localStorageUpdate: { key: 'playstate_nadia_eliminated_options', value: JSON.stringify(nextElim) }
        });
        (window as any).electron.broadcastState({
          localStorageUpdate: { key: 'playstate_nadia_excluded_teams', value: JSON.stringify(nextExcl) }
        });
      }
    }
  };

  const handleCloseNadia = useCallback(() => {
    blurFocusedButton();
    stopNadiaAudio();
    clearNadiaStorageNow();
    sendSerialReset();
  }, [stopNadiaAudio]);

  const handleCloseMax = useCallback(() => {
    blurFocusedButton();
    stopMaxAudio();
    clearMaxStorageNow();
  }, [stopMaxAudio]);

  const handleTriggerMax = () => {
    blurFocusedButton();
    if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
      handleCloseNadia();
    }
    stopMaxAudio();
    syncLocalStorageKeyNow('playstate_max_active', true);
    playMaxAudio();
  };

  // Scorciatoie da tastiera per Nadia e Max
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (maxActive && !nadiaActive) {
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          handleCloseMax();
        } else if (e.key === 'm' || e.key === 'M') {
          e.preventDefault();
          toggleMaxAudio();
        }
        return;
      }
      if (nadiaActive) {
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.key === '1') {
          if (nadiaBookedTeam === null && nadiaAssignedTeam === null) {
            handleBookTeamNadia(1);
          }
        } else if (e.key === '2') {
          if (nadiaBookedTeam === null && nadiaAssignedTeam === null) {
            handleBookTeamNadia(2);
          }
        } else if (e.key === '3') {
          if (nadiaBookedTeam === null && nadiaAssignedTeam === null) {
            handleBookTeamNadia(3);
          }
        } else if (e.key === 'ArrowRight') {
          // Freccia Destra: fa apparire domanda e poi le singole risposte
          e.preventDefault();
          if (nadiaStep < 4) {
            setNadiaStep(nadiaStep + 1);
          }
        } else if (e.key === 'ArrowLeft') {
          // Freccia Sinistra: permette di tornare indietro
          e.preventDefault();
          if (nadiaStep > 0 && !nadiaSolutionShown) {
            setNadiaStep(nadiaStep - 1);
          }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (nadiaBookedTeam !== null && nadiaAssignedTeam === null) {
            handleAssignNadiaPoints(nadiaBookedTeam);
          } else {
            setNadiaSolutionShown((prev) => !prev);
          }
        } else if (e.key === 'c' || e.key === 'C') {
          if (nadiaBookedTeam !== null && nadiaAssignedTeam === null) {
            e.preventDefault();
            handleAssignNadiaPoints(nadiaBookedTeam);
          }
        } else if (e.key === 's' || e.key === 'S') {
          setNadiaSolutionShown((prev) => !prev);
        } else if (e.key === 'e' || e.key === 'E' || e.key === 'x' || e.key === 'X') {
          // Segnala Errore con grande X rossa + scossa
          handleCancelNadiaBooking(true);
        } else if (e.key === 'Escape') {
          if (nadiaBookedTeam !== null) {
            handleCancelNadiaBooking(true);
          } else {
            handleCloseNadia();
          }
        } else if (e.key === 'm' || e.key === 'M') {
          if (nadiaAssignedTeam !== null && setupState.nadia?.canzoneStacchetto) {
            toggleNadiaVictoryAudio();
          } else {
            toggleNadiaJingle();
          }
        } else if (e.key === 'Backspace') {
          if (nadiaBookedTeam !== null) {
            handleCancelNadiaBooking(true);
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [nadiaActive, maxActive, handleCloseMax, toggleMaxAudio, nadiaStep, setNadiaStep, nadiaBookedTeam, nadiaAssignedTeam, nadiaSolutionShown, setNadiaSolutionShown, handleCloseNadia, toggleNadiaJingle, toggleNadiaVictoryAudio, handleAssignNadiaPoints, setupState.nadia?.canzoneStacchetto]);

  // Quando si cambia domanda o box, ferma SEMPRE qualsiasi audio di Nadia/Max e chiudi gli overlay se ancora aperti
  const prevSlotRef = useRef({ box: activeBox, q: activeQuestion });
  useEffect(() => {
    if (prevSlotRef.current.box !== activeBox || prevSlotRef.current.q !== activeQuestion) {
      prevSlotRef.current = { box: activeBox, q: activeQuestion };
      stopNadiaAudio();
      stopMaxAudio();
      if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
        handleCloseNadia();
      }
      if (maxActive || localStorage.getItem('playstate_max_active') === 'true') {
        handleCloseMax();
      }
    }
  }, [activeBox, activeQuestion, stopNadiaAudio, stopMaxAudio, handleCloseNadia, handleCloseMax, nadiaActive, maxActive]);

  const getMaxQuestionsForSlotBox = (bNum: number) => {
    if (bNum === 0) return 7;
    const targetSlot = gameSlots[bNum - 1];
    return targetSlot ? getSlotQuestionCount(targetSlot) : 1;
  };
  const maxQuestionsForBox = getMaxQuestionsForSlotBox(activeBox);

  const handleNext = () => {
    blurFocusedButton();
    if (maxActive || localStorage.getItem('playstate_max_active') === 'true') {
      handleCloseMax();
    } else {
      stopMaxAudio();
    }
    if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
      handleCloseNadia();
    } else {
      stopNadiaAudio();
      sendSerialReset();
    }
    if (activeBox === 0) {
      if (activeQuestion < 7) {
        setActiveQuestion(activeQuestion + 1);
      } else if (totalBoxes >= 1) {
        // Pass to Box 1, starting with Video Spiegazione (q = 0)
        setActiveBox(1);
        setActiveQuestion(0);
      }
    } else {
      if (activeQuestion === 0) {
        // From Video Spiegazione to Question 1
        if (activeModule === 'nessuno') {
          setIsBox1Transitioning(true);
          setTimeout(() => {
            setActiveQuestion(1);
            setIsBox1Transitioning(false);
          }, 450);
          return;
        }
        setActiveQuestion(1);
        if (activeModule === 'frase_tempo') {
          setActivePhraseIndex(0);
        }
      } else if (activeQuestion < maxQuestionsForBox) {
        const nextQ = activeQuestion + 1;
        setActiveQuestion(nextQ);
        if (activeModule === 'frase_tempo') {
          setActivePhraseIndex(nextQ - 1);
        }
      } else if (activeBox < totalBoxes) {
        const nextB = activeBox + 1;
        setActiveBox(nextB);
        setActiveQuestion(0);
        if (gameSlots[nextB - 1]?.moduleType === 'frase_tempo') {
          setActivePhraseIndex(0);
        }
      }
    }
  };

  const handlePrev = () => {
    blurFocusedButton();
    if (maxActive || localStorage.getItem('playstate_max_active') === 'true') {
      handleCloseMax();
    } else {
      stopMaxAudio();
    }
    if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
      handleCloseNadia();
    } else {
      stopNadiaAudio();
      sendSerialReset();
    }
    if (activeBox === 0) {
      if (activeQuestion > 1) {
        setActiveQuestion(activeQuestion - 1);
      }
    } else {
      if (activeQuestion > 1) {
        const prevQ = activeQuestion - 1;
        setActiveQuestion(prevQ);
        if (activeModule === 'frase_tempo') {
          setActivePhraseIndex(prevQ - 1);
        }
      } else if (activeQuestion === 1) {
        // From Question 1 back to Video Spiegazione (q = 0)
        setActiveQuestion(0);
      } else if (activeQuestion === 0) {
        // From Video Spiegazione back to previous Box
        if (activeBox === 1) {
          setActiveBox(0);
          setActiveQuestion(7);
        } else {
          const prevBox = activeBox - 1;
          const prevMax = getMaxQuestionsForSlotBox(prevBox);
          setActiveBox(prevBox);
          setActiveQuestion(prevMax);
          if (gameSlots[prevBox - 1]?.moduleType === 'frase_tempo') {
            setActivePhraseIndex(prevMax - 1);
          }
        }
      }
    }
  };

  // Ascolta l'evento di avanzamento dalla spiegazione del Box corrente alla Domanda / Manche 1
  useEffect(() => {
    const handleAdvanceEvent = () => {
      if (activeQuestion === 0) {
        if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
          handleCloseNadia();
        }
        setActiveQuestion(1);
        setIsBox1Transitioning(false);
      }
    };
    window.addEventListener('imperio-advance-to-q1', handleAdvanceEvent);
    return () => window.removeEventListener('imperio-advance-to-q1', handleAdvanceEvent);
  }, [activeQuestion, nadiaActive, handleCloseNadia, setIsBox1Transitioning]);

  return (
    <div className="flex flex-col h-screen w-full bg-[#121214] text-white overflow-hidden font-sans">
        {/* Navigation Header */}
        <header className="h-14 flex items-center px-6 border-b border-white/10 bg-[#18181b] shrink-0 justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onGoToSetup}
              className="text-xs font-semibold bg-white/10 hover:bg-white/15 px-3 py-1.5 rounded-lg border border-white/15 transition-all flex items-center gap-1.5 text-white"
            >
              ⚙️ Setup Pagina 0
            </button>
            <div className="h-4 w-px bg-white/15" />
            <h1 className="text-sm font-bold text-white tracking-wide">
              IMPERIO — Vista Sequenziale Squadre
            </h1>
            <div className="h-4 w-px bg-white/15" />
            <button
              type="button"
              onClick={triggerFadeOutBroadcast}
              className="px-2.5 py-1 text-[11px] font-semibold text-amber-400 bg-amber-950/20 hover:bg-amber-950/40 border border-amber-900/30 hover:border-amber-800/50 rounded-lg transition-all flex items-center gap-1 cursor-pointer"
              title="Sfuma gradualmente tutte le tracce audio attive"
            >
              🎵 Sfuma Audio
            </button>
            <button
              type="button"
              onClick={() => setShowLegend(true)}
              className="px-2.5 py-1 text-[11px] font-semibold text-blue-400 bg-blue-950/20 hover:bg-blue-950/40 border border-blue-900/30 hover:border-blue-800/50 rounded-lg transition-all flex items-center gap-1 cursor-pointer"
              title="Legenda dei tasti rapidi"
            >
              ⌨️ Legenda
            </button>
            <div className="h-4 w-px bg-white/15" />
            <button
              type="button"
              onClick={() => setShowIpadModal(true)}
              className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer ${
                ipadStatus.ipadConnected 
                  ? 'bg-emerald-600/10 hover:bg-emerald-600/20 border-emerald-500/30 text-emerald-400' 
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/70'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${ipadStatus.ipadConnected ? 'bg-emerald-500 animate-pulse' : 'bg-white/40'}`} />
              📱 iPad: {ipadStatus.ipadConnected ? `${ipadStatus.ipadCount} Connesso` : 'Disconnesso'}
            </button>
            <button
              type="button"
              onClick={() => setShowObsModal(true)}
              className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer active:scale-[0.97] ${
                obsState.recording
                  ? 'bg-rose-600/20 hover:bg-rose-600/30 border-rose-500/50 text-rose-200'
                  : obsState.connected || ipadStatus.broadcastConnected
                  ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-amber-300'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/75'
              }`}
              title="Apri Regia OBS, controllo remoto e coordinate Broadcast"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  obsState.recording
                    ? 'bg-rose-500 animate-pulse'
                    : obsState.connected || ipadStatus.broadcastConnected
                    ? 'bg-emerald-400 animate-pulse'
                    : 'bg-amber-400/70'
                }`}
              />
              {obsState.recording
                ? `REC ${formatObsDuration(obsHeaderDurationMs)}`
                : `🎥 OBS${ipadStatus.broadcastConnected ? ` (${ipadStatus.broadcastCount})` : ''}`}
            </button>
            {obsState.connected && obsState.scenes.length > 0 && (
              <div
                className="flex items-center gap-1 bg-black/40 p-0.5 rounded-lg border border-white/10"
                title="Cambio scena rapido OBS"
              >
                {obsState.scenes.slice(0, 3).map((sceneName) => {
                  const isActive = obsState.currentScene === sceneName;
                  return (
                    <button
                      key={sceneName}
                      type="button"
                      onClick={() => handleQuickObsScene(sceneName)}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold max-w-[104px] truncate cursor-pointer transition-all duration-150 active:scale-[0.97] ${
                        isActive
                          ? 'bg-amber-500 text-zinc-950 shadow-sm'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                      title={`Passa alla scena OBS: ${sceneName}`}
                    >
                      {sceneName}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="h-4 w-px bg-white/15" />
            <WebSerialManager activeSlideId={activeSlide.id} activeSlideType={activeSlide.type} />
          </div>

          {/* Active Box Selector (dinamico in base ai giochi configurati nel Setup) */}
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-[42vw]">
            {[0, ...gameSlots.map((_, idx) => idx + 1)].map((boxNum) => {
              const targetSlot = boxNum >= 1 ? gameSlots[boxNum - 1] : null;
              const targetMeta = targetSlot ? getModuleMeta(targetSlot.moduleType) : null;
              return (
                <button
                  key={boxNum}
                  type="button"
                  title={targetSlot ? `BOX ${boxNum} — ${targetSlot.titolo || targetMeta?.name}` : 'BOX 0 — Introduzione'}
                  onClick={() => {
                    blurFocusedButton();
                    if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                      handleCloseNadia();
                    } else {
                      stopNadiaAudio();
                      sendSerialReset();
                    }
                    setActiveBox(boxNum);
                    setActiveQuestion(boxNum === 0 ? 1 : 0);
                    if (targetSlot?.moduleType === 'frase_tempo') {
                      setActivePhraseIndex(0);
                    }
                  }}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all whitespace-nowrap cursor-pointer ${
                    activeBox === boxNum
                      ? 'bg-[#d24726] border-[#d24726] text-white shadow-lg shadow-[#d24726]/30'
                      : 'bg-white/5 border-white/10 text-white/60 hover:text-white hover:bg-white/10'
                  }`}
                >
                  BOX {boxNum}
                </button>
              );
            })}
          </div>
        </header>

        {/* Question Selector Sub-Header */}
        <div className="h-12 bg-[#1c1c21] border-b border-white/10 px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            {activeBox === 0 ? (
              <>
                <span className="text-xs font-semibold text-white/50">Fase Introduttiva:</span>
                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  {[
                    { q: 1, label: '🎭 #1 Scenetta' },
                    { q: 2, label: '🎞️ #2 Pre-Sigla' },
                    { q: 3, label: '🎵 #3 Sigla' },
                    { q: 4, label: '👥 #4 Presentazione Squadre' },
                    { q: 5, label: '🚨 #5 Prova Pulsantiera' },
                    { q: 6, label: '📢 #6 Spiegazione Fasi' },
                    { q: 7, label: '✨ #7 Introduzione Nadia' },
                  ].map((item) => (
                    <button
                      key={item.q}
                      type="button"
                      onClick={() => {
                        blurFocusedButton();
                        if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                          handleCloseNadia();
                        } else {
                          stopNadiaAudio();
                          sendSerialReset();
                        }
                        setActiveQuestion(item.q);
                      }}
                      className={`px-3 py-1 text-xs font-bold rounded-lg border transition-all ${
                        activeQuestion === item.q
                          ? 'bg-amber-500 text-black border-amber-400 shadow'
                          : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </>
            ) : activeModule === 'frase_tempo' ? (
              <>
                <span className="text-xs font-semibold text-white/50">Seleziona Frase:</span>
                <div className="flex items-center gap-1.5 overflow-x-auto py-1">
                  <button
                    type="button"
                    onClick={() => {
                      blurFocusedButton();
                      if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                        handleCloseNadia();
                      } else {
                        stopNadiaAudio();
                        sendSerialReset();
                      }
                      setActiveQuestion(0);
                    }}
                    className={`px-2.5 py-1 text-xs font-bold rounded-md flex items-center gap-1 transition-all ${
                      activeQuestion === 0
                        ? 'bg-indigo-600 text-white border border-indigo-400 shadow'
                        : 'bg-white/5 hover:bg-white/10 text-indigo-300 border border-white/10'
                    }`}
                    title="Mappa dell'Isola e Video Spiegazione prima delle frasi"
                  >
                    <span>🗺️ Mappa & Spiegazione</span>
                  </button>
                  {Array.from({ length: maxQuestionsForBox }, (_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        blurFocusedButton();
                        if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                          handleCloseNadia();
                        } else {
                          stopNadiaAudio();
                          sendSerialReset();
                        }
                        setActivePhraseIndex(idx);
                        setActiveQuestion(idx + 1);
                      }}
                      className={`w-7 h-7 text-xs font-bold rounded-md flex items-center justify-center transition-all ${
                        activeQuestion === idx + 1
                          ? 'bg-amber-500 text-black shadow'
                          : 'bg-white/5 hover:bg-white/10 text-white/70 border border-white/5'
                      }`}
                    >
                      #{idx + 1}
                    </button>
                  ))}
                </div>
              </>
            ) : activeModule === 'finale_squadre' ? (
              <>
                <span className="text-xs font-semibold text-white/50">Fase Finale:</span>
                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  <button
                    type="button"
                    onClick={() => {
                      blurFocusedButton();
                      if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                        handleCloseNadia();
                      } else {
                        stopNadiaAudio();
                        sendSerialReset();
                      }
                      setActiveQuestion(0);
                    }}
                    className={`px-2.5 py-1 text-xs font-bold rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                      activeQuestion === 0
                        ? 'bg-indigo-600 text-white border border-indigo-400 shadow'
                        : 'bg-white/5 hover:bg-white/10 text-indigo-300 border border-white/10'
                    }`}
                    title="Mappa dell'Isola e Spiegazione della Finale"
                  >
                    <span>🗺️ Mappa & Spiegazione</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      blurFocusedButton();
                      if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                        handleCloseNadia();
                      } else {
                        stopNadiaAudio();
                        sendSerialReset();
                      }
                      setActiveQuestion(1);
                    }}
                    className={`px-3 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      activeQuestion === 1
                        ? 'bg-amber-500 text-black border-amber-400 shadow'
                        : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                    }`}
                  >
                    ⚔️ #1 Scontro Finale
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      blurFocusedButton();
                      if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                        handleCloseNadia();
                      } else {
                        stopNadiaAudio();
                        sendSerialReset();
                      }
                      setActiveQuestion(2);
                    }}
                    className={`px-3 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      activeQuestion === 2
                        ? 'bg-amber-500 text-black border-amber-400 shadow'
                        : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                    }`}
                    title="Titoli di Coda (automatici o video)"
                  >
                    🎬 #2 Titoli di Coda
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="text-xs font-semibold text-white/50">Seleziona Domanda:</span>
                <div className="flex items-center gap-1.5 overflow-x-auto py-1">
                  <button
                    type="button"
                    onClick={() => {
                      blurFocusedButton();
                      if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                        handleCloseNadia();
                      } else {
                        stopNadiaAudio();
                        sendSerialReset();
                      }
                      setActiveQuestion(0);
                    }}
                    className={`px-2.5 py-1 text-xs font-bold rounded-md flex items-center gap-1 transition-all ${
                      activeQuestion === 0
                        ? 'bg-indigo-600 text-white border border-indigo-400 shadow'
                        : 'bg-white/5 hover:bg-white/10 text-indigo-300 border border-white/10'
                    }`}
                    title="Mappa dell'Isola e Video Spiegazione del gioco prima della domanda #1"
                  >
                    <span>🗺️ Mappa & Spiegazione</span>
                  </button>
                  {Array.from({ length: maxQuestionsForBox }, (_, i) => i + 1).map((qNum) => (
                    <button
                      key={qNum}
                      type="button"
                      onClick={() => {
                        blurFocusedButton();
                        if (nadiaActive || localStorage.getItem('playstate_nadia_active') === 'true') {
                          handleCloseNadia();
                        } else {
                          stopNadiaAudio();
                          sendSerialReset();
                        }
                        setActiveQuestion(qNum);
                      }}
                      className={`w-7 h-7 text-xs font-bold rounded-md flex items-center justify-center transition-all ${
                        activeQuestion === qNum
                          ? 'bg-amber-500 text-black shadow'
                          : 'bg-white/5 hover:bg-white/10 text-white/70 border border-white/5'
                      }`}
                    >
                      #{qNum}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrev}
              disabled={activeBox === 0 && activeQuestion === 1}
              className="px-3 py-1 text-xs font-semibold bg-white/10 hover:bg-white/15 disabled:opacity-30 rounded text-white border border-white/10 transition-all cursor-pointer"
            >
              ◀ Precedente
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={(activeBox >= totalBoxes && totalBoxes > 0 && activeQuestion >= maxQuestionsForBox) || (activeBox === 0 && totalBoxes === 0 && activeQuestion >= 7)}
              className="px-4 py-1 text-xs font-bold bg-[#d24726] hover:bg-[#e85a38] disabled:opacity-30 rounded text-white shadow transition-all cursor-pointer"
            >
              {activeBox === 0
                ? 'Prossimo Passaggio ▶'
                : activeModule === 'finale_squadre' && activeQuestion === 1
                ? 'Titoli di Coda ▶'
                : activeModule === 'finale_squadre' && activeQuestion === 2
                ? 'Fine Serata 🎬'
                : activeQuestion === 0
                ? 'Inizia Gioco (Domanda #1) ▶'
                : 'Prossima Domanda ▶'}
            </button>
          </div>
        </div>

        {/* Main 16:9 Viewport Area */}
        <div className={`flex-1 gap-4 p-4 min-h-0 bg-[#0d0d0f] ${maximizedPanel === 'none' ? 'grid grid-cols-1 lg:grid-cols-2' : 'flex'}`}>
          {(maximizedPanel === 'none' || maximizedPanel === 'left') && (
            <PresenterPreviewPanel
              title={(() => {
                if (activeBox === 0) {
                  if (activeQuestion === 1) return 'BOX 0 — 1. Scenetta (Regolamento & Delta Punti)';
                  if (activeQuestion === 2) return 'BOX 0 — 2. Video Pre-Sigla';
                  if (activeQuestion === 3) return 'BOX 0 — 3. Video Sigla Ufficiale';
                  if (activeQuestion === 4) return 'BOX 0 — 4. Presentazione Squadre & Coppa';
                  if (activeQuestion === 5) return 'BOX 0 — 5. Prova Pulsantiera';
                  if (activeQuestion === 6) return 'BOX 0 — 6. Spiegazione Fasi Quiz';
                  if (activeQuestion === 7) return 'BOX 0 — 7. Introduzione Nadia';
                  return `BOX 0 — Passaggio #${activeQuestion}`;
                }
                if (activeQuestion === 0) {
                  const slotTitle = activeSlot?.titolo || (activeSlot ? getModuleMeta(activeSlot.moduleType).name : '');
                  return `BOX ${activeBox} — 🗺️ Mappa & Spiegazione (${slotTitle})`;
                }
                if (activeModule === 'frase_tempo') {
                  return `BOX ${activeBox} — Frase #${activeQuestion}`;
                }
                if (activeModule === 'password') {
                  return `BOX ${activeBox} — Manche #${activeQuestion}`;
                }
                if (activeModule === 'cruciverba') {
                  return `BOX ${activeBox} — Cruciverba Livello #${activeQuestion}`;
                }
                if (activeModule === 'finale_squadre') {
                  if (activeQuestion === 2) {
                    return `BOX ${activeBox} — 🎬 #2 Titoli di Coda`;
                  }
                  return `BOX ${activeBox} — ${activeSlot?.titolo || 'Scontro Finale'}`;
                }
                return `BOX ${activeBox} — Domanda #${activeQuestion}`;
              })()}
              onToggleMaximize={() => setMaximizedPanel(maximizedPanel === 'left' ? 'none' : 'left')}
              isMaximized={maximizedPanel === 'left'}
              footer={
                (nadiaActive || maxActive || nadiaQuestionForCurrentSlot || isMaxForCurrentSlot) ? (
                  maxActive && !nadiaActive ? (
                    <div className="bg-[#151b26]/95 border border-cyan-400/40 rounded-2xl px-4 py-2.5 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 flex-wrap max-w-2xl w-full">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                          <span>🎬</span> Max
                        </span>
                        <span className="text-[11px] text-white/50 hidden sm:inline">
                          Schermata attiva sullo schermo pubblico
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCloseMax}
                          className="px-2.5 py-1 text-xs font-bold rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 transition-all flex items-center gap-1 cursor-pointer"
                          title="Chiudi Max e torna alla domanda (Esc)"
                        >
                          <span>✕ Chiudi Max</span>
                        </button>
                      </div>
                    </div>
                  ) : !nadiaActive ? (
                    <div className="flex items-center gap-3 flex-wrap">
                      {nadiaQuestionForCurrentSlot && (
                        <button
                          type="button"
                          onClick={handleTriggerNadia}
                          className="px-5 py-2 text-xs font-black rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-400 hover:via-orange-400 hover:to-rose-400 text-black shadow-lg shadow-amber-500/30 border border-amber-300 transition-all flex items-center gap-2 cursor-pointer transform hover:scale-[1.02] active:scale-[0.98] animate-pulse"
                        >
                          <span className="text-sm">✨</span>
                          <span>Richiama Mille e una Nadia</span>
                        </button>
                      )}
                      {isMaxForCurrentSlot && (
                        <button
                          type="button"
                          onClick={handleTriggerMax}
                          className="px-5 py-2 text-xs font-black rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:from-cyan-300 hover:via-sky-300 hover:to-indigo-300 text-slate-950 shadow-lg shadow-cyan-500/30 border border-cyan-200 transition-all flex items-center gap-2 cursor-pointer transform hover:scale-[1.02] active:scale-[0.98] animate-pulse"
                          title="Mostra la schermata Max sullo schermo pubblico"
                        >
                          <span className="text-sm">🎬</span>
                          <span>Max</span>
                        </button>
                      )}
                      {nadiaAudioPlaying && (
                        <button
                          type="button"
                          onClick={stopNadiaAudio}
                          className="px-3 py-2 text-xs font-bold rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 transition-all flex items-center gap-1.5 cursor-pointer"
                          title="Ferma musica sigla Nadia"
                        >
                          <span>⏹ Ferma Sigla</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="bg-[#18181b]/95 border border-white/20 rounded-2xl p-2.5 shadow-2xl backdrop-blur-md flex flex-col gap-2 max-w-2xl w-full">
                      {/* Sezione Stato / Prenotazione / Assegnazione */}
                      {nadiaBookedTeam !== null && nadiaAssignedTeam === null ? (
                        /* Squadra Prenotata al Buzzer */
                        <div className="flex items-center justify-between gap-3 bg-white/5 border border-white/10 px-3 py-1.5 rounded-xl">
                          <div className="flex items-center gap-2">
                            <span className="text-base animate-pulse">⚡</span>
                            <span className={`text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
                              nadiaBookedTeam === 1
                                ? 'bg-red-500/20 text-red-300 border-red-500/50'
                                : nadiaBookedTeam === 2
                                ? 'bg-blue-500/20 text-blue-300 border-blue-500/50'
                                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                            }`}>
                              {teamNames[nadiaBookedTeam - 1] || `Squadra ${nadiaBookedTeam}`} Prenotata
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {/* Tasto Risposta Corretta: la squadra prenotata riceve i punti e vince */}
                            <button
                              type="button"
                              onClick={() => handleAssignNadiaPoints(nadiaBookedTeam)}
                              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-lg shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>✓ Risposta Corretta</span>
                            </button>

                            {/* Tasto Errata / Annulla Prenotazione */}
                            <button
                              type="button"
                              onClick={() => handleCancelNadiaBooking(true)}
                              className="px-2.5 py-1 bg-red-600/30 hover:bg-red-600 text-red-200 hover:text-white border border-red-500/40 text-xs font-bold rounded-lg transition-all flex items-center gap-1 cursor-pointer"
                              title="Risposta errata: mostra X di errore e annulla la prenotazione (Esc / E / X)"
                            >
                              <span>✕ Risposta Errata / Sblocca</span>
                              <kbd className="text-[9px] bg-black/40 px-1 py-0.5 rounded opacity-70">Esc</kbd>
                            </button>
                          </div>
                        </div>
                      ) : nadiaAssignedTeam !== null ? (
                        /* Risposta Convalidata */
                        <div className="flex items-center justify-between gap-3 bg-emerald-950/40 border border-emerald-500/40 px-3 py-1.5 rounded-xl">
                          <div className="flex items-center gap-2">
                            <span className="text-base">🏆</span>
                            <span className="text-xs font-black text-emerald-300 uppercase tracking-wider">
                              Risposta Corretta Convalidata (+1.000 pt): {teamNames[nadiaAssignedTeam - 1] || `Squadra ${nadiaAssignedTeam}`}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {setupState.nadia?.canzoneStacchetto && (
                              <button
                                type="button"
                                onClick={toggleNadiaVictoryAudio}
                                className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                                  nadiaAudioPlaying
                                    ? 'bg-emerald-500/30 text-emerald-200 border-emerald-400 animate-pulse'
                                    : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
                                }`}
                                title="Riascolta o metti in pausa lo stacchetto di vittoria"
                              >
                                <span>{nadiaAudioPlaying ? '⏸ Pausa Vittoria' : '🎵 Canzone Vittoria'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleResetNadiaPoints}
                              className="px-2.5 py-1 text-white/50 hover:text-red-400 bg-white/5 hover:bg-white/10 rounded-lg text-xs font-bold uppercase transition-all cursor-pointer"
                            >
                              ↩ Annulla
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {/* Barra Inferiore Controlli (Rivelazione risposte, Soluzione, Stacchetto, Chiudi) */}
                      <div className={`flex items-center justify-between gap-2 flex-wrap ${
                        (nadiaBookedTeam !== null && nadiaAssignedTeam === null) || nadiaAssignedTeam !== null
                          ? 'pt-1 border-t border-white/10'
                          : ''
                      }`}>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-black text-amber-300 uppercase tracking-wider flex items-center gap-1 mr-1">
                            <span>✨</span> Mille e una Nadia
                          </span>

                          {/* Pulsante Mostra / Nascondi Risposte A, B, C */}
                          {nadiaStep === 0 ? (
                            <button
                              type="button"
                              onClick={() => setNadiaStep(1)}
                              className="px-3 py-1 text-xs font-black rounded-lg bg-gradient-to-r from-amber-400 to-yellow-300 hover:from-amber-300 hover:to-yellow-200 text-black shadow-lg shadow-amber-500/40 border border-amber-300 transition-all flex items-center gap-1.5 cursor-pointer animate-pulse"
                              title="Mostra le 3 opzioni di risposta contemporaneamente (Freccia Destra ▶)"
                            >
                              <span>▶ Mostra Risposte A, B, C</span>
                              <kbd className="text-[10px] bg-black/40 text-white px-1.5 py-0.5 rounded">▶</kbd>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setNadiaStep(0)}
                              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-white/10 hover:bg-white/15 text-white/70 border border-white/15 transition-all flex items-center gap-1 cursor-pointer"
                              title="Torna a mostrare solo la domanda (Freccia Sinistra ◀)"
                            >
                              <span>◀ Solo Domanda</span>
                              <kbd className="text-[9px] bg-black/40 px-1 py-0.5 rounded">◀</kbd>
                            </button>
                          )}

                          {/* Tasto Svela Soluzione */}
                          <button
                            type="button"
                            onClick={() => setNadiaSolutionShown((prev) => !prev)}
                            className={`px-3 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer ${
                              nadiaSolutionShown
                                ? 'bg-emerald-600 text-white border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.5)]'
                                : 'bg-white/5 hover:bg-white/10 text-white/80 border-white/10'
                            }`}
                          >
                            <span>{nadiaSolutionShown ? '✓ Risposta Svelata' : '👁️ Svela Risposta Corretta'}</span>
                            <kbd className="text-[9px] bg-black/40 px-1 py-0.5 rounded border border-white/20">S</kbd>
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          {/* Tasto Riascolta / Pausa Stacchetto */}
                          {setupState.nadia?.musicaStacchetto && (
                            <button
                              type="button"
                              onClick={toggleNadiaJingle}
                              className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                                nadiaAudioPlaying
                                  ? 'bg-amber-500/30 text-amber-200 border-amber-400 animate-pulse'
                                  : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                              }`}
                              title="Riproduci o metti in pausa lo stacchetto musicale (M)"
                            >
                              <span>{nadiaAudioPlaying ? '⏸ Pausa Stacchetto' : '🎵 Stacchetto'}</span>
                              <kbd className="text-[9px] bg-black/40 px-1 py-0.5 rounded opacity-70">M</kbd>
                            </button>
                          )}

                          {/* Tasto Chiudi Nadia */}
                          <button
                            type="button"
                            onClick={handleCloseNadia}
                            className="px-2.5 py-1 text-xs font-bold rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 transition-all flex items-center gap-1 cursor-pointer"
                            title="Chiudi Mille e una Nadia e torna al gioco (Esc)"
                          >
                            <span>✕ Chiudi Nadia</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                ) : null
              }
            >
              <SlideCanvas
                slide={
                  activeSlide.type === 'password_squadre'
                    ? { ...activeSlide, type: 'password_prescelti' }
                    : activeSlide
                }
                interactive
                viewportMode="none"
                nadiaSetup={setupState.nadia}
                nadiaActiveOverride={nadiaActive}
                maxSetup={effectiveMaxSetup}
                maxActiveOverride={maxActive}
                teamNames={teamNames}
                isPresenter={true}
                onNadiaOptionClick={handleNadiaOptionClick}
              />
            </PresenterPreviewPanel>
          )}

          {(maximizedPanel === 'none' || maximizedPanel === 'right') && (
            <PresenterPreviewPanel
              title={scoresPanelTab === 'scores' ? 'Punteggi & Classifica Squadre' : 'Console DJ Launchpad'}
              headerLeft={
                <button
                  type="button"
                  onClick={() => setScoresPanelTab(scoresPanelTab === 'scores' ? 'launchpad' : 'scores')}
                  className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded border transition-all cursor-pointer active:scale-95 flex items-center gap-1.5 shadow-sm ${
                    scoresPanelTab === 'scores'
                      ? 'text-cyan-300 hover:text-white bg-cyan-500/15 hover:bg-cyan-500/30 border-cyan-500/30'
                      : 'text-amber-300 hover:text-white bg-amber-500/15 hover:bg-amber-500/30 border-amber-500/30'
                  }`}
                  title={scoresPanelTab === 'scores' ? 'Passa alla console Launchpad DJ' : 'Torna ai Punteggi Squadre'}
                >
                  <span>{scoresPanelTab === 'scores' ? '🎛️' : '🏆'}</span>
                  <span>{scoresPanelTab === 'scores' ? 'LAUNCHPAD' : 'PUNTEGGI'}</span>
                </button>
              }
              contentMode={scoresPanelTab === 'launchpad' ? 'fill' : 'fit'}
              onToggleMaximize={() => setMaximizedPanel(maximizedPanel === 'right' ? 'none' : 'right')}
              isMaximized={maximizedPanel === 'right'}
            >
              {scoresPanelTab === 'scores' ? (
                <ClassificaGenerale_Board />
              ) : (
                <DjLaunchpadPanel onBackToScores={() => setScoresPanelTab('scores')} />
              )}
            </PresenterPreviewPanel>
          )}
        </div>

        {showLegend && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#1e1e24] border border-white/10 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <header className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#282830]">
              <div className="flex items-center gap-2">
                <span className="text-xl">⌨️</span>
                <h2 className="text-lg font-bold text-white tracking-wide">Legenda Tasti Rapidi e Scorciatoie</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowLegend(false)}
                className="text-white/60 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-all text-sm font-semibold cursor-pointer"
              >
                Chiudi ✕
              </button>
            </header>
            
            <div className="p-6 overflow-y-auto space-y-6 text-sm text-white/80">
              <p className="text-xs text-white/50 border-b border-white/5 pb-2">
                Le scorciatoie da tastiera vengono catturate nella schermata del Relatore (purché non si stia digitando in un campo di testo) e inoltrate automaticamente allo Schermo Pubblico.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Gruppo 1: Comandi Generali */}
                <div className="space-y-3 bg-white/5 p-4 rounded-xl border border-white/5">
                  <h3 className="text-xs font-black uppercase text-amber-400 tracking-wider flex items-center gap-1.5">
                    ⚙️ Controlli Generali (Tutti i Giochi)
                  </h3>
                  <ul className="space-y-2.5">
                    <li className="flex items-start justify-between gap-4">
                      <span>Mostra Soluzione / Auto-svelamento</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">S</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Mostra Soluzione / Salta Step</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">Invio</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Segnala Errore (Effetto Scossa)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">E</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Segnala Errore (Alternativo)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">X</kbd>
                    </li>
                  </ul>
                </div>

                {/* Gruppo 2: Box 1 (Musica & Immagine) */}
                <div className="space-y-3 bg-white/5 p-4 rounded-xl border border-white/5">
                  <h3 className="text-xs font-black uppercase text-blue-400 tracking-wider flex items-center gap-1.5">
                    🎵 Box 1 — Musica & Immagine
                  </h3>
                  <ul className="space-y-2.5">
                    <li className="flex items-start justify-between gap-4">
                      <span>Avanza step (rivela indizio/strumento/tassello)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">▶ Freccia Destra</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Regredisci step (nascondi/annulla)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">◀ Freccia Sinistra</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Riproduci/Pausa audio di sottofondo (Immagine)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">M</kbd>
                    </li>
                  </ul>
                </div>

                {/* Gruppo 3: Box 2 (Classifica & Classifica Musicale) */}
                <div className="space-y-3 bg-white/5 p-4 rounded-xl border border-white/5">
                  <h3 className="text-xs font-black uppercase text-green-400 tracking-wider flex items-center gap-1.5">
                    📊 Box 2 — Classifiche
                  </h3>
                  <ul className="space-y-2.5">
                    <li className="flex items-start justify-between gap-4">
                      <span>Rivela indizio specifico (1 a 9) e assegna punti</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">1 - 9</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Rivela indizio 10 e assegna punti</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">0</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Mostra/Nascondi Titolo o Argomento</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">T</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Play/Pause audio (Classifica) o Riavvia stems (Musicale)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">M</kbd>
                    </li>
                  </ul>
                </div>

                {/* Gruppo 4: Gioco 4 Frase Tempo */}
                <div className="space-y-3 bg-white/5 p-4 rounded-xl border border-white/5">
                  <h3 className="text-xs font-black uppercase text-amber-400 tracking-wider flex items-center gap-1.5">
                    🔤 Box 4 — Frase con Tempo
                  </h3>
                  <ul className="space-y-2.5">
                    <li className="flex items-start justify-between gap-4">
                      <span>Inserisci lettera nella frase</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">A - Z</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Scopri soluzione (Vittoria asta)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">Invio</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Segnala Errore squadra (Bonus agli altri)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">\</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Scorri asta da sx a dx (15 → 1) / Aggiudica</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">◀ ▶ / Invio</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Resetta frase corrente</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">Canc / Backspace</kbd>
                    </li>
                  </ul>
                </div>

                {/* Gruppo 5: Altri moduli */}
                <div className="space-y-3 bg-white/5 p-4 rounded-xl border border-white/5">
                  <h3 className="text-xs font-black uppercase text-purple-400 tracking-wider flex items-center gap-1.5">
                    🧩 Box 3 Password & Altri Moduli
                  </h3>
                  <ul className="space-y-2.5">
                    <li className="flex items-start justify-between gap-4">
                      <span>Seleziona bussolotto (Password Squadre)</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">1 - 5</kbd>
                    </li>
                    <li className="flex items-start justify-between gap-4">
                      <span>Avvia/Ferma musica di sottofondo</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-white rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">M</kbd>
                    </li>
                  </ul>
                </div>

                {/* Gruppo 6: Mille e una Nadia */}
                <div className="space-y-3 bg-gradient-to-br from-amber-500/10 to-orange-500/10 p-4 rounded-xl border border-amber-500/20 md:col-span-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black uppercase text-amber-300 tracking-wider flex items-center gap-1.5">
                      ✨ Mille e una Nadia (Risposta Esatta: SEMPRE 1.000 pt)
                    </h3>
                    <span className="text-[10px] font-bold text-amber-300/80 bg-amber-400/20 px-2 py-0.5 rounded-full border border-amber-400/30">
                      Buzzer Hardware ESP32 & iPad abilitati
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="flex items-center justify-between gap-2 bg-black/30 p-2.5 rounded-lg border border-white/5">
                      <span className="text-xs">Prenota Squadra</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-amber-300 rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">1 - 3</kbd>
                    </div>
                    <div className="flex items-center justify-between gap-2 bg-black/30 p-2.5 rounded-lg border border-white/5">
                      <span className="text-xs">Svela Risposta Corretta</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-amber-300 rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">S / Invio</kbd>
                    </div>
                    <div className="flex items-center justify-between gap-2 bg-black/30 p-2.5 rounded-lg border border-white/5">
                      <span className="text-xs">Sblocca Buzzer / Errata</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-amber-300 rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">Esc / Canc</kbd>
                    </div>
                    <div className="flex items-center justify-between gap-2 bg-black/30 p-2.5 rounded-lg border border-white/5">
                      <span className="text-xs">Riascolta Stacchetto</span>
                      <kbd className="px-2 py-0.5 bg-neutral-800 text-amber-300 rounded border border-neutral-700 text-xs font-mono font-bold shrink-0">M</kbd>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            
            <footer className="px-6 py-4 border-t border-white/10 bg-[#19191e] flex justify-end">
              <button
                type="button"
                onClick={() => setShowLegend(false)}
                className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold rounded-lg transition-all cursor-pointer shadow-lg shadow-blue-500/10"
              >
                Ho Capito
              </button>
            </footer>
          </div>
        </div>
      )}

      {showIpadModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#1e1e24] border border-white/10 rounded-2xl w-full max-w-md flex flex-col shadow-2xl overflow-hidden p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <span>📱</span> Connessione iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIpadModal(false)}
                className="text-white/60 hover:text-white text-sm font-semibold cursor-pointer"
              >
                Chiudi ✕
              </button>
            </div>

            <div className="flex flex-col items-center text-center space-y-4">
              <p className="text-xs text-white/60">
                Inquadra questo QR Code con la fotocamera dell'iPad (o di un altro dispositivo) connesso alla stessa rete Wi-Fi del Mac.
              </p>

              {qrCodeDataUrl ? (
                <div className="bg-white p-4 rounded-xl shadow-inner border border-white/15">
                  <img src={qrCodeDataUrl} alt="QR Code per iPad" className="w-48 h-48" />
                </div>
              ) : (
                <div className="w-48 h-48 flex items-center justify-center bg-slate-800 rounded-xl text-xs text-white/40">
                  Generazione QR Code...
                </div>
              )}

              <div className="w-full bg-slate-800 p-3 rounded-lg border border-slate-700">
                <span className="text-[10px] text-white/40 uppercase block mb-1 font-black">URL del Server</span>
                <code className="text-xs text-yellow-400 font-mono select-all break-all">
                  {serverUrl ? `${serverUrl}/?mode=ipad` : 'Ricerca in corso...'}
                </code>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className={`w-2.5 h-2.5 rounded-full ${ipadStatus.ipadConnected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                <span className="text-white/70">
                  Stato: {ipadStatus.ipadConnected ? `Connesso (${ipadStatus.ipadCount} dispositivo/i)` : 'Nessun iPad rilevato'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIpadModal(false)}
              className="mt-6 w-full py-2.5 bg-slate-700 hover:bg-slate-650 text-white text-xs font-bold rounded-lg transition-all cursor-pointer"
            >
              Fatto
            </button>
          </div>
        </div>
      )}

      <ObsBroadcastModal
        isOpen={showObsModal}
        onClose={() => setShowObsModal(false)}
        broadcastConnected={ipadStatus.broadcastConnected}
        broadcastCount={ipadStatus.broadcastCount}
        obsState={obsState}
        onObsStateChange={setObsState}
        fallbackServerUrl={serverUrl}
      />
    </div>
  );
}

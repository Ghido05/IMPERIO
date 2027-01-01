import React, { useState, useEffect } from 'react';
import { assetUrl, idbNameCache, findKnownPublicAsset, sanitizeSetupStateWithKnownAssets } from '../lib/assetUrl';
import { saveSetupStateDb, loadSetupStateDb } from '../lib/quizDb';
import { createDefaultFraseTempoItem, isPhraseLetterToken, normalizeFraseTempoItem, parsePhraseTokens, type FraseTempoItem } from '../lib/fraseTempoUtils';
import {
  NADIA_LETTERS,
  buildNadiaCardsPrintHtml,
  cycleSingleNadiaOrder,
  generateRandomNadiaOrder,
  getDeterministicNadiaOrder,
  getNadiaCorrectLetter,
  getNadiaOrderedOptions,
  getNadiaQuestionOrder,
  isValidNadiaOrder,
  shuffleAllNadiaOrders,
  type NadiaAnswerOrder,
} from '../lib/nadiaUtils';
import { buildPasswordCardsPrintHtml } from '../lib/passwordUtils';
import { buildCheckPdfHtml } from '../lib/checkPdfUtils';
import ScalettaSerataBox from '../components/ScalettaSerataBox';
import type { ScalettaConfig } from '../lib/scalettaUtils';
import EditionsManagerModal, { type CreateEditionFormPayload } from '../components/EditionsManagerModal';
import GameSlotPickerModal from '../components/GameSlotPickerModal';
import CruciverbaSlotEditor from '../components/CruciverbaSlotEditor';
import CustomQuizSlotEditor from '../components/CustomQuizSlotEditor';
import BattagliaNavaleSlotEditor from '../components/BattagliaNavaleSlotEditor';
import { formatEditionBytes, type EditionMeta } from '../lib/editionTypes';
import { buildBlankEditionConfig, buildTemplateEditionConfig } from '../lib/editionTemplates';
import {
  applyGameSlotsToState,
  countSlotFilledQuestions,
  createGameSlotFromCatalog,
  getModuleMeta,
  getSlotQuestionCount,
  reorderGameSlotsInState,
  resolveGameSlots,
  type GameSlot,
} from '../lib/gameRegistry';

// Data types for Box 1 (Gioco 1)
export interface Gioco1CanzoneData {
  audioFiles: string[]; // 5 mp3 file paths / base64
  indizi: string[];     // 4 text clues
  soluzioneAudio: string; // mp3 solution
  titolo: string;       // title
  anno: string;         // release year
}

export interface Gioco1ImmagineData {
  immagineJpg: string;   // jpg image url / base64
  indizi: string[];      // 4 text clues
  confermaAudio: string; // confirmation audio mp3
  categoria?: string;    // categoria
  soluzione: string;     // solution text
  grigliaSeme?: number;  // seed per la generazione deterministica della griglia
}

export interface Gioco1Question {
  tipo: 'canzone' | 'immagine';
  canzone: Gioco1CanzoneData;
  immagine: Gioco1ImmagineData;
  sfondo?: string;
  notePresentatore?: string;
}

// Data types for Box 2 (Gioco 2)
export interface Gioco2CanzoneData {
  domanda: string;      // domanda mostrata nella forma viola sopra la lista
  audioFiles: string[]; // 7 mp3 files for instruments
  risposte: string[];   // 7 answers list
  indizi: string[];     // clues / text list
  soluzioneAudio: string; // solution mp3
  titolo: string;       // title
  artista: string;      // artist
  info: string;         // info details
}

export interface Gioco2ImmagineData {
  domanda: string;      // domanda mostrata nella forma viola sopra la lista
  categoria?: string;    // categoria dell'immagine (es. Animale, Monumento, ...)
  lista10: string[];     // 10 answers/clues list
  immagineJpg: string;   // jpg image
  soluzioneAudio: string; // solution mp3
  soluzioneTesto: string; // solution text
}

export interface Gioco2Question {
  tipo: 'canzone' | 'immagine';
  canzone: Gioco2CanzoneData;
  immagine: Gioco2ImmagineData;
  sfondo?: string;
  notePresentatore?: string;
}

export interface Box0ScenettaSetup {
  sfondo?: string;
  titolo?: string;
  sottotitolo?: string;
  testo?: string;
  notePresentatore?: string;
}

export interface Box0PresentazioneSquadreSetup {
  titolo?: string;
  sottotitolo?: string;
  sfondo?: string;
  musicaIngresso?: string;
  notePresentatore?: string;
}

export interface Box0ProvaPulsantieraSetup {
  titolo?: string;
  sottotitolo?: string;
  sfondo?: string;
  notePresentatore?: string;
}

export interface Box0IntroduzioneNadiaSetup {
  titolo?: string;
  sottotitolo?: string;
  video?: string;
  sfondo?: string;
  audioStacchetto?: string;
  audioSpiegazione?: string;
  notePresentatore?: string;
}

export interface Box0Setup {
  scenetta: Box0ScenettaSetup;
  videoPreSigla?: string;
  videoPreSiglaNote?: string;
  videoSigla?: string;
  videoSiglaNote?: string;
  presentazioneSquadre?: Box0PresentazioneSquadreSetup;
  provaPulsantiera?: Box0ProvaPulsantieraSetup;
  introduzioneNadia?: Box0IntroduzioneNadiaSetup;
  sfondoSpiegazione?: string;
  videoSpiegazione?: string;
  audioSpiegazione?: string;
  fase1Titolo?: string;
  fase2Titolo?: string;
  fase3Titolo?: string;
  gioco1Titolo?: string;
  gioco2Titolo?: string;
  gioco3Titolo?: string;
  gioco4Titolo?: string;
  gioco5Titolo?: string;
}

export type TempoDomandaGioco5 = 'presente' | 'passato' | 'futuro';

export interface Gioco5DomandaItem {
  numero: number;
  tempo: TempoDomandaGioco5;
  testo: string;
  risposta: string;
}

export interface TitoliDiCodaSection {
  id: string;
  ruolo: string;
  nomi: string; // Un nome per riga
}

export interface TitoliDiCodaSetup {
  modalita: 'auto' | 'video';
  videoUrl?: string;
  titolo?: string;
  sottotitolo?: string;
  sfondo?: string; // Vuoto = sfondo nero cinematografico
  oscuramentoSfondo?: number; // 0..92%
  audioUrl?: string;
  velocita?: 'lenta' | 'normale' | 'veloce';
  fraseFinale?: string;
  sezioni: TitoliDiCodaSection[];
}

export interface Gioco5Setup {
  titolo: string;
  sottotitolo?: string;
  sfondoGenerale?: string;
  numeroDomande?: number;
  domande?: Gioco5DomandaItem[];
  notePresentatore?: string;
  videoSpiegazione?: string;
  sfondoSpiegazione?: string;
  audioSpiegazione?: string;
  audioTransizione?: string;
  audioCoppa?: string;
  titoliDiCoda?: TitoliDiCodaSetup;
}

export interface BoxGenericSetup {
  titolo: string;
  note: string;
}

export interface PunteggiSetup {
  sfondo?: string;
  nomiSquadre: string[];
  iconeBonus?: string[];
}

/** Una parola di squadra del Gioco 3 */
export interface Gioco3TeamWord {
  parola: string;
  indizi?: [string, string];
}

/** Una domanda/manche del Gioco 3 (Password) */
export interface Gioco3Question {
  sfondo: string;
  musicaIntro?: string;
  squadra1: [Gioco3TeamWord, Gioco3TeamWord, Gioco3TeamWord];
  squadra2: [Gioco3TeamWord, Gioco3TeamWord, Gioco3TeamWord];
  squadra3: [Gioco3TeamWord, Gioco3TeamWord, Gioco3TeamWord];
  parolaBomba: string;
  /** Come password `altre[1..]` — 2 parole nulle */
  paroleNulle: [string, string];
  /** 14 parole di suggerimento per tutta la manche */
  suggerimenti: string[];
  bussolotti?: {
    immagine_premio: string;
    immagine_premio_squadra1?: string;
    immagine_premio_squadra2?: string;
    immagine_premio_squadra3?: string;
    schede_2_posto: ('bonus' | 'vuoto' | '2000')[];
    schede_3_posto: ('bonus' | 'vuoto' | '2000' | '1000')[];
  };
  notePresentatore?: string;
}

export interface Gioco4Setup {
  titolo?: string;
  sottotitolo?: string;
  note?: string;
  frasi: FraseTempoItem[];
  sfondoGenerale?: string;
  notePresentatore?: string;
  videoSpiegazione?: string;
  sfondoSpiegazione?: string;
  audioSpiegazione?: string;
  audioTransizione?: string;
}

export interface NadiaQuestionItem {
  id: string;
  domanda: string;
  rispostaCorretta: string; // Opzione 1 (corretta)
  risposta2: string; // Opzione 2 errata
  risposta3: string; // Opzione 3 errata
  targetBox: number; // 1..5
  targetQuestion: number; // numero domanda o frase nel box
  ordineRisposte?: NadiaAnswerOrder; // Ordine fisso delle 3 risposte [origIdxA, origIdxB, origIdxC]
  notePresentatore?: string; // Note per il presentatore (visibili solo nel PDF riepilogo)
}

export interface NadiaSetup {
  sfondo: string; // Sfondo unico per tutte le domande (o segue la mappa)
  musicaStacchetto: string; // Stacchetto di ingresso e uscita
  canzoneStacchetto?: string; // Stacchetto/Canzone vittoria quando una squadra indovina
  domande: NadiaQuestionItem[]; // Domande configurate
}

export interface MaxSetup {
  targetBox: number; // 1..5 (default: 2)
  targetQuestion: number; // numero domanda o frase nel box (default: 3)
  sfondo: string; // Immagine di sfondo mostrata a schermo intero
  audio: string; // Audio avviato automaticamente all'apertura del box Max
}

export interface QuizSetupState {
  nadia?: NadiaSetup;
  max?: MaxSetup;
  box0?: Box0Setup;
  scaletta?: ScalettaConfig;
  gameSlots?: GameSlot[];
  gioco1: {
    titolo?: string;
    sottotitolo?: string;
    selectedQuestion: number;
    videoSpiegazione?: string;
    sfondoSpiegazione?: string;
    audioSpiegazione?: string;
    audioTransizione?: string;
    questions: Record<number, Gioco1Question>;
    sfondoGenerale?: string;
  };
  gioco2: {
    titolo?: string;
    sottotitolo?: string;
    selectedQuestion: number;
    videoSpiegazione?: string;
    sfondoSpiegazione?: string;
    audioSpiegazione?: string;
    audioTransizione?: string;
    questions: Record<number, Gioco2Question>;
    sfondoGenerale?: string;
  };
  gioco3: {
    titolo?: string;
    sottotitolo?: string;
    selectedQuestion: number;
    videoSpiegazione?: string;
    sfondoSpiegazione?: string;
    audioSpiegazione?: string;
    audioTransizione?: string;
    questions: Record<number, Gioco3Question>;
    sfondoGenerale?: string;
  };
  gioco4: Gioco4Setup;
  gioco5: Gioco5Setup;
  punteggi?: PunteggiSetup;
}

const STORAGE_KEY = 'imperio_quiz_setup_config_v1';
export const DEFAULT_MAPPA_TRANSIZIONE_AUDIO = '/Audio/strumenti/0_1_2_3_4_5YO CONTIGO TU CONMIGO BREVE.mp3';

export function createDefaultGioco1Question(): Gioco1Question {
  return {
    tipo: 'canzone',
    canzone: {
      audioFiles: ['', '', '', '', ''],
      indizi: ['', '', '', ''],
      soluzioneAudio: '',
      titolo: '',
      anno: '',
    },
    immagine: {
      immagineJpg: '',
      indizi: ['', '', '', ''],
      confermaAudio: '',
      categoria: '',
      soluzione: '',
      grigliaSeme: 1,
    },
    sfondo: '',
    notePresentatore: '',
  };
}

export function createDefaultGioco2Question(): Gioco2Question {
  return {
    tipo: 'canzone',
    canzone: {
      domanda: '',
      audioFiles: ['', '', '', '', '', '', ''],
      risposte: ['', '', '', '', '', '', ''],
      indizi: ['', '', '', '', '', '', ''],
      soluzioneAudio: '',
      titolo: '',
      artista: '',
      info: '',
    },
    immagine: {
      domanda: '',
      categoria: '',
      lista10: ['', '', '', '', '', '', '', '', '', ''],
      immagineJpg: '',
      soluzioneAudio: '',
      soluzioneTesto: '',
    },
    sfondo: '',
    notePresentatore: '',
  };
}

function createDefaultGioco3TeamWord(): Gioco3TeamWord {
  return { parola: '' };
}

export function createDefaultGioco3Question(): Gioco3Question {
  return {
    sfondo: '',
    musicaIntro: '',
    squadra1: [createDefaultGioco3TeamWord(), createDefaultGioco3TeamWord(), createDefaultGioco3TeamWord()],
    squadra2: [createDefaultGioco3TeamWord(), createDefaultGioco3TeamWord(), createDefaultGioco3TeamWord()],
    squadra3: [createDefaultGioco3TeamWord(), createDefaultGioco3TeamWord(), createDefaultGioco3TeamWord()],
    parolaBomba: '',
    paroleNulle: ['', ''],
    suggerimenti: Array(14).fill(''),
    bussolotti: {
      immagine_premio: '/Icone/premio_bonus.png',
      schede_2_posto: ['bonus', 'vuoto', 'vuoto'],
      schede_3_posto: ['vuoto', 'vuoto', 'vuoto', 'vuoto', 'bonus'],
    },
    notePresentatore: '',
  };
}

export const DEFAULT_BOX0_RULES = `Imperio VIII è composto da 3 fasi: la prima fase è chiamata “I prodromi dello scontro”, in essa troviamo due giochi che vi permetteranno di ottenere punti. La seconda fase “La corsa agli equipaggiamenti”, formata da due giochi, è possibile ottenere oltre a punti, bonus, cioè vantaggi per il gioco finale. La fase finale “Termopili: scontro finale” nella quale si decreterà la squadra vincente.
Per non delegittimare il percorso che intraprenderemo, la squadra con più punti giocherà la manche finale con 6 prescelti, la seconda, in base al divario con la prima squadra potrà giocare con 6, 5 o 4 persone secondo i delta punti riportati (<3.000 pt: 6 omini; da 3.000 a 15.000 pt: 5 omini; >15.000 pt: 4 omini), l’ultima con solo 3.`;

export function createDefaultBox0Setup(): Box0Setup {
  return {
    scenetta: {
      sfondo: '/Icone/sfondi/0_1_scenetta_sala_chirurgica.jpg',
      titolo: 'IMPERIO VIII',
      sottotitolo: 'I Prodromi dello Scontro',
      testo: DEFAULT_BOX0_RULES,
      notePresentatore: DEFAULT_BOX0_RULES,
    },
    videoPreSigla: '',
    videoPreSiglaNote: 'Video Pre-Sigla prima dell’apertura ufficiale',
    videoSigla: '/Video/sigla_imperio.mp4',
    videoSiglaNote: 'Sigla ufficiale di inizio torneo',
    presentazioneSquadre: {
      titolo: 'PRESENTAZIONE SQUADRE',
      sottotitolo: 'I contendenti di IMPERIO',
      sfondo: '',
      musicaIngresso: '/Audio/strumenti/0_4_ALL I WANT FOR CHRISTMAS (COPPA).mp3',
      notePresentatore: 'Presentazione ufficiale delle tre squadre e ingresso solenne della Coppa.',
    },
    provaPulsantiera: {
      titolo: 'PROVA PULSANTIERA',
      sottotitolo: 'Test di reattività e prenotazione',
      sfondo: '',
      notePresentatore: 'Test dei 3 pulsanti digitali / fisici prima di iniziare le sfide.',
    },
    introduzioneNadia: {
      titolo: 'MILLE E UNA NADIA',
      sottotitolo: 'Il Jolly del Sultano — Regole e Meccanica',
      video: '/Video/introduzione_nadia.mp4',
      sfondo: '',
      audioStacchetto: '/Audio/strumenti/0_MilleeunaNadia_versionelunga.mp3',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_nadia.mp3',
      notePresentatore: 'Introduzione di Nadia, spiegazione del gettone e delle modalità di invocazione.',
    },
    sfondoSpiegazione: '',
    videoSpiegazione: '',
    audioSpiegazione: '/Audio/Spiegazioni/spiegazione_fasi_audio.mp3',
    fase1Titolo: 'PRODROMI DELLO SCONTRO',
    fase2Titolo: 'CORSA AGLI EQUIPAGGIAMENTI',
    fase3Titolo: 'TERMOPILI APOCALITTICHE',
    gioco1Titolo: '',
    gioco2Titolo: '',
    gioco3Titolo: '',
    gioco4Titolo: '',
    gioco5Titolo: '',
  };
}

export function normalizeBox0(raw: any, def: Box0Setup): Box0Setup {
  if (!raw || typeof raw !== 'object') return def;
  const sfondoSpieg = raw.sfondoSpiegazione !== undefined ? raw.sfondoSpiegazione : (raw.videoSpiegazione || '');
  return {
    scenetta: {
      sfondo: raw.scenetta?.sfondo !== undefined ? raw.scenetta.sfondo : (def.scenetta.sfondo || ''),
      titolo: raw.scenetta?.titolo !== undefined ? raw.scenetta.titolo : (def.scenetta.titolo || 'IMPERIO VIII'),
      sottotitolo: raw.scenetta?.sottotitolo !== undefined ? raw.scenetta.sottotitolo : (def.scenetta.sottotitolo || 'I Prodromi dello Scontro'),
      testo: raw.scenetta?.testo !== undefined ? raw.scenetta.testo : def.scenetta.testo,
      notePresentatore: raw.scenetta?.notePresentatore !== undefined ? raw.scenetta.notePresentatore : def.scenetta.notePresentatore,
    },
    videoPreSigla: raw.videoPreSigla !== undefined ? raw.videoPreSigla : '',
    videoPreSiglaNote: raw.videoPreSiglaNote !== undefined ? raw.videoPreSiglaNote : (def.videoPreSiglaNote || 'Video Pre-Sigla prima dell’apertura ufficiale'),
    videoSigla: raw.videoSigla !== undefined ? raw.videoSigla : '',
    videoSiglaNote: raw.videoSiglaNote !== undefined ? raw.videoSiglaNote : (def.videoSiglaNote || 'Sigla ufficiale di inizio torneo'),
    presentazioneSquadre: {
      titolo: raw.presentazioneSquadre?.titolo !== undefined ? raw.presentazioneSquadre.titolo : (def.presentazioneSquadre?.titolo || 'PRESENTAZIONE SQUADRE'),
      sottotitolo: raw.presentazioneSquadre?.sottotitolo !== undefined ? raw.presentazioneSquadre.sottotitolo : (def.presentazioneSquadre?.sottotitolo || 'I contendenti di IMPERIO'),
      sfondo: raw.presentazioneSquadre?.sfondo !== undefined ? raw.presentazioneSquadre.sfondo : (def.presentazioneSquadre?.sfondo || ''),
      musicaIngresso: raw.presentazioneSquadre?.musicaIngresso !== undefined ? raw.presentazioneSquadre.musicaIngresso : (def.presentazioneSquadre?.musicaIngresso || '/Audio/strumenti/0_4_ALL I WANT FOR CHRISTMAS (COPPA).mp3'),
      notePresentatore: raw.presentazioneSquadre?.notePresentatore !== undefined ? raw.presentazioneSquadre.notePresentatore : (def.presentazioneSquadre?.notePresentatore || 'Presentazione ufficiale delle tre squadre e ingresso solenne della Coppa.'),
    },
    provaPulsantiera: {
      titolo: raw.provaPulsantiera?.titolo !== undefined ? raw.provaPulsantiera.titolo : (def.provaPulsantiera?.titolo || 'PROVA PULSANTIERA'),
      sottotitolo: raw.provaPulsantiera?.sottotitolo !== undefined ? raw.provaPulsantiera.sottotitolo : (def.provaPulsantiera?.sottotitolo || 'Test di reattività e prenotazione'),
      sfondo: raw.provaPulsantiera?.sfondo !== undefined ? raw.provaPulsantiera.sfondo : (def.provaPulsantiera?.sfondo || ''),
      notePresentatore: raw.provaPulsantiera?.notePresentatore !== undefined ? raw.provaPulsantiera.notePresentatore : (def.provaPulsantiera?.notePresentatore || 'Test dei 3 pulsanti digitali / fisici prima di iniziare le sfide.'),
    },
    introduzioneNadia: {
      titolo: raw.introduzioneNadia?.titolo !== undefined ? raw.introduzioneNadia.titolo : (def.introduzioneNadia?.titolo || 'MILLE E UNA NADIA'),
      sottotitolo: raw.introduzioneNadia?.sottotitolo !== undefined ? raw.introduzioneNadia.sottotitolo : (def.introduzioneNadia?.sottotitolo || 'Il Jolly del Sultano — Regole e Meccanica'),
      video: raw.introduzioneNadia?.video !== undefined ? raw.introduzioneNadia.video : (def.introduzioneNadia?.video || ''),
      sfondo: raw.introduzioneNadia?.sfondo !== undefined ? raw.introduzioneNadia.sfondo : (def.introduzioneNadia?.sfondo || ''),
      audioStacchetto: raw.introduzioneNadia?.audioStacchetto !== undefined ? raw.introduzioneNadia.audioStacchetto : (def.introduzioneNadia?.audioStacchetto || '/Audio/strumenti/0_MilleeunaNadia_versionelunga.mp3'),
      audioSpiegazione: raw.introduzioneNadia?.audioSpiegazione !== undefined ? raw.introduzioneNadia.audioSpiegazione : (def.introduzioneNadia?.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_nadia.mp3'),
      notePresentatore: raw.introduzioneNadia?.notePresentatore !== undefined ? raw.introduzioneNadia.notePresentatore : (def.introduzioneNadia?.notePresentatore || 'Introduzione di Nadia, spiegazione del gettone e delle modalità di invocazione.'),
    },
    sfondoSpiegazione: sfondoSpieg,
    videoSpiegazione: sfondoSpieg,
    audioSpiegazione: raw.audioSpiegazione !== undefined ? raw.audioSpiegazione : (def.audioSpiegazione || '/Audio/Spiegazioni/spiegazione_fasi_audio.mp3'),
    fase1Titolo: raw.fase1Titolo !== undefined ? raw.fase1Titolo : (def.fase1Titolo || 'PRODROMI DELLO SCONTRO'),
    fase2Titolo: raw.fase2Titolo !== undefined ? raw.fase2Titolo : (def.fase2Titolo || 'CORSA AGLI EQUIPAGGIAMENTI'),
    fase3Titolo: raw.fase3Titolo !== undefined ? raw.fase3Titolo : (def.fase3Titolo || 'TERMOPILI APOCALITTICHE'),
    gioco1Titolo: raw.gioco1Titolo !== undefined ? raw.gioco1Titolo : (def.gioco1Titolo || ''),
    gioco2Titolo: raw.gioco2Titolo !== undefined ? raw.gioco2Titolo : (def.gioco2Titolo || ''),
    gioco3Titolo: raw.gioco3Titolo !== undefined ? raw.gioco3Titolo : (def.gioco3Titolo || ''),
    gioco4Titolo: raw.gioco4Titolo !== undefined ? raw.gioco4Titolo : (def.gioco4Titolo || ''),
    gioco5Titolo: raw.gioco5Titolo !== undefined ? raw.gioco5Titolo : (def.gioco5Titolo || ''),
  };
}

function normalizeGioco3Question(rawQ: any, defQ: Gioco3Question): Gioco3Question {
  if (!rawQ || typeof rawQ !== 'object') return defQ;

  // Extract legacy indizi if present
  const legacyIndizi: string[] = [];
  ['squadra1', 'squadra2', 'squadra3'].forEach((sk) => {
    if (Array.isArray(rawQ[sk])) {
      rawQ[sk].forEach((w: any) => {
        if (w && Array.isArray(w.indizi)) {
          w.indizi.forEach((ind: string) => {
            if (ind && typeof ind === 'string' && ind.trim()) {
              legacyIndizi.push(ind.trim());
            }
          });
        }
      });
    }
  });

  let suggerimenti: string[] = [];
  if (Array.isArray(rawQ.suggerimenti)) {
    suggerimenti = [...rawQ.suggerimenti];
  } else if (legacyIndizi.length > 0) {
    suggerimenti = [...legacyIndizi];
  } else if (Array.isArray(defQ.suggerimenti)) {
    suggerimenti = [...defQ.suggerimenti];
  }
  while (suggerimenti.length < 14) {
    suggerimenti.push('');
  }
  suggerimenti = suggerimenti.slice(0, 14);

  const normalizeTeam = (teamArr: any, defTeam: [Gioco3TeamWord, Gioco3TeamWord, Gioco3TeamWord]): [Gioco3TeamWord, Gioco3TeamWord, Gioco3TeamWord] => {
    return [0, 1, 2].map((i) => {
      const item = Array.isArray(teamArr) && teamArr[i] ? teamArr[i] : (defTeam[i] || {});
      return {
        parola: typeof item === 'string' ? item : (item.parola || ''),
      };
    }) as [Gioco3TeamWord, Gioco3TeamWord, Gioco3TeamWord];
  };

  return {
    ...defQ,
    ...rawQ,
    sfondo: rawQ.sfondo !== undefined ? rawQ.sfondo : (defQ.sfondo || ''),
    musicaIntro: rawQ.musicaIntro !== undefined ? rawQ.musicaIntro : (defQ.musicaIntro || ''),
    squadra1: normalizeTeam(rawQ.squadra1, defQ.squadra1),
    squadra2: normalizeTeam(rawQ.squadra2, defQ.squadra2),
    squadra3: normalizeTeam(rawQ.squadra3, defQ.squadra3),
    parolaBomba: rawQ.parolaBomba !== undefined ? rawQ.parolaBomba : (defQ.parolaBomba || ''),
    paroleNulle: Array.isArray(rawQ.paroleNulle) ? [rawQ.paroleNulle[0] || '', rawQ.paroleNulle[1] || ''] : defQ.paroleNulle,
    suggerimenti,
    bussolotti: (() => {
      const merged = {
        ...defQ.bussolotti!,
        ...(rawQ.bussolotti || {})
      };
      const unifiedBonus =
        merged.immagine_premio_squadra1 ||
        merged.immagine_premio_squadra2 ||
        merged.immagine_premio_squadra3 ||
        'dado';
      return {
        ...merged,
        immagine_premio_squadra1: unifiedBonus,
        immagine_premio_squadra2: unifiedBonus,
        immagine_premio_squadra3: unifiedBonus,
      };
    })(),
    notePresentatore: rawQ.notePresentatore !== undefined ? rawQ.notePresentatore : (defQ.notePresentatore || ''),
  };
}

function normalizeGioco3(
  raw: unknown,
  def: QuizSetupState['gioco3']
): QuizSetupState['gioco3'] {
  if (!raw || typeof raw !== 'object') return def;
  const data = raw as any;
  const questions: Record<number, Gioco3Question> = {};
  [1, 2, 3].forEach((num) => {
    const rawQ = data.questions ? data.questions[num] : undefined;
    const defQ = def.questions ? def.questions[num] : createDefaultGioco3Question();
    questions[num] = normalizeGioco3Question(rawQ, defQ || createDefaultGioco3Question());
  });

  return {
    titolo: data.titolo !== undefined ? data.titolo : (def.titolo || 'Password & Bussolotti'),
    sottotitolo: data.sottotitolo !== undefined ? data.sottotitolo : (def.sottotitolo || 'Sfida a Squadre & Bussolotti'),
    selectedQuestion: data.selectedQuestion !== undefined ? data.selectedQuestion : (def.selectedQuestion !== undefined ? def.selectedQuestion : 1),
    videoSpiegazione: data.videoSpiegazione || '',
    sfondoSpiegazione: data.sfondoSpiegazione || '',
    audioSpiegazione: data.audioSpiegazione !== undefined ? data.audioSpiegazione : '/Audio/Spiegazioni/Spiegazione_box3.mp3',
    audioTransizione: data.audioTransizione !== undefined ? data.audioTransizione : (def.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO),
    questions,
    sfondoGenerale: data.sfondoGenerale || '',
  };
}

const DEFAULT_FRASI_TEMPO = [
  "IL MATTINO HA L'ORO IN BOCCA",
  "CHI CERCA TROVA",
  "A BUON INTENDITORE POCHE PAROLE",
  "IL GATTO MIAGOLA, IL CANE NO"
];

function normalizeGioco4(raw: any, def: Gioco4Setup): Gioco4Setup {
  if (!raw) return def;
  const frasi = Array.isArray(raw.frasi)
    ? raw.frasi.map(normalizeFraseTempoItem)
    : def.frasi;
  return {
    titolo: raw.titolo !== undefined ? raw.titolo : (def.titolo || 'Frase Tempo'),
    sottotitolo: raw.sottotitolo !== undefined ? raw.sottotitolo : (def.sottotitolo || 'Corsa contro il Cronometro'),
    note: raw.note !== undefined ? raw.note : def.note,
    frasi,
    sfondoGenerale: raw.sfondoGenerale || '',
    videoSpiegazione: raw.videoSpiegazione || '',
    sfondoSpiegazione: raw.sfondoSpiegazione || '',
    audioSpiegazione: raw.audioSpiegazione !== undefined ? raw.audioSpiegazione : '/Audio/Spiegazioni/Spiegazione_box4.mp3',
    audioTransizione: raw.audioTransizione !== undefined ? raw.audioTransizione : (def.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO),
  };
}

export function createDefaultTitoliDiCodaSetup(): TitoliDiCodaSetup {
  return {
    modalita: 'auto',
    videoUrl: '',
    titolo: 'IMPERIO VIII',
    sottotitolo: 'TITOLI DI CODA',
    sfondo: '',
    oscuramentoSfondo: 60,
    audioUrl: '',
    velocita: 'normale',
    fraseFinale: 'GRAZIE A TUTTI PER AVER PARTECIPATO!',
    sezioni: [
      { id: 'tc_1', ruolo: 'IDEAZIONE & REGIA', nomi: '' },
      { id: 'tc_2', ruolo: 'CONDUZIONE', nomi: '' },
      { id: 'tc_3', ruolo: 'AUTORI & DOMANDE', nomi: '' },
      { id: 'tc_4', ruolo: 'RINGRAZIAMENTI SPECIALI', nomi: '' },
    ],
  };
}

export function normalizeTitoliDiCoda(raw: any, def: TitoliDiCodaSetup): TitoliDiCodaSetup {
  if (!raw || typeof raw !== 'object') return def;
  const rawSezioni = Array.isArray(raw.sezioni)
    ? raw.sezioni
        .filter((s: any) => s && typeof s === 'object')
        .map((s: any, idx: number) => ({
          id: typeof s.id === 'string' && s.id.trim() ? s.id : `tc_${idx + 1}`,
          ruolo: typeof s.ruolo === 'string' ? s.ruolo : '',
          nomi: typeof s.nomi === 'string' ? s.nomi : '',
        }))
    : def.sezioni;

  const parsedOsc = Number(raw.oscuramentoSfondo);

  return {
    modalita: raw.modalita === 'video' ? 'video' : 'auto',
    videoUrl: typeof raw.videoUrl === 'string' ? raw.videoUrl : (def.videoUrl || ''),
    titolo: typeof raw.titolo === 'string' ? raw.titolo : (def.titolo || 'IMPERIO VIII'),
    sottotitolo: typeof raw.sottotitolo === 'string' ? raw.sottotitolo : (def.sottotitolo || 'TITOLI DI CODA'),
    sfondo: typeof raw.sfondo === 'string' ? raw.sfondo : '',
    oscuramentoSfondo: Number.isFinite(parsedOsc) ? Math.max(0, Math.min(92, parsedOsc)) : (def.oscuramentoSfondo ?? 60),
    audioUrl: typeof raw.audioUrl === 'string' ? raw.audioUrl : '',
    velocita: raw.velocita === 'lenta' || raw.velocita === 'veloce' ? raw.velocita : 'normale',
    fraseFinale: typeof raw.fraseFinale === 'string' ? raw.fraseFinale : (def.fraseFinale || ''),
    sezioni: rawSezioni,
  };
}

function normalizeGioco5(raw: any, def: Gioco5Setup): Gioco5Setup {
  if (!raw) return def;
  const hasExplicitDomande = Array.isArray(raw.domande);
  const rawDomande = hasExplicitDomande ? raw.domande : [];
  let normalizedDomande: Gioco5DomandaItem[] = rawDomande.map((d: any, idx: number) => ({
    numero: typeof d?.numero === 'number' ? d.numero : idx + 1,
    tempo: (d?.tempo === 'passato' || d?.tempo === 'futuro') ? d.tempo : 'presente',
    testo: d?.testo || '',
    risposta: d?.risposta || '',
  }));
  if (!hasExplicitDomande && normalizedDomande.length === 0) {
    const num = Number(raw.numeroDomande) || def.numeroDomande || 15;
    normalizedDomande = Array.from({ length: num }, (_, i) => ({
      numero: i + 1,
      tempo: (i % 3 === 0 ? 'presente' : i % 3 === 1 ? 'passato' : 'futuro') as TempoDomandaGioco5,
      testo: '',
      risposta: '',
    }));
  }

  const parsedNum = Number(raw.numeroDomande);
  const numeroDomande = Number.isFinite(parsedNum) && raw.numeroDomande !== undefined
    ? parsedNum
    : normalizedDomande.length;

  return {
    titolo: raw.titolo !== undefined ? raw.titolo : (def.titolo || 'Finale a Squadre'),
    sottotitolo: raw.sottotitolo !== undefined ? raw.sottotitolo : (def.sottotitolo || 'Sfida con dado, omini sui cubi 3D e 4 bonus per squadra'),
    sfondoGenerale: raw.sfondoGenerale !== undefined ? raw.sfondoGenerale : def.sfondoGenerale,
    numeroDomande,
    domande: normalizedDomande,
    notePresentatore: raw.notePresentatore || '',
    videoSpiegazione: raw.videoSpiegazione || '',
    sfondoSpiegazione: raw.sfondoSpiegazione || '',
    audioSpiegazione: raw.audioSpiegazione || '',
    audioTransizione: raw.audioTransizione !== undefined ? raw.audioTransizione : (def.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO),
    audioCoppa: raw.audioCoppa !== undefined ? raw.audioCoppa : (def.audioCoppa || ''),
    titoliDiCoda: normalizeTitoliDiCoda(raw.titoliDiCoda, def.titoliDiCoda || createDefaultTitoliDiCodaSetup()),
  };
}

function normalizePunteggi(raw: any, def: PunteggiSetup): PunteggiSetup {
  if (!raw) return def;
  let rawIcons = Array.isArray(raw.iconeBonus) ? raw.iconeBonus : [];
  
  const iconeBonus = [
    rawIcons[0] || '',
    rawIcons[1] || '',
    rawIcons[2] || '',
    rawIcons[3] || '',
  ];

  return {
    sfondo: raw.sfondo || '',
    nomiSquadre: Array.isArray(raw.nomiSquadre) && raw.nomiSquadre.length === 3
      ? raw.nomiSquadre
      : def.nomiSquadre,
    iconeBonus,
  };
}

export function createDefaultNadiaQuestion(box: number = 1, q: number = 1): NadiaQuestionItem {
  return {
    id: `nadia_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    domanda: '',
    rispostaCorretta: '',
    risposta2: '',
    risposta3: '',
    targetBox: box,
    targetQuestion: q,
    ordineRisposte: generateRandomNadiaOrder(),
    notePresentatore: '',
  };
}

export function createDefaultNadiaSetup(): NadiaSetup {
  return {
    sfondo: '/Icone/sfondi/sfondo_nadia_lampada.jpg',
    musicaStacchetto: '',
    canzoneStacchetto: '',
    domande: [
      {
        id: 'nadia_1',
        domanda: '',
        rispostaCorretta: '',
        risposta2: '',
        risposta3: '',
        targetBox: 1,
        targetQuestion: 1,
        ordineRisposte: getDeterministicNadiaOrder('nadia_1'),
        notePresentatore: '',
      },
    ],
  };
}

export function normalizeNadia(raw: any, def: NadiaSetup): NadiaSetup {
  if (!raw || typeof raw !== 'object') return def;
  let domande: NadiaQuestionItem[] = [];
  if (Array.isArray(raw.domande)) {
    domande = raw.domande.map((d: any, idx: number) => {
      const id = d.id || `nadia_${idx + 1}`;
      return {
        id,
        domanda: d.domanda || '',
        rispostaCorretta: d.rispostaCorretta || '',
        risposta2: d.risposta2 || '',
        risposta3: d.risposta3 || '',
        targetBox: Number(d.targetBox) || 1,
        targetQuestion: Number(d.targetQuestion) || 1,
        ordineRisposte: isValidNadiaOrder(d.ordineRisposte)
          ? ([...d.ordineRisposte] as NadiaAnswerOrder)
          : getDeterministicNadiaOrder(id),
        notePresentatore: typeof d.notePresentatore === 'string' ? d.notePresentatore : '',
      };
    });
  } else {
    domande = def.domande;
  }
  let sfondo = raw.sfondo !== undefined ? raw.sfondo : (def.sfondo || '');
  if (
    sfondo &&
    !sfondo.startsWith('/editions/') &&
    (sfondo.includes('1001Nadia') || sfondo.includes('nessuno_img') || sfondo.includes('imperio_island_map') || sfondo.startsWith('idb://'))
  ) {
    sfondo = '/Icone/sfondi/sfondo_nadia_lampada.jpg';
  }
  // Ordina sempre le domande di Nadia in base alla sequenza di apparizione nel quiz (Box crescente, Domanda crescente)
  domande = [...domande].sort((a, b) => (Number(a.targetBox) * 1000 + Number(a.targetQuestion)) - (Number(b.targetBox) * 1000 + Number(b.targetQuestion)));
  return {
    sfondo,
    musicaStacchetto: raw.musicaStacchetto || '',
    canzoneStacchetto: raw.canzoneStacchetto || '',
    domande,
  };
}

export function createDefaultMaxSetup(): MaxSetup {
  return {
    targetBox: 2,
    targetQuestion: 3,
    sfondo: '/Icone/sfondi/max_regioni_italia_2052.jpg',
    audio: '',
  };
}

export function normalizeMax(raw: any, def: MaxSetup): MaxSetup {
  if (!raw || typeof raw !== 'object') return def;
  const parsedBox = Number(raw.targetBox);
  const parsedQuestion = Number(raw.targetQuestion);
  return {
    targetBox: Number.isFinite(parsedBox) && parsedBox >= 1 && parsedBox <= 5 ? parsedBox : def.targetBox,
    targetQuestion: Number.isFinite(parsedQuestion) && parsedQuestion >= 1 ? parsedQuestion : def.targetQuestion,
    sfondo: typeof raw.sfondo === 'string' ? raw.sfondo : def.sfondo,
    audio: typeof raw.audio === 'string' ? raw.audio : def.audio,
  };
}

export function createDefaultScalettaConfig(): ScalettaConfig {
  return {
    isGenerated: false,
    startTime: '20:30',
    breakMinutes: 0,
    mediaDurations: {},
    customDurations: {},
    itemNotes: {},
    box0Note: '',
    pausaNote: '',
  };
}

function normalizeScalettaConfig(raw: any, def: ScalettaConfig): ScalettaConfig {
  if (!raw || typeof raw !== 'object') return def;
  const itemNotes: Record<string, string> = {};
  if (raw.itemNotes && typeof raw.itemNotes === 'object') {
    for (const [k, v] of Object.entries(raw.itemNotes)) {
      if (typeof v === 'string') {
        itemNotes[k] = v;
      }
    }
  }
  return {
    isGenerated: Boolean(raw.isGenerated),
    startTime: typeof raw.startTime === 'string' && raw.startTime.trim() ? raw.startTime : def.startTime,
    breakMinutes: typeof raw.breakMinutes === 'number' && Number.isFinite(raw.breakMinutes)
      ? Math.max(0, Math.round(raw.breakMinutes))
      : def.breakMinutes,
    mediaDurations: raw.mediaDurations && typeof raw.mediaDurations === 'object' ? { ...raw.mediaDurations } : {},
    customDurations: raw.customDurations && typeof raw.customDurations === 'object' ? { ...raw.customDurations } : {},
    itemNotes,
    box0Note: typeof raw.box0Note === 'string' ? raw.box0Note : '',
    pausaNote: typeof raw.pausaNote === 'string' ? raw.pausaNote : '',
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : undefined,
  };
}

export function getDefaultSetupState(): QuizSetupState {
  const q1: Record<number, Gioco1Question> = {};
  for (let i = 1; i <= 10; i++) {
    q1[i] = createDefaultGioco1Question();
  }

  const q2: Record<number, Gioco2Question> = {};
  for (let i = 1; i <= 6; i++) {
    q2[i] = createDefaultGioco2Question();
  }

  const q3: Record<number, Gioco3Question> = {
    1: {
      ...createDefaultGioco3Question(),
      sfondo: '/Icone/sfondi/3_1_superereoi.png',
      musicaIntro: '/Audio/strumenti/3_1_supereroi.mp3',
    },
    2: {
      ...createDefaultGioco3Question(),
      sfondo: '/Icone/sfondi/3_2_dolci.jpg',
    },
    3: {
      ...createDefaultGioco3Question(),
      sfondo: '/Icone/sfondi/3_3_programmiTV.jpg',
    },
  };

  return {
    nadia: createDefaultNadiaSetup(),
    max: createDefaultMaxSetup(),
    box0: createDefaultBox0Setup(),
    scaletta: createDefaultScalettaConfig(),
    gioco1: {
      titolo: 'Il mio nome è nessuno',
      sottotitolo: 'Musica & Immagini',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '/Mappa/spiegazione_box1_ambientazione.jpg',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box1.mp3',
      audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO,
      questions: q1,
      sfondoGenerale: '/Icone/sfondi/sfondo_box1_foresta_musicale.jpg',
    },
    gioco2: {
      titolo: 'Classifiche',
      sottotitolo: 'Classifica & Classifica Musicale',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box2.mp3',
      audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO,
      questions: q2,
      sfondoGenerale: '/Icone/sfondi/sfondo_box2_cristalli.jpg',
    },
    gioco3: {
      titolo: 'Password & Bussolotti',
      sottotitolo: 'Sfida a Squadre & Bussolotti',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box3.mp3',
      audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO,
      questions: q3,
      sfondoGenerale: '',
    },
    gioco4: {
      titolo: 'Frase Tempo',
      sottotitolo: 'Corsa contro il Cronometro',
      videoSpiegazione: '',
      sfondoSpiegazione: '/Icone/sfondi/sfondo_box4_orologi_tempo.jpg',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box4.mp3',
      audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO,
      note: 'Inserisci le frasi da indovinare per il gioco Frase Tempo',
      frasi: DEFAULT_FRASI_TEMPO.map((testo) => createDefaultFraseTempoItem(testo)),
      sfondoGenerale: '',
    },
    gioco5: {
      titolo: 'Finale a Squadre',
      sottotitolo: 'Sfida con dado, omini sui cubi 3D e 4 bonus per squadra',
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '',
      audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO,
      audioCoppa: '',
      sfondoGenerale: '/sfondo_finale_acqua.jpg',
      numeroDomande: 15,
      domande: Array.from({ length: 15 }, (_, i) => ({
        numero: i + 1,
        tempo: (i % 3 === 0 ? 'presente' : i % 3 === 1 ? 'passato' : 'futuro') as TempoDomandaGioco5,
        testo: '',
        risposta: '',
      })),
      notePresentatore: '',
      titoliDiCoda: createDefaultTitoliDiCodaSetup(),
    },
    punteggi: {
      sfondo: '/Icone/sfondi/sfondo_generale_torneo.jpg',
      nomiSquadre: ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'],
      iconeBonus: ['', '', '', ''],
    },
  };
}

interface QuizSetupViewProps {
  onStartQuiz?: () => void;
}

function JpgPreview({ src, alt }: { src: string; alt: string }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', refresh);
    return () => window.removeEventListener('idb-file-loaded', refresh);
  }, []);

  const resolved = assetUrl(src);

  return (
    <div className="mt-2 w-20 h-20 rounded border border-white/20 overflow-hidden bg-black flex items-center justify-center">
      {resolved ? (
        <img src={resolved} alt={alt} className="w-full h-full object-cover" />
      ) : (
        <span className="text-[9px] text-slate-500 text-center px-1 leading-tight">{alt}</span>
      )}
    </div>
  );
}

// ─── Helper: generatore pseudo-casuale (mulberry32) ─────────────────────────
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── Helper: genera tileOrder deterministico dato seed, righe, colonne ──────
function buildTileOrder(cols: number, rows: number, seed: number): number[] {
  const rand = mulberry32(seed);
  const centerCol = (cols - 1) / 2;
  const centerRow = (rows - 1) / 2;
  const maxDist = Math.max(
    Math.hypot(0 - centerCol, 0 - centerRow),
    Math.hypot(cols - 1 - centerCol, 0 - centerRow),
    Math.hypot(0 - centerCol, rows - 1 - centerRow),
    Math.hypot(cols - 1 - centerCol, rows - 1 - centerRow),
  );
  const total = cols * rows;
  const tiles = Array.from({ length: total }, (_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const dist = Math.hypot(col - centerCol, row - centerRow);
    const normalizedDist = dist / (maxDist || 1);
    const weight = normalizedDist * 0.7 + rand() * 0.3;
    return { index: i, weight };
  });
  return tiles.sort((a, b) => b.weight - a.weight).map((t) => t.index);
}

// ─── Componente anteprima griglia con 5 step ─────────────────────────────────
function GridStepPreview({
  src,
  cols,
  rows,
  seed,
  onRegenerate,
  onConfirm,
}: {
  src: string;
  cols: number;
  rows: number;
  seed: number;
  onRegenerate: () => void;
  onConfirm: () => void;
}) {
  const [previewStep, setPreviewStep] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', refresh);
    return () => window.removeEventListener('idb-file-loaded', refresh);
  }, []);

  const resolvedSrc = assetUrl(src);
  const totalTiles = cols * rows;
  const tileOrder = React.useMemo(
    () => buildTileOrder(cols, rows, seed),
    [cols, rows, seed],
  );
  const tilesPerStep = Math.ceil(totalTiles / 5);

  const isTileRevealed = (tileIndex: number) => {
    if (previewStep >= 5) return true;
    const orderIndex = tileOrder.indexOf(tileIndex);
    const revealStep = Math.floor(orderIndex / tilesPerStep) + 1;
    return previewStep >= revealStep;
  };

  const STEP_LABELS = ['Tutto coperto', 'Step 1', 'Step 2', 'Step 3', 'Step 4', '✓ Soluzione'];

  const handleConfirm = () => {
    onConfirm();
    setConfirmed(true);
    setTimeout(() => setConfirmed(false), 2000);
  };

  const handleRegenerate = () => {
    onRegenerate();
    setConfirmed(false);
  };

  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-black/30 p-3 space-y-2">
      {/* Intestazione */}
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
          🔲 Anteprima Griglia ({cols}×{rows})
        </span>
        <span className="text-[10px] text-slate-500">seed: {seed}</span>
      </div>

      {/* Canvas immagine + overlay tasselli */}
      <div className="relative w-full aspect-square rounded overflow-hidden border border-white/10 bg-black">
        {resolvedSrc ? (
          <img src={resolvedSrc} alt="Anteprima" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <span className="text-[10px] text-slate-500">Carica prima un'immagine</span>
          </div>
        )}
        {/* Overlay griglia */}
        <div
          className="absolute inset-0 grid"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: totalTiles }).map((_, i) => (
            <div
              key={i}
              className={`w-full h-full bg-[#181a1d] border border-white/5 transition-all duration-300 ${
                isTileRevealed(i) ? 'opacity-0' : 'opacity-100'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Controlli navigazione step */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setPreviewStep((s) => Math.max(0, s - 1))}
          disabled={previewStep === 0}
          className="w-7 h-7 rounded bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center text-white text-sm cursor-pointer disabled:cursor-default"
        >
          ◀
        </button>
        <div className="flex-1 flex flex-col items-center">
          <span className="text-[11px] font-bold text-white">{STEP_LABELS[previewStep]}</span>
          <div className="flex gap-1 mt-1">
            {[0, 1, 2, 3, 4, 5].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setPreviewStep(s)}
                className={`w-2 h-2 rounded-full transition-colors cursor-pointer ${
                  s === previewStep ? 'bg-amber-400' : 'bg-white/20 hover:bg-white/40'
                }`}
              />
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setPreviewStep((s) => Math.min(5, s + 1))}
          disabled={previewStep === 5}
          className="w-7 h-7 rounded bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center text-white text-sm cursor-pointer disabled:cursor-default"
        >
          ▶
        </button>
      </div>

      {/* Tasti azione */}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={handleRegenerate}
          className="flex-1 py-1.5 text-[11px] font-semibold rounded bg-white/10 hover:bg-white/20 text-white/80 transition-colors cursor-pointer"
        >
          🔀 Rigenera Griglia
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className={`flex-1 py-1.5 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
            confirmed
              ? 'bg-emerald-500 text-white'
              : 'bg-emerald-600/80 hover:bg-emerald-500/80 text-white'
          }`}
        >
          {confirmed ? '✅ Griglia Confermata!' : '✓ Conferma Griglia'}
        </button>
      </div>
      <p className="text-[10px] text-slate-500 text-center leading-tight">
        Naviga gli step per controllare se l'immagine svela subito parti importanti.<br/>
        Se non va bene, rigenera. Quando è perfetta, conferma.
      </p>
    </div>
  );
}

type SetupSectionKey =
  | 'scaletta'
  | 'nadia'
  | 'max'
  | 'box0'
  | 'box1'
  | 'box2'
  | 'box3'
  | 'box4'
  | 'box5'
  | 'punteggi';

const ALL_SETUP_SECTION_KEYS: SetupSectionKey[] = [
  'scaletta',
  'nadia',
  'max',
  'box0',
  'box1',
  'box2',
  'box3',
  'box4',
  'box5',
  'punteggi',
];

const SETUP_COLLAPSED_STORAGE_KEY = 'imperio_setup_collapsed_sections_v1';

function loadInitialCollapsedSections(): Record<SetupSectionKey, boolean> {
  const defaults = ALL_SETUP_SECTION_KEYS.reduce(
    (acc, key) => ({ ...acc, [key]: false }),
    {} as Record<SetupSectionKey, boolean>
  );
  try {
    const raw = window.localStorage.getItem(SETUP_COLLAPSED_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<SetupSectionKey, unknown>>;
    if (!parsed || typeof parsed !== 'object') return defaults;
    for (const key of ALL_SETUP_SECTION_KEYS) {
      if (typeof parsed[key] === 'boolean') {
        defaults[key] = parsed[key] as boolean;
      }
    }
  } catch {
    // Ignora errori di accesso/parsing localStorage
  }
  return defaults;
}

export default function QuizSetupView({ onStartQuiz }: QuizSetupViewProps) {
  const [state, setState] = useState<QuizSetupState>(getDefaultSetupState());
  const stateRef = React.useRef<QuizSetupState>(state);
  stateRef.current = state;
  const [missingFiles, setMissingFiles] = useState<Set<string>>(new Set());
  const pendingAutoSaveRef = React.useRef<string | null>(null);

  // Stato gestione Edizioni / Preset (IMPERIO/Edizioni/)
  const [editions, setEditions] = useState<EditionMeta[]>([]);
  const [activeEditionId, setActiveEditionId] = useState<string | null>(null);
  const [editionsRootDir, setEditionsRootDir] = useState<string>('');
  const [editionsModalOpen, setEditionsModalOpen] = useState<boolean>(false);
  const [editionsModalInitialView, setEditionsModalInitialView] = useState<'list' | 'create'>('list');
  const [editionsBusyAction, setEditionsBusyAction] = useState<string | null>(null);

  const activeEdition = editions.find((e) => e.id === activeEditionId) || null;
  const isActiveEditionLocked = Boolean(activeEdition?.locked);
  const activeEditionRef = React.useRef<EditionMeta | null>(activeEdition);
  activeEditionRef.current = activeEdition;

  const normalizeLoadedSetupState = React.useCallback((rawLoaded: any): QuizSetupState => {
    const def = getDefaultSetupState();
    const loadedState = sanitizeSetupStateWithKnownAssets(rawLoaded);
    const hasCustomQ1 =
      loadedState?.gioco1?.questions &&
      typeof loadedState.gioco1.questions === 'object' &&
      Object.keys(loadedState.gioco1.questions).length > 0;
    const hasCustomQ2 =
      loadedState?.gioco2?.questions &&
      typeof loadedState.gioco2.questions === 'object' &&
      Object.keys(loadedState.gioco2.questions).length > 0;

    return {
      ...(Array.isArray(loadedState.gameSlots) ? { gameSlots: loadedState.gameSlots } : {}),
      nadia: normalizeNadia(loadedState.nadia, def.nadia!),
      max: normalizeMax(loadedState.max, def.max!),
      box0: normalizeBox0(loadedState.box0, def.box0!),
      scaletta: normalizeScalettaConfig(loadedState.scaletta, def.scaletta!),
      gioco1: {
        titolo: loadedState.gioco1?.titolo !== undefined ? loadedState.gioco1.titolo : def.gioco1.titolo,
        sottotitolo: loadedState.gioco1?.sottotitolo !== undefined ? loadedState.gioco1.sottotitolo : def.gioco1.sottotitolo,
        selectedQuestion: loadedState.gioco1?.selectedQuestion !== undefined ? loadedState.gioco1.selectedQuestion : 1,
        videoSpiegazione: loadedState.gioco1?.videoSpiegazione || '',
        sfondoSpiegazione: (() => {
          const sf = loadedState.gioco1?.sfondoSpiegazione;
          if (sf === '') return '';
          return sf && !/\.(m4a|mp3|wav|ogg|aac)($|\?)/i.test(sf) ? sf : '/Mappa/spiegazione_box1_ambientazione.jpg';
        })(),
        audioSpiegazione: (() => {
          const a = loadedState.gioco1?.audioSpiegazione;
          if (a === '') return '';
          if (!a || a === '/Audio/spiegazione_box1_audio.m4a' || a === '/Audio/Spiegazione_box1.mp3' || a === '/Audio/strumenti/Spiegazione_box1.mp3') {
            return '/Audio/Spiegazioni/Spiegazione_box1.mp3';
          }
          return a;
        })(),
        audioTransizione:
          loadedState.gioco1?.audioTransizione !== undefined
            ? loadedState.gioco1.audioTransizione
            : (def.gioco1.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO),
        questions: hasCustomQ1 ? loadedState.gioco1.questions : { ...def.gioco1.questions },
        sfondoGenerale: loadedState.gioco1?.sfondoGenerale || '',
      },
      gioco2: {
        titolo: loadedState.gioco2?.titolo !== undefined ? loadedState.gioco2.titolo : def.gioco2.titolo,
        sottotitolo: loadedState.gioco2?.sottotitolo !== undefined ? loadedState.gioco2.sottotitolo : def.gioco2.sottotitolo,
        selectedQuestion: loadedState.gioco2?.selectedQuestion !== undefined ? loadedState.gioco2.selectedQuestion : 1,
        videoSpiegazione: loadedState.gioco2?.videoSpiegazione || '',
        sfondoSpiegazione: loadedState.gioco2?.sfondoSpiegazione || '',
        audioSpiegazione:
          loadedState.gioco2?.audioSpiegazione !== undefined
            ? loadedState.gioco2.audioSpiegazione
            : '/Audio/Spiegazioni/Spiegazione_box2.mp3',
        audioTransizione:
          loadedState.gioco2?.audioTransizione !== undefined
            ? loadedState.gioco2.audioTransizione
            : (def.gioco2.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO),
        questions: hasCustomQ2 ? loadedState.gioco2.questions : { ...def.gioco2.questions },
        sfondoGenerale: loadedState.gioco2?.sfondoGenerale || '',
      },
      gioco3: normalizeGioco3(loadedState.gioco3, def.gioco3),
      gioco4: normalizeGioco4(loadedState.gioco4, def.gioco4),
      gioco5: normalizeGioco5(loadedState.gioco5, def.gioco5),
      punteggi: normalizePunteggi(loadedState.punteggi, def.punteggi!),
    };
  }, []);

  const refreshEditionsList = React.useCallback(async () => {
    const api = (window as any).electron?.editions;
    if (!api?.list) return;
    try {
      const res = await api.list();
      if (res?.success) {
        setEditions(Array.isArray(res.editions) ? res.editions : []);
        setActiveEditionId(res.activeEditionId || null);
        setEditionsRootDir(res.rootDir || '');
      }
    } catch (err) {
      console.warn('[Editions] Impossibile caricare lista edizioni:', err);
    }
  }, []);

  useEffect(() => {
    async function checkMissingFiles() {
      const missing = new Set<string>();
      const idbKeys: string[] = [];
      
      const scanForIdb = (obj: any) => {
        if (typeof obj === 'string' && obj.startsWith('idb://')) {
          idbKeys.push(obj);
        } else if (obj && typeof obj === 'object') {
          for (const key in obj) {
            scanForIdb(obj[key]);
          }
        }
      };
      
      scanForIdb(state);
      
      if (idbKeys.length > 0) {
        try {
          const { getLargeFile } = await import('../lib/idbStore');
          for (const key of idbKeys) {
            // Se il file esiste nei file bundle noti del progetto, non considerarlo mancante
            if (findKnownPublicAsset(key)) {
              continue;
            }
            const cleanKey = key.replace('idb://', '').split('?')[0];
            const fileData = await getLargeFile(cleanKey);
            if (!fileData) {
              missing.add(key);
            }
          }
        } catch (e) {
          console.error("Errore durante la scansione di IndexedDB:", e);
        }
      }
      
      setMissingFiles(missing);
    }
    
    checkMissingFiles();
  }, [state]);

  const formatBase64Info = (val: string | undefined): { label: string; size: string; name: string } | null => {
    if (!val || typeof val !== 'string' || val.trim() === '') return null;
    
    const trimmed = val.trim();
    
    if (trimmed.startsWith('idb://')) {
      let name = 'File locale';
      try {
        const match = trimmed.match(/[?&]name=([^&]+)/);
        if (match) {
          name = decodeURIComponent(match[1]);
        } else {
          name = idbNameCache.get(trimmed) || idbNameCache.get(trimmed.split('?')[0]) || 'File locale';
        }
      } catch (e) {
        name = idbNameCache.get(trimmed) || idbNameCache.get(trimmed.split('?')[0]) || 'File locale';
      }
      
      let label = '📁 File';
      const lowerName = name.toLowerCase();
      if (lowerName.endsWith('.mp4') || lowerName.endsWith('.webm') || lowerName.endsWith('.mov') || lowerName.endsWith('.mkv') || lowerName.endsWith('.m4v')) {
        label = '🎬 Video';
      } else if (lowerName.endsWith('.mp3') || lowerName.endsWith('.wav') || lowerName.endsWith('.ogg') || lowerName.endsWith('.m4a')) {
        label = '🎵 Audio';
      } else if (lowerName.endsWith('.png') || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg') || lowerName.endsWith('.gif') || lowerName.endsWith('.svg') || lowerName.endsWith('.webp')) {
        label = '🖼️ Immagine';
      }
      
      // Se il file è presente tra gli asset noti del repository
      if (findKnownPublicAsset(trimmed)) {
        return { label, size: 'Sistema', name };
      }

      const isMissing = missingFiles.has(trimmed);
      if (isMissing) {
        return { label: '⚠️ ASSENTE', size: 'NON TROVATO LOCALE (ricarica)', name };
      }
      
      return { label, size: 'Pronto', name };
    }
    
    if (trimmed.startsWith('data:')) {
      const match = trimmed.match(/^data:([^;]+);base64,/);
      const mimeType = match ? match[1] : '';
      let label = '📁 File';
      if (mimeType.startsWith('image/')) {
        label = '🖼️ Immagine';
      } else if (mimeType.startsWith('audio/')) {
        label = '🎵 Audio';
      }
      const sizeInKb = Math.round((trimmed.length * 3) / 4 / 1024);
      const sizeStr = sizeInKb >= 1024 
        ? `${(sizeInKb / 1024).toFixed(1)} MB` 
        : `${sizeInKb} KB`;
      
      const first100 = trimmed.substring(0, 100);
      const name = localStorage.getItem('filename_' + first100) || 'File locale';
      return { label, size: sizeStr, name };
    }
    
    // Se è un percorso relativo (es. /Audio/..., /Video/... o /Icone/...)
    const withoutQuery = trimmed.split('?')[0];
    let label = '📁 File';
    const lowerVal = withoutQuery.toLowerCase();
    if (lowerVal.includes('/video/') || lowerVal.endsWith('.mp4') || lowerVal.endsWith('.webm') || lowerVal.endsWith('.mov') || lowerVal.endsWith('.mkv') || lowerVal.endsWith('.m4v')) {
      label = '🎬 Video';
    } else if (lowerVal.includes('audio') || lowerVal.endsWith('.mp3') || lowerVal.endsWith('.wav') || lowerVal.endsWith('.m4a') || lowerVal.endsWith('.ogg')) {
      label = '🎵 Audio';
    } else if (lowerVal.includes('icone') || lowerVal.includes('sfondo') || lowerVal.endsWith('.png') || lowerVal.endsWith('.jpg') || lowerVal.endsWith('.jpeg') || lowerVal.endsWith('.svg') || lowerVal.endsWith('.webp')) {
      label = '🖼️ Immagine';
    }
    
    const parts = withoutQuery.split('/');
    const name = parts[parts.length - 1] || withoutQuery;
    const isEditionAsset = withoutQuery.startsWith('/editions/') || withoutQuery.startsWith('editions/');
    
    return { label, size: isEditionAsset ? 'Edizione' : 'Sistema', name };
  };

  useEffect(() => {
    async function loadData() {
      let loadedState: any = null;

      const isElectron = (window as any).electron !== undefined;
      if (isElectron) {
        void refreshEditionsList();
        try {
          const fromSharedFile = await (window as any).electron.readSetupFile();
          if (fromSharedFile) {
            loadedState = fromSharedFile;
            console.log("[Setup] Caricato con successo dal file JSON dell'edizione attiva.");
          }
        } catch (err) {
          console.warn("[Setup] Impossibile leggere il file setup condiviso:", err);
        }
      }

      if (!loadedState) {
        const fromDb = await loadSetupStateDb();
        if (fromDb) {
          loadedState = fromDb;
          console.log("[Setup] Caricato da IndexedDB locale.");
        }
      }

      if (!loadedState) {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          try {
            loadedState = JSON.parse(saved);
            console.log("[Setup] Caricato da LocalStorage locale.");
          } catch (e) {
            console.error('[Setup] Error parsing LocalStorage setup state:', e);
          }
        }
      }

      if (loadedState) {
        const normalized = normalizeLoadedSetupState(loadedState);
        setState(normalized);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch { /* ignore quota */ }
      }
    }
    loadData();
  }, [normalizeLoadedSetupState, refreshEditionsList]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pdfMenuMode, setPdfMenuMode] = useState<'risposte' | 'check'>('risposte');
  const [openPdfMenu, setOpenPdfMenu] = useState(false);
  const headerPdfMenuRef = React.useRef<HTMLDivElement>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<SetupSectionKey, boolean>>(
    loadInitialCollapsedSections
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(SETUP_COLLAPSED_STORAGE_KEY, JSON.stringify(collapsedSections));
    } catch {
      // Ignora errori di scrittura localStorage
    }
  }, [collapsedSections]);

  const setSectionCollapsed = (key: SetupSectionKey, collapsed: boolean) => {
    setCollapsedSections((prev) => (prev[key] === collapsed ? prev : { ...prev, [key]: collapsed }));
  };

  const toggleSectionCollapsed = (key: SetupSectionKey) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Gestione modulare schede gioco (gameSlots)
  const gameSlots = React.useMemo(() => resolveGameSlots(state), [state]);
  const [collapsedSlots, setCollapsedSlots] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem('imperio_setup_collapsed_slots_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('imperio_setup_collapsed_slots_v1', JSON.stringify(collapsedSlots));
    } catch {}
  }, [collapsedSlots]);

  const toggleSlotCollapsed = (slotId: string) => {
    setCollapsedSlots((prev) => ({ ...prev, [slotId]: !prev[slotId] }));
  };

  const [gamePickerState, setGamePickerState] = useState<{
    open: boolean;
    mode: 'add' | 'change';
    targetSlotId?: string;
    targetBoxNum?: number;
  }>({ open: false, mode: 'add' });

  const updateSlotData = (slotId: string, nextData: any) => {
    setState((prev) => {
      const slots = resolveGameSlots(prev);
      const nextSlots = slots.map((s) =>
        s.id === slotId
          ? {
              ...s,
              titolo: nextData?.titolo !== undefined ? nextData.titolo : s.titolo,
              sottotitolo: nextData?.sottotitolo !== undefined ? nextData.sottotitolo : s.sottotitolo,
              data: nextData,
            }
          : s
      );
      return applyGameSlotsToState(prev, nextSlots);
    });
  };

  const updateSlotPhase = (slotId: string, phase: 1 | 2 | 3) => {
    setState((prev) => {
      const slots = resolveGameSlots(prev);
      const nextSlots = slots.map((s) => (s.id === slotId ? { ...s, phase } : s));
      return applyGameSlotsToState(prev, nextSlots);
    });
  };

  const handleMoveSlot = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= gameSlots.length || fromIdx === toIdx) return;
    setState((prev) => reorderGameSlotsInState(prev, fromIdx, toIdx));
    showToast(`↕️ BOX ${fromIdx + 1} spostato in posizione BOX ${toIdx + 1} (aggiornati Nadia e Max)`);
  };

  const handleConfirmGamePicker = ({
    catalogId,
    customTitle,
    phase,
  }: {
    catalogId: string;
    customTitle: string;
    phase: 1 | 2 | 3;
  }) => {
    const newSlot = createGameSlotFromCatalog(catalogId, {
      title: customTitle || undefined,
      phase,
    });
    if (gamePickerState.mode === 'change' && gamePickerState.targetSlotId) {
      const targetId = gamePickerState.targetSlotId;
      const targetNum = gamePickerState.targetBoxNum;
      setState((prev) => {
        const slots = resolveGameSlots(prev);
        const nextSlots = slots.map((s) =>
          s.id === targetId ? { ...newSlot, id: s.id } : s
        );
        return applyGameSlotsToState(prev, nextSlots);
      });
      setCollapsedSlots((prev) => ({ ...prev, [targetId]: false }));
      setGamePickerState({ open: false, mode: 'add' });
      showToast(`🔄 BOX ${targetNum ?? ''} cambiato in "${newSlot.titolo}"!`);
    } else {
      setState((prev) => {
        const slots = resolveGameSlots(prev);
        return applyGameSlotsToState(prev, [...slots, newSlot]);
      });
      setCollapsedSlots((prev) => ({ ...prev, [newSlot.id]: false }));
      setGamePickerState({ open: false, mode: 'add' });
      showToast(`➕ Aggiunto BOX ${gameSlots.length + 1}: "${newSlot.titolo}"!`);
      setTimeout(() => {
        document.getElementById(`setup-slot-${newSlot.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  };

  const handleRemoveSlot = (slot: GameSlot, boxNum: number) => {
    const filled = countSlotFilledQuestions(slot);
    if (
      filled > 0 &&
      !confirm(
        `Vuoi rimuovere BOX ${boxNum} ("${slot.titolo || getModuleMeta(slot.moduleType).name}")? Contiene ${filled} elementi compilati che verranno rimossi da questa edizione.`
      )
    ) {
      return;
    }
    setState((prev) => {
      const slots = resolveGameSlots(prev);
      const idx = slots.findIndex((s) => s.id === slot.id);
      if (idx === -1) return prev;
      const nextSlots = slots.filter((s) => s.id !== slot.id);
      // Riallinea targetBox di Nadia e Max dopo la rimozione
      const remapBox = (oldBox: number) => {
        if (oldBox === boxNum) return Math.min(Math.max(1, nextSlots.length), 1);
        if (oldBox > boxNum) return oldBox - 1;
        return oldBox;
      };
      const nextNadia = prev.nadia
        ? {
            ...prev.nadia,
            domande: (prev.nadia.domande || []).map((q) => ({
              ...q,
              targetBox: remapBox(Number(q.targetBox)),
            })),
          }
        : prev.nadia;
      const nextMax = prev.max
        ? { ...prev.max, targetBox: remapBox(Number(prev.max.targetBox)) }
        : prev.max;
      return applyGameSlotsToState({ ...prev, nadia: nextNadia, max: nextMax }, nextSlots);
    });
    showToast(`🗑️ BOX ${boxNum} rimosso dal torneo.`);
  };

  const renderDynamicSlotOptgroups = (keyPrefix: string) =>
    gameSlots.map((slot, idx) => {
      const boxNum = idx + 1;
      const meta = getModuleMeta(slot.moduleType);
      const labelTitle = slot.titolo || meta.name;
      if (slot.moduleType === 'finale_squadre') {
        return (
          <optgroup key={`${keyPrefix}_${slot.id}`} label={`BOX ${boxNum} — ${labelTitle}`}>
            <option value={`${boxNum}_1`}>BOX {boxNum} — {labelTitle}</option>
          </optgroup>
        );
      }
      const count = Math.max(1, getSlotQuestionCount(slot));
      const itemLabel =
        slot.moduleType === 'password'
          ? 'Manche'
          : slot.moduleType === 'frase_tempo'
            ? 'Frase'
            : slot.moduleType === 'cruciverba'
              ? 'Livello'
              : slot.moduleType === 'battaglia_navale'
                ? 'Manche'
                : 'Domanda';
      return (
        <optgroup
          key={`${keyPrefix}_${slot.id}`}
          label={`BOX ${boxNum} — ${labelTitle} (${count} ${itemLabel})`}
        >
          {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
            <option key={`${keyPrefix}_${slot.id}_${n}`} value={`${boxNum}_${n}`}>
              BOX {boxNum} — {itemLabel} #{n}
            </option>
          ))}
        </optgroup>
      );
    });

  const collapsedCount = ALL_SETUP_SECTION_KEYS.filter((key) => collapsedSections[key]).length;
  const allSlotsCollapsed = gameSlots.every((s) => Boolean(collapsedSlots[s.id]));
  const allSectionsCollapsed = collapsedCount === ALL_SETUP_SECTION_KEYS.length && allSlotsCollapsed;

  const setAllSectionsCollapsed = (collapsed: boolean) => {
    const next = ALL_SETUP_SECTION_KEYS.reduce(
      (acc, key) => ({ ...acc, [key]: collapsed }),
      {} as Record<SetupSectionKey, boolean>
    );
    setCollapsedSections(next);
    const nextSlotsCollapsed: Record<string, boolean> = {};
    gameSlots.forEach((s) => {
      nextSlotsCollapsed[s.id] = collapsed;
    });
    setCollapsedSlots(nextSlotsCollapsed);
  };

  const handleToggleAllSections = () => {
    setAllSectionsCollapsed(!allSectionsCollapsed);
  };

  const renderSectionToggleButton = (key: SetupSectionKey, sectionLabel: string) => {
    const isCollapsed = collapsedSections[key];
    return (
      <button
        type="button"
        aria-expanded={!isCollapsed}
        onClick={(e) => {
          e.stopPropagation();
          toggleSectionCollapsed(key);
        }}
        title={isCollapsed ? `Espandi ${sectionLabel}` : `Riduci ${sectionLabel}`}
        className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
          isCollapsed
            ? 'bg-white/10 hover:bg-white/15 text-white border-white/20'
            : 'bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border-white/10'
        }`}
      >
        {isCollapsed ? '▼ Espandi' : '▲ Riduci'}
      </button>
    );
  };

  // Sottosezioni riducibili dentro BOX 5 (Elenco Domande Finale e Titoli di Coda)
  const [box5DomandeCollapsed, setBox5DomandeCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('imperio_setup_box5_domande_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [box5TitoliCodaCollapsed, setBox5TitoliCodaCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('imperio_setup_box5_titoli_coda_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('imperio_setup_box5_domande_collapsed', String(box5DomandeCollapsed));
    } catch {}
  }, [box5DomandeCollapsed]);

  useEffect(() => {
    try {
      window.localStorage.setItem('imperio_setup_box5_titoli_coda_collapsed', String(box5TitoliCodaCollapsed));
    } catch {}
  }, [box5TitoliCodaCollapsed]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const clearLiveGameplayState = () => {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) {
        if (
          key.startsWith('playstate_') ||
          key.startsWith('password_') ||
          key === 'imperio_quiz_scores'
        ) {
          keysToRemove.push(key);
        }
      }
    }
    keysToRemove.forEach((key) => {
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: null }));
      if ((window as any).electron?.broadcastState) {
        (window as any).electron.broadcastState({
          localStorageUpdate: { key, value: null },
        });
      }
    });
  };

  const handleResetSession = () => {
    if (confirm("Sei sicuro di voler azzerare tutti gli stati interattivi dei giochi (step svelati, timer, parole indovinate) e tutti i punteggi delle squadre? I contenuti del setup (canzoni, immagini, definizioni) non verranno persi.")) {
      clearLiveGameplayState();
      showToast('🔄 Stati dei giochi e punteggi azzerati!');
    }
  };

  const openPrintFallbackWindow = (htmlDoc: string, width = 1140, height = 800, autoPrint = true) => {
    const printWindow = window.open('', '_blank', `width=${width},height=${height}`);
    if (!printWindow) {
      showToast('❌ Popup bloccato! Consenti i popup per questo sito e riprova.');
      return;
    }
    printWindow.document.write(htmlDoc);
    printWindow.document.close();
    printWindow.focus();
    if (autoPrint) {
      setTimeout(() => { printWindow.print(); }, 600);
    }
  };

  const handleDownloadPDF = async () => {
    const squadreNomi = state.punteggi?.nomiSquadre || ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];

    const fileLabel = (val: string | undefined): string => {
      if (!val || val.trim() === '') return '—';
      const trimmed = val.trim();
      if (trimmed.startsWith('idb://')) {
        try {
          const match = trimmed.match(/[?&]name=([^&]+)/);
          if (match) return decodeURIComponent(match[1]);
        } catch { /* ignore */ }
        return 'File locale';
      }
      if (trimmed.startsWith('data:')) return '(file incorporato)';
      const parts = trimmed.split('/');
      return parts[parts.length - 1] || trimmed;
    };

    const escapeHtml = (val: string | undefined): string => {
      if (!val) return '';
      return val
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    };

    let sectionsHtml = '';

    // ── MILLE E UNA NADIA (helper per inserimento nel punto esatto del quiz) ──
    const validNadia = [...(state.nadia?.domande || [])]
      .filter((d) => d.domanda || d.rispostaCorretta)
      .sort(
        (a, b) =>
          (Number(a.targetBox) * 1000 + Number(a.targetQuestion)) -
          (Number(b.targetBox) * 1000 + Number(b.targetQuestion))
      )
      .map((nd, idx) => ({ nd, nadiaNum: idx + 1 }));

    const placedNadiaIndices = new Set<number>();

    const formatNadiaSlotLabel = (box: number, question: number): string => {
      const targetSlot = gameSlots[box - 1];
      if (targetSlot?.moduleType === 'password') return `BOX ${box} — Manche #${question}`;
      if (targetSlot?.moduleType === 'frase_tempo') return `BOX ${box} — Frase #${question}`;
      if (targetSlot?.moduleType === 'finale_squadre') return `BOX ${box} — ${targetSlot.titolo || 'Finale a Squadre'}`;
      if (targetSlot?.moduleType === 'cruciverba') return `BOX ${box} — Cruciverba #${question}`;
      if (targetSlot?.moduleType === 'battaglia_navale') return `BOX ${box} — Battaglia Navale #${question}`;
      return `BOX ${box} — Domanda #${question}`;
    };

    const renderNadiaCard = (nd: NadiaQuestionItem, nadiaNum: number): string => {
      const orderedOpts = getNadiaOrderedOptions(nd);
      const correctLetter = getNadiaCorrectLetter(getNadiaQuestionOrder(nd));
      return `<div class="slide-block nadia-block">
        <div class="slide-num nadia-num">✨ MILLE E UNA NADIA #${nadiaNum} — ${formatNadiaSlotLabel(Number(nd.targetBox), Number(nd.targetQuestion))} — Lettera Esatta: <strong>${correctLetter}</strong></div>
        <table>
          <tr><th>Domanda</th><td><strong>${escapeHtml(nd.domanda) || '—'}</strong></td></tr>
          ${orderedOpts
            .map((opt) =>
              opt.isCorrect
                ? `<tr class="nadia-correct"><th>Opzione ${opt.letter} (ESATTA)</th><td class="nadia-correct-val">✓ ${opt.letter} — ${escapeHtml(opt.text) || '—'}</td></tr>`
                : `<tr><th>Opzione ${opt.letter}</th><td>${opt.letter} — ${escapeHtml(opt.text) || '—'}</td></tr>`
            )
            .join('')}
          ${nd.notePresentatore?.trim() ? `<tr><th>Note Presentatore</th><td>${escapeHtml(nd.notePresentatore).replace(/\n/g, '<br/>')}</td></tr>` : ''}
        </table>
      </div>`;
    };

    const renderNadiaForSlot = (box: number, question: number): string => {
      let html = '';
      validNadia.forEach((entry, idx) => {
        if (
          !placedNadiaIndices.has(idx) &&
          Number(entry.nd.targetBox) === box &&
          Number(entry.nd.targetQuestion) === question
        ) {
          placedNadiaIndices.add(idx);
          html += renderNadiaCard(entry.nd, entry.nadiaNum);
        }
      });
      return html;
    };

    const renderRemainingNadiaForBox = (box: number): string => {
      let html = '';
      validNadia.forEach((entry, idx) => {
        if (!placedNadiaIndices.has(idx) && Number(entry.nd.targetBox) === box) {
          placedNadiaIndices.add(idx);
          html += renderNadiaCard(entry.nd, entry.nadiaNum);
        }
      });
      return html;
    };

    // ── GIOCHI DINAMICI (BOX 1..N DA REGISTRO MODULARE) ───────────────────────
    gameSlots.forEach((slot, slotIdx) => {
      const boxNum = slotIdx + 1;
      const meta = getModuleMeta(slot.moduleType);
      const slotData = (slot.data || {}) as any;
      const slotTitle = slot.titolo || slotData.titolo || meta.name;

      if (slot.moduleType === 'nessuno') {
        sectionsHtml += `<section class="game-section">
          <h2>🎵 BOX ${boxNum} — ${escapeHtml(slotTitle)}</h2>`;
        const qKeys = Array.from(
          new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, ...Object.keys(slotData.questions || {}).map(Number)])
        )
          .filter((n) => !Number.isNaN(n) && n >= 1)
          .sort((a, b) => a - b);
        for (const i of qKeys) {
          const q = slotData.questions?.[i];
          if (q) {
            const tipo = q.tipo || 'canzone';
            if (tipo === 'canzone') {
              const c = q.canzone || {};
              if (c.titolo || c.indizi?.some((v: string) => v)) {
                sectionsHtml += `<div class="slide-block">
                  <div class="slide-num">Domanda ${i} — Tipo: Canzone</div>
                  <table>
                    <tr><th>Titolo</th><td>${escapeHtml(c.titolo) || '—'}</td></tr>
                    <tr><th>Anno</th><td>${escapeHtml(c.anno) || '—'}</td></tr>
                    ${(c.indizi || []).map((ind: string, j: number) => `<tr><th>Indizio ${j + 1}</th><td>${escapeHtml(ind) || '—'}</td></tr>`).join('')}
                    <tr><th>Audio strumenti (5)</th><td>${(c.audioFiles || []).map((f: string, j: number) => `S${j + 1}: ${fileLabel(f)}`).join(' &nbsp;|&nbsp; ')}</td></tr>
                    <tr><th>Soluzione Audio</th><td>${fileLabel(c.soluzioneAudio)}</td></tr>
                    ${q.notePresentatore ? `<tr><th>Note Presentatore</th><td>${escapeHtml(q.notePresentatore)}</td></tr>` : ''}
                  </table>
                </div>`;
              }
            } else {
              const im = q.immagine || {};
              if (im.soluzione || im.indizi?.some((v: string) => v)) {
                sectionsHtml += `<div class="slide-block">
                  <div class="slide-num">Domanda ${i} — Tipo: Immagine</div>
                  <table>
                    ${im.categoria ? `<tr><th>Categoria</th><td>${escapeHtml(im.categoria)}</td></tr>` : ''}
                    <tr><th>Soluzione</th><td>${escapeHtml(im.soluzione) || '—'}</td></tr>
                    ${(im.indizi || []).map((ind: string, j: number) => `<tr><th>Indizio ${j + 1}</th><td>${escapeHtml(ind) || '—'}</td></tr>`).join('')}
                    <tr><th>Immagine</th><td>${fileLabel(im.immagineJpg)}</td></tr>
                    <tr><th>Audio conferma</th><td>${fileLabel(im.confermaAudio)}</td></tr>
                    ${q.notePresentatore ? `<tr><th>Note Presentatore</th><td>${escapeHtml(q.notePresentatore)}</td></tr>` : ''}
                  </table>
                </div>`;
              }
            }
          }
          sectionsHtml += renderNadiaForSlot(boxNum, i);
        }
        sectionsHtml += renderRemainingNadiaForBox(boxNum);
        sectionsHtml += `</section>`;
      } else if (slot.moduleType === 'classifiche') {
        sectionsHtml += `<section class="game-section">
          <h2>🎼 BOX ${boxNum} — ${escapeHtml(slotTitle)}</h2>`;
        const qKeys = Object.keys(slotData.questions || {})
          .map(Number)
          .filter((n) => !Number.isNaN(n) && n >= 1)
          .sort((a, b) => a - b);
        const activeKeys = qKeys.length > 0 ? qKeys : [1, 2, 3, 4, 5, 6];
        for (const i of activeKeys) {
          const q = slotData.questions?.[i];
          if (q) {
            const tipo = q.tipo || 'canzone';
            if (tipo === 'canzone') {
              const c = q.canzone || {};
              if (c.titolo || c.artista || c.indizi?.some((v: string) => v)) {
                sectionsHtml += `<div class="slide-block">
                  <div class="slide-num">Domanda ${i} — Tipo: Classifica Musicale</div>
                  <table>
                    <tr><th>Domanda</th><td>${escapeHtml(c.domanda) || '—'}</td></tr>
                    <tr><th>Titolo</th><td>${escapeHtml(c.titolo) || '—'}</td></tr>
                    <tr><th>Artista</th><td>${escapeHtml(c.artista) || '—'}</td></tr>
                    <tr><th>Info</th><td>${escapeHtml(c.info) || '—'}</td></tr>
                    ${(c.risposte || []).map((r: string, j: number) => `<tr><th>Strumento ${j + 1}</th><td><strong>${escapeHtml(r) || '—'}</strong> — ${escapeHtml(c.indizi?.[j]) || '—'}</td></tr>`).join('')}
                    <tr><th>Soluzione Audio</th><td>${fileLabel(c.soluzioneAudio)}</td></tr>
                    ${q.notePresentatore ? `<tr><th>Note Presentatore</th><td>${escapeHtml(q.notePresentatore)}</td></tr>` : ''}
                  </table>
                </div>`;
              }
            } else {
              const im = q.immagine || {};
              if (im.soluzioneTesto || im.lista10?.some((v: string) => v)) {
                sectionsHtml += `<div class="slide-block">
                  <div class="slide-num">Domanda ${i} — Tipo: Classifica Immagine</div>
                  <table>
                    <tr><th>Domanda</th><td>${escapeHtml(im.domanda) || '—'}</td></tr>
                    ${im.categoria ? `<tr><th>Categoria</th><td>${escapeHtml(im.categoria)}</td></tr>` : ''}
                    <tr><th>Soluzione</th><td>${escapeHtml(im.soluzioneTesto) || '—'}</td></tr>
                    ${(im.lista10 || []).map((r: string, j: number) => `<tr><th>Indizio ${j + 1}</th><td>${escapeHtml(r) || '—'}</td></tr>`).join('')}
                    <tr><th>Immagine</th><td>${fileLabel(im.immagineJpg)}</td></tr>
                    <tr><th>Soluzione Audio</th><td>${fileLabel(im.soluzioneAudio)}</td></tr>
                    ${q.notePresentatore ? `<tr><th>Note Presentatore</th><td>${escapeHtml(q.notePresentatore)}</td></tr>` : ''}
                  </table>
                </div>`;
              }
            }
          }
          sectionsHtml += renderNadiaForSlot(boxNum, i);
        }
        sectionsHtml += renderRemainingNadiaForBox(boxNum);
        sectionsHtml += `</section>`;
      } else if (slot.moduleType === 'password') {
        sectionsHtml += `<section class="game-section">
          <h2>🔑 BOX ${boxNum} — ${escapeHtml(slotTitle)}</h2>`;
        for (let i = 1; i <= 3; i++) {
          const q = slotData.questions?.[i];
          if (q) {
            const hasContent = q.squadra1?.[0]?.parola || q.squadra2?.[0]?.parola || q.squadra3?.[0]?.parola || q.parolaBomba;
            if (hasContent) {
              const squadraKeys: Array<'squadra1' | 'squadra2' | 'squadra3'> = ['squadra1', 'squadra2', 'squadra3'];
              sectionsHtml += `<div class="slide-block">
                <div class="slide-num">Manche ${i}</div>
                <table>
                  <tr><th>Parola Bomba</th><td>${escapeHtml(q.parolaBomba) || '—'}</td></tr>
                  <tr><th>Parole Nulle</th><td>${escapeHtml((q.paroleNulle || []).join(', ')) || '—'}</td></tr>
                  ${q.notePresentatore ? `<tr><th>Note Presentatore</th><td>${escapeHtml(q.notePresentatore)}</td></tr>` : ''}
                </table>
                ${squadraKeys.map((sk, si) => {
                  const words = q[sk];
                  return `<div class="sub-group">${escapeHtml(squadreNomi[si])}
                    <table>${(words || []).map((w: any, wi: number) =>
                      `<tr><th>Parola ${wi + 1}</th><td>${escapeHtml(w.parola) || '—'}</td></tr>`
                    ).join('')}</table>
                  </div>`;
                }).join('')}
                ${(q.suggerimenti && q.suggerimenti.some(Boolean)) ? `
                  <div class="sub-group">Suggerimenti Manche (${q.suggerimenti.filter(Boolean).length} parole)
                    <p style="font-size: 11px; margin-top: 4px; line-height: 1.5; color: #333;">${q.suggerimenti.filter(Boolean).map((s: string, idx: number) => `<strong>${idx + 1}.</strong> ${escapeHtml(s)}`).join(' &nbsp;•&nbsp; ')}</p>
                  </div>
                ` : ''}
              </div>`;
            }
          }
          sectionsHtml += renderNadiaForSlot(boxNum, i);
        }
        sectionsHtml += renderRemainingNadiaForBox(boxNum);
        sectionsHtml += `</section>`;
      } else if (slot.moduleType === 'frase_tempo') {
        const frasi = slotData.frasi || [];
        sectionsHtml += `<section class="game-section">
          <h2>⏱️ BOX ${boxNum} — ${escapeHtml(slotTitle)}</h2>`;
        if (frasi.length === 0) {
          sectionsHtml += `<p class="empty">Nessuna frase inserita.</p>`;
        } else {
          const renderFrasiTable = (rowsHtml: string) => `<table class="frasi-table">
            <thead>
              <tr>
                <th style="width:28px;text-align:center">#</th>
                <th style="width:auto">Frase</th>
                <th style="width:155px">Indizio</th>
                <th style="width:68px;text-align:center">Bonus</th>
                <th style="width:54px;text-align:right">Punti</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>`;

          let pendingRowsHtml = '';
          frasi.forEach((f: any, i: number) => {
            const item = (typeof f === 'string' ? { testo: f, indizio: '', bonus: '', punti: 1000, notePresentatore: '' } : f) as any;
            const noteStr = typeof item.notePresentatore === 'string' ? item.notePresentatore.trim() : '';
            const hasNote = noteStr.length > 0;
            const altClass = i % 2 === 1 ? ' is-alt' : '';
            pendingRowsHtml += `<tr class="frase-row${hasNote ? ' has-note' : ''}${altClass}">
              <td style="text-align:center;font-weight:700">${i + 1}</td>
              <td class="frase-cell">${escapeHtml(item.testo) || '—'}</td>
              <td>${escapeHtml(item.indizio) || '—'}</td>
              <td style="text-align:center">${escapeHtml(item.bonus) || '—'}</td>
              <td style="text-align:right">${item.punti ?? 1000}</td>
            </tr>`;
            if (hasNote) {
              pendingRowsHtml += `<tr class="frase-note-row${altClass}">
                <td colspan="5" class="frase-note-cell"><strong>Note Relatore:</strong> ${escapeHtml(noteStr).replace(/\n/g, '<br/>')}</td>
              </tr>`;
            }

            const nadiaHtml = renderNadiaForSlot(boxNum, i + 1);
            if (nadiaHtml) {
              sectionsHtml += renderFrasiTable(pendingRowsHtml);
              pendingRowsHtml = '';
              sectionsHtml += nadiaHtml;
            }
          });
          if (pendingRowsHtml) {
            sectionsHtml += renderFrasiTable(pendingRowsHtml);
          }
        }
        sectionsHtml += renderRemainingNadiaForBox(boxNum);
        sectionsHtml += `</section>`;
      } else if (slot.moduleType === 'finale_squadre') {
        const domandeG5 = slotData.domande || [];
        sectionsHtml += `<section class="game-section">
          <h2>🎲 BOX ${boxNum} — ${escapeHtml(slotTitle)}</h2>`;
        if (domandeG5.length === 0) {
          sectionsHtml += `<p class="empty">Nessuna domanda configurata per la finale.</p>`;
        } else {
          sectionsHtml += `<table class="g5-table">
            <thead>
              <tr>
                <th style="width:30px;text-align:center">#</th>
                <th style="width:72px;text-align:center">Tempo</th>
                <th style="width:auto">Domanda</th>
                <th style="width:160px">Risposta</th>
              </tr>
            </thead>
            <tbody>
              ${domandeG5.map((d: any) => {
                const badgeBg = d.tempo === 'passato' ? '#e0f2fe' : d.tempo === 'futuro' ? '#fef3c7' : '#dcfce7';
                const badgeColor = d.tempo === 'passato' ? '#0369a1' : d.tempo === 'futuro' ? '#b45309' : '#15803d';
                return `<tr>
                  <td style="text-align:center;font-weight:bold">${d.numero}</td>
                  <td style="text-align:center;padding:4px 4px">
                    <span style="display:inline-block;padding:2px 5px;border-radius:10px;font-size:7.2pt;font-weight:bold;text-transform:uppercase;white-space:nowrap;background:${badgeBg};color:${badgeColor}">
                      ${escapeHtml(d.tempo)}
                    </span>
                  </td>
                  <td style="font-weight:500">${escapeHtml(d.testo).replace(/\n/g, '<br/>') || '—'}</td>
                  <td style="font-weight:bold;color:#1e293b">${escapeHtml(d.risposta).replace(/\n/g, '<br/>') || '—'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>`;
        }
        if (slotData.notePresentatore) {
          sectionsHtml += `<div class="sub-group">Note Presentatore
            <p style="font-size:10pt;color:#333;margin-top:4px">${escapeHtml(slotData.notePresentatore)}</p>
          </div>`;
        }
        sectionsHtml += renderRemainingNadiaForBox(boxNum);
        sectionsHtml += `</section>`;
      } else if (slot.moduleType === 'cruciverba') {
        const livelli = Array.isArray(slotData.livelli) ? slotData.livelli : [];
        sectionsHtml += `<section class="game-section">
          <h2>🧩 BOX ${boxNum} — ${escapeHtml(slotTitle)}</h2>`;
        if (livelli.length === 0) {
          sectionsHtml += `<p class="empty">Nessun livello di cruciverba configurato.</p>`;
        } else {
          livelli.forEach((lv: any, i: number) => {
            const entries: Array<any> = Array.isArray(lv.parole) ? lv.parole : [];
            sectionsHtml += `<div class="slide-block">
              <div class="slide-num">Livello ${i + 1}${lv.tema ? ` — Tema: ${escapeHtml(lv.tema)}` : ''}</div>
              <table>
                ${entries
                  .map((entry, wi) => {
                    const word = typeof entry === 'string' ? entry : entry?.parola || '';
                    const def = typeof entry === 'string' ? '' : entry?.definizione || '';
                    return `<tr><th>Parola ${wi + 1}</th><td><strong>${escapeHtml(word) || '—'}</strong>${def ? ` — ${escapeHtml(def)}` : ''}</td></tr>`;
                  })
                  .join('')}
                ${lv.notePresentatore ? `<tr><th>Note Presentatore</th><td>${escapeHtml(lv.notePresentatore)}</td></tr>` : ''}
              </table>
            </div>`;
            sectionsHtml += renderNadiaForSlot(boxNum, i + 1);
          });
        }
        sectionsHtml += renderRemainingNadiaForBox(boxNum);
        sectionsHtml += `</section>`;
      } else if (slot.moduleType === 'battaglia_navale') {
        const manches = Array.isArray(slotData.manches) ? slotData.manches : [];
        sectionsHtml += `<section class="game-section">
          <h2>⚓ BOX ${boxNum} — ${escapeHtml(slotTitle)}</h2>`;
        if (manches.length === 0) {
          sectionsHtml += `<p class="empty">Nessuna manche di Battaglia Navale configurata.</p>`;
        } else {
          manches.forEach((m: any, i: number) => {
            const lista = Array.isArray(m.lista10) ? m.lista10 : [];
            sectionsHtml += `<div class="slide-block">
              <div class="slide-num">Manche ${i + 1}${m.categoria ? ` — ${escapeHtml(m.categoria)}` : ''}</div>
              <table>
                <tr><th>Domanda Lista</th><td><strong>${escapeHtml(m.domanda) || '—'}</strong></td></tr>
                ${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
                  .map((pos) => {
                    const shots = pos >= 9 ? 5 : pos >= 6 ? 3 : 2;
                    return `<tr><th>#${pos} (${shots} colpi)</th><td>${escapeHtml(lista[pos - 1]) || '—'}</td></tr>`;
                  })
                  .join('')}
                ${m.notePresentatore ? `<tr><th>Note Presentatore</th><td>${escapeHtml(m.notePresentatore)}</td></tr>` : ''}
              </table>
            </div>`;
            sectionsHtml += renderNadiaForSlot(boxNum, i + 1);
          });
        }
        sectionsHtml += renderRemainingNadiaForBox(boxNum);
        sectionsHtml += `</section>`;
      } else if (slot.moduleType === 'custom_quiz') {
        const domande = Array.isArray(slotData.domande) ? slotData.domande : [];
        sectionsHtml += `<section class="game-section">
          <h2>🎯 BOX ${boxNum} — ${escapeHtml(slotTitle)}</h2>`;
        if (domande.length === 0) {
          sectionsHtml += `<p class="empty">Nessuna domanda configurata per questo gioco personalizzato.</p>`;
        } else {
          domande.forEach((q: any, i: number) => {
            const isOpen = q.modalita === 'open';
            const letters = ['A', 'B', 'C', 'D'];
            const correctIdx = typeof q.rispostaCorrettaIdx === 'number' ? q.rispostaCorrettaIdx : 0;
            sectionsHtml += `<div class="slide-block">
              <div class="slide-num">Domanda ${i + 1} — ${isOpen ? 'Risposta Aperta' : 'Scelta Multipla'}${q.categoria ? ` • ${escapeHtml(q.categoria)}` : ''} • ${q.punti ?? slotData.puntiDefault ?? 1000} pt</div>
              <table>
                <tr><th>Domanda</th><td><strong>${escapeHtml(q.domanda) || '—'}</strong></td></tr>
                ${
                  isOpen
                    ? `<tr><th>Soluzione</th><td><strong>${escapeHtml(q.rispostaAperta) || '—'}</strong></td></tr>
                       ${(q.indizi || []).filter(Boolean).map((ind: string, j: number) => `<tr><th>Indizio ${j + 1}</th><td>${escapeHtml(ind)}</td></tr>`).join('')}`
                    : (q.opzioni || [])
                        .map((opt: string, oi: number) =>
                          oi === correctIdx
                            ? `<tr class="nadia-correct"><th>Opzione ${letters[oi]} (ESATTA)</th><td class="nadia-correct-val">✓ ${letters[oi]} — ${escapeHtml(opt) || '—'}</td></tr>`
                            : `<tr><th>Opzione ${letters[oi]}</th><td>${letters[oi]} — ${escapeHtml(opt) || '—'}</td></tr>`
                        )
                        .join('')
                }
                ${q.mediaUrl ? `<tr><th>Media</th><td>${fileLabel(q.mediaUrl)}</td></tr>` : ''}
                ${q.notePresentatore ? `<tr><th>Note Presentatore</th><td>${escapeHtml(q.notePresentatore)}</td></tr>` : ''}
              </table>
            </div>`;
            sectionsHtml += renderNadiaForSlot(boxNum, i + 1);
          });
        }
        sectionsHtml += renderRemainingNadiaForBox(boxNum);
        sectionsHtml += `</section>`;
      }
    });

    // Fallback: eventuali domande Nadia non collegate ai Box 1-5
    const unplacedNadiaHtml = validNadia
      .map((entry, idx) => (!placedNadiaIndices.has(idx) ? renderNadiaCard(entry.nd, entry.nadiaNum) : ''))
      .join('');
    if (unplacedNadiaHtml) {
      sectionsHtml += `<section class="game-section">
        <h2>✨ MILLE E UNA NADIA — Altre Domande</h2>
        ${unplacedNadiaHtml}
      </section>`;
    }

    // ── SQUADRE ───────────────────────────────────────────────────────────────
    sectionsHtml += `<section class="game-section">
      <h2>🏆 Configurazione Squadre</h2>
      <table>
        ${squadreNomi.map((n, i) => `<tr><th>Squadra ${i + 1}</th><td>${n || '—'}</td></tr>`).join('')}
      </table>
    </section>`;

    const htmlDoc = `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8"/>
  <title>IMPERIO — Riepilogo Setup</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 11pt; color: #1a1a2e; background: #fff; padding: 20mm 15mm; }
    .cover { text-align: center; padding: 12mm 0 10mm; border-bottom: 3px solid #d24726; margin-bottom: 10mm; }
    .cover h1 { font-size: 26pt; font-weight: 900; color: #d24726; letter-spacing: 4px; }
    .cover p { font-size: 10pt; color: #666; margin-top: 3mm; }
    .game-section { margin-bottom: 8mm; }
    .game-section h2 { font-size: 12pt; font-weight: 800; color: #fff; background: #d24726; padding: 5px 10px; border-radius: 4px; margin-bottom: 4mm; }
    .slide-block { margin-bottom: 5mm; border: 1px solid #e0e0e0; border-radius: 6px; overflow: hidden; page-break-inside: avoid; }
    .slide-num { background: #f5f5f5; font-size: 9pt; font-weight: 700; padding: 4px 10px; color: #555; border-bottom: 1px solid #e0e0e0; }
    .frasi-table { margin-bottom: 4mm; table-layout: fixed; }
    .frasi-table tbody tr:nth-child(even) td { background: transparent; }
    .frasi-table .frase-row td { background: #fff; border-bottom: 1.5px solid #ddd; }
    .frasi-table .frase-row.is-alt td { background: #fafafa; }
    .frasi-table .frase-row.has-note { page-break-after: avoid; break-after: avoid; }
    .frasi-table .frase-row.has-note td { border-bottom: none; padding-bottom: 2px; }
    .frasi-table .frase-note-row { page-break-before: avoid; break-before: avoid; page-break-inside: avoid; break-inside: avoid; }
    .frasi-table .frase-note-cell { padding: 3px 10px 7px 36px; font-size: 8.5pt; line-height: 1.38; color: #3f3f46; background: #f8fafc !important; border-bottom: 1.5px solid #ddd; }
    .frasi-table .frase-note-cell strong { color: #b45309; font-size: 7.8pt; text-transform: uppercase; letter-spacing: 0.4px; margin-right: 4px; }
    .g5-table { table-layout: fixed; }
    table { width: 100%; border-collapse: collapse; font-size: 10pt; }
    table th { text-align: left; width: 150px; padding: 4px 10px; background: #fafafa; color: #888; font-weight: 600; font-size: 9pt; border-bottom: 1px solid #eee; }
    table td { padding: 4px 10px; color: #1a1a2e; border-bottom: 1px solid #eee; word-break: break-word; }
    .frase-cell { font-weight: 700; letter-spacing: 1px; }
    .sub-group { padding: 5px 10px 0; font-size: 9pt; font-weight: 700; color: #d24726; border-top: 1px solid #eee; }
    .empty { color: #aaa; font-style: italic; padding: 6px 10px; font-size: 10pt; }
    thead tr th { background: #eee; color: #555; }
    tbody tr:nth-child(even) td { background: #fafafa; }
    .nadia-block { border: 2px solid #d97706; background: #fffdf7; margin: 4mm 0 5mm; }
    .nadia-num { background: #fef3c7; color: #92400e; border-bottom: 1px solid #f59e0b; }
    .nadia-block table tr.nadia-correct th { background: #dcfce7; color: #166534; }
    .nadia-block table tr.nadia-correct td { background: #e8f5e9; color: #2e7d32; font-weight: bold; }
    @media print {
      body { padding: 8mm 10mm; }
      .game-section h2, .nadia-block, .nadia-num, .nadia-block table tr.nadia-correct th, .nadia-block table tr.nadia-correct td, .frasi-table .frase-note-cell {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="cover">
    <h1>IMPERIO</h1>
    <p>Riepilogo Risposte Setup — generato il ${new Date().toLocaleDateString('it-IT', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
  </div>
  ${sectionsHtml}
</body>
</html>`;

    if ((window as any).electron?.saveHtmlPdf) {
      const res = await (window as any).electron.saveHtmlPdf({
        html: htmlDoc,
        defaultFileName: 'IMPERIO — Riepilogo Setup.pdf',
        landscape: false,
        pageSize: 'A4',
      });
      if (res?.success) {
        showToast('✅ PDF riepilogo salvato con successo!');
      } else if (!res?.canceled) {
        openPrintFallbackWindow(htmlDoc, 960, 720);
      }
      return;
    }

    openPrintFallbackWindow(htmlDoc, 960, 720);
  };

  useEffect(() => {
    if (!openPdfMenu) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (headerPdfMenuRef.current?.contains(target)) {
        return;
      }
      setOpenPdfMenu(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPdfMenu(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPdfMenu]);

  const handleDownloadCheckPDF = async () => {
    const htmlDoc = buildCheckPdfHtml(state, missingFiles);

    if ((window as any).electron?.saveHtmlPdf) {
      const res = await (window as any).electron.saveHtmlPdf({
        html: htmlDoc,
        defaultFileName: 'IMPERIO — Checklist Verifica 26.pdf',
        landscape: false,
        pageSize: 'A4',
      });
      if (res?.success) {
        showToast('✅ PDF checklist di verifica salvato con successo!');
      } else if (!res?.canceled) {
        openPrintFallbackWindow(htmlDoc, 960, 720);
      }
      return;
    }

    openPrintFallbackWindow(htmlDoc, 960, 720);
  };

  const renderPdfSplitButton = () => {
    const isCheck = pdfMenuMode === 'check';

    const triggerDownload = () => {
      setOpenPdfMenu(false);
      if (isCheck) {
        void handleDownloadCheckPDF();
      } else {
        void handleDownloadPDF();
      }
    };

    return (
      <div ref={headerPdfMenuRef} className="relative inline-flex items-stretch">
        <button
          type="button"
          onClick={triggerDownload}
          title={
            isCheck
              ? 'Genera il PDF checklist di verifica tecnica e contenuti per il 26'
              : 'Genera un PDF riepilogativo con tutte le risposte inserite nel setup'
          }
          className="px-3.5 py-2 text-xs font-semibold rounded-l-lg bg-emerald-700/20 hover:bg-emerald-700/30 text-emerald-300 border border-emerald-600/30 hover:border-emerald-500/50 transition-all flex items-center gap-2"
        >
          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d={
                isCheck
                  ? 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4'
                  : 'M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z'
              }
            />
          </svg>
          <span>{isCheck ? 'Scarica PDF Check (26)' : 'Scarica PDF Risposte'}</span>
        </button>

        <button
          type="button"
          onClick={() => setOpenPdfMenu((prev) => !prev)}
          aria-haspopup="menu"
          aria-expanded={openPdfMenu}
          title="Scegli quale PDF generare"
          className="px-2 py-2 rounded-r-lg bg-emerald-700/20 hover:bg-emerald-700/35 text-emerald-300 border border-l-0 border-emerald-600/30 hover:border-emerald-500/50 transition-all flex items-center justify-center"
        >
          <svg
            className={`w-3.5 h-3.5 transition-transform duration-150 ${openPdfMenu ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {openPdfMenu && (
          <div
            role="menu"
            className="absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-xl bg-[#1f1f23] border border-white/15 shadow-2xl p-1.5 backdrop-blur-md"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setPdfMenuMode('risposte');
                setOpenPdfMenu(false);
              }}
              className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex items-start gap-2.5 ${
                pdfMenuMode === 'risposte'
                  ? 'bg-emerald-700/25 text-emerald-200 border border-emerald-500/30'
                  : 'text-slate-200 hover:bg-white/10 border border-transparent'
              }`}
            >
              <span className="mt-0.5 text-sm leading-none">{pdfMenuMode === 'risposte' ? '✓' : '•'}</span>
              <span className="flex flex-col">
                <span className="text-xs font-semibold">PDF Risposte</span>
                <span className="text-[10px] text-slate-400">Riepilogo completo con tutte le risposte</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setPdfMenuMode('check');
                setOpenPdfMenu(false);
              }}
              className={`w-full text-left px-3 py-2 mt-1 rounded-lg transition-colors flex items-start gap-2.5 ${
                pdfMenuMode === 'check'
                  ? 'bg-emerald-700/25 text-emerald-200 border border-emerald-500/30'
                  : 'text-slate-200 hover:bg-white/10 border border-transparent'
              }`}
            >
              <span className="mt-0.5 text-sm leading-none">{pdfMenuMode === 'check' ? '✓' : '•'}</span>
              <span className="flex flex-col">
                <span className="text-xs font-semibold">PDF Check (26)</span>
                <span className="text-[10px] text-slate-400">Checklist verifica tecnica, media e giochi</span>
              </span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const persistSetupState = async (nextState: QuizSetupState, toastMsg: string) => {
    if (activeEditionRef.current?.locked) {
      showToast(`🔒 "${activeEditionRef.current.name}" è protetta come preset. Sbloccala o crea una Nuova Edizione per salvare modifiche.`);
      return;
    }
    try {
      const cleanState = sanitizeSetupStateWithKnownAssets(nextState);
      setState(cleanState);

      const isElectron = (window as any).electron !== undefined;
      if (isElectron) {
        try {
          const writeRes = await (window as any).electron.writeSetupFile(cleanState);
          if (writeRes?.locked) {
            showToast(`🔒 ${writeRes.error || 'Edizione protetta in sola lettura.'}`);
            return;
          }
          console.log('[Setup] Salvato con successo nel file JSON dell’edizione attiva.');
          void refreshEditionsList();
        } catch (err) {
          console.error('[Setup] Errore nel salvataggio su file condiviso:', err);
        }
      }

      await saveSetupStateDb(cleanState);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanState));
      } catch (e) {
        console.warn('LocalStorage limit reached, saved safely to IndexedDB:', e);
      }
      if (Array.isArray(cleanState.punteggi?.nomiSquadre) && cleanState.punteggi.nomiSquadre.length === 3) {
        try {
          const serializedNames = JSON.stringify(cleanState.punteggi.nomiSquadre);
          localStorage.setItem('playstate_team_names', serializedNames);
          window.dispatchEvent(new CustomEvent('local-storage-update', {
            detail: { key: 'playstate_team_names', value: serializedNames },
          }));
        } catch {}
      }

      if ((window as any).electron?.broadcastState) {
        (window as any).electron.broadcastState({
          setupStateUpdate: cleanState,
        });
      }
      if (toastMsg) {
        showToast(toastMsg);
      }
    } catch (e) {
      console.error('Failed to save setup:', e);
      showToast('❌ Errore durante il salvataggio dei dati');
    }
  };

  const persistScalettaQuietly = async (nextScaletta: ScalettaConfig) => {
    if (activeEditionRef.current?.locked) return;
    try {
      const nextState: QuizSetupState = {
        ...stateRef.current,
        scaletta: nextScaletta,
      };
      const cleanState = sanitizeSetupStateWithKnownAssets(nextState);
      await saveSetupStateDb(cleanState);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanState));
      } catch {}
      if ((window as any).electron?.writeSetupFile) {
        try {
          await (window as any).electron.writeSetupFile(cleanState);
          void refreshEditionsList();
        } catch {}
      }
      if ((window as any).electron?.broadcastState) {
        (window as any).electron.broadcastState({
          setupStateUpdate: cleanState,
        });
      }
    } catch (e) {
      console.warn('Errore auto-salvataggio scaletta:', e);
    }
  };

  const handleSave = async () => {
    if (activeEditionRef.current?.locked) {
      showToast(`🔒 "${activeEditionRef.current.name}" è bloccata come preset. Sbloccala o duplicala da Archivio Edizioni.`);
      return;
    }
    await persistSetupState(state, `✅ Edizione "${activeEditionRef.current?.name || 'corrente'}" salvata!`);
  };

  const syncNadiaPlaystateOrders = (domande: NadiaQuestionItem[]) => {
    domande.forEach((d) => {
      if (!d.id) return;
      const key = `playstate_nadia_order_${d.id}`;
      const val = JSON.stringify(getNadiaQuestionOrder(d));
      try {
        localStorage.setItem(key, val);
      } catch { /* ignore */ }
      window.dispatchEvent(new CustomEvent('local-storage-update', { detail: { key, value: val } }));
      if ((window as any).electron?.broadcastState) {
        (window as any).electron.broadcastState({
          localStorageUpdate: { key, value: val },
        });
      }
    });
  };

  const handleShuffleAllNadia = async () => {
    const currentNadia = state.nadia || createDefaultNadiaSetup();
    const shuffledDomande = shuffleAllNadiaOrders(currentNadia.domande);
    const nextState: QuizSetupState = {
      ...state,
      nadia: {
        ...currentNadia,
        domande: shuffledDomande,
      },
    };
    syncNadiaPlaystateOrders(shuffledDomande);
    await persistSetupState(
      nextState,
      `🎲 Risposte A/B/C mescolate e salvate per tutte le ${shuffledDomande.length} domande!`
    );
  };

  const handleRerollSingleNadia = async (questionId: string) => {
    const currentNadia = state.nadia || createDefaultNadiaSetup();
    const updatedDomande = currentNadia.domande.map((d) =>
      d.id === questionId ? { ...d, ordineRisposte: cycleSingleNadiaOrder(d) } : d
    );
    const nextState: QuizSetupState = {
      ...state,
      nadia: {
        ...currentNadia,
        domande: updatedDomande,
      },
    };
    syncNadiaPlaystateOrders(updatedDomande);
    const updatedQ = updatedDomande.find((d) => d.id === questionId);
    const letter = updatedQ ? getNadiaCorrectLetter(getNadiaQuestionOrder(updatedQ)) : 'A';
    await persistSetupState(nextState, `🔀 Risposta esatta spostata su ${letter} e salvata!`);
  };

  const handleOpenNadiaCardsPreview = async () => {
    const domande = (state.nadia?.domande || []).filter((d) => d.domanda || d.rispostaCorretta);
    if (domande.length === 0) {
      showToast('⚠️ Nessuna domanda di Nadia configurata.');
      return;
    }
    const htmlDoc = buildNadiaCardsPrintHtml(domande);
    if ((window as any).electron?.openHtmlPreview) {
      const res = await (window as any).electron.openHtmlPreview({
        html: htmlDoc,
        title: 'Cartoncini Nadia — Mille e una Nadia',
        landscape: true,
        pageSize: 'A4',
        defaultPdfName: 'Cartoncini Nadia — Mille e una Nadia.pdf',
      });
      if (!res?.success) {
        openPrintFallbackWindow(htmlDoc, 1220, 860, false);
      }
      return;
    }
    openPrintFallbackWindow(htmlDoc, 1220, 860, false);
  };

  const handleOpenPasswordCardsPreview = async (passwordSlotOverride?: QuizSetupState['gioco3']) => {
    const targetPassword = passwordSlotOverride || state.gioco3;
    const questionsMap = targetPassword?.questions || {};
    const orderedNums = Object.keys(questionsMap)
      .map(Number)
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b);

    if (orderedNums.length === 0) {
      showToast('⚠️ Nessuna manche di Password configurata.');
      return;
    }

    const teamNames = state.punteggi?.nomiSquadre || ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];
    const manches = orderedNums.map((num) => ({
      mancheNum: num,
      question: questionsMap[num],
    }));

    const htmlDoc = buildPasswordCardsPrintHtml(
      manches,
      teamNames,
      targetPassword?.titolo || 'Password & Bussolotti'
    );
    if ((window as any).electron?.openHtmlPreview) {
      const res = await (window as any).electron.openHtmlPreview({
        html: htmlDoc,
        title: 'Cartoncini Gioco 3 — Password',
        landscape: true,
        pageSize: 'A4',
        defaultPdfName: 'Cartoncini Gioco 3 — Password.pdf',
      });
      if (!res?.success) {
        openPrintFallbackWindow(htmlDoc, 1220, 860, false);
      }
      return;
    }
    openPrintFallbackWindow(htmlDoc, 1220, 860, false);
  };

  // Salvataggio automatico dopo ogni upload di file (video, audio o immagine)
  useEffect(() => {
    if (pendingAutoSaveRef.current) {
      const msg = pendingAutoSaveRef.current;
      pendingAutoSaveRef.current = null;
      void persistSetupState(state, msg);
    }
  }, [state]);

  // Helper per caricare file (video, audio, immagini):
  // - In Electron copia il file direttamente su disco tramite path nativo (zero Base64, supporta video da centinaia di MB)
  // - Fallback browser / app pacchettizzata: salva direttamente il Blob nativo in IndexedDB senza conversione Base64
  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoad: (resultKey: string) => void
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    // Reset immediato dell'input per permettere di riselezionare anche un file con lo stesso percorso/nome
    input.value = '';
    if (!file) return;

    if (activeEditionRef.current?.locked) {
      showToast(`🔒 "${activeEditionRef.current.name}" è protetta in sola lettura. Sbloccala o crea una Nuova Edizione prima di caricare file.`);
      return;
    }

    showToast(`⏳ Caricamento in corso: ${file.name}...`);

    const electronApi = (window as any).electron;
    const isElectron = electronApi !== undefined;

    // 1. In Electron: copia diretta su disco nella cartella media dell'edizione attiva (zero Base64)
    if (isElectron && electronApi?.saveAssetFile) {
      let sourcePath = '';
      try {
        if (typeof electronApi.getPathForFile === 'function') {
          sourcePath = electronApi.getPathForFile(file) || '';
        } else if (typeof (file as any).path === 'string') {
          sourcePath = (file as any).path;
        }
      } catch {
        sourcePath = typeof (file as any).path === 'string' ? (file as any).path : '';
      }

      if (sourcePath) {
        try {
          const res = await electronApi.saveAssetFile({
            fileName: file.name,
            sourcePath,
          });
          if (res?.locked) {
            showToast(`🔒 ${res.error || 'Edizione bloccata in sola lettura.'}`);
            return;
          }
          if (res?.success && res?.publicUrl) {
            console.log(`[Setup] File salvato fisicamente: ${res.publicUrl}`);
            pendingAutoSaveRef.current = `✅ File salvato e configurazione aggiornata: ${file.name}`;
            onLoad(res.publicUrl);
            return;
          }
          console.warn('[Setup] saveAssetFile non riuscito, fallback su IndexedDB:', res?.error);
        } catch (electronErr) {
          console.warn('[Setup] Fallback su IndexedDB:', electronErr);
        }
      }
    }

    // 2. Fallback (browser o build pacchettizzata read-only): salva Blob nativo direttamente in IndexedDB
    const id = 'file_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    try {
      const { setLargeFile } = await import('../lib/idbStore');
      await setLargeFile(id, file);

      const blobUrl = URL.createObjectURL(file);
      const { idbBlobUrlCache, idbNameCache } = await import('../lib/assetUrl');

      const resultKey = `idb://${id}?name=${encodeURIComponent(file.name)}`;

      // Memorizza sia la chiave completa sia quella pulita per compatibilità
      idbBlobUrlCache.set(resultKey, blobUrl);
      idbNameCache.set(resultKey, file.name);
      idbBlobUrlCache.set(`idb://${id}`, blobUrl);
      idbNameCache.set(`idb://${id}`, file.name);

      try {
        localStorage.setItem('filename_idb_' + id, file.name);
      } catch { /* ignore */ }

      if (isElectron && electronApi?.broadcastState) {
        // Notifica le altre finestre senza inviare enormi stringhe Base64 via IPC:
        // leggeranno direttamente il Blob dallo stesso IndexedDB condiviso.
        electronApi.broadcastState({
          newIndexedDBFile: { id, fileName: file.name },
        });
      }

      pendingAutoSaveRef.current = `✅ File salvato localmente e configurazione aggiornata: ${file.name}`;
      onLoad(resultKey);
    } catch (err) {
      console.error('Errore nel salvataggio del file su IndexedDB:', err);
      showToast(`❌ Errore durante il caricamento di ${file.name}`);
    }
  };

  // Mille e una Nadia getters & setters
  const [selectedNadiaIdx, setSelectedNadiaIdx] = useState(0);
  const [nadiaAudioPlaying, setNadiaAudioPlaying] = useState(false);
  const nadiaAudioRef = React.useRef<HTMLAudioElement | null>(null);

  // ─── Azioni Gestione Edizioni / Preset ──────────────────────────────────────
  const applyLoadedEditionConfig = async (rawConfig: any) => {
    const normalized = normalizeLoadedSetupState(rawConfig);
    clearLiveGameplayState();
    setState(normalized);
    setSelectedNadiaIdx(0);
    await saveSetupStateDb(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch { /* ignore quota */ }
    if (Array.isArray(normalized.punteggi?.nomiSquadre) && normalized.punteggi.nomiSquadre.length === 3) {
      try {
        const serializedNames = JSON.stringify(normalized.punteggi.nomiSquadre);
        localStorage.setItem('playstate_team_names', serializedNames);
        window.dispatchEvent(
          new CustomEvent('local-storage-update', {
            detail: { key: 'playstate_team_names', value: serializedNames },
          })
        );
      } catch { /* ignore */ }
    }
    if ((window as any).electron?.broadcastState) {
      (window as any).electron.broadcastState({
        setupStateUpdate: normalized,
        teamNames: normalized.punteggi?.nomiSquadre,
      });
    }
  };

  const handleOpenEditionsModal = (initialView: 'list' | 'create' = 'list') => {
    setEditionsModalInitialView(initialView);
    setEditionsModalOpen(true);
    void refreshEditionsList();
  };

  const handleActivateEdition = async (editionId: string) => {
    const api = (window as any).electron?.editions;
    if (!api?.activate) return;
    setEditionsBusyAction('Apertura edizione in corso...');
    try {
      const res = await api.activate(editionId);
      if (res?.success && res?.config) {
        await applyLoadedEditionConfig(res.config);
        await refreshEditionsList();
        setEditionsModalOpen(false);
        showToast(`📂 Edizione aperta: "${res.edition?.name || editionId}" (stati partita azzerati)`);
      } else {
        showToast(`❌ ${res?.error || 'Impossibile aprire l’edizione'}`);
      }
    } finally {
      setEditionsBusyAction(null);
    }
  };

  const handleCreateEdition = async (payload: CreateEditionFormPayload) => {
    const api = (window as any).electron?.editions;
    if (!api?.create) return;

    setEditionsBusyAction(
      payload.mode === 'from-current'
        ? `Copia e archiviazione "${payload.name}" con i relativi file media...`
        : `Creazione nuova edizione "${payload.name}"...`
    );
    try {
      let res: any;
      if (payload.mode === 'from-current' && payload.sourceEditionId && api.duplicate) {
        res = await api.duplicate(payload.sourceEditionId, {
          name: payload.name,
          year: payload.year,
          description: payload.description,
          locked: payload.locked,
          activate: payload.activate,
        });
      } else {
        const initialConfig =
          payload.mode === 'blank'
            ? buildBlankEditionConfig(payload.name)
            : payload.mode === 'template'
              ? buildTemplateEditionConfig(payload.name)
              : sanitizeSetupStateWithKnownAssets(stateRef.current);

        res = await api.create({
          name: payload.name,
          year: payload.year,
          description: payload.description,
          locked: payload.locked,
          initialConfig,
          bundleMedia: payload.mode === 'from-current',
          activate: payload.activate,
        });
      }
      if (res?.success) {
        if (payload.activate && res.config) {
          await applyLoadedEditionConfig(res.config);
        }
        await refreshEditionsList();
        if (payload.activate) {
          setEditionsModalOpen(false);
        }
        showToast(
          payload.mode === 'from-current'
            ? `✅ Edizione "${res.edition?.name}" copiata/archiviata (${res.edition?.stats?.mediaFilesCount || 0} file media)!`
            : payload.mode === 'blank'
              ? `✅ Edizione "${res.edition?.name}" creata completamente vuota (Tabula Rasa)!`
              : `✅ Edizione "${res.edition?.name}" creata dal Template Base!`
        );
      } else {
        showToast(`❌ ${res?.error || 'Errore creazione edizione'}`);
      }
    } finally {
      setEditionsBusyAction(null);
    }
  };

  const handleDuplicateEdition = async (sourceEdition: EditionMeta, newName: string) => {
    const api = (window as any).electron?.editions;
    if (!api?.duplicate) return;
    setEditionsBusyAction(`Duplicazione di "${sourceEdition.name}" e copia dei media...`);
    try {
      const res = await api.duplicate(sourceEdition.id, {
        name: newName,
        year: new Date().getFullYear(),
        description: `Duplicata da ${sourceEdition.name}`,
        activate: true,
      });
      if (res?.success && res?.config) {
        await applyLoadedEditionConfig(res.config);
        await refreshEditionsList();
        setEditionsModalOpen(false);
        showToast(`✅ Edizione "${res.edition?.name}" duplicata e aperta!`);
      } else {
        showToast(`❌ ${res?.error || 'Errore durante la duplicazione'}`);
      }
    } finally {
      setEditionsBusyAction(null);
    }
  };

  const handleUpdateEditionMeta = async (
    editionId: string,
    updates: { name?: string; year?: number; description?: string; locked?: boolean }
  ) => {
    const api = (window as any).electron?.editions;
    if (!api?.updateMeta) return;
    setEditionsBusyAction('Aggiornamento edizione...');
    try {
      const res = await api.updateMeta(editionId, updates);
      if (res?.success) {
        await refreshEditionsList();
        if (typeof updates.locked === 'boolean') {
          showToast(
            updates.locked
              ? `🔒 "${res.edition?.name}" protetta come Preset in sola lettura.`
              : `🔓 "${res.edition?.name}" sbloccata: ora puoi modificarla e salvare.`
          );
        } else {
          showToast(`✅ Dettagli di "${res.edition?.name}" aggiornati.`);
        }
      } else {
        showToast(`❌ ${res?.error || 'Errore aggiornamento metadati'}`);
      }
    } finally {
      setEditionsBusyAction(null);
    }
  };

  const handleDeleteEdition = async (edition: EditionMeta) => {
    const api = (window as any).electron?.editions;
    if (!api?.delete) return;
    if (
      !confirm(
        `Vuoi eliminare definitivamente l'edizione "${edition.name}" e tutti i suoi ${edition.stats?.mediaFilesCount || 0} file media (${formatEditionBytes(edition.stats?.mediaSizeBytes)})? Questa operazione non è annullabile.`
      )
    ) {
      return;
    }
    setEditionsBusyAction(`Eliminazione di "${edition.name}"...`);
    try {
      const res = await api.delete(edition.id);
      if (res?.success) {
        if (res.switchedConfig) {
          await applyLoadedEditionConfig(res.switchedConfig);
        }
        await refreshEditionsList();
        showToast(`🗑️ Edizione "${edition.name}" eliminata.`);
      } else {
        showToast(`❌ ${res?.error || 'Impossibile eliminare l’edizione'}`);
      }
    } finally {
      setEditionsBusyAction(null);
    }
  };

  const handlePruneEditionMedia = async (edition: EditionMeta) => {
    const api = (window as any).electron?.editions;
    if (!api?.pruneMedia) return;
    setEditionsBusyAction(`Pulizia file media non usati in "${edition.name}"...`);
    try {
      const res = await api.pruneMedia(edition.id);
      if (res?.success) {
        await refreshEditionsList();
        if (res.removedCount > 0) {
          showToast(`🧹 Rimossi ${res.removedCount} file non usati (liberati ${formatEditionBytes(res.freedBytes)})!`);
        } else {
          showToast(`✅ Nessun file media superfluo trovato in "${edition.name}".`);
        }
      } else {
        showToast(`❌ ${res?.error || 'Errore pulizia media'}`);
      }
    } finally {
      setEditionsBusyAction(null);
    }
  };

  const handleExportEditionPackage = async (edition: EditionMeta) => {
    const api = (window as any).electron?.editions;
    if (!api?.exportPackage) return;
    setEditionsBusyAction(`Creazione pacchetto .imperio per "${edition.name}"...`);
    try {
      const res = await api.exportPackage(edition.id);
      if (res?.canceled) return;
      if (res?.success) {
        showToast(`📦 Pacchetto esportato (${formatEditionBytes(res.sizeBytes)})!`);
      } else {
        showToast(`❌ ${res?.error || 'Errore durante l’esportazione'}`);
      }
    } finally {
      setEditionsBusyAction(null);
    }
  };

  const handleImportEditionPackage = async () => {
    const api = (window as any).electron?.editions;
    if (!api?.importPackage) return;
    setEditionsBusyAction('Importazione pacchetto .imperio in corso...');
    try {
      const res = await api.importPackage();
      if (res?.canceled) return;
      if (res?.success) {
        await refreshEditionsList();
        showToast(`✅ Edizione "${res.edition?.name}" importata in archivio!`);
      } else {
        showToast(`❌ ${res?.error || 'Errore durante l’importazione'}`);
      }
    } finally {
      setEditionsBusyAction(null);
    }
  };

  const handleOpenEditionsFolder = async (editionId?: string) => {
    const api = (window as any).electron?.editions;
    if (!api?.openFolder) return;
    await api.openFolder(editionId);
  };

  const nadiaData = state.nadia || createDefaultNadiaSetup();
  const currentNadiaQ = nadiaData.domande[selectedNadiaIdx] || nadiaData.domande[0] || createDefaultNadiaQuestion();
  const currentNadiaOrder = getNadiaQuestionOrder(currentNadiaQ);
  const currentNadiaOrderedOptions = getNadiaOrderedOptions(currentNadiaQ);
  const getNadiaSlotLetter = (origIdx: 0 | 1 | 2) => {
    const slot = currentNadiaOrder.indexOf(origIdx);
    return NADIA_LETTERS[slot >= 0 ? slot : origIdx];
  };

  const updateNadia = (updater: (prev: NadiaSetup) => NadiaSetup) => {
    setState((prev) => ({
      ...prev,
      nadia: updater(prev.nadia || createDefaultNadiaSetup()),
    }));
  };

  // Max getters & setters
  const maxData = state.max || createDefaultMaxSetup();
  const updateMax = (updater: (prev: MaxSetup) => MaxSetup) => {
    setState((prev) => ({
      ...prev,
      max: updater(prev.max || createDefaultMaxSetup()),
    }));
  };

  const sortNadiaDomande = (items: NadiaQuestionItem[]) => {
    return [...items].sort((a, b) => (Number(a.targetBox) * 1000 + Number(a.targetQuestion)) - (Number(b.targetBox) * 1000 + Number(b.targetQuestion)));
  };

  const updateCurrentNadiaQ = (updater: (prev: NadiaQuestionItem) => NadiaQuestionItem) => {
    updateNadia((prev) => {
      const newDomande = [...prev.domande];
      const validIdx = Math.min(selectedNadiaIdx, Math.max(0, newDomande.length - 1));
      const currentItem = newDomande[validIdx] || createDefaultNadiaQuestion();
      const updatedItem = updater(currentItem);
      newDomande[validIdx] = updatedItem;

      // Ordina sempre in base alla sequenza di apparizione nel quiz
      const sorted = sortNadiaDomande(newDomande);
      const newIdx = sorted.findIndex((d) => d.id === updatedItem.id);
      if (newIdx !== -1) {
        setSelectedNadiaIdx(newIdx);
      }

      return { ...prev, domande: sorted };
    });
  };

  const [currentNadiaAudioSrc, setCurrentNadiaAudioSrc] = useState<string | null>(null);

  const toggleNadiaAudio = (src: string) => {
    if (!src) return;
    if (nadiaAudioPlaying && nadiaAudioRef.current && currentNadiaAudioSrc === src) {
      nadiaAudioRef.current.pause();
      nadiaAudioRef.current.currentTime = 0;
      setNadiaAudioPlaying(false);
      setCurrentNadiaAudioSrc(null);
      return;
    }
    if (nadiaAudioRef.current) {
      nadiaAudioRef.current.pause();
    }
    const audio = new Audio(assetUrl(src));
    nadiaAudioRef.current = audio;
    setCurrentNadiaAudioSrc(src);
    audio.play()
      .then(() => setNadiaAudioPlaying(true))
      .catch((err) => console.warn('Errore riproduzione audio setup:', err));
    audio.onended = () => {
      setNadiaAudioPlaying(false);
      setCurrentNadiaAudioSrc(null);
    };
  };

  // Preview audio generico per spiegazioni e test audio nei box
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const previewAudioRef = React.useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.currentTime = 0;
        previewAudioRef.current = null;
      }
    };
  }, []);

  const togglePreviewAudio = (src: string) => {
    if (!src) return;
    if (previewAudioUrl === src && previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
      setPreviewAudioUrl(null);
      return;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    const audio = new Audio(assetUrl(src));
    previewAudioRef.current = audio;
    audio.play()
      .then(() => setPreviewAudioUrl(src))
      .catch((err) => {
        console.warn('Errore riproduzione preview audio:', err);
        setPreviewAudioUrl(null);
      });
    audio.onended = () => setPreviewAudioUrl(null);
  };

  const teamMeta: { key: 'squadra1' | 'squadra2' | 'squadra3'; label: string; accent: string }[] = [
    { key: 'squadra1', label: 'Squadra 1', accent: 'border-sky-500/40 text-sky-400' },
    { key: 'squadra2', label: 'Squadra 2', accent: 'border-rose-500/40 text-rose-400' },
    { key: 'squadra3', label: 'Squadra 3', accent: 'border-amber-500/40 text-amber-400' },
  ];

  return (
    <div className="h-screen w-full bg-[#121214] text-slate-100 font-sans flex flex-col overflow-y-auto selection:bg-[#d24726] selection:text-white">
      {/* Top Navigation Header */}
      <header className="h-16 border-b border-white/10 bg-[#18181b]/80 backdrop-blur px-6 flex items-center justify-between gap-4 sticky top-0 z-40">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#d24726] to-[#f97316] flex items-center justify-center font-bold text-white shadow-md shadow-[#d24726]/30 shrink-0">
            P0
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-white tracking-wide flex items-center gap-2 truncate">
              IMPERIO — Setup Quiz
            </h1>
            <p className="text-xs text-white/50 truncate">Gestisci domande, media ed edizioni archiviate</p>
          </div>

          {(window as any).electron?.editions && (
            <button
              type="button"
              onClick={() => handleOpenEditionsModal('list')}
              title="Gestisci archivio edizioni, apri un preset o crea una nuova edizione azzerata"
              className={`ml-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                isActiveEditionLocked
                  ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/35 text-amber-200'
                  : 'bg-white/5 hover:bg-white/10 border-white/15 text-zinc-100'
              }`}
            >
              {isActiveEditionLocked ? (
                <svg className="w-3.5 h-3.5 stroke-[1.75] text-amber-300 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5 stroke-[1.75] text-[#e85a38] shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <path d="M21 8v13H3V8" />
                  <path d="M1 3h22v5H1z" />
                  <path d="M10 12h4" />
                </svg>
              )}
              <span className="max-w-[160px] truncate">{activeEdition?.name || 'Edizioni'}</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-black/30 text-zinc-300">
                {isActiveEditionLocked ? 'Preset' : `${editions.length || 1}`}
              </span>
              <svg className="w-3.5 h-3.5 stroke-[2] opacity-70" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          )}
        </div>

        <div className="relative flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleAllSections}
            title={
              allSectionsCollapsed
                ? 'Espandi tutte le schede del setup'
                : 'Riduci tutte le schede del setup per scorrere più velocemente'
            }
            className="px-3 py-2 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/15 text-slate-200 hover:text-white border border-white/15 transition-all cursor-pointer whitespace-nowrap"
          >
            {allSectionsCollapsed ? '▼ Espandi tutte' : '▲ Riduci tutte'}
          </button>

          {onStartQuiz && (
            <button
              type="button"
              onClick={async () => {
                if (isActiveEditionLocked) {
                  await saveSetupStateDb(state);
                  try {
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
                  } catch {}
                  onStartQuiz();
                  return;
                }
                await persistSetupState(state, '✅ Configurazioni salvate!');
                onStartQuiz();
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer whitespace-nowrap"
            >
              ▶ Vai al Quiz / Relatore
            </button>
          )}

          <button
            type="button"
            onClick={handleResetSession}
            className="px-3 py-2 text-xs font-semibold rounded-lg bg-red-950/40 hover:bg-red-950/70 text-red-300 border border-red-800/40 hover:border-red-600/60 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Azzera lo stato di avanzamento e i punteggi dei giochi per ricominciare da capo"
          >
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            Resetta Partita
          </button>

          {renderPdfSplitButton()}

          <button
            type="button"
            onClick={isActiveEditionLocked ? () => handleOpenEditionsModal('list') : handleSave}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              isActiveEditionLocked
                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/40'
                : 'bg-gradient-to-r from-[#d24726] to-[#e85a38] hover:from-[#e85a38] hover:to-[#f97316] text-white shadow-lg shadow-[#d24726]/20 hover:scale-[1.02] active:scale-[0.98]'
            }`}
          >
            {isActiveEditionLocked ? (
              <>
                <svg className="w-4 h-4 stroke-[1.75]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                Preset Protetto
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                </svg>
                Salva Impostazioni
              </>
            )}
          </button>

          {toastMessage && (
            <div className="absolute top-[calc(100%+8px)] right-0 z-50 bg-[#d24726]/95 backdrop-blur-md text-white px-4 py-2 rounded-lg shadow-lg text-xs font-medium flex items-center gap-2 border border-white/10 whitespace-nowrap">
              {toastMessage}
            </div>
          )}
        </div>
      </header>

      {/* Banner Modalità Preset (Sola Lettura) */}
      {isActiveEditionLocked && activeEdition && (
        <div className="bg-amber-950/35 border-b border-amber-500/30 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-100">
            <svg className="w-4 h-4 stroke-[1.75] text-amber-400 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span>
              <strong>{activeEdition.name}</strong> è archiviata come <strong>Preset in sola lettura</strong> (protetta da modifiche accidentali). Puoi consultarla, stampare i PDF o avviare il quiz.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleUpdateEditionMeta(activeEdition.id, { locked: false })}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 transition-colors cursor-pointer"
            >
              Sblocca per modificare
            </button>
            <button
              type="button"
              onClick={() => handleOpenEditionsModal('create')}
              className="px-3 py-1.5 text-xs font-bold rounded-lg bg-[#d24726] hover:bg-[#e85a38] text-white transition-colors cursor-pointer"
            >
              ＋ Nuova Edizione Azzerata
            </button>
          </div>
        </div>
      )}

      {/* Main Content Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6">
        
        {/* Header Title Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/5 p-6 rounded-2xl border border-white/10 backdrop-blur">
          <div>
            <h2 className="text-xl font-bold text-white">Configurazione Moduli Gioco</h2>
            <p className="text-xs text-slate-400 mt-1">
              Imposta le 5 sezioni di gioco. Seleziona le domande ed imposta audio, immagini, indizi e soluzioni. Clicca sull&apos;intestazione di qualsiasi scheda per ridurla o espanderla.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {collapsedCount > 0 && !allSectionsCollapsed ? (
              <>
                <span className="px-2.5 py-1 text-[11px] rounded-full bg-white/5 border border-white/10 text-slate-300 font-medium whitespace-nowrap">
                  {ALL_SETUP_SECTION_KEYS.length - collapsedCount}/{ALL_SETUP_SECTION_KEYS.length} aperte
                </span>
                <button
                  type="button"
                  onClick={() => setAllSectionsCollapsed(true)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer whitespace-nowrap"
                >
                  ▲ Riduci tutte
                </button>
                <button
                  type="button"
                  onClick={() => setAllSectionsCollapsed(false)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer whitespace-nowrap"
                >
                  ▼ Espandi tutte
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleToggleAllSections}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer whitespace-nowrap"
              >
                {allSectionsCollapsed ? '▼ Espandi tutte le schede' : '▲ Riduci tutte le schede'}
              </button>
            )}
            <span className="text-xs text-white/40 uppercase tracking-wider font-semibold ml-1">Stato:</span>
            <span className="px-3 py-1 text-xs rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-medium">
              Pronto per la modifica
            </span>
          </div>
        </div>

        {/* ==================== BOX: SCALETTA DELLA SERATA ==================== */}
        <ScalettaSerataBox
          state={state}
          value={state.scaletta}
          collapsed={collapsedSections.scaletta}
          onCollapsedChange={(next) => setSectionCollapsed('scaletta', next)}
          onChange={(nextScaletta) => {
            setState((prev) => ({
              ...prev,
              scaletta: nextScaletta,
            }));
          }}
          onSave={async (nextScaletta, toastMsg) => {
            const nextState: QuizSetupState = {
              ...stateRef.current,
              scaletta: nextScaletta,
            };
            await persistSetupState(nextState, toastMsg || '💾 Scaletta salvata!');
          }}
          onQuietPersist={(nextScaletta) => {
            void persistScalettaQuietly(nextScaletta);
          }}
          onOpenPrintWindow={(htmlDoc) => openPrintFallbackWindow(htmlDoc, 1080, 820, true)}
          onToast={showToast}
        />

        {/* ==================== BOX: MILLE E UNA NADIA ==================== */}
        <div
          className={`bg-[#1a1726] rounded-2xl border-2 border-amber-500/40 flex flex-col shadow-2xl shadow-amber-950/30 transition-all ${
            collapsedSections.nadia ? 'px-6 py-4' : 'p-6 space-y-6'
          }`}
        >
          {/* Box Header */}
          <div
            onClick={() => toggleSectionCollapsed('nadia')}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none ${
              collapsedSections.nadia ? '' : 'border-b border-amber-500/20 pb-4'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 p-[2px] shadow-lg shadow-orange-500/20 shrink-0">
                <div className="w-full h-full bg-[#160e22] rounded-[10px] flex items-center justify-center text-amber-400 text-lg font-black">
                  ✨
                </div>
              </div>
              <div>
                <h3 className="text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-orange-200 to-yellow-100 tracking-wide">
                  Mille e una Nadia
                </h3>
                <p className="text-xs text-amber-200/70">
                  Evento speciale intermedio richiamabile durante le domande prescelte del quiz
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
              <span className="px-3 py-1 text-xs font-extrabold uppercase tracking-wider rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                ✨ Evento Speciale
              </span>
              {renderSectionToggleButton('nadia', 'Mille e una Nadia')}
            </div>
          </div>

          {!collapsedSections.nadia && (
            <>
          {/* Riga Superiore: Sfondo Mappa, Sigla Ingresso/Uscita & Canzone Stacchetto Vittoria */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 1. Box Sfondo Lampada */}
            <div className="bg-[#120f1e] p-4 rounded-xl border border-amber-500/20 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🪔 Sfondo Lampada Magica (Mappa)</span>
                  </label>
                  <span className="text-[10px] text-white/40">Lampada al centro dell'isola</span>
                </div>
                <div className="flex items-center gap-2 bg-[#1c182d] p-2 rounded-lg border border-white/10">
                  {nadiaData.sfondo?.startsWith('data:') || nadiaData.sfondo?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                      <span className="text-amber-300 font-medium truncate max-w-[150px]">
                        {formatBase64Info(nadiaData.sfondo)?.name || 'Sfondo caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateNadia((prev) => ({ ...prev, sfondo: '/Icone/sfondi/sfondo_nadia_lampada.jpg' }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-xs bg-transparent border-0"
                      >
                        Reset Lampada
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso sfondo (default: /Icone/sfondi/sfondo_nadia_lampada.jpg)..."
                      value={nadiaData.sfondo || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateNadia((prev) => ({ ...prev, sfondo: val }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                    />
                  )}
                  <label className="px-3 py-1.5 text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 rounded cursor-pointer shrink-0 text-center transition-all">
                    🖼️ Sfoglia
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          updateNadia((prev) => ({ ...prev, sfondo: base64 }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
              {nadiaData.sfondo && (
                <div className="mt-2 w-full h-20 rounded-lg overflow-hidden border border-white/10 relative">
                  <img
                    src={assetUrl(nadiaData.sfondo)}
                    alt="Anteprima sfondo Nadia"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-1 right-2 text-[10px] text-white/70 bg-black/60 px-2 py-0.5 rounded">
                    Sfondo Attivo
                  </div>
                </div>
              )}
            </div>

            {/* 2. Box Musica Stacchetto Ingresso / Uscita */}
            <div className="bg-[#120f1e] p-4 rounded-xl border border-amber-500/20 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🎵 Sigla Stacchetto (Ingresso/Uscita)</span>
                  </label>
                  <span className="text-[10px] text-white/40">Apertura e svelamento</span>
                </div>
                <div className="flex items-center gap-2 bg-[#1c182d] p-2 rounded-lg border border-white/10">
                  {nadiaData.musicaStacchetto?.startsWith('data:') || nadiaData.musicaStacchetto?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[150px]">
                        {formatBase64Info(nadiaData.musicaStacchetto)?.name || 'Audio sigla'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateNadia((prev) => ({ ...prev, musicaStacchetto: '' }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-xs bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso stacchetto (es. /Audio/stacchetto.mp3)..."
                      value={nadiaData.musicaStacchetto || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateNadia((prev) => ({ ...prev, musicaStacchetto: val }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                    />
                  )}
                  <label className="px-3 py-1.5 text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 rounded cursor-pointer shrink-0 text-center transition-all">
                    📁 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          updateNadia((prev) => ({ ...prev, musicaStacchetto: base64 }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
              {nadiaData.musicaStacchetto && (
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleNadiaAudio(nadiaData.musicaStacchetto)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1.5 transition-all cursor-pointer ${
                      nadiaAudioPlaying && currentNadiaAudioSrc === nadiaData.musicaStacchetto
                        ? 'bg-red-500/20 border-red-500 text-red-300 animate-pulse'
                        : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                    }`}
                  >
                    {nadiaAudioPlaying && currentNadiaAudioSrc === nadiaData.musicaStacchetto ? '⏹ Interrompi' : '▶ Ascolta Sigla'}
                  </button>
                  <span className="text-[11px] text-white/50">
                    {nadiaAudioPlaying && currentNadiaAudioSrc === nadiaData.musicaStacchetto ? 'In riproduzione...' : 'Pronto'}
                  </span>
                </div>
              )}
            </div>

            {/* 3. Box Canzone Stacchetto Risposta Esatta (Vittoria) */}
            <div className="bg-[#120f1e] p-4 rounded-xl border border-amber-500/20 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🎉 Canzone Stacchetto Risposta Esatta</span>
                  </label>
                  <span className="text-[10px] text-emerald-400/60 font-semibold">Quando si indovina (+1.000 pt)</span>
                </div>
                <div className="flex items-center gap-2 bg-[#1c182d] p-2 rounded-lg border border-white/10">
                  {nadiaData.canzoneStacchetto?.startsWith('data:') || nadiaData.canzoneStacchetto?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                      <span className="text-emerald-300 font-medium truncate max-w-[150px]">
                        {formatBase64Info(nadiaData.canzoneStacchetto)?.name || 'Canzone vittoria'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateNadia((prev) => ({ ...prev, canzoneStacchetto: '' }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-xs bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso audio vittoria (es. /Audio/vittoria.mp3)..."
                      value={nadiaData.canzoneStacchetto || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateNadia((prev) => ({ ...prev, canzoneStacchetto: val }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400"
                    />
                  )}
                  <label className="px-3 py-1.5 text-xs font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded cursor-pointer shrink-0 text-center transition-all">
                    📁 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          updateNadia((prev) => ({ ...prev, canzoneStacchetto: base64 }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
              {nadiaData.canzoneStacchetto && (
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleNadiaAudio(nadiaData.canzoneStacchetto!)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1.5 transition-all cursor-pointer ${
                      nadiaAudioPlaying && currentNadiaAudioSrc === nadiaData.canzoneStacchetto
                        ? 'bg-red-500/20 border-red-500 text-red-300 animate-pulse'
                        : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                    }`}
                  >
                    {nadiaAudioPlaying && currentNadiaAudioSrc === nadiaData.canzoneStacchetto ? '⏹ Interrompi' : '▶ Ascolta Vittoria'}
                  </button>
                  <span className="text-[11px] text-white/50">
                    {nadiaAudioPlaying && currentNadiaAudioSrc === nadiaData.canzoneStacchetto ? 'In riproduzione...' : 'Pronto per la vittoria'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Sezione Domande di Mille e una Nadia */}
          <div className="bg-[#120f1e] p-5 rounded-xl border border-amber-500/20 space-y-5">
            {/* Header Domande con selettore Scheda, Mescola Tutte e Stampa Cartoncini */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                  📋 Domande dell'evento ({nadiaData.domande.length})
                </span>
                <span className="text-[11px] text-white/40">
                  — Lettere A / B / C fisse e salvate per i cartoncini
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleShuffleAllNadia}
                  title="Mescola in modo equilibrato le lettere A, B, C di tutte le domande e salva subito"
                  className="px-3 py-1 text-xs font-bold bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-400/40 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  🎲 Mescola Tutte (A/B/C)
                </button>
                <button
                  type="button"
                  onClick={handleOpenNadiaCardsPreview}
                  title="Apri l'anteprima dei cartoncini di Nadia con tasto Stampa / PDF in alto"
                  className="px-3 py-1 text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  🃏 Cartoncini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const newQ = createDefaultNadiaQuestion(1, 1);
                    updateNadia((prev) => {
                      const sorted = sortNadiaDomande([...prev.domande, newQ]);
                      const newIdx = sorted.findIndex((d) => d.id === newQ.id);
                      if (newIdx !== -1) setSelectedNadiaIdx(newIdx);
                      return { ...prev, domande: sorted };
                    });
                  }}
                  className="px-3 py-1 text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg transition-all flex items-center gap-1 cursor-pointer"
                >
                  ➕ Aggiungi Domanda
                </button>
                {nadiaData.domande.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Vuoi eliminare la Domanda #${selectedNadiaIdx + 1} di Nadia?`)) {
                        updateNadia((prev) => {
                          const updated = prev.domande.filter((_, i) => i !== selectedNadiaIdx);
                          return { ...prev, domande: updated };
                        });
                        setSelectedNadiaIdx((prev) => Math.max(0, prev - 1));
                      }
                    }}
                    className="px-2.5 py-1 text-xs font-semibold bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30 rounded-lg transition-all cursor-pointer"
                    title="Elimina questa domanda"
                  >
                    🗑️ Elimina
                  </button>
                )}
              </div>
            </div>

            {/* Pills Selettore Domanda Nadia — Ordinate per sequenza nel Quiz */}
            <div className="flex items-center justify-between text-[11px] text-amber-300/80 font-medium">
              <span>⚡ Ordine di comparizione nel Quiz:</span>
              <span className="text-[10px] text-white/40">Domande ordinate automaticamente dal Box 1 al Box 5</span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto py-1">
              {nadiaData.domande.map((d, idx) => {
                const fixedLetter = getNadiaCorrectLetter(getNadiaQuestionOrder(d));
                return (
                  <button
                    key={d.id || idx}
                    type="button"
                    onClick={() => setSelectedNadiaIdx(idx)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all shrink-0 flex items-center gap-1.5 ${
                      selectedNadiaIdx === idx
                        ? 'bg-amber-500 text-black border-amber-400 shadow-lg shadow-amber-500/20'
                        : 'bg-[#1c182d] text-white/70 hover:text-white border-white/10 hover:bg-[#25203b]'
                    }`}
                  >
                    <span>Domanda #{idx + 1}</span>
                    <span className="text-[10px] opacity-80 font-semibold px-1 py-0.5 rounded bg-black/30">
                      Box {d.targetBox} • D#{d.targetQuestion}
                    </span>
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                        selectedNadiaIdx === idx
                          ? 'bg-emerald-900 text-emerald-200'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      }`}
                      title={`Lettera esatta fissata: ${fixedLetter}`}
                    >
                      ✓ {fixedLetter}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Form per la domanda selezionata */}
            <div className="space-y-4 pt-2">
              {/* Selezione Domanda del Quiz associata */}
              <div className="bg-[#1a162b] p-4 rounded-xl border border-amber-500/30 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-xs font-bold text-amber-300 uppercase tracking-wide flex items-center gap-1.5">
                    <span>🎯 In quale domanda del Quiz avverrà questo evento?</span>
                  </label>
                  <span className="text-[11px] text-white/50">
                    Durante questa domanda apparirà il tasto per richiamare Mille e una Nadia
                  </span>
                </div>
                <select
                  value={`${currentNadiaQ.targetBox}_${currentNadiaQ.targetQuestion}`}
                  onChange={(e) => {
                    const [b, q] = e.target.value.split('_').map(Number);
                    updateCurrentNadiaQ((prev) => ({
                      ...prev,
                      targetBox: b,
                      targetQuestion: q,
                    }));
                  }}
                  className="w-full bg-[#120f1e] border border-amber-500/40 rounded-lg px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-400"
                >
                  {renderDynamicSlotOptgroups('nadia')}
                </select>
              </div>

              {/* Riquadro Testo Domanda */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-200">
                  📝 Riquadro Domanda:
                </label>
                <textarea
                  rows={2}
                  placeholder="Inserisci qui il testo della domanda per Mille e una Nadia..."
                  value={currentNadiaQ.domanda || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateCurrentNadiaQ((prev) => ({ ...prev, domanda: val }));
                  }}
                  className="w-full bg-[#161224] border border-white/15 rounded-xl p-3 text-xs sm:text-sm font-medium text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400 leading-relaxed shadow-inner"
                />
              </div>

              {/* 3 Riquadri Risposte */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <label className="text-xs font-bold text-slate-200">
                    🎯 3 Riquadri Opzioni di Risposta:
                  </label>
                  <span className="text-[11px] text-emerald-300/90 font-medium">
                    Ordine A/B/C fisso: usa &quot;🎲 Mescola Tutte (A/B/C)&quot; in alto se vuoi rimescolarle
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Riquadro 1: Corretta */}
                  <div className="bg-[#121c16] border-2 border-emerald-500/60 rounded-xl p-3.5 space-y-2 shadow-lg shadow-emerald-950/30">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/30 border border-emerald-400 flex items-center justify-center text-[11px]">1</span>
                        Risposta Corretta
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-emerald-500 text-black text-[10px] font-black">
                          Lettera {getNadiaSlotLetter(0)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black border border-emerald-500/40">
                          ESATTA
                        </span>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Inserisci qui l'opzione CORRETTA..."
                      value={currentNadiaQ.rispostaCorretta || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateCurrentNadiaQ((prev) => ({ ...prev, rispostaCorretta: val }));
                      }}
                      className="w-full bg-black/40 border border-emerald-500/40 rounded-lg p-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400 font-semibold"
                    />
                    <p className="text-[10px] text-emerald-300/70">
                      Su schermo questa risposta apparirà sempre nella posizione <strong>{getNadiaSlotLetter(0)}</strong>.
                    </p>
                  </div>

                  {/* Riquadro 2: Errata 1 */}
                  <div className="bg-[#161324] border border-white/10 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-[11px]">2</span>
                        Risposta Errata
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-black border border-amber-500/30">
                          Lettera {getNadiaSlotLetter(1)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white/5 text-white/40 text-[10px] font-bold border border-white/10">
                          ERRATA
                        </span>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Inserisci qui una risposta errata..."
                      value={currentNadiaQ.risposta2 || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateCurrentNadiaQ((prev) => ({ ...prev, risposta2: val }));
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                    />
                    <p className="text-[10px] text-slate-400">
                      Su schermo apparirà sempre nella posizione <strong>{getNadiaSlotLetter(1)}</strong>.
                    </p>
                  </div>

                  {/* Riquadro 3: Errata 2 */}
                  <div className="bg-[#161324] border border-white/10 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-[11px]">3</span>
                        Risposta Errata
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-black border border-amber-500/30">
                          Lettera {getNadiaSlotLetter(2)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white/5 text-white/40 text-[10px] font-bold border border-white/10">
                          ERRATA
                        </span>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Inserisci qui un'altra risposta errata..."
                      value={currentNadiaQ.risposta3 || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateCurrentNadiaQ((prev) => ({ ...prev, risposta3: val }));
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                    />
                    <p className="text-[10px] text-slate-400">
                      Su schermo apparirà sempre nella posizione <strong>{getNadiaSlotLetter(2)}</strong>.
                    </p>
                  </div>
                </div>

                {/* Anteprima compatta ordine fisso A / B / C per scrivere il cartoncino */}
                <div className="mt-3 bg-[#1a162b] border border-amber-500/25 rounded-xl p-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-amber-300 uppercase tracking-wider">
                      📺 Ordine fisso su schermo (per il cartoncino di Nadia)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRerollSingleNadia(currentNadiaQ.id)}
                      className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 border border-white/15 transition-all cursor-pointer self-start sm:self-auto"
                      title="Sposta la risposta esatta di questa singola domanda su un'altra lettera"
                    >
                      🔀 Sposta solo questa domanda
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {currentNadiaOrderedOptions.map((opt) => (
                      <div
                        key={opt.letter}
                        className={`px-3 py-2 rounded-lg border flex items-center gap-2.5 text-xs ${
                          opt.isCorrect
                            ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-100 font-bold'
                            : 'bg-black/30 border-white/10 text-slate-300'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-md flex items-center justify-center font-black text-xs shrink-0 ${
                            opt.isCorrect
                              ? 'bg-emerald-500 text-black'
                              : 'bg-white/10 text-amber-300'
                          }`}
                        >
                          {opt.letter}
                        </span>
                        <span className="truncate flex-1">{opt.text}</span>
                        {opt.isCorrect && (
                          <span className="text-[10px] font-black text-emerald-300 shrink-0">✓ ESATTA</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Note Presentatore (visibili solo nel PDF riepilogo) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-slate-200">
                    📝 Note Presentatore:
                  </label>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                    Solo PDF
                  </span>
                </div>
                <textarea
                  rows={2}
                  placeholder="Inserisci qui curiosità o appunti per il presentatore (appariranno solo nel PDF riepilogo, non sugli schermi di gioco)..."
                  value={currentNadiaQ.notePresentatore || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateCurrentNadiaQ((prev) => ({ ...prev, notePresentatore: val }));
                  }}
                  className="w-full bg-[#161224] border border-white/15 rounded-xl p-3 text-xs sm:text-sm font-medium text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400 leading-relaxed shadow-inner"
                />
              </div>
            </div>
          </div>
            </>
          )}
        </div>

        {/* ==================== BOX: MAX ==================== */}
        <div
          className={`bg-[#151a26] rounded-2xl border-2 border-cyan-500/40 flex flex-col shadow-2xl shadow-cyan-950/30 transition-all ${
            collapsedSections.max ? 'px-6 py-4' : 'p-6 space-y-5'
          }`}
        >
          {/* Box Header */}
          <div
            onClick={() => toggleSectionCollapsed('max')}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none ${
              collapsedSections.max ? '' : 'border-b border-cyan-500/20 pb-4'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 via-sky-500 to-indigo-600 p-[2px] shadow-lg shadow-cyan-500/20 shrink-0">
                <div className="w-full h-full bg-[#0e1522] rounded-[10px] flex items-center justify-center text-cyan-300 text-lg font-black">
                  🎬
                </div>
              </div>
              <div>
                <h3 className="text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-200 via-sky-200 to-indigo-100 tracking-wide">
                  Max
                </h3>
                <p className="text-xs text-cyan-200/70">
                  Schermata dedicata con immagine di sfondo e audio che parte in automatico all&apos;apertura del box Max
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
              <span className="px-3 py-1 text-xs font-extrabold uppercase tracking-wider rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">
                Box {maxData.targetBox} • D#{maxData.targetQuestion}
              </span>
              {renderSectionToggleButton('max', 'Max')}
            </div>
          </div>

          {!collapsedSections.max && (
            <>
          {/* Selezione Domanda del Quiz associata */}
          <div className="bg-[#101624] p-4 rounded-xl border border-cyan-500/30 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-cyan-300 uppercase tracking-wide flex items-center gap-1.5">
                <span>🎯 In quale domanda del Quiz apparirà il tasto &quot;Max&quot;?</span>
              </label>
              <span className="text-[11px] text-white/50">
                Di base impostato su Box 2 — Domanda 2.3 (modificabile)
              </span>
            </div>
            <select
              value={`${maxData.targetBox}_${maxData.targetQuestion}`}
              onChange={(e) => {
                const [b, q] = e.target.value.split('_').map(Number);
                updateMax((prev) => ({
                  ...prev,
                  targetBox: b,
                  targetQuestion: q,
                }));
              }}
              className="w-full bg-[#0c111d] border border-cyan-500/40 rounded-lg px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-cyan-400"
            >
              {renderDynamicSlotOptgroups('max')}
            </select>
          </div>

          {/* Griglia Immagine di Sfondo & Audio */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. Immagine di Sfondo Max */}
            <div className="bg-[#101624] p-4 rounded-xl border border-cyan-500/20 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🖼️ Immagine di Sfondo</span>
                  </label>
                  <span className="text-[10px] text-white/40">Mostrata a schermo intero</span>
                </div>
                <div className="flex items-center gap-2 bg-[#161e30] p-2 rounded-lg border border-white/10">
                  {maxData.sfondo?.startsWith('data:') || maxData.sfondo?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                      <span className="text-cyan-300 font-medium truncate max-w-[180px]">
                        {formatBase64Info(maxData.sfondo)?.name || 'Immagine caricata'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateMax((prev) => ({ ...prev, sfondo: '' }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-xs bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso immagine (es. /Icone/sfondi/max.jpg)..."
                      value={maxData.sfondo || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateMax((prev) => ({ ...prev, sfondo: val }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                    />
                  )}
                  <label className="px-3 py-1.5 text-xs font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/30 rounded cursor-pointer shrink-0 text-center transition-all">
                    🖼️ Sfoglia
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          updateMax((prev) => ({ ...prev, sfondo: base64 }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
              {maxData.sfondo && (
                <div className="mt-2 w-full h-24 rounded-lg overflow-hidden border border-white/10 relative">
                  <img
                    src={assetUrl(maxData.sfondo)}
                    alt="Anteprima sfondo Max"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-1 right-2 text-[10px] text-white/80 bg-black/60 px-2 py-0.5 rounded">
                    Sfondo Attivo
                  </div>
                </div>
              )}
            </div>

            {/* 2. Audio Max */}
            <div className="bg-[#101624] p-4 rounded-xl border border-cyan-500/20 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🎵 Audio (Avvio Automatico)</span>
                  </label>
                  <span className="text-[10px] text-white/40">Parte in automatico all&apos;apertura di Max</span>
                </div>
                <div className="flex items-center gap-2 bg-[#161e30] p-2 rounded-lg border border-white/10">
                  {maxData.audio?.startsWith('data:') || maxData.audio?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                      <span className="text-emerald-300 font-medium truncate max-w-[180px]">
                        {formatBase64Info(maxData.audio)?.name || 'Audio caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateMax((prev) => ({ ...prev, audio: '' }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-xs bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso audio (es. /Audio/strumenti/max.mp3)..."
                      value={maxData.audio || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateMax((prev) => ({ ...prev, audio: val }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                    />
                  )}
                  <label className="px-3 py-1.5 text-xs font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/30 rounded cursor-pointer shrink-0 text-center transition-all">
                    📁 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          updateMax((prev) => ({ ...prev, audio: base64 }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
              {maxData.audio && (
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleNadiaAudio(maxData.audio)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1.5 transition-all cursor-pointer ${
                      nadiaAudioPlaying && currentNadiaAudioSrc === maxData.audio
                        ? 'bg-red-500/20 border-red-500 text-red-300 animate-pulse'
                        : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                    }`}
                  >
                    {nadiaAudioPlaying && currentNadiaAudioSrc === maxData.audio ? '⏹ Interrompi' : '▶ Ascolta Audio'}
                  </button>
                  <span className="text-[11px] text-white/50">
                    {nadiaAudioPlaying && currentNadiaAudioSrc === maxData.audio ? 'In riproduzione...' : 'Pronto'}
                  </span>
                </div>
              )}
            </div>
          </div>
            </>
          )}
        </div>

        {/* ==================== BOX 0: SCENETTA, SIGLE E SPIEGAZIONE GENERALE ==================== */}
        <div
          className={`bg-[#181826] rounded-2xl border-2 border-indigo-500/40 flex flex-col shadow-2xl transition-all ${
            collapsedSections.box0 ? 'px-6 py-4' : 'p-6 space-y-6'
          }`}
        >
          {/* Header */}
          <div
            onClick={() => toggleSectionCollapsed('box0')}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none ${
              collapsedSections.box0 ? '' : 'border-b border-indigo-500/20 pb-4'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 p-[2px] shadow-lg shadow-indigo-500/20 shrink-0">
                <div className="w-full h-full bg-[#120f1e] rounded-[10px] flex items-center justify-center text-indigo-300 text-lg font-black">
                  🎬
                </div>
              </div>
              <div>
                <h3 className="text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-indigo-200 via-purple-200 to-pink-100 tracking-wide">
                  BOX 0 — Scenetta, Sigle, Squadre, Pulsantiera, Spiegazione & Nadia
                </h3>
                <p className="text-xs text-indigo-200/70">
                  Sequenza introduttiva a 7 passaggi sequenziali prima dell'inizio del Torneo Imperio VIII
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
              <span className="px-3 py-1 text-xs font-extrabold uppercase tracking-wider rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                7 PASSAGGI INTRODUTTIVI
              </span>
              {renderSectionToggleButton('box0', 'BOX 0')}
            </div>
          </div>

          {!collapsedSections.box0 && (
            <>
          {/* Griglia a 4 sezioni */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. SCENETTA */}
            <div className="bg-[#120f1e] p-5 rounded-xl border border-indigo-500/30 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-2">
                  <span>🎭</span> 1. Scenetta (Regolamento & Delta Punti)
                </span>
                <span className="text-[10px] text-white/50">Mostra le 3 fasi e il regolamento finale</span>
              </div>

              {/* Sfondo Dedicato Scenetta */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  🖼️ Sfondo Dedicato Scenetta:
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.box0?.scenetta?.sfondo?.startsWith('data:') || state.box0?.scenetta?.sfondo?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        {formatBase64Info(state.box0.scenetta.sfondo)?.name || 'Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({
                          ...prev,
                          box0: {
                            ...(prev.box0 || createDefaultBox0Setup()),
                            scenetta: { ...(prev.box0?.scenetta || createDefaultBox0Setup().scenetta), sfondo: '' }
                          }
                        }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="URL sfondo scenetta (es. /Icone/sfondi/scenetta.jpg)..."
                      value={state.box0?.scenetta?.sfondo || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({
                          ...prev,
                          box0: {
                            ...(prev.box0 || createDefaultBox0Setup()),
                            scenetta: { ...(prev.box0?.scenetta || createDefaultBox0Setup().scenetta), sfondo: val }
                          }
                        }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🖼️ Sfoglia
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              scenetta: { ...(prev.box0?.scenetta || createDefaultBox0Setup().scenetta), sfondo: base64 }
                            }
                          }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* Titolo e Sottotitolo */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Titolo:</label>
                  <input
                    type="text"
                    value={state.box0?.scenetta?.titolo || ''}
                    placeholder="IMPERIO VIII"
                    onChange={(e) => {
                      const val = e.target.value;
                      setState(prev => ({
                        ...prev,
                        box0: {
                          ...(prev.box0 || createDefaultBox0Setup()),
                          scenetta: { ...(prev.box0?.scenetta || createDefaultBox0Setup().scenetta), titolo: val }
                        }
                      }));
                    }}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Sottotitolo:</label>
                  <input
                    type="text"
                    value={state.box0?.scenetta?.sottotitolo || ''}
                    placeholder="I Prodromi dello Scontro"
                    onChange={(e) => {
                      const val = e.target.value;
                      setState(prev => ({
                        ...prev,
                        box0: {
                          ...(prev.box0 || createDefaultBox0Setup()),
                          scenetta: { ...(prev.box0?.scenetta || createDefaultBox0Setup().scenetta), sottotitolo: val }
                        }
                      }));
                    }}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400 font-bold"
                  />
                </div>
              </div>

              {/* Note Presentatore / Testo Regolamento */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-semibold text-slate-400">
                    📝 Note Presentatore & Regolamento:
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setState(prev => ({
                        ...prev,
                        box0: {
                          ...(prev.box0 || createDefaultBox0Setup()),
                          scenetta: {
                            ...(prev.box0?.scenetta || createDefaultBox0Setup().scenetta),
                            notePresentatore: DEFAULT_BOX0_RULES,
                            testo: DEFAULT_BOX0_RULES
                          }
                        }
                      }));
                      showToast('✅ Regolamento predefinito ripristinato');
                    }}
                    className="text-[10px] text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
                  >
                    Ripristina testo predefinito
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={state.box0?.scenetta?.notePresentatore ?? DEFAULT_BOX0_RULES}
                  onChange={(e) => {
                    const val = e.target.value;
                    setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        scenetta: {
                          ...(prev.box0?.scenetta || createDefaultBox0Setup().scenetta),
                          notePresentatore: val,
                          testo: val
                        }
                      }
                    }));
                  }}
                  className="w-full bg-black/40 border border-white/10 rounded-lg p-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400 leading-relaxed font-sans"
                  placeholder="Inserisci il discorso del relatore o le regole generali..."
                />
              </div>
            </div>

            {/* Colonna Destra: 2. PRE-SIGLA, 3. SIGLA, 4. VIDEO SPIEGAZIONE */}
            <div className="space-y-4">
              {/* 2. Video Pre-Sigla */}
              <div className="bg-[#120f1e] p-4 rounded-xl border border-indigo-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🎞️</span> 2. Video Pre-Sigla
                  </span>
                  <span className="text-[10px] text-white/40">Prima della sigla ufficiale</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.box0?.videoPreSigla?.startsWith('data:') || state.box0?.videoPreSigla?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                        🎬 {formatBase64Info(state.box0.videoPreSigla)?.name || 'Video Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({
                          ...prev,
                          box0: { ...(prev.box0 || createDefaultBox0Setup()), videoPreSigla: '' }
                        }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso o URL Video Pre-Sigla (es. /Video/presigla.mp4)..."
                      value={state.box0?.videoPreSigla || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({
                          ...prev,
                          box0: { ...(prev.box0 || createDefaultBox0Setup()), videoPreSigla: val }
                        }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎬 Sfoglia
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({
                            ...prev,
                            box0: { ...(prev.box0 || createDefaultBox0Setup()), videoPreSigla: base64 }
                          }))
                        )
                      }
                    />
                  </label>
                </div>
                {/* Note Relatore */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">📝 Note Relatore:</label>
                  <textarea
                    rows={2}
                    placeholder="Scrivi qui le note del relatore per il Video Pre-Sigla..."
                    value={state.box0?.videoPreSiglaNote ?? 'Video Pre-Sigla prima dell’apertura ufficiale'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setState(prev => ({
                        ...prev,
                        box0: { ...(prev.box0 || createDefaultBox0Setup()), videoPreSiglaNote: val }
                      }));
                    }}
                    className="w-full bg-black/40 border border-white/10 rounded p-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              {/* 3. Video Sigla */}
              <div className="bg-[#120f1e] p-4 rounded-xl border border-indigo-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🎵</span> 3. Video Sigla Ufficiale
                  </span>
                  <span className="text-[10px] text-white/40">Sigla di apertura Imperio VIII</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.box0?.videoSigla?.startsWith('data:') || state.box0?.videoSigla?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                        🎬 {formatBase64Info(state.box0.videoSigla)?.name || 'Video Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({
                          ...prev,
                          box0: { ...(prev.box0 || createDefaultBox0Setup()), videoSigla: '' }
                        }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso o URL Sigla (es. /Video/sigla.mp4)..."
                      value={state.box0?.videoSigla || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({
                          ...prev,
                          box0: { ...(prev.box0 || createDefaultBox0Setup()), videoSigla: val }
                        }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎬 Sfoglia
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({
                            ...prev,
                            box0: { ...(prev.box0 || createDefaultBox0Setup()), videoSigla: base64 }
                          }))
                        )
                      }
                    />
                  </label>
                </div>
                {/* Note Relatore */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">📝 Note Relatore:</label>
                  <textarea
                    rows={2}
                    placeholder="Scrivi qui le note del relatore per il Video Sigla Ufficiale..."
                    value={state.box0?.videoSiglaNote ?? 'Sigla ufficiale di inizio torneo'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setState(prev => ({
                        ...prev,
                        box0: { ...(prev.box0 || createDefaultBox0Setup()), videoSiglaNote: val }
                      }));
                    }}
                    className="w-full bg-black/40 border border-white/10 rounded p-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>


            </div>
          </div>

          {/* Griglia Passaggi 4 e 5 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 4. PRESENTAZIONE SQUADRE & COPPA */}
            <div className="bg-[#120f1e] p-5 rounded-xl border border-indigo-500/30 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                  <span>👥</span> 4. Presentazione Squadre & Coppa
                </span>
                <span className="text-[10px] text-amber-400 font-semibold">Tasto 1-3 + Coppa</span>
              </div>
              <p className="text-[10px] text-white/50">
                Svela le 3 squadre una alla volta e fa entrare la Coppa con animazione dorata e musica trionfale.
              </p>

              <div className="space-y-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Titolo:</label>
                  <input
                    type="text"
                    value={state.box0?.presentazioneSquadre?.titolo ?? 'PRESENTAZIONE SQUADRE'}
                    placeholder="PRESENTAZIONE SQUADRE"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        presentazioneSquadre: {
                          ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                          titolo: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Sottotitolo:</label>
                  <input
                    type="text"
                    value={state.box0?.presentazioneSquadre?.sottotitolo ?? 'I contendenti di IMPERIO'}
                    placeholder="I contendenti di IMPERIO"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        presentazioneSquadre: {
                          ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                          sottotitolo: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                {/* Sfondo opzionale */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    🖼️ Sfondo Opzionale:
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.box0?.presentazioneSquadre?.sfondo?.startsWith('data:') || state.box0?.presentazioneSquadre?.sfondo?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[150px]">
                          {formatBase64Info(state.box0.presentazioneSquadre.sfondo)?.name || 'Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              presentazioneSquadre: {
                                ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                                sfondo: ''
                              }
                            }
                          }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Default se vuoto..."
                        value={state.box0?.presentazioneSquadre?.sfondo || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              presentazioneSquadre: {
                                ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                                sfondo: val
                              }
                            }
                          }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                      />
                    )}
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({
                              ...prev,
                              box0: {
                                ...(prev.box0 || createDefaultBox0Setup()),
                                presentazioneSquadre: {
                                  ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                                  sfondo: base64
                                }
                              }
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Musica Ingresso Coppa */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    🏆 Musica Ingresso Coppa (Audio):
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.box0?.presentazioneSquadre?.musicaIngresso?.startsWith('data:') || state.box0?.presentazioneSquadre?.musicaIngresso?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[150px]">
                          🎵 {formatBase64Info(state.box0.presentazioneSquadre.musicaIngresso)?.name || 'Audio Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              presentazioneSquadre: {
                                ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                                musicaIngresso: ''
                              }
                            }
                          }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="URL audio (es. /Audio/ingresso_coppa.mp3)..."
                        value={state.box0?.presentazioneSquadre?.musicaIngresso || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              presentazioneSquadre: {
                                ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                                musicaIngresso: val
                              }
                            }
                          }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                      />
                    )}
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({
                              ...prev,
                              box0: {
                                ...(prev.box0 || createDefaultBox0Setup()),
                                presentazioneSquadre: {
                                  ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                                  musicaIngresso: base64
                                }
                              }
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Note Relatore */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">📝 Note Relatore:</label>
                  <textarea
                    rows={2}
                    value={state.box0?.presentazioneSquadre?.notePresentatore ?? 'Presentazione ufficiale delle tre squadre e ingresso solenne della Coppa.'}
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        presentazioneSquadre: {
                          ...(prev.box0?.presentazioneSquadre || createDefaultBox0Setup().presentazioneSquadre!),
                          notePresentatore: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded p-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>
            </div>

            {/* 5. PROVA PULSANTIERA */}
            <div className="bg-[#120f1e] p-5 rounded-xl border border-indigo-500/30 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                  <span>🚨</span> 5. Prova Pulsantiera
                </span>
                <span className="text-[10px] text-emerald-400 font-semibold">Tasti 1-2-3 / Reset</span>
              </div>
              <p className="text-[10px] text-white/50">
                Mostra 3 grandi pulsanti digitali nello stesso ordine dei punteggi (Rosso, Blu, Verde) per testare pulsanti fisici o digitali.
              </p>

              <div className="space-y-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Titolo:</label>
                  <input
                    type="text"
                    value={state.box0?.provaPulsantiera?.titolo ?? 'PROVA PULSANTIERA'}
                    placeholder="PROVA PULSANTIERA"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        provaPulsantiera: {
                          ...(prev.box0?.provaPulsantiera || createDefaultBox0Setup().provaPulsantiera!),
                          titolo: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Sottotitolo:</label>
                  <input
                    type="text"
                    value={state.box0?.provaPulsantiera?.sottotitolo ?? 'Test di reattività e prenotazione'}
                    placeholder="Test di reattività e prenotazione"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        provaPulsantiera: {
                          ...(prev.box0?.provaPulsantiera || createDefaultBox0Setup().provaPulsantiera!),
                          sottotitolo: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                {/* Sfondo opzionale */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    🖼️ Sfondo Opzionale:
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.box0?.provaPulsantiera?.sfondo?.startsWith('data:') || state.box0?.provaPulsantiera?.sfondo?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[150px]">
                          {formatBase64Info(state.box0.provaPulsantiera.sfondo)?.name || 'Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              provaPulsantiera: {
                                ...(prev.box0?.provaPulsantiera || createDefaultBox0Setup().provaPulsantiera!),
                                sfondo: ''
                              }
                            }
                          }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Default se vuoto..."
                        value={state.box0?.provaPulsantiera?.sfondo || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              provaPulsantiera: {
                                ...(prev.box0?.provaPulsantiera || createDefaultBox0Setup().provaPulsantiera!),
                                sfondo: val
                              }
                            }
                          }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                      />
                    )}
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({
                              ...prev,
                              box0: {
                                ...(prev.box0 || createDefaultBox0Setup()),
                                provaPulsantiera: {
                                  ...(prev.box0?.provaPulsantiera || createDefaultBox0Setup().provaPulsantiera!),
                                  sfondo: base64
                                }
                              }
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Note Relatore */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">📝 Note Relatore:</label>
                  <textarea
                    rows={2}
                    value={state.box0?.provaPulsantiera?.notePresentatore ?? 'Test dei 3 pulsanti digitali / fisici prima di iniziare le sfide.'}
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        provaPulsantiera: {
                          ...(prev.box0?.provaPulsantiera || createDefaultBox0Setup().provaPulsantiera!),
                          notePresentatore: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded p-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 6. SPIEGAZIONE FASI DEL QUIZ & NOMI FASI */}
          <div className="bg-[#120f1e] p-5 rounded-xl border border-indigo-500/30 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-white/10 pb-2 gap-1">
              <div>
                <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-2">
                  <span>📢</span> 6. Spiegazione Fasi Quiz & Podio
                </span>
                <p className="text-[10px] text-white/50 mt-0.5">
                  Presentazione animata delle 3 fasi, del montepremi e della dinamica finale con omini e delta punti.
                </p>
              </div>
            </div>

            {/* Sfondo & Audio Spiegazione */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Sfondo Spiegazione Generale */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-semibold text-slate-400">
                  🖼️ Sfondo / Video Spiegazione Generale:
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {(state.box0?.sfondoSpiegazione || state.box0?.videoSpiegazione)?.startsWith('data:') || (state.box0?.sfondoSpiegazione || state.box0?.videoSpiegazione)?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🖼️ {formatBase64Info(state.box0.sfondoSpiegazione || state.box0.videoSpiegazione)?.name || 'Sfondo Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({
                          ...prev,
                          box0: { ...(prev.box0 || createDefaultBox0Setup()), sfondoSpiegazione: '', videoSpiegazione: '' }
                        }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso o URL Sfondo (es. /Icone/sfondi/spiegazione.jpg)..."
                      value={state.box0?.sfondoSpiegazione || state.box0?.videoSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({
                          ...prev,
                          box0: { ...(prev.box0 || createDefaultBox0Setup()), sfondoSpiegazione: val, videoSpiegazione: val }
                        }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🖼️ Sfoglia
                    <input
                      type="file"
                      accept="image/*,video/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({
                            ...prev,
                            box0: { ...(prev.box0 || createDefaultBox0Setup()), sfondoSpiegazione: base64, videoSpiegazione: base64 }
                          }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* Audio Spiegazione */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-semibold text-slate-400">
                  🎵 Audio Voce Narrante / Colonna Sonora Spiegazione:
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.box0?.audioSpiegazione?.startsWith('data:') || state.box0?.audioSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎵 {formatBase64Info(state.box0.audioSpiegazione)?.name || 'Audio Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({
                          ...prev,
                          box0: { ...(prev.box0 || createDefaultBox0Setup()), audioSpiegazione: '' }
                        }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Default: /Audio/Spiegazioni/spiegazione_fasi_audio.mp3..."
                      value={state.box0?.audioSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({
                          ...prev,
                          box0: { ...(prev.box0 || createDefaultBox0Setup()), audioSpiegazione: val }
                        }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎵 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({
                            ...prev,
                            box0: { ...(prev.box0 || createDefaultBox0Setup()), audioSpiegazione: base64 }
                          }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Nomi Fasi e Badge Giochi */}
            <div className="pt-2 border-t border-white/10 space-y-3">
              <span className="text-[11px] font-bold text-white/70 uppercase tracking-wider block">
                🏷️ Personalizzazione Nomi Fasi & Badge Giochi (G1, G2, G3, G4, Finale)
              </span>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* FASE 1 */}
              <div className="bg-black/30 p-3.5 rounded-lg border border-red-500/30 space-y-3">
                <div className="flex items-center justify-between border-b border-red-500/20 pb-1.5">
                  <span className="text-xs font-black text-red-400 uppercase tracking-wider">Fase 1</span>
                  <span className="text-[10px] text-red-300/60 font-mono">2 Giochi</span>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Titolo Fase 1:</label>
                  <input
                    type="text"
                    value={state.box0?.fase1Titolo ?? 'PRODROMI DELLO SCONTRO'}
                    placeholder="PRODROMI DELLO SCONTRO"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: { ...(prev.box0 || createDefaultBox0Setup()), fase1Titolo: e.target.value }
                    }))}
                    className="w-full bg-black/50 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-red-400 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1 flex items-center justify-between">
                    <span>Badge Gioco 1 (G1):</span>
                    <span className="text-[9px] text-red-400/80 font-normal">Default: Box 1</span>
                  </label>
                  <input
                    type="text"
                    value={state.box0?.gioco1Titolo ?? ''}
                    placeholder={state.gioco1?.titolo || 'IL MIO NOME È NESSUNO'}
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: { ...(prev.box0 || createDefaultBox0Setup()), gioco1Titolo: e.target.value }
                    }))}
                    className="w-full bg-black/50 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-red-400 font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1 flex items-center justify-between">
                    <span>Badge Gioco 2 (G2):</span>
                    <span className="text-[9px] text-red-400/80 font-normal">Default: Box 2</span>
                  </label>
                  <input
                    type="text"
                    value={state.box0?.gioco2Titolo ?? ''}
                    placeholder={state.gioco2?.titolo || 'GIOCO A CLASSIFICA'}
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: { ...(prev.box0 || createDefaultBox0Setup()), gioco2Titolo: e.target.value }
                    }))}
                    className="w-full bg-black/50 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-red-400 font-bold uppercase"
                  />
                </div>
              </div>

              {/* FASE 2 */}
              <div className="bg-black/30 p-3.5 rounded-lg border border-emerald-500/30 space-y-3">
                <div className="flex items-center justify-between border-b border-emerald-500/20 pb-1.5">
                  <span className="text-xs font-black text-emerald-400 uppercase tracking-wider">Fase 2</span>
                  <span className="text-[10px] text-emerald-300/60 font-mono">2 Giochi + Bonus</span>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Titolo Fase 2:</label>
                  <input
                    type="text"
                    value={state.box0?.fase2Titolo ?? 'CORSA AGLI EQUIPAGGIAMENTI'}
                    placeholder="CORSA AGLI EQUIPAGGIAMENTI"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: { ...(prev.box0 || createDefaultBox0Setup()), fase2Titolo: e.target.value }
                    }))}
                    className="w-full bg-black/50 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1 flex items-center justify-between">
                    <span>Badge Gioco 3 (G3):</span>
                    <span className="text-[9px] text-emerald-400/80 font-normal">Default: Box 3</span>
                  </label>
                  <input
                    type="text"
                    value={state.box0?.gioco3Titolo ?? ''}
                    placeholder={state.gioco3?.titolo || 'PASSWORD'}
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: { ...(prev.box0 || createDefaultBox0Setup()), gioco3Titolo: e.target.value }
                    }))}
                    className="w-full bg-black/50 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400 font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1 flex items-center justify-between">
                    <span>Badge Gioco 4 (G4):</span>
                    <span className="text-[9px] text-emerald-400/80 font-normal">Default: Box 4</span>
                  </label>
                  <input
                    type="text"
                    value={state.box0?.gioco4Titolo ?? ''}
                    placeholder={state.gioco4?.titolo || 'FRASE TEMPO'}
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: { ...(prev.box0 || createDefaultBox0Setup()), gioco4Titolo: e.target.value }
                    }))}
                    className="w-full bg-black/50 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400 font-bold uppercase"
                  />
                </div>
              </div>

              {/* FASE 3 */}
              <div className="bg-black/30 p-3.5 rounded-lg border border-sky-500/30 space-y-3">
                <div className="flex items-center justify-between border-b border-sky-500/20 pb-1.5">
                  <span className="text-xs font-black text-sky-400 uppercase tracking-wider">Fase 3 (Finale)</span>
                  <span className="text-[10px] text-sky-300/60 font-mono">Scontro Finale</span>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Titolo Fase 3:</label>
                  <input
                    type="text"
                    value={state.box0?.fase3Titolo ?? 'TERMOPILI APOCALITTICHE'}
                    placeholder="TERMOPILI APOCALITTICHE"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: { ...(prev.box0 || createDefaultBox0Setup()), fase3Titolo: e.target.value }
                    }))}
                    className="w-full bg-black/50 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-sky-400 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1 flex items-center justify-between">
                    <span>Badge Finale (G5):</span>
                    <span className="text-[9px] text-sky-400/80 font-normal">Default: Box 5</span>
                  </label>
                  <input
                    type="text"
                    value={state.box0?.gioco5Titolo ?? ''}
                    placeholder={state.gioco5?.titolo || 'TERMOPILI APOCALITTICHE'}
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: { ...(prev.box0 || createDefaultBox0Setup()), gioco5Titolo: e.target.value }
                    }))}
                    className="w-full bg-black/50 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-sky-400 font-bold uppercase"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

          {/* 7. INTRODUZIONE NADIA */}
          <div className="bg-[#120f1e] p-5 rounded-xl border border-indigo-500/30 space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                <span>✨</span> 7. Introduzione Nadia
              </span>
              <span className="text-[10px] text-pink-400 font-semibold">Video opzionale / Lampada</span>
            </div>
            <p className="text-[10px] text-white/50">
              Presenta Nadia e le regole del Gettone Jolly senza domande. Puoi caricare un video introduttivo o usare la schermata ambientata.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Titolo:</label>
                  <input
                    type="text"
                    value={state.box0?.introduzioneNadia?.titolo ?? 'MILLE E UNA NADIA'}
                    placeholder="MILLE E UNA NADIA"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        introduzioneNadia: {
                          ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                          titolo: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Sottotitolo:</label>
                  <input
                    type="text"
                    value={state.box0?.introduzioneNadia?.sottotitolo ?? 'Il Jolly del Sultano — Regole e Meccanica'}
                    placeholder="Il Jolly del Sultano — Regole e Meccanica"
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        introduzioneNadia: {
                          ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                          sottotitolo: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                {/* Note Relatore */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">📝 Note Relatore:</label>
                  <textarea
                    rows={2}
                    value={state.box0?.introduzioneNadia?.notePresentatore ?? 'Introduzione di Nadia, spiegazione del gettone e delle modalità di invocazione.'}
                    onChange={(e) => setState(prev => ({
                      ...prev,
                      box0: {
                        ...(prev.box0 || createDefaultBox0Setup()),
                        introduzioneNadia: {
                          ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                          notePresentatore: e.target.value
                        }
                      }
                    }))}
                    className="w-full bg-black/40 border border-white/10 rounded p-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {/* Video Introduzione Nadia (Opzionale) */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    🎬 Video Introduzione Nadia (Opzionale):
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.box0?.introduzioneNadia?.video?.startsWith('data:') || state.box0?.introduzioneNadia?.video?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[150px]">
                          🎬 {formatBase64Info(state.box0.introduzioneNadia.video)?.name || 'Video Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              introduzioneNadia: {
                                ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                                video: ''
                              }
                            }
                          }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Lascia vuoto per schermata grafica Nadia..."
                        value={state.box0?.introduzioneNadia?.video || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              introduzioneNadia: {
                                ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                                video: val
                              }
                            }
                          }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                      />
                    )}
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎬 Sfoglia
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({
                              ...prev,
                              box0: {
                                ...(prev.box0 || createDefaultBox0Setup()),
                                introduzioneNadia: {
                                  ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                                  video: base64
                                }
                              }
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Audio Spiegazione Nadia (Voce Narrante) */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    🎙️ Audio Spiegazione Nadia (Voce Narrante):
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.box0?.introduzioneNadia?.audioSpiegazione?.startsWith('data:') || state.box0?.introduzioneNadia?.audioSpiegazione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[150px]">
                          🎵 {formatBase64Info(state.box0.introduzioneNadia.audioSpiegazione)?.name || 'Audio Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              introduzioneNadia: {
                                ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                                audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_nadia.mp3'
                              }
                            }
                          }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Ripristina
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Default: /Audio/Spiegazioni/Spiegazione_nadia.mp3..."
                        value={state.box0?.introduzioneNadia?.audioSpiegazione ?? '/Audio/Spiegazioni/Spiegazione_nadia.mp3'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({
                            ...prev,
                            box0: {
                              ...(prev.box0 || createDefaultBox0Setup()),
                              introduzioneNadia: {
                                ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                                audioSpiegazione: val
                              }
                            }
                          }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(state.box0?.introduzioneNadia?.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_nadia.mp3')}
                      className={`px-2 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors shrink-0 ${
                        previewAudioUrl === (state.box0?.introduzioneNadia?.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_nadia.mp3')
                          ? 'bg-indigo-500 text-white'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {previewAudioUrl === (state.box0?.introduzioneNadia?.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_nadia.mp3') ? '⏸ Ferma' : '▶ Ascolta'}
                    </button>
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({
                              ...prev,
                              box0: {
                                ...(prev.box0 || createDefaultBox0Setup()),
                                introduzioneNadia: {
                                  ...(prev.box0?.introduzioneNadia || createDefaultBox0Setup().introduzioneNadia!),
                                  audioSpiegazione: base64
                                }
                              }
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>
            </>
          )}
      </div>

        {/* ==================== STRUTTURA MODULARE GIOCHI DELLA SERATA ==================== */}
        <div className="bg-[#18181d] rounded-2xl border border-white/10 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>Struttura Giochi del Torneo</span>
                <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-white/5 border border-white/10 text-zinc-300">
                  {gameSlots.length} {gameSlots.length === 1 ? 'gioco' : 'giochi'}
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Cambia il gioco in qualsiasi scheda, sposta l&apos;ordine con ↑/↓ oppure aggiungi nuovi giochi personalizzati. Mappa, Fasi, Scaletta e PDF si aggiornano in automatico.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGamePickerState({ open: true, mode: 'add' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-[#d24726] hover:bg-[#e85a38] text-white transition-colors cursor-pointer shrink-0"
            >
              <svg className="w-4 h-4 stroke-[2]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Aggiungi / Crea Gioco
            </button>
          </div>

          {gameSlots.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {gameSlots.map((slot, idx) => {
                const meta = getModuleMeta(slot.moduleType);
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => {
                      setCollapsedSlots((prev) => ({ ...prev, [slot.id]: false }));
                      setTimeout(() => {
                        document.getElementById(`setup-slot-${slot.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 40);
                    }}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 transition-colors cursor-pointer"
                  >
                    <span className="font-mono font-bold text-[#e85a38]">BOX {idx + 1}</span>
                    <span>{meta.emoji}</span>
                    <span className="font-semibold truncate max-w-[160px]">{slot.titolo || meta.name}</span>
                    <span className="text-[10px] font-mono text-zinc-400">F{slot.phase}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Schede Gioco Dinamiche */}
        {(() => {
          const rootState = state;
          const setRootState = setState;
          const rootPersistSetupState = persistSetupState;

          if (gameSlots.length === 0) {
            return (
              <div className="bg-[#1c1c21] rounded-2xl border border-dashed border-white/20 p-10 text-center space-y-3">
                <p className="text-base font-bold text-zinc-100">Nessuna scheda gioco ancora inserita</p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  Stai partendo da un&apos;edizione completamente vuota. Scegli i giochi classici, il Cruciverba oppure crea un nuovo gioco personalizzato per comporre la serata.
                </p>
                <button
                  type="button"
                  onClick={() => setGamePickerState({ open: true, mode: 'add' })}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg bg-[#d24726] hover:bg-[#e85a38] text-white transition-colors cursor-pointer"
                >
                  ＋ Aggiungi il primo gioco
                </button>
              </div>
            );
          }

          return (
            <div className="space-y-6">
              {gameSlots.map((slot, slotIdx) => {
                const boxNum = slotIdx + 1;
                const moduleMeta = getModuleMeta(slot.moduleType);
                const isSlotCollapsed = Boolean(collapsedSlots[slot.id]);
                const filledCount = countSlotFilledQuestions(slot);

                const fieldKey: 'gioco1' | 'gioco2' | 'gioco3' | 'gioco4' | 'gioco5' =
                  slot.moduleType === 'nessuno'
                    ? 'gioco1'
                    : slot.moduleType === 'classifiche'
                      ? 'gioco2'
                      : slot.moduleType === 'password'
                        ? 'gioco3'
                        : slot.moduleType === 'frase_tempo'
                          ? 'gioco4'
                          : 'gioco5';

                const isClassicModule =
                  slot.moduleType === 'nessuno' ||
                  slot.moduleType === 'classifiche' ||
                  slot.moduleType === 'password' ||
                  slot.moduleType === 'frase_tempo' ||
                  slot.moduleType === 'finale_squadre';

                // Vista isolata sullo slot corrente per riutilizzare al 100% i 5 editor classici
                // anche in posizioni diverse o con più istanze dello stesso gioco
                const state: QuizSetupState = isClassicModule
                  ? { ...rootState, [fieldKey]: slot.data || rootState[fieldKey] }
                  : rootState;

                const setState = (updater: React.SetStateAction<QuizSetupState>) => {
                  setRootState((prev) => {
                    const prevSlots = resolveGameSlots(prev);
                    const cur = prevSlots.find((s) => s.id === slot.id);
                    if (!cur) return prev;
                    const scopedPrev: QuizSetupState = { ...prev, [fieldKey]: cur.data || prev[fieldKey] };
                    const scopedNext = typeof updater === 'function' ? updater(scopedPrev) : updater;
                    const nextSlotData = scopedNext[fieldKey];
                    const nextSlots = prevSlots.map((s) =>
                      s.id === slot.id
                        ? {
                            ...s,
                            titolo: nextSlotData?.titolo !== undefined ? nextSlotData.titolo : s.titolo,
                            sottotitolo: nextSlotData?.sottotitolo !== undefined ? nextSlotData.sottotitolo : s.sottotitolo,
                            data: nextSlotData,
                          }
                        : s
                    );
                    return applyGameSlotsToState(scopedNext, nextSlots);
                  });
                };

                const persistSetupState = async (nextScoped: QuizSetupState, toastMsg: string) => {
                  const prevSlots = resolveGameSlots(rootState);
                  const nextSlotData = nextScoped[fieldKey];
                  const nextSlots = prevSlots.map((s) =>
                    s.id === slot.id
                      ? {
                          ...s,
                          titolo: nextSlotData?.titolo !== undefined ? nextSlotData.titolo : s.titolo,
                          sottotitolo: nextSlotData?.sottotitolo !== undefined ? nextSlotData.sottotitolo : s.sottotitolo,
                          data: nextSlotData,
                        }
                      : s
                  );
                  await rootPersistSetupState(applyGameSlotsToState(nextScoped, nextSlots), toastMsg);
                };

                // Helper isolati per Gioco 1 (Nessuno)
                const q1Keys = Object.keys(state.gioco1?.questions || {}).map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
                const activeQ1Keys = q1Keys.length > 0 ? q1Keys : [1];
                const currentQ1Num = state.gioco1?.selectedQuestion !== undefined ? state.gioco1.selectedQuestion : activeQ1Keys[0];
                const currentQ1 = state.gioco1?.questions?.[currentQ1Num] || createDefaultGioco1Question();
                const handleAddQ1 = () => {
                  const nextNum = Math.max(...activeQ1Keys, 0) + 1;
                  setState((prev) => ({
                    ...prev,
                    gioco1: {
                      ...prev.gioco1,
                      selectedQuestion: nextNum,
                      questions: { ...prev.gioco1.questions, [nextNum]: createDefaultGioco1Question() },
                    },
                  }));
                };
                const handleRemoveQ1 = (qNum: number) => {
                  if (activeQ1Keys.length <= 1) return;
                  if (!window.confirm(`Sei sicuro di voler rimuovere la Domanda #${qNum} del BOX ${boxNum}?`)) return;
                  setState((prev) => {
                    const nextQ = { ...prev.gioco1.questions };
                    delete nextQ[qNum];
                    const remaining = Object.keys(nextQ).map(Number).sort((a, b) => a - b);
                    return {
                      ...prev,
                      gioco1: {
                        ...prev.gioco1,
                        selectedQuestion: remaining.includes(qNum) ? qNum : (remaining[0] || 0),
                        questions: nextQ,
                      },
                    };
                  });
                };
                const updateQ1 = (updater: (prev: Gioco1Question) => Gioco1Question) => {
                  setState((prev) => ({
                    ...prev,
                    gioco1: {
                      ...prev.gioco1,
                      questions: {
                        ...prev.gioco1.questions,
                        [currentQ1Num]: updater(prev.gioco1.questions[currentQ1Num] || createDefaultGioco1Question()),
                      },
                    },
                  }));
                };
                const handleMoveQ1 = (fromNum: number, direction: 'up' | 'down' | number) => {
                  const currentIndex = activeQ1Keys.indexOf(fromNum);
                  if (currentIndex === -1) return;
                  let targetIndex = currentIndex;
                  if (direction === 'up') targetIndex = currentIndex - 1;
                  else if (direction === 'down') targetIndex = currentIndex + 1;
                  else if (typeof direction === 'number') targetIndex = activeQ1Keys.indexOf(direction);
                  if (targetIndex < 0 || targetIndex >= activeQ1Keys.length || targetIndex === currentIndex) return;
                  const oldKeysOrdered = [...activeQ1Keys];
                  const [movedKey] = oldKeysOrdered.splice(currentIndex, 1);
                  oldKeysOrdered.splice(targetIndex, 0, movedKey);
                  const ordered = activeQ1Keys.map((k) => state.gioco1.questions[k] || createDefaultGioco1Question());
                  const [moved] = ordered.splice(currentIndex, 1);
                  ordered.splice(targetIndex, 0, moved);
                  const oldToNewMap: Record<number, number> = {};
                  const newQuestions: Record<number, Gioco1Question> = {};
                  ordered.forEach((q, idx) => {
                    const num = idx + 1;
                    newQuestions[num] = { ...q };
                    oldToNewMap[oldKeysOrdered[idx]] = num;
                  });
                  const newSelected = targetIndex + 1;
                  const updatedNadiaDomande = (state.nadia?.domande || []).map((nq) =>
                    nq.targetBox === boxNum && oldToNewMap[nq.targetQuestion]
                      ? { ...nq, targetQuestion: oldToNewMap[nq.targetQuestion] }
                      : nq
                  ).sort((a, b) => (a.targetBox * 1000 + a.targetQuestion) - (b.targetBox * 1000 + b.targetQuestion));
                  setState((prev) => ({
                    ...prev,
                    nadia: { ...normalizeNadia(prev.nadia, getDefaultSetupState().nadia!), domande: updatedNadiaDomande },
                    gioco1: { ...prev.gioco1, selectedQuestion: newSelected, questions: newQuestions },
                  }));
                  showToast(`Domanda #${fromNum} spostata alla posizione #${newSelected}`);
                };

                // Helper isolati per Gioco 2 (Classifiche)
                const q2Keys = Object.keys(state.gioco2?.questions || {}).map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
                const activeQ2Keys = q2Keys.length > 0 ? q2Keys : [1];
                const currentQ2Num = state.gioco2?.selectedQuestion !== undefined ? state.gioco2.selectedQuestion : activeQ2Keys[0];
                const currentQ2 = state.gioco2?.questions?.[currentQ2Num] || createDefaultGioco2Question();
                const handleAddQ2 = () => {
                  const nextNum = Math.max(...activeQ2Keys, 0) + 1;
                  setState((prev) => ({
                    ...prev,
                    gioco2: {
                      ...prev.gioco2,
                      selectedQuestion: nextNum,
                      questions: { ...prev.gioco2.questions, [nextNum]: createDefaultGioco2Question() },
                    },
                  }));
                };
                const handleRemoveQ2 = (qNum: number) => {
                  if (activeQ2Keys.length <= 1) return;
                  if (!window.confirm(`Sei sicuro di voler rimuovere la Domanda #${qNum} del BOX ${boxNum}?`)) return;
                  setState((prev) => {
                    const nextQ = { ...prev.gioco2.questions };
                    delete nextQ[qNum];
                    const remaining = Object.keys(nextQ).map(Number).sort((a, b) => a - b);
                    return {
                      ...prev,
                      gioco2: {
                        ...prev.gioco2,
                        selectedQuestion: remaining.includes(qNum) ? qNum : (remaining[0] || 0),
                        questions: nextQ,
                      },
                    };
                  });
                };
                const updateQ2 = (updater: (prev: Gioco2Question) => Gioco2Question) => {
                  setState((prev) => ({
                    ...prev,
                    gioco2: {
                      ...prev.gioco2,
                      questions: {
                        ...prev.gioco2.questions,
                        [currentQ2Num]: updater(prev.gioco2.questions[currentQ2Num] || createDefaultGioco2Question()),
                      },
                    },
                  }));
                };
                const handleMoveQ2 = (fromNum: number, direction: 'up' | 'down' | number) => {
                  const currentIndex = activeQ2Keys.indexOf(fromNum);
                  if (currentIndex === -1) return;
                  let targetIndex = currentIndex;
                  if (direction === 'up') targetIndex = currentIndex - 1;
                  else if (direction === 'down') targetIndex = currentIndex + 1;
                  else if (typeof direction === 'number') targetIndex = activeQ2Keys.indexOf(direction);
                  if (targetIndex < 0 || targetIndex >= activeQ2Keys.length || targetIndex === currentIndex) return;
                  const oldKeysOrdered = [...activeQ2Keys];
                  const [movedKey] = oldKeysOrdered.splice(currentIndex, 1);
                  oldKeysOrdered.splice(targetIndex, 0, movedKey);
                  const ordered = activeQ2Keys.map((k) => state.gioco2.questions[k] || createDefaultGioco2Question());
                  const [moved] = ordered.splice(currentIndex, 1);
                  ordered.splice(targetIndex, 0, moved);
                  const oldToNewMap: Record<number, number> = {};
                  const newQuestions: Record<number, Gioco2Question> = {};
                  ordered.forEach((q, idx) => {
                    const num = idx + 1;
                    newQuestions[num] = { ...q };
                    oldToNewMap[oldKeysOrdered[idx]] = num;
                  });
                  const newSelected = targetIndex + 1;
                  const updatedNadiaDomande = (state.nadia?.domande || []).map((nq) =>
                    nq.targetBox === boxNum && oldToNewMap[nq.targetQuestion]
                      ? { ...nq, targetQuestion: oldToNewMap[nq.targetQuestion] }
                      : nq
                  ).sort((a, b) => (a.targetBox * 1000 + a.targetQuestion) - (b.targetBox * 1000 + b.targetQuestion));
                  setState((prev) => ({
                    ...prev,
                    nadia: { ...normalizeNadia(prev.nadia, getDefaultSetupState().nadia!), domande: updatedNadiaDomande },
                    gioco2: { ...prev.gioco2, selectedQuestion: newSelected, questions: newQuestions },
                  }));
                  showToast(`Domanda #${fromNum} spostata alla posizione #${newSelected}`);
                };

                // Helper isolati per Gioco 3 (Password)
                const currentQ3Num = state.gioco3?.selectedQuestion !== undefined ? state.gioco3.selectedQuestion : 1;
                const rawQ3 = state.gioco3?.questions?.[currentQ3Num] || createDefaultGioco3Question();
                const currentQ3: Gioco3Question = {
                  ...createDefaultGioco3Question(),
                  ...rawQ3,
                  bussolotti: { ...createDefaultGioco3Question().bussolotti!, ...(rawQ3.bussolotti || {}) },
                };
                const updateQ3 = (updater: (prev: Gioco3Question) => Gioco3Question) => {
                  setState((prev) => {
                    const gioco3 = normalizeGioco3(prev.gioco3, getDefaultSetupState().gioco3);
                    return {
                      ...prev,
                      gioco3: {
                        ...gioco3,
                        questions: {
                          ...gioco3.questions,
                          [currentQ3Num]: updater(gioco3.questions[currentQ3Num] || createDefaultGioco3Question()),
                        },
                      },
                    };
                  });
                };
                const updateSquadraWord = (
                  squadraKey: 'squadra1' | 'squadra2' | 'squadra3',
                  wordIdx: number,
                  patch: Partial<Gioco3TeamWord>
                ) => {
                  updateQ3((prev) => {
                    const words = [...prev[squadraKey]] as Gioco3Question[typeof squadraKey];
                    words[wordIdx] = { ...words[wordIdx], ...patch };
                    return { ...prev, [squadraKey]: words };
                  });
                };
                const updateSuggerimento = (idx: number, val: string) => {
                  updateQ3((prev) => {
                    const list = [...(prev.suggerimenti || [])];
                    while (list.length < 14) list.push('');
                    list[idx] = val;
                    return { ...prev, suggerimenti: list };
                  });
                };

                // Helper isolati per Gioco 4 (Frase Tempo)
                const handleGioco4FraseChange = (idx: number, val: string) => {
                  setState((prev) => {
                    const newFrasi = [...(prev.gioco4?.frasi || [])];
                    const current = normalizeFraseTempoItem(newFrasi[idx] || '');
                    newFrasi[idx] = { ...current, testo: val, lettereVisibili: [] };
                    return { ...prev, gioco4: { ...prev.gioco4, frasi: newFrasi } };
                  });
                };
                const handleAddGioco4Frase = () => {
                  setState((prev) => ({
                    ...prev,
                    gioco4: { ...prev.gioco4, frasi: [...(prev.gioco4?.frasi || []), createDefaultFraseTempoItem()] },
                  }));
                };
                const handleGioco4BackgroundChange = (idx: number, sfondo: string) => {
                  setState((prev) => {
                    const frasi = [...(prev.gioco4?.frasi || [])];
                    frasi[idx] = { ...normalizeFraseTempoItem(frasi[idx] || ''), sfondo };
                    return { ...prev, gioco4: { ...prev.gioco4, frasi } };
                  });
                };
                const handleGioco4ConfermaAudioChange = (idx: number, confermaAudio: string) => {
                  setState((prev) => {
                    const frasi = [...(prev.gioco4?.frasi || [])];
                    frasi[idx] = { ...normalizeFraseTempoItem(frasi[idx] || ''), confermaAudio };
                    return { ...prev, gioco4: { ...prev.gioco4, frasi } };
                  });
                };
                const handleGioco4IndizioChange = (idx: number, indizio: string) => {
                  setState((prev) => {
                    const frasi = [...(prev.gioco4?.frasi || [])];
                    frasi[idx] = { ...normalizeFraseTempoItem(frasi[idx] || ''), indizio };
                    return { ...prev, gioco4: { ...prev.gioco4, frasi } };
                  });
                };
                const handleGioco4BonusChange = (idx: number, bonus: string) => {
                  setState((prev) => {
                    const frasi = [...(prev.gioco4?.frasi || [])];
                    frasi[idx] = { ...normalizeFraseTempoItem(frasi[idx] || ''), bonus };
                    return { ...prev, gioco4: { ...prev.gioco4, frasi } };
                  });
                };
                const handleGioco4PuntiChange = (idx: number, punti: number) => {
                  setState((prev) => {
                    const frasi = [...(prev.gioco4?.frasi || [])];
                    frasi[idx] = { ...normalizeFraseTempoItem(frasi[idx] || ''), punti };
                    return { ...prev, gioco4: { ...prev.gioco4, frasi } };
                  });
                };
                const handleGioco4NoteChange = (idx: number, notePresentatore: string) => {
                  setState((prev) => {
                    const frasi = [...(prev.gioco4?.frasi || [])];
                    frasi[idx] = { ...normalizeFraseTempoItem(frasi[idx] || ''), notePresentatore };
                    return { ...prev, gioco4: { ...prev.gioco4, frasi } };
                  });
                };
                const toggleGioco4VisibleLetter = (idx: number, tokenIndex: number) => {
                  setState((prev) => {
                    const frasi = [...(prev.gioco4?.frasi || [])];
                    const item = normalizeFraseTempoItem(frasi[idx] || '');
                    const visible = new Set(item.lettereVisibili || []);
                    if (visible.has(tokenIndex)) visible.delete(tokenIndex);
                    else visible.add(tokenIndex);
                    frasi[idx] = { ...item, lettereVisibili: [...visible].sort((a, b) => a - b) };
                    return { ...prev, gioco4: { ...prev.gioco4, frasi } };
                  });
                };
                const handleRemoveGioco4Frase = (idx: number) => {
                  setState((prev) => ({
                    ...prev,
                    gioco4: { ...prev.gioco4, frasi: (prev.gioco4?.frasi || []).filter((_, i) => i !== idx) },
                  }));
                };
                const handleMoveGioco4Frase = (fromIdx: number, direction: 'up' | 'down' | number) => {
                  let targetIdx = fromIdx;
                  if (direction === 'up') targetIdx = fromIdx - 1;
                  else if (direction === 'down') targetIdx = fromIdx + 1;
                  else if (typeof direction === 'number') targetIdx = direction;
                  const currentFrasi = state.gioco4?.frasi || [];
                  if (fromIdx < 0 || fromIdx >= currentFrasi.length || targetIdx < 0 || targetIdx >= currentFrasi.length || targetIdx === fromIdx) return;
                  const oldIndices = currentFrasi.map((_, i) => i);
                  const [movedOldIdx] = oldIndices.splice(fromIdx, 1);
                  oldIndices.splice(targetIdx, 0, movedOldIdx);
                  const oldToNewMap: Record<number, number> = {};
                  oldIndices.forEach((origIdx, newIdx) => {
                    oldToNewMap[origIdx + 1] = newIdx + 1;
                  });
                  const frasi = [...currentFrasi];
                  const [moved] = frasi.splice(fromIdx, 1);
                  frasi.splice(targetIdx, 0, moved);
                  const updatedNadiaDomande = (state.nadia?.domande || []).map((nq) =>
                    nq.targetBox === boxNum && oldToNewMap[nq.targetQuestion]
                      ? { ...nq, targetQuestion: oldToNewMap[nq.targetQuestion] }
                      : nq
                  ).sort((a, b) => (a.targetBox * 1000 + a.targetQuestion) - (b.targetBox * 1000 + b.targetQuestion));
                  setState((prev) => ({
                    ...prev,
                    nadia: { ...normalizeNadia(prev.nadia, getDefaultSetupState().nadia!), domande: updatedNadiaDomande },
                    gioco4: { ...prev.gioco4, frasi },
                  }));
                  showToast(`Frase #${fromIdx + 1} spostata alla posizione #${targetIdx + 1}`);
                };

                // Helper isolati per Gioco 5 (Finale + Titoli di Coda)
                const titoliDiCodaData = state.gioco5?.titoliDiCoda || createDefaultTitoliDiCodaSetup();
                const updateTitoliDiCoda = (updater: (prev: TitoliDiCodaSetup) => TitoliDiCodaSetup) => {
                  setState((prev) => ({
                    ...prev,
                    gioco5: {
                      ...prev.gioco5,
                      titoliDiCoda: updater(prev.gioco5?.titoliDiCoda || createDefaultTitoliDiCodaSetup()),
                    },
                  }));
                };

                return (
                  <div
                    key={slot.id}
                    id={`setup-slot-${slot.id}`}
                    className={`bg-[#1c1c21] rounded-2xl border border-white/10 flex flex-col shadow-xl transition-all ${
                      isSlotCollapsed ? 'px-6 py-4' : 'p-6 space-y-5'
                    }`}
                  >
                    {/* Header Unificato Modulare */}
                    <div
                      onClick={() => toggleSlotCollapsed(slot.id)}
                      className={`flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none ${
                        isSlotCollapsed ? '' : 'border-b border-white/10 pb-4'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-9 h-9 rounded-lg font-extrabold flex items-center justify-center text-sm shrink-0 border"
                          style={{
                            backgroundColor: `${moduleMeta.accentColor}22`,
                            borderColor: `${moduleMeta.accentColor}66`,
                            color: moduleMeta.accentColor,
                          }}
                        >
                          {boxNum}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-white truncate">
                              BOX {boxNum} — {slot.titolo || moduleMeta.name}
                            </h3>
                            <span className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border ${moduleMeta.badgeClass}`}>
                              {moduleMeta.emoji} {moduleMeta.shortName}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">
                            {slot.sottotitolo || moduleMeta.subtitle} · {filledCount} compilati
                          </p>
                        </div>
                      </div>

                      {/* Controlli Modulari Slot: Cartoncini (se Password), Fase, Sposta, Cambia Gioco, Rimuovi, Riduci */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        {slot.moduleType === 'password' && (
                          <button
                            type="button"
                            onClick={() => handleOpenPasswordCardsPreview(state.gioco3)}
                            title="Apri l'anteprima dei cartoncini di questo Password"
                            className="px-2.5 py-1 text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-lg transition-colors cursor-pointer"
                          >
                            🃏 Cartoncini
                          </button>
                        )}

                        <select
                          value={slot.phase}
                          onChange={(e) => updateSlotPhase(slot.id, Number(e.target.value) as 1 | 2 | 3)}
                          title="Fase del torneo a cui appartiene questo gioco"
                          className="px-2 py-1 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200 border border-white/10 focus:outline-none cursor-pointer"
                        >
                          <option value={1} className="bg-[#18181b]">Fase 1</option>
                          <option value={2} className="bg-[#18181b]">Fase 2</option>
                          <option value={3} className="bg-[#18181b]">Fase 3</option>
                        </select>

                        <button
                          type="button"
                          disabled={slotIdx === 0}
                          onClick={() => handleMoveSlot(slotIdx, slotIdx - 1)}
                          title="Sposta questo gioco prima (su)"
                          className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 text-zinc-200 border border-white/10 text-xs font-bold inline-flex items-center justify-center cursor-pointer disabled:cursor-default"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={slotIdx === gameSlots.length - 1}
                          onClick={() => handleMoveSlot(slotIdx, slotIdx + 1)}
                          title="Sposta questo gioco dopo (giù)"
                          className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-30 text-zinc-200 border border-white/10 text-xs font-bold inline-flex items-center justify-center cursor-pointer disabled:cursor-default"
                        >
                          ↓
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setGamePickerState({
                              open: true,
                              mode: 'change',
                              targetSlotId: slot.id,
                              targetBoxNum: boxNum,
                            })
                          }
                          title="Scegli un gioco diverso per questo Box"
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/15 text-zinc-100 border border-white/15 transition-colors cursor-pointer"
                        >
                          Cambia gioco ▾
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRemoveSlot(slot, boxNum)}
                          title="Rimuovi questo Box dal torneo"
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-red-950/35 hover:bg-red-950/70 text-red-300 border border-red-800/40 transition-colors cursor-pointer"
                        >
                          Rimuovi
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleSlotCollapsed(slot.id)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                            isSlotCollapsed
                              ? 'bg-white/10 hover:bg-white/15 text-white border-white/20'
                              : 'bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border-white/10'
                          }`}
                        >
                          {isSlotCollapsed ? '▼ Espandi' : '▲ Riduci'}
                        </button>
                      </div>
                    </div>

                    {!isSlotCollapsed && (
                      <>
                        {slot.moduleType === 'cruciverba' && (
                          <CruciverbaSlotEditor
                            data={slot.data}
                            onChange={(nextData) => updateSlotData(slot.id, nextData)}
                            onFileUpload={handleFileUpload}
                          />
                        )}

                        {slot.moduleType === 'custom_quiz' && (
                          <CustomQuizSlotEditor
                            data={slot.data}
                            onChange={(nextData) => updateSlotData(slot.id, nextData)}
                            onFileUpload={handleFileUpload}
                          />
                        )}

                        {slot.moduleType === 'battaglia_navale' && (
                          <BattagliaNavaleSlotEditor
                            data={slot.data}
                            onChange={(nextData) => updateSlotData(slot.id, nextData)}
                            onFileUpload={handleFileUpload}
                          />
                        )}

                        {slot.moduleType === 'nessuno' && (
                          <>
            {/* Configurazione Nome e Sottotitolo Gioco 1 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white/5 p-3.5 rounded-xl border border-[#d24726]/30">
              <div>
                <label className="block text-xs font-bold text-white mb-1 flex items-center gap-1.5">
                  <span>✏️</span> Nome / Titolo Gioco 1:
                </label>
                <input
                  type="text"
                  value={state.gioco1?.titolo ?? 'Il mio nome è nessuno'}
                  placeholder="Il mio nome è nessuno"
                  onChange={(e) => setState(prev => ({
                    ...prev,
                    gioco1: { ...prev.gioco1, titolo: e.target.value }
                  }))}
                  className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white font-bold placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Sottotitolo Gioco 1:
                </label>
                <input
                  type="text"
                  value={state.gioco1?.sottotitolo ?? 'Musica & Immagini'}
                  placeholder="Musica & Immagini"
                  onChange={(e) => setState(prev => ({
                    ...prev,
                    gioco1: { ...prev.gioco1, sottotitolo: e.target.value }
                  }))}
                  className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                />
              </div>
            </div>

            {/* Controls Bar: Question & Type Selectors */}
            <div className="bg-[#121217] p-4 rounded-xl border border-white/10 space-y-3.5 shadow-md">
              {/* Top Row: Content Selector & Question Type */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Left: Question Selection Dropdown + Add Question */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-300">
                      Seleziona Contenuto Box 1:
                    </label>
                    <button
                      type="button"
                      onClick={handleAddQ1}
                      className="text-[11px] font-bold text-amber-400 hover:text-white bg-amber-500/15 hover:bg-amber-500/30 px-2.5 py-1 rounded border border-amber-500/30 transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                      title="Aggiungi una nuova domanda al Gioco 1"
                    >
                      <span>+</span> Aggiungi Domanda
                    </button>
                  </div>
                  <select
                    value={currentQ1Num}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        gioco1: {
                          ...prev.gioco1,
                          selectedQuestion: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full min-w-0 bg-[#18181f] border border-white/15 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-amber-400 truncate cursor-pointer"
                  >
                    <option value={0}>🗺️ Spiegazione Regole Olografica</option>
                    {activeQ1Keys.map((n) => {
                      const q = state.gioco1.questions[n];
                      const typeLabel = q?.tipo === 'immagine' ? '🖼️ Immagine' : '🎵 Canzone';
                      const titleLabel = q?.tipo === 'immagine' 
                        ? (q?.immagine?.soluzione || 'Senza titolo')
                        : (q?.canzone?.titolo || 'Senza titolo');
                      return (
                        <option key={n} value={n}>
                          Domanda #{n} — {typeLabel} ({titleLabel})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Right: Type Selector or Spiegazione Badge */}
                <div className="flex flex-col justify-end gap-1.5 min-w-0">
                  {currentQ1Num === 0 ? (
                    <div>
                      <span className="block text-xs font-semibold text-slate-400 mb-1.5">
                        Contenuto Attivo:
                      </span>
                      <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 font-bold text-xs flex items-center gap-2">
                        <span>🗺️</span> Spiegazione Regole Olografica
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5">
                        Tipo di Domanda:
                      </label>
                      <select
                        value={currentQ1.tipo}
                        onChange={(e) =>
                          updateQ1((prev) => ({
                            ...prev,
                            tipo: e.target.value as 'canzone' | 'immagine',
                          }))
                        }
                        className="w-full min-w-0 bg-[#18181f] border border-white/15 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-amber-400 cursor-pointer"
                      >
                        <option value="canzone">🎵 Canzone (5 Strumenti + 4 Indizi)</option>
                        <option value="immagine">🖼️ Immagine (5 Step Tasselli + 4 Indizi)</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Row: Reorder & Delete Toolbar (only when editing a question) */}
              {currentQ1Num > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10 bg-black/30 -mx-4 -mb-4 px-4 py-2.5 rounded-b-xl">
                  {/* Left: Reorder controls */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5 mr-1">
                      <span>🔄</span> Ordine Domanda #{currentQ1Num}:
                    </span>

                    <button
                      type="button"
                      disabled={activeQ1Keys.indexOf(currentQ1Num) === 0}
                      onClick={() => handleMoveQ1(currentQ1Num, 'up')}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-amber-300 hover:text-white bg-amber-500/15 hover:bg-amber-500/30 disabled:opacity-30 disabled:pointer-events-none rounded-lg border border-amber-500/30 transition-all cursor-pointer shadow-sm active:scale-95"
                      title="Sposta prima (scambia con la domanda precedente)"
                    >
                      <span>⬆️</span> <span>Prima</span>
                    </button>

                    <button
                      type="button"
                      disabled={activeQ1Keys.indexOf(currentQ1Num) === activeQ1Keys.length - 1}
                      onClick={() => handleMoveQ1(currentQ1Num, 'down')}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-amber-300 hover:text-white bg-amber-500/15 hover:bg-amber-500/30 disabled:opacity-30 disabled:pointer-events-none rounded-lg border border-amber-500/30 transition-all cursor-pointer shadow-sm active:scale-95"
                      title="Sposta dopo (scambia con la domanda successiva)"
                    >
                      <span>⬇️</span> <span>Dopo</span>
                    </button>

                    <div className="flex items-center gap-1.5 ml-2 pl-3 border-l border-white/10">
                      <span className="text-[11px] font-medium text-slate-400">Sposta a:</span>
                      <select
                        value={currentQ1Num}
                        onChange={(e) => handleMoveQ1(currentQ1Num, Number(e.target.value))}
                        className="bg-[#18181f] border border-amber-500/40 text-amber-300 font-bold text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-amber-400 cursor-pointer"
                        title="Sposta direttamente alla posizione scelta"
                      >
                        {activeQ1Keys.map((n) => (
                          <option key={n} value={n} className="bg-[#141417] text-white">
                            Posizione #{n}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Right: Delete button */}
                  {activeQ1Keys.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveQ1(currentQ1Num)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-400 hover:text-white bg-red-500/15 hover:bg-red-500/30 rounded-lg border border-red-500/30 transition-all cursor-pointer shadow-sm active:scale-95"
                      title={`Rimuovi Domanda #${currentQ1Num}`}
                    >
                      <span>🗑️</span> <span>Elimina Domanda #{currentQ1Num}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {currentQ1Num === 0 ? (
              /* ==================== PANNELLO SPIEGAZIONE BOX 1 ==================== */
              <div className="space-y-4">
                {/* 1. Sfondo Spiegazione Regole Box 1 */}
                <div className="bg-[#120f1e] p-4 rounded-xl border border-amber-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🖼️</span> Sfondo Spiegazione Regole Box 1
                    </span>
                    <span className="text-[10px] text-white/40">Immagine olografica di sfondo per la spiegazione</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco1.sfondoSpiegazione?.startsWith('data:') || state.gioco1.sfondoSpiegazione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                          🖼️ {formatBase64Info(state.gioco1.sfondoSpiegazione)?.name || 'Sfondo Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, sfondoSpiegazione: '' } }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso URL sfondo (default: /Mappa/spiegazione_box1_ambientazione.jpg)..."
                        value={state.gioco1.sfondoSpiegazione && !/\.(m4a|mp3|wav|ogg|aac)($|\?)/i.test(state.gioco1.sfondoSpiegazione) ? state.gioco1.sfondoSpiegazione : '/Mappa/spiegazione_box1_ambientazione.jpg'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, sfondoSpiegazione: val } }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                      />
                    )}
                    {state.gioco1.sfondoSpiegazione !== '/Mappa/spiegazione_box1_ambientazione.jpg' && (
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, sfondoSpiegazione: '/Mappa/spiegazione_box1_ambientazione.jpg' } }))}
                        className="px-2 py-1 text-[10px] font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded cursor-pointer shrink-0 text-center"
                      >
                        Default Mappa
                      </button>
                    )}
                    <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, sfondoSpiegazione: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>

                  {/* Thumbnail Preview */}
                  {(() => {
                    const previewPath = (state.gioco1.sfondoSpiegazione && !/\.(m4a|mp3|wav|ogg|aac)($|\?)/i.test(state.gioco1.sfondoSpiegazione))
                      ? state.gioco1.sfondoSpiegazione
                      : '/Mappa/spiegazione_box1_ambientazione.jpg';
                    return (
                      <div className="relative w-full h-36 rounded-lg overflow-hidden border border-white/10 bg-black/40 mt-2">
                        <img
                          key={previewPath}
                          src={assetUrl(previewPath)}
                          alt="Anteprima Sfondo Spiegazione Box 1"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end p-2.5">
                          <span className="text-[11px] text-white/80 font-medium">Anteprima Sfondo Spiegazione Box 1</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* 2. Audio Spiegazione Regole Box 1 (Voce Narrante) */}
                <div className="bg-[#120f1e] p-4 rounded-xl border border-amber-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🎵</span> Audio Spiegazione Box 1 (Voce Narrante)
                    </span>
                    <span className="text-[10px] text-white/40">Traccia audio sincronizzata con le 4 regole</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco1.audioSpiegazione?.startsWith('data:') || state.gioco1.audioSpiegazione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                          🎵 {formatBase64Info(state.gioco1.audioSpiegazione)?.name || 'Audio Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box1.mp3' } }))}
                          className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Ripristina Default
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso audio (default: /Audio/Spiegazioni/Spiegazione_box1.mp3)..."
                        value={state.gioco1.audioSpiegazione !== undefined ? state.gioco1.audioSpiegazione : '/Audio/Spiegazioni/Spiegazione_box1.mp3'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, audioSpiegazione: val } }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                      />
                    )}

                    {/* Bottone Ascolta / Pausa */}
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(state.gioco1.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_box1.mp3')}
                      className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                        previewAudioUrl === (state.gioco1.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_box1.mp3')
                          ? 'bg-amber-500 text-slate-950 font-black'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {previewAudioUrl === (state.gioco1.audioSpiegazione || '/Audio/Spiegazioni/Spiegazione_box1.mp3') ? '⏸ Ferma' : '▶ Ascolta'}
                    </button>

                    <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, audioSpiegazione: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* 3. Canzone Transizione Mappa (Marcia Omini) Box 1 */}
                <div className="bg-[#120f1e] p-4 rounded-xl border border-amber-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🎵</span> Canzone Transizione Mappa (Marcia Omini)
                    </span>
                    <span className="text-[10px] text-white/40">Musica quando gli omini si muovono verso questo gioco</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco1.audioTransizione?.startsWith('data:') || state.gioco1.audioTransizione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                          🎵 {formatBase64Info(state.gioco1.audioTransizione)?.name || 'Audio Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO } }))}
                          className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Ripristina Default
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder={`Percorso audio (default: ${DEFAULT_MAPPA_TRANSIZIONE_AUDIO})...`}
                        value={state.gioco1.audioTransizione !== undefined ? state.gioco1.audioTransizione : DEFAULT_MAPPA_TRANSIZIONE_AUDIO}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, audioTransizione: val } }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                      />
                    )}

                    {/* Bottone Ascolta / Pausa */}
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(state.gioco1.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)}
                      className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                        previewAudioUrl === (state.gioco1.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)
                          ? 'bg-amber-500 text-slate-950 font-black'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {previewAudioUrl === (state.gioco1.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO) ? '⏸ Ferma' : '▶ Ascolta'}
                    </button>

                    <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, audioTransizione: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* 4. Video Spiegazione Box 1 (Opzionale) */}
                <div className="bg-[#120f1e] p-4 rounded-xl border border-amber-500/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🎬</span> Video Spiegazione Box 1 (Opzionale)
                    </span>
                    <span className="text-[10px] text-white/40">Se preferisci un video al posto della scheda interattiva</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco1.videoSpiegazione?.startsWith('data:') || state.gioco1.videoSpiegazione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                          🎬 {formatBase64Info(state.gioco1.videoSpiegazione)?.name || 'Video Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, videoSpiegazione: '' } }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso o URL video opzionale..."
                        value={state.gioco1.videoSpiegazione || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, videoSpiegazione: val } }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                      />
                    )}
                    <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎬 Sfoglia
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({ ...prev, gioco1: { ...prev.gioco1, videoSpiegazione: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <>

            {/* Sezione Sfondi Box 1 */}
            <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <span>🖼️ Gestione Sfondo</span>
                <span className="text-[10px] text-slate-500 font-normal normal-case">(Generale o specifico per Domanda #{currentQ1Num})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Sfondo Generale */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Sfondo Generale Box 1:
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco1.sfondoGenerale?.startsWith('data:') || state.gioco1.sfondoGenerale?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[100px]">
                          {formatBase64Info(state.gioco1.sfondoGenerale)?.name || 'Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState((prev) => ({ ...prev, gioco1: { ...prev.gioco1, sfondoGenerale: '' } }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="URL sfondo generale..."
                        value={state.gioco1.sfondoGenerale || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState((prev) => ({
                            ...prev,
                            gioco1: { ...prev.gioco1, sfondoGenerale: val }
                          }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                      />
                    )}
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState((prev) => ({ ...prev, gioco1: { ...prev.gioco1, sfondoGenerale: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Sfondo Specifico Domanda */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Sfondo Specifico Domanda #{currentQ1Num}:
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {currentQ1.sfondo?.startsWith('data:') || currentQ1.sfondo?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[100px]">
                          {formatBase64Info(currentQ1.sfondo)?.name || 'Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQ1((prev) => ({ ...prev, sfondo: '' }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Vuoto (usa generale)..."
                        value={currentQ1.sfondo || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateQ1((prev) => ({ ...prev, sfondo: val }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                      />
                    )}
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateQ1((prev) => ({ ...prev, sfondo: base64 }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>



            {/* Dynamic Form based on Type */}
            {currentQ1.tipo === 'canzone' ? (
              <div className="space-y-4 pt-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#d24726] uppercase tracking-wider">
                  <span>🎵 Setup Modalità Canzone</span>
                </div>

                {/* 5 MP3 Audio Files */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    5 File Audio MP3 (Indizi Audio / Strumenti):
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#141417] p-2 rounded-lg border border-white/5">
                        <span className="text-[11px] font-bold text-slate-400 w-20 shrink-0">
                          Audio {idx + 1}:
                        </span>
                        {currentQ1.canzone.audioFiles[idx]?.startsWith('data:') || currentQ1.canzone.audioFiles[idx]?.startsWith('idb://') ? (
                          <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                            <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                              {(() => {
                                const info = formatBase64Info(currentQ1.canzone.audioFiles[idx]);
                                return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                              })()}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                updateQ1((prev) => {
                                  const newAudios = [...prev.canzone.audioFiles];
                                  newAudios[idx] = '';
                                  return {
                                    ...prev,
                                    canzone: { ...prev.canzone, audioFiles: newAudios },
                                  };
                                });
                              }}
                              className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                            >
                              Rimuovi
                            </button>
                          </div>
                        ) : (
                          <input
                            type="text"
                            placeholder="Percorso URL / file o seleziona sfoglia →"
                            value={currentQ1.canzone.audioFiles[idx] || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateQ1((prev) => {
                                const newAudios = [...prev.canzone.audioFiles];
                                newAudios[idx] = val;
                                return {
                                  ...prev,
                                  canzone: { ...prev.canzone, audioFiles: newAudios },
                                };
                              });
                            }}
                            className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                          />
                        )}
                        <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                          📁 Sfoglia
                          <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) =>
                              handleFileUpload(e, (base64) => {
                                updateQ1((prev) => {
                                  const newAudios = [...prev.canzone.audioFiles];
                                  newAudios[idx] = base64;
                                  return {
                                    ...prev,
                                    canzone: { ...prev.canzone, audioFiles: newAudios },
                                  };
                                });
                              })
                            }
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 4 Text Clues */}
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <label className="block text-xs font-semibold text-slate-300">
                      4 Indizi di Testo:
                    </label>
                    <span className="text-[11px] text-amber-300/80">
                      💡 Usa <code className="bg-white/10 px-1 py-0.5 rounded text-white font-mono font-bold">\n</code> per andare a capo in rima
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[0, 1, 2, 3].map((idx) => (
                      <div key={idx} className="flex items-center gap-2 bg-[#141417] p-2 rounded-lg border border-white/5">
                        <span className="text-[11px] font-bold text-slate-400 w-16 shrink-0">
                          Indizio {idx + 1}:
                        </span>
                        <input
                          type="text"
                          placeholder={`Testo indizio ${idx + 1} (usa \\n per rima)...`}
                          value={currentQ1.canzone.indizi[idx] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateQ1((prev) => {
                              const newIndizi = [...prev.canzone.indizi];
                              newIndizi[idx] = val;
                              return {
                                ...prev,
                                canzone: { ...prev.canzone, indizi: newIndizi },
                              };
                            });
                          }}
                          className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Song Solution MP3 */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Canzone come Soluzione MP3:
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                    {currentQ1.canzone.soluzioneAudio?.startsWith('data:') || currentQ1.canzone.soluzioneAudio?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                          {(() => {
                            const info = formatBase64Info(currentQ1.canzone.soluzioneAudio);
                            return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                          })()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            updateQ1((prev) => ({
                              ...prev,
                              canzone: { ...prev.canzone, soluzioneAudio: '' },
                            }));
                          }}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso URL / file MP3 soluzione..."
                        value={currentQ1.canzone.soluzioneAudio}
                        onChange={(e) =>
                          updateQ1((prev) => ({
                            ...prev,
                            canzone: { ...prev.canzone, soluzioneAudio: e.target.value },
                          }))
                        }
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                      />
                    )}
                    <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      📁 Sfoglia MP3
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateQ1((prev) => ({
                              ...prev,
                              canzone: { ...prev.canzone, soluzioneAudio: base64 },
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Title & Release Year */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Titolo della Canzone:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. Il cielo in una stanza"
                      value={currentQ1.canzone.titolo}
                      onChange={(e) =>
                        updateQ1((prev) => ({
                          ...prev,
                          canzone: { ...prev.canzone, titolo: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Anno di Uscita:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. 1960"
                      value={currentQ1.canzone.anno}
                      onChange={(e) =>
                        updateQ1((prev) => ({
                          ...prev,
                          canzone: { ...prev.canzone, anno: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4 pt-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
                  <span>🖼️ Setup Modalità Immagine</span>
                </div>

                {/* JPG Image Upload */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Immagine JPG:
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                    {currentQ1.immagine.immagineJpg?.startsWith('data:') || currentQ1.immagine.immagineJpg?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                          {(() => {
                            const info = formatBase64Info(currentQ1.immagine.immagineJpg);
                            return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                          })()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            updateQ1((prev) => ({
                              ...prev,
                              immagine: { ...prev.immagine, immagineJpg: '' },
                            }));
                          }}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso URL / Immagine JPG..."
                        value={currentQ1.immagine.immagineJpg}
                        onChange={(e) =>
                          updateQ1((prev) => ({
                            ...prev,
                            immagine: { ...prev.immagine, immagineJpg: e.target.value },
                          }))
                        }
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                      />
                    )}
                    <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia JPG
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateQ1((prev) => ({
                              ...prev,
                              immagine: { ...prev.immagine, immagineJpg: base64 },
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                  {currentQ1.immagine.immagineJpg && (
                    <JpgPreview src={currentQ1.immagine.immagineJpg} alt="Anteprima JPG" />
                  )}
                  {/* Anteprima griglia con 5 step navigabili */}
                  {currentQ1.immagine.immagineJpg && (
                    <GridStepPreview
                      src={currentQ1.immagine.immagineJpg}
                      cols={10}
                      rows={10}
                      seed={currentQ1.immagine.grigliaSeme ?? 1}
                      onRegenerate={() =>
                        updateQ1((prev) => ({
                          ...prev,
                          immagine: {
                            ...prev.immagine,
                            grigliaSeme: Math.floor(Math.random() * 2_000_000) + 1,
                          },
                        }))
                      }
                      onConfirm={async () => {
                        const finalSeed = currentQ1.immagine.grigliaSeme ?? 1;
                        const nextQuestions = {
                          ...state.gioco1.questions,
                          [currentQ1Num]: {
                            ...currentQ1,
                            immagine: {
                              ...currentQ1.immagine,
                              grigliaSeme: finalSeed,
                            },
                          },
                        };
                        const updatedState = {
                          ...state,
                          gioco1: {
                            ...state.gioco1,
                            questions: nextQuestions,
                          },
                        };
                        await persistSetupState(
                          updatedState,
                          `✅ Griglia per Domanda ${currentQ1Num} confermata e salvata (seed: ${finalSeed})!`
                        );
                      }}
                    />
                  )}
                </div>

                {/* 4 Text Clues */}
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <label className="block text-xs font-semibold text-slate-300">
                      4 Indizi:
                    </label>
                    <span className="text-[11px] text-amber-300/80">
                      💡 Usa <code className="bg-white/10 px-1 py-0.5 rounded text-white font-mono font-bold">\n</code> per andare a capo in rima
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[0, 1, 2, 3].map((idx) => (
                      <div key={idx} className="flex items-center gap-2 bg-[#141417] p-2 rounded-lg border border-white/5">
                        <span className="text-[11px] font-bold text-slate-400 w-16 shrink-0">
                          Indizio {idx + 1}:
                        </span>
                        <input
                          type="text"
                          placeholder={`Testo indizio ${idx + 1} (usa \\n per rima)...`}
                          value={currentQ1.immagine.indizi[idx] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateQ1((prev) => {
                              const newIndizi = [...prev.immagine.indizi];
                              newIndizi[idx] = val;
                              return {
                                ...prev,
                                immagine: { ...prev.immagine, indizi: newIndizi },
                              };
                            });
                          }}
                          className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Confirmation Audio MP3 */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Canzone MP3 come Conferma:
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                    {currentQ1.immagine.confermaAudio?.startsWith('data:') || currentQ1.immagine.confermaAudio?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                          {(() => {
                            const info = formatBase64Info(currentQ1.immagine.confermaAudio);
                            return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                          })()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            updateQ1((prev) => ({
                              ...prev,
                              immagine: { ...prev.immagine, confermaAudio: '' },
                            }));
                          }}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso URL / file MP3 di conferma..."
                        value={currentQ1.immagine.confermaAudio}
                        onChange={(e) =>
                          updateQ1((prev) => ({
                            ...prev,
                            immagine: { ...prev.immagine, confermaAudio: e.target.value },
                          }))
                        }
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                      />
                    )}
                    <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia MP3
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateQ1((prev) => ({
                              ...prev,
                              immagine: { ...prev.immagine, confermaAudio: base64 },
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Categoria e Soluzione dell'Immagine */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Categoria dell'Immagine:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. Personaggio mitologico / Città / Film..."
                      value={currentQ1.immagine.categoria || ''}
                      onChange={(e) =>
                        updateQ1((prev) => ({
                          ...prev,
                          immagine: { ...prev.immagine, categoria: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                    />
                    <span className="block text-[10px] text-slate-500 mt-0.5">
                      Mostrata nel rettangolo che copre la soluzione prima dello svelamento
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Soluzione dell'Immagine:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. Telemaco / Colosseo..."
                      value={currentQ1.immagine.soluzione}
                      onChange={(e) =>
                        updateQ1((prev) => ({
                          ...prev,
                          immagine: { ...prev.immagine, soluzione: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#d24726]"
                    />
                    <span className="block text-[10px] text-slate-500 mt-0.5">
                      Nome segreto svelato alla fine
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Note del Presentatore Box 1 */}
            <div className="bg-[#141417] p-4 rounded-xl border border-white/5 space-y-2 mt-4">
              <label className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                <span>📝 Note del Presentatore (Domanda {currentQ1Num})</span>
                <span className="text-[10px] text-slate-500 font-normal">(Visibili sul display dell'iPad)</span>
              </label>
              <textarea
                rows={2}
                placeholder={`Inserisci qui note, aneddoti o istruzioni per il conduttore durante la Domanda ${currentQ1Num}...`}
                value={currentQ1.notePresentatore || ''}
                onChange={(e) =>
                  updateQ1((prev) => ({
                    ...prev,
                    notePresentatore: e.target.value,
                  }))
                }
                className="w-full bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-500 transition-colors resize-none"
              />
            </div>
              </>
            )}
                          </>
                        )}

                        {slot.moduleType === 'classifiche' && (
                          <>
            {/* Configurazione Nome e Sottotitolo Gioco 2 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white/5 p-3.5 rounded-xl border border-indigo-500/30">
              <div>
                <label className="block text-xs font-bold text-white mb-1 flex items-center gap-1.5">
                  <span>✏️</span> Nome / Titolo Gioco 2:
                </label>
                <input
                  type="text"
                  value={state.gioco2?.titolo ?? 'Classifiche'}
                  placeholder="Classifiche"
                  onChange={(e) => setState(prev => ({
                    ...prev,
                    gioco2: { ...prev.gioco2, titolo: e.target.value }
                  }))}
                  className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white font-bold placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Sottotitolo Gioco 2:
                </label>
                <input
                  type="text"
                  value={state.gioco2?.sottotitolo ?? 'Classifica & Classifica Musicale'}
                  placeholder="Classifica & Classifica Musicale"
                  onChange={(e) => setState(prev => ({
                    ...prev,
                    gioco2: { ...prev.gioco2, sottotitolo: e.target.value }
                  }))}
                  className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            {/* Controls Bar: Question & Type Selectors */}
            <div className="bg-[#121217] p-4 rounded-xl border border-white/10 space-y-3.5 shadow-md">
              {/* Top Row: Content Selector & Question Type */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Left: Question Selection Dropdown + Add Question */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-300">
                      Seleziona Contenuto Box 2:
                    </label>
                    <button
                      type="button"
                      onClick={handleAddQ2}
                      className="text-[11px] font-bold text-indigo-400 hover:text-white bg-indigo-500/15 hover:bg-indigo-500/30 px-2.5 py-1 rounded border border-indigo-500/30 transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                      title="Aggiungi una nuova domanda al Gioco 2"
                    >
                      <span>+</span> Aggiungi Domanda
                    </button>
                  </div>
                  <select
                    value={currentQ2Num}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        gioco2: {
                          ...prev.gioco2,
                          selectedQuestion: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full min-w-0 bg-[#18181f] border border-white/15 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-indigo-400 truncate cursor-pointer"
                  >
                    <option value={0}>🗺️ Spiegazione Regole Classifiche</option>
                    {activeQ2Keys.map((n) => {
                      const q = state.gioco2.questions[n];
                      const titleLabel = q?.tipo === 'canzone'
                        ? (q?.canzone?.titolo || q?.canzone?.domanda || 'Senza titolo')
                        : (q?.immagine?.domanda || q?.immagine?.categoria || q?.immagine?.soluzioneTesto || 'Senza titolo');
                      const modeLabel = q?.tipo === 'canzone' ? '🎼 Canzone' : '📊 Classifica';
                      return (
                        <option key={n} value={n}>
                          Domanda #{n} — {modeLabel} ({titleLabel})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Right: Type Selector or Spiegazione Badge */}
                <div className="flex flex-col justify-end gap-1.5 min-w-0">
                  {currentQ2Num === 0 ? (
                    <div>
                      <span className="block text-xs font-semibold text-slate-400 mb-1.5">
                        Contenuto Attivo:
                      </span>
                      <div className="px-3 py-2 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 font-bold text-xs flex items-center gap-2">
                        <span>🗺️</span> Spiegazione Regole Classifiche
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5">
                        Tipo di Domanda:
                      </label>
                      <select
                        value={currentQ2.tipo}
                        onChange={(e) =>
                          updateQ2((prev) => ({
                            ...prev,
                            tipo: e.target.value as 'canzone' | 'immagine',
                          }))
                        }
                        className="w-full min-w-0 bg-[#18181f] border border-white/15 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-indigo-400 cursor-pointer"
                      >
                        <option value="canzone">🎼 Canzone (7 Stems Musicali)</option>
                        <option value="immagine">📊 Classifica (10 Posizioni)</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Row: Reorder & Delete Toolbar (only when editing a question) */}
              {currentQ2Num > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10 bg-black/30 -mx-4 -mb-4 px-4 py-2.5 rounded-b-xl">
                  {/* Left: Reorder controls */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-indigo-400 flex items-center gap-1.5 mr-1">
                      <span>🔄</span> Ordine Domanda #{currentQ2Num}:
                    </span>

                    <button
                      type="button"
                      disabled={activeQ2Keys.indexOf(currentQ2Num) === 0}
                      onClick={() => handleMoveQ2(currentQ2Num, 'up')}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-300 hover:text-white bg-indigo-500/15 hover:bg-indigo-500/30 disabled:opacity-30 disabled:pointer-events-none rounded-lg border border-indigo-500/30 transition-all cursor-pointer shadow-sm active:scale-95"
                      title="Sposta prima (scambia con la domanda precedente)"
                    >
                      <span>⬆️</span> <span>Prima</span>
                    </button>

                    <button
                      type="button"
                      disabled={activeQ2Keys.indexOf(currentQ2Num) === activeQ2Keys.length - 1}
                      onClick={() => handleMoveQ2(currentQ2Num, 'down')}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-300 hover:text-white bg-indigo-500/15 hover:bg-indigo-500/30 disabled:opacity-30 disabled:pointer-events-none rounded-lg border border-indigo-500/30 transition-all cursor-pointer shadow-sm active:scale-95"
                      title="Sposta dopo (scambia con la domanda successiva)"
                    >
                      <span>⬇️</span> <span>Dopo</span>
                    </button>

                    <div className="flex items-center gap-1.5 ml-2 pl-3 border-l border-white/10">
                      <span className="text-[11px] font-medium text-slate-400">Sposta a:</span>
                      <select
                        value={currentQ2Num}
                        onChange={(e) => handleMoveQ2(currentQ2Num, Number(e.target.value))}
                        className="bg-[#18181f] border border-indigo-500/40 text-indigo-300 font-bold text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-400 cursor-pointer"
                        title="Sposta direttamente alla posizione scelta"
                      >
                        {activeQ2Keys.map((n) => (
                          <option key={n} value={n} className="bg-[#141417] text-white">
                            Posizione #{n}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Right: Delete button */}
                  {activeQ2Keys.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveQ2(currentQ2Num)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-400 hover:text-white bg-red-500/15 hover:bg-red-500/30 rounded-lg border border-red-500/30 transition-all cursor-pointer shadow-sm active:scale-95"
                      title={`Rimuovi Domanda #${currentQ2Num}`}
                    >
                      <span>🗑️</span> <span>Elimina Domanda #{currentQ2Num}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {currentQ2Num === 0 ? (
              /* ==================== PANNELLO SPIEGAZIONE BOX 2 ==================== */
              <div className="space-y-4">
                {/* 1. Sfondo Spiegazione Regole Box 2 */}
                <div className="bg-[#120f1e] p-4 rounded-xl border border-indigo-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🖼️</span> Sfondo Spiegazione Regole Box 2
                    </span>
                    <span className="text-[10px] text-white/40">Immagine di sfondo per la spiegazione</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco2.sfondoSpiegazione?.startsWith('data:') || state.gioco2.sfondoSpiegazione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                          🖼️ {formatBase64Info(state.gioco2.sfondoSpiegazione)?.name || 'Sfondo Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, sfondoSpiegazione: '' } }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso URL sfondo (default: sfondo cristalli / blu)..."
                        value={state.gioco2.sfondoSpiegazione || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, sfondoSpiegazione: val } }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                      />
                    )}
                    <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, sfondoSpiegazione: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>

                  {/* Thumbnail Preview se presente */}
                  {state.gioco2.sfondoSpiegazione && (
                    <div className="relative w-full h-32 rounded-lg overflow-hidden border border-white/10 bg-black/40">
                      <img
                        src={assetUrl(state.gioco2.sfondoSpiegazione)}
                        alt="Anteprima Sfondo Spiegazione Box 2"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end p-2.5">
                        <span className="text-[11px] text-white/80 font-medium">Anteprima Sfondo Spiegazione Box 2</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Audio Spiegazione Regole Box 2 */}
                <div className="bg-[#120f1e] p-4 rounded-xl border border-indigo-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🎵</span> Audio Spiegazione Box 2
                    </span>
                    <span className="text-[10px] text-white/40">Traccia audio della spiegazione</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco2.audioSpiegazione?.startsWith('data:') || state.gioco2.audioSpiegazione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                          🎵 {formatBase64Info(state.gioco2.audioSpiegazione)?.name || 'Audio Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, audioSpiegazione: '' } }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso audio (default: /Audio/Spiegazioni/Spiegazione_box2.mp3)..."
                        value={state.gioco2.audioSpiegazione || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, audioSpiegazione: val } }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                      />
                    )}

                    {/* Bottone Ascolta / Pausa */}
                    {state.gioco2.audioSpiegazione && (
                      <button
                        type="button"
                        onClick={() => togglePreviewAudio(state.gioco2.audioSpiegazione!)}
                        className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                          previewAudioUrl === state.gioco2.audioSpiegazione
                            ? 'bg-indigo-500 text-white font-black'
                            : 'bg-white/10 hover:bg-white/15 text-white'
                        }`}
                      >
                        {previewAudioUrl === state.gioco2.audioSpiegazione ? '⏸ Ferma' : '▶ Ascolta'}
                      </button>
                    )}

                    <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, audioSpiegazione: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Canzone Transizione Mappa (Marcia Omini) Box 2 */}
                <div className="bg-[#120f1e] p-4 rounded-xl border border-indigo-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🎵</span> Canzone Transizione Mappa (Marcia Omini)
                    </span>
                    <span className="text-[10px] text-white/40">Musica quando gli omini si muovono verso questo gioco</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco2.audioTransizione?.startsWith('data:') || state.gioco2.audioTransizione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                          🎵 {formatBase64Info(state.gioco2.audioTransizione)?.name || 'Audio Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO } }))}
                          className="text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Ripristina Default
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder={`Percorso audio (default: ${DEFAULT_MAPPA_TRANSIZIONE_AUDIO})...`}
                        value={state.gioco2.audioTransizione !== undefined ? state.gioco2.audioTransizione : DEFAULT_MAPPA_TRANSIZIONE_AUDIO}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, audioTransizione: val } }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-400"
                      />
                    )}

                    {/* Bottone Ascolta / Pausa */}
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(state.gioco2.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)}
                      className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                        previewAudioUrl === (state.gioco2.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)
                          ? 'bg-indigo-500 text-white font-black'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {previewAudioUrl === (state.gioco2.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO) ? '⏸ Ferma' : '▶ Ascolta'}
                    </button>

                    <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, audioTransizione: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* 3. Video Spiegazione Box 2 (Opzionale) */}
                <div className="bg-[#120f1e] p-4 rounded-xl border border-indigo-500/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🎬</span> Video Spiegazione Box 2 (Opzionale)
                    </span>
                    <span className="text-[10px] text-white/40">Se preferisci un video prima della domanda 1</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco2.videoSpiegazione?.startsWith('data:') || state.gioco2.videoSpiegazione?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                          🎬 {formatBase64Info(state.gioco2.videoSpiegazione)?.name || 'Video Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, videoSpiegazione: '' } }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso o URL video opzionale..."
                        value={state.gioco2.videoSpiegazione || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, videoSpiegazione: val } }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                      />
                    )}
                    <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎬 Sfoglia
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState(prev => ({ ...prev, gioco2: { ...prev.gioco2, videoSpiegazione: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <>

            {/* Sezione Sfondi Box 2 */}
            <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <span>🖼️ Gestione Sfondo</span>
                <span className="text-[10px] text-slate-500 font-normal normal-case">(Generale o specifico per Domanda #{currentQ2Num})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Sfondo Generale */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Sfondo Generale Box 2:
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {state.gioco2.sfondoGenerale?.startsWith('data:') || state.gioco2.sfondoGenerale?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[100px]">
                          {formatBase64Info(state.gioco2.sfondoGenerale)?.name || 'Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setState((prev) => ({ ...prev, gioco2: { ...prev.gioco2, sfondoGenerale: '' } }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="URL sfondo generale..."
                        value={state.gioco2.sfondoGenerale || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState((prev) => ({
                            ...prev,
                            gioco2: { ...prev.gioco2, sfondoGenerale: val }
                          }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                      />
                    )}
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            setState((prev) => ({ ...prev, gioco2: { ...prev.gioco2, sfondoGenerale: base64 } }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Sfondo Specifico Domanda */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                    Sfondo Specifico Domanda #{currentQ2Num}:
                  </label>
                  <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                    {currentQ2.sfondo?.startsWith('data:') || currentQ2.sfondo?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[100px]">
                          {formatBase64Info(currentQ2.sfondo)?.name || 'Caricato'}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQ2((prev) => ({ ...prev, sfondo: '' }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Vuoto (usa generale)..."
                        value={currentQ2.sfondo || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateQ2((prev) => ({ ...prev, sfondo: val }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                      />
                    )}
                    <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateQ2((prev) => ({ ...prev, sfondo: base64 }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>



            {/* Dynamic Form based on Type */}
            {currentQ2.tipo === 'canzone' ? (
              <div className="space-y-4 pt-2">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-400 uppercase tracking-wider">
                  <span>🎵 Setup Modalità Canzone (7 Strumenti / Risposte)</span>
                </div>

                {/* Domanda mostrata nella forma viola sopra la lista */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Domanda della lista:
                  </label>
                  <input
                    type="text"
                    placeholder="Es. Quale strumento senti?"
                    value={currentQ2.canzone.domanda || ''}
                    onChange={(e) =>
                      updateQ2((prev) => ({
                        ...prev,
                        canzone: { ...prev.canzone, domanda: e.target.value },
                      }))
                    }
                    className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* 7 Instrument Audio Files + 7 Answers + 7 Clues */}
                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-slate-300">
                    7 File Audio Strumenti, Risposte e Indizi:
                  </label>
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
                      <div key={idx} className="bg-[#141417] p-3 rounded-lg border border-white/5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-indigo-300">
                            Elemento #{idx + 1}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Risposta (es. Batteria / Chitarra)..."
                            value={currentQ2.canzone.risposte[idx] || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateQ2((prev) => {
                                const newR = [...prev.canzone.risposte];
                                newR[idx] = val;
                                return { ...prev, canzone: { ...prev.canzone, risposte: newR } };
                              });
                            }}
                            className="bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                          />
                          <input
                            type="text"
                            placeholder="Indizio / Frase..."
                            value={currentQ2.canzone.indizi[idx] || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateQ2((prev) => {
                                const newI = [...prev.canzone.indizi];
                                newI[idx] = val;
                                return { ...prev, canzone: { ...prev.canzone, indizi: newI } };
                              });
                            }}
                            className="bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          {currentQ2.canzone.audioFiles[idx]?.startsWith('data:') || currentQ2.canzone.audioFiles[idx]?.startsWith('idb://') ? (
                            <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                              <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                                {(() => {
                                  const info = formatBase64Info(currentQ2.canzone.audioFiles[idx]);
                                  return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                                })()}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  updateQ2((prev) => {
                                    const newA = [...prev.canzone.audioFiles];
                                    newA[idx] = '';
                                    return { ...prev, canzone: { ...prev.canzone, audioFiles: newA } };
                                  });
                                }}
                                className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                              >
                                Rimuovi
                              </button>
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Audio MP3 strumento..."
                              value={currentQ2.canzone.audioFiles[idx] || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateQ2((prev) => {
                                  const newA = [...prev.canzone.audioFiles];
                                  newA[idx] = val;
                                  return { ...prev, canzone: { ...prev.canzone, audioFiles: newA } };
                                });
                              }}
                              className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                            />
                          )}
                          <label className="px-3 py-1 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                            📁 Audio
                            <input
                              type="file"
                              accept="audio/*"
                              className="hidden"
                              onChange={(e) =>
                                handleFileUpload(e, (base64) => {
                                  updateQ2((prev) => {
                                    const newA = [...prev.canzone.audioFiles];
                                    newA[idx] = base64;
                                    return { ...prev, canzone: { ...prev.canzone, audioFiles: newA } };
                                  });
                                })
                              }
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Song Solution MP3 */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Canzone come Soluzione MP3:
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                    {currentQ2.canzone.soluzioneAudio?.startsWith('data:') || currentQ2.canzone.soluzioneAudio?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                          {(() => {
                            const info = formatBase64Info(currentQ2.canzone.soluzioneAudio);
                            return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                          })()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            updateQ2((prev) => ({
                              ...prev,
                              canzone: { ...prev.canzone, soluzioneAudio: '' },
                            }));
                          }}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso URL / MP3 canzone finale..."
                        value={currentQ2.canzone.soluzioneAudio}
                        onChange={(e) =>
                          updateQ2((prev) => ({
                            ...prev,
                            canzone: { ...prev.canzone, soluzioneAudio: e.target.value },
                          }))
                        }
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                      />
                    )}
                    <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia MP3
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateQ2((prev) => ({
                              ...prev,
                              canzone: { ...prev.canzone, soluzioneAudio: base64 },
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Title & Info */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Titolo:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. Come un Pittore"
                      value={currentQ2.canzone.titolo}
                      onChange={(e) =>
                        updateQ2((prev) => ({
                          ...prev,
                          canzone: { ...prev.canzone, titolo: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Artista:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. Modà"
                      value={currentQ2.canzone.artista || ''}
                      onChange={(e) =>
                        updateQ2((prev) => ({
                          ...prev,
                          canzone: { ...prev.canzone, artista: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Info / Dettagli:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. Album 2012 / Pop Rock"
                      value={currentQ2.canzone.info}
                      onChange={(e) =>
                        updateQ2((prev) => ({
                          ...prev,
                          canzone: { ...prev.canzone, info: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4 pt-2">
                <div className="flex items-center gap-2 text-xs font-bold text-cyan-400 uppercase tracking-wider">
                  <span>🖼️ Setup Modalità Immagine (Lista di 10)</span>
                </div>

                {/* Domanda della lista e Categoria dell'Immagine */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Domanda della lista:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. In quale ordine sono classificati?"
                      value={currentQ2.immagine.domanda || ''}
                      onChange={(e) =>
                        updateQ2((prev) => ({
                          ...prev,
                          immagine: { ...prev.immagine, domanda: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Categoria dell'Immagine:
                    </label>
                    <input
                      type="text"
                      placeholder="Es. Animale / Monumento / Personaggio..."
                      value={currentQ2.immagine.categoria || ''}
                      onChange={(e) =>
                        updateQ2((prev) => ({
                          ...prev,
                          immagine: { ...prev.immagine, categoria: e.target.value },
                        }))
                      }
                      className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                    />
                    <span className="block text-[10px] text-slate-500 mt-0.5">
                      Mostrata nel rettangolo viola in basso prima dello svelamento della soluzione
                    </span>
                  </div>
                </div>

                {/* Lista dei 10 */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Lista delle 10 Risposte / Indizi:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((idx) => (
                      <div key={idx} className="flex items-center gap-2 bg-[#141417] p-2 rounded-lg border border-white/5">
                        <span className="text-[11px] font-bold text-slate-400 w-12 shrink-0">
                          #{idx + 1}:
                        </span>
                        <input
                          type="text"
                          placeholder={`Voce ${idx + 1}...`}
                          value={currentQ2.immagine.lista10[idx] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateQ2((prev) => {
                              const newList = [...prev.immagine.lista10];
                              newList[idx] = val;
                              return {
                                ...prev,
                                immagine: { ...prev.immagine, lista10: newList },
                              };
                            });
                          }}
                          className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* JPG Image */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Immagine JPG:
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                    {currentQ2.immagine.immagineJpg?.startsWith('data:') || currentQ2.immagine.immagineJpg?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                          {(() => {
                            const info = formatBase64Info(currentQ2.immagine.immagineJpg);
                            return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                          })()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            updateQ2((prev) => ({
                              ...prev,
                              immagine: { ...prev.immagine, immagineJpg: '' },
                            }));
                          }}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso URL / Immagine JPG..."
                        value={currentQ2.immagine.immagineJpg}
                        onChange={(e) =>
                          updateQ2((prev) => ({
                            ...prev,
                            immagine: { ...prev.immagine, immagineJpg: e.target.value },
                          }))
                        }
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                      />
                    )}
                    <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🖼️ Sfoglia JPG
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateQ2((prev) => ({
                              ...prev,
                              immagine: { ...prev.immagine, immagineJpg: base64 },
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                  {currentQ2.immagine.immagineJpg && (
                    <JpgPreview src={currentQ2.immagine.immagineJpg} alt="Anteprima JPG" />
                  )}
                </div>

                {/* Song Solution MP3 */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Canzone come Soluzione MP3:
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                    {currentQ2.immagine.soluzioneAudio?.startsWith('data:') || currentQ2.immagine.soluzioneAudio?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                        <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                          {(() => {
                            const info = formatBase64Info(currentQ2.immagine.soluzioneAudio);
                            return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                          })()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            updateQ2((prev) => ({
                              ...prev,
                              immagine: { ...prev.immagine, soluzioneAudio: '' },
                            }));
                          }}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso URL / file MP3 soluzione..."
                        value={currentQ2.immagine.soluzioneAudio}
                        onChange={(e) =>
                          updateQ2((prev) => ({
                            ...prev,
                            immagine: { ...prev.immagine, soluzioneAudio: e.target.value },
                          }))
                        }
                        className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                      />
                    )}
                    <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                      🎵 Sfoglia MP3
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateQ2((prev) => ({
                              ...prev,
                              immagine: { ...prev.immagine, soluzioneAudio: base64 },
                            }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* Text Solution */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Soluzione in Testo:
                  </label>
                  <input
                    type="text"
                    placeholder="Testo soluzione finale..."
                    value={currentQ2.immagine.soluzioneTesto}
                    onChange={(e) =>
                      updateQ2((prev) => ({
                        ...prev,
                        immagine: { ...prev.immagine, soluzioneTesto: e.target.value },
                      }))
                    }
                    className="w-full bg-[#141417] border border-white/10 rounded px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            )}

            {/* Note del Presentatore Box 2 */}
            <div className="bg-[#141417] p-4 rounded-xl border border-white/5 space-y-2 mt-4">
              <label className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                <span>📝 Note del Presentatore (Domanda {currentQ2Num})</span>
                <span className="text-[10px] text-slate-500 font-normal">(Visibili sul display dell'iPad)</span>
              </label>
              <textarea
                rows={2}
                placeholder={`Inserisci qui note, aneddoti o istruzioni per il conduttore durante la Domanda ${currentQ2Num}...`}
                value={currentQ2.notePresentatore || ''}
                onChange={(e) =>
                  updateQ2((prev) => ({
                    ...prev,
                    notePresentatore: e.target.value,
                  }))
                }
                className="w-full bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-indigo-500 transition-colors resize-none"
              />
            </div>
              </>
            )}
                          </>
                        )}

                        {slot.moduleType === 'password' && (
                          <>
          {/* Configurazione Nome e Sottotitolo Gioco 3 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white/5 p-3.5 rounded-xl border border-emerald-500/30 max-w-xl">
            <div>
              <label className="block text-xs font-bold text-white mb-1 flex items-center gap-1.5">
                <span>✏️</span> Nome / Titolo Gioco 3:
              </label>
              <input
                type="text"
                value={state.gioco3?.titolo ?? 'Password & Bussolotti'}
                placeholder="Password & Bussolotti"
                onChange={(e) => setState(prev => {
                  const g3 = normalizeGioco3(prev.gioco3, getDefaultSetupState().gioco3);
                  return {
                    ...prev,
                    gioco3: { ...g3, titolo: e.target.value }
                  };
                })}
                className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white font-bold placeholder:text-white/30 focus:outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Sottotitolo Gioco 3:
              </label>
              <input
                type="text"
                value={state.gioco3?.sottotitolo ?? 'Sfida a Squadre & Bussolotti'}
                placeholder="Sfida a Squadre & Bussolotti"
                onChange={(e) => setState(prev => {
                  const g3 = normalizeGioco3(prev.gioco3, getDefaultSetupState().gioco3);
                  return {
                    ...prev,
                    gioco3: { ...g3, sottotitolo: e.target.value }
                  };
                })}
                className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          {/* Question selector 0 = Spiegazione, 1–3 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white/5 p-4 rounded-xl border border-white/5 max-w-xl">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Seleziona Contenuto Box 3:
              </label>
              <select
                value={currentQ3Num}
                onChange={(e) =>
                  setState((prev) => {
                    const gioco3 = normalizeGioco3(prev.gioco3, getDefaultSetupState().gioco3);
                    return {
                      ...prev,
                      gioco3: {
                        ...gioco3,
                        selectedQuestion: Number(e.target.value),
                      },
                    };
                  })
                }
                className="w-full bg-[#141417] border border-white/15 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-emerald-500"
              >
                <option value={0}>🗺️ Spiegazione Regole</option>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    Domanda #{n}
                  </option>
                ))}
              </select>
            </div>
            {currentQ3Num === 0 && (
              <div className="flex flex-col justify-center">
                <span className="block text-xs font-semibold text-slate-400 mb-1.5">
                  Contenuto Attivo:
                </span>
                <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-bold text-xs flex items-center gap-2">
                  <span>🗺️</span> Spiegazione Regole Password
                </div>
              </div>
            )}
          </div>

          {currentQ3Num === 0 ? (
            /* ==================== PANNELLO SPIEGAZIONE BOX 3 ==================== */
            <div className="space-y-4">
              {/* 1. Sfondo Spiegazione Regole Box 3 */}
              <div className="bg-[#120f1e] p-4 rounded-xl border border-emerald-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🖼️</span> Sfondo Spiegazione Regole Box 3
                  </span>
                  <span className="text-[10px] text-white/40">Immagine di sfondo per la spiegazione</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco3.sfondoSpiegazione?.startsWith('data:') || state.gioco3.sfondoSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                        🖼️ {formatBase64Info(state.gioco3.sfondoSpiegazione)?.name || 'Sfondo Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, sfondoSpiegazione: '' } }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso URL sfondo (default: tema smeraldo / isola)..."
                      value={state.gioco3.sfondoSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, sfondoSpiegazione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🖼️ Sfoglia
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, sfondoSpiegazione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>

                {/* Thumbnail Preview se presente */}
                {state.gioco3.sfondoSpiegazione && (
                  <div className="relative w-full h-32 rounded-lg overflow-hidden border border-white/10 bg-black/40">
                    <img
                      src={assetUrl(state.gioco3.sfondoSpiegazione)}
                      alt="Anteprima Sfondo Spiegazione Box 3"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end p-2.5">
                      <span className="text-[11px] text-white/80 font-medium">Anteprima Sfondo Spiegazione Box 3</span>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Audio Spiegazione Regole Box 3 */}
              <div className="bg-[#120f1e] p-4 rounded-xl border border-emerald-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🎵</span> Audio Spiegazione Box 3
                  </span>
                  <span className="text-[10px] text-white/40">Traccia audio della spiegazione</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco3.audioSpiegazione?.startsWith('data:') || state.gioco3.audioSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                        🎵 {formatBase64Info(state.gioco3.audioSpiegazione)?.name || 'Audio Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, audioSpiegazione: '' } }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso audio (default: /Audio/Spiegazioni/Spiegazione_box3.mp3)..."
                      value={state.gioco3.audioSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, audioSpiegazione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400"
                    />
                  )}

                  {/* Bottone Ascolta / Pausa */}
                  {state.gioco3.audioSpiegazione && (
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(state.gioco3.audioSpiegazione!)}
                      className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                        previewAudioUrl === state.gioco3.audioSpiegazione
                          ? 'bg-emerald-500 text-slate-950 font-black'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {previewAudioUrl === state.gioco3.audioSpiegazione ? '⏸ Ferma' : '▶ Ascolta'}
                    </button>
                  )}

                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎵 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, audioSpiegazione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* Canzone Transizione Mappa (Marcia Omini) Box 3 */}
              <div className="bg-[#120f1e] p-4 rounded-xl border border-emerald-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🎵</span> Canzone Transizione Mappa (Marcia Omini)
                  </span>
                  <span className="text-[10px] text-white/40">Musica quando gli omini si muovono verso questo gioco</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco3.audioTransizione?.startsWith('data:') || state.gioco3.audioTransizione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[220px]">
                        🎵 {formatBase64Info(state.gioco3.audioTransizione)?.name || 'Audio Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO } }))}
                        className="text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Ripristina Default
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder={`Percorso audio (default: ${DEFAULT_MAPPA_TRANSIZIONE_AUDIO})...`}
                      value={state.gioco3.audioTransizione !== undefined ? state.gioco3.audioTransizione : DEFAULT_MAPPA_TRANSIZIONE_AUDIO}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, audioTransizione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-400"
                    />
                  )}

                  {/* Bottone Ascolta / Pausa */}
                  <button
                    type="button"
                    onClick={() => togglePreviewAudio(state.gioco3.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)}
                    className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                      previewAudioUrl === (state.gioco3.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)
                        ? 'bg-emerald-500 text-slate-950 font-black'
                        : 'bg-white/10 hover:bg-white/15 text-white'
                    }`}
                  >
                    {previewAudioUrl === (state.gioco3.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO) ? '⏸ Ferma' : '▶ Ascolta'}
                  </button>

                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎵 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco3: { ...prev.gioco3, audioTransizione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* 3. Video Spiegazione Box 3 (Opzionale) */}
              <div className="bg-[#120f1e] p-4 rounded-xl border border-emerald-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🎬</span> Video Spiegazione Box 3 (Opzionale)
                  </span>
                  <span className="text-[10px] text-white/40">Se preferisci un video prima della manche 1</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco3.videoSpiegazione?.startsWith('data:') || state.gioco3.videoSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎬 {formatBase64Info(state.gioco3.videoSpiegazione)?.name || 'Video Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({
                          ...prev,
                          gioco3: { ...prev.gioco3, videoSpiegazione: '' }
                        }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso o URL video opzionale..."
                      value={state.gioco3.videoSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({
                          ...prev,
                          gioco3: { ...prev.gioco3, videoSpiegazione: val }
                        }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎬 Sfoglia
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({
                            ...prev,
                            gioco3: { ...prev.gioco3, videoSpiegazione: base64 }
                          }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
            </div>
          ) : (
            <>

          {/* Sezione Sfondi e Musica Intro Box 3 */}
          <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
            <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <span>🖼️ Gestione Sfondo & 🎵 Musica Intro</span>
              <span className="text-[10px] text-slate-500 font-normal normal-case">(specifici per la Manche #{currentQ3Num})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Sfondo Specifico Manche */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Sfondo Manche #{currentQ3Num}:
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {currentQ3.sfondo?.startsWith('data:') || currentQ3.sfondo?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[100px]">
                        {formatBase64Info(currentQ3.sfondo)?.name || 'Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQ3((prev) => ({ ...prev, sfondo: '' }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="URL sfondo manche..."
                      value={currentQ3.sfondo || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateQ3((prev) => ({ ...prev, sfondo: val }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500"
                    />
                  )}
                  <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🖼️ Sfoglia
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          updateQ3((prev) => ({ ...prev, sfondo: base64 }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* Musica Intro Specifico Manche */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Musica d'Intro Manche #{currentQ3Num}:
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {currentQ3.musicaIntro?.startsWith('data:') || currentQ3.musicaIntro?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[100px]">
                        {formatBase64Info(currentQ3.musicaIntro)?.name || 'Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQ3((prev) => ({ ...prev, musicaIntro: '' }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="URL / File audio intro..."
                      value={currentQ3.musicaIntro || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateQ3((prev) => ({ ...prev, musicaIntro: val }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500"
                    />
                  )}
                  <label className="px-2 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    📁 Sfoglia MP3
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          updateQ3((prev) => ({ ...prev, musicaIntro: base64 }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>



          <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-4">
            <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <span>🎁 Configurazione Bussolotti Bonus (Manche #{currentQ3Num})</span>
            </div>

            {/* Select bonus unico per tutte le squadre */}
            <div className="max-w-md">
              <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                Bonus in palio nella Manche (uguale per tutte le squadre):
              </label>
              <select
                value={
                  currentQ3.bussolotti?.immagine_premio_squadra1 ||
                  currentQ3.bussolotti?.immagine_premio_squadra2 ||
                  currentQ3.bussolotti?.immagine_premio_squadra3 ||
                  'dado'
                }
                onChange={(e) => {
                  const selectedBonus = e.target.value;
                  updateQ3((prev) => ({
                    ...prev,
                    bussolotti: {
                      ...prev.bussolotti!,
                      immagine_premio_squadra1: selectedBonus,
                      immagine_premio_squadra2: selectedBonus,
                      immagine_premio_squadra3: selectedBonus,
                    }
                  }));
                }}
                className="w-full bg-[#141417] border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="dado">🎲 Dado</option>
                <option value="switch">🔄 Switch</option>
                <option value="arco">🏹 Arco</option>
                <option value="scudo">🛡️ Scudo</option>
              </select>
            </div>

            {/* Contenuto Schede */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-white/5">
              {/* Schede 2° Posto (3 schede) */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Contenuto Schede 2° Posto (3 schede):
                </label>
                <div className="flex gap-2">
                  {[0, 1, 2].map((idx) => (
                    <select
                      key={idx}
                      value={currentQ3.bussolotti?.schede_2_posto?.[idx] || 'vuoto'}
                      onChange={(e) => {
                        const val = e.target.value as any;
                        updateQ3((prev) => {
                          const newSchede = [...(prev.bussolotti?.schede_2_posto || ['bonus', 'vuoto', 'vuoto'])];
                          newSchede[idx] = val;
                          return {
                            ...prev,
                            bussolotti: { ...prev.bussolotti!, schede_2_posto: newSchede as any }
                          };
                        });
                      }}
                      className="flex-1 bg-[#141417] border border-white/15 rounded px-1.5 py-1 text-[11px] text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="bonus">🎁 Bonus</option>
                      <option value="vuoto">❌ Vuoto</option>
                      <option value="2000">💎 2000p</option>
                    </select>
                  ))}
                </div>
              </div>

              {/* Schede 3° Posto (5 schede) */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Contenuto Schede 3° Posto (5 schede):
                </label>
                <div className="flex gap-1.5">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <select
                      key={idx}
                      value={currentQ3.bussolotti?.schede_3_posto?.[idx] || 'vuoto'}
                      onChange={(e) => {
                        const val = e.target.value as any;
                        updateQ3((prev) => {
                          const newSchede = [...(prev.bussolotti?.schede_3_posto || ['vuoto', 'vuoto', 'vuoto', 'vuoto', 'bonus'])];
                          newSchede[idx] = val;
                          return {
                            ...prev,
                            bussolotti: { ...prev.bussolotti!, schede_3_posto: newSchede as any }
                          };
                        });
                      }}
                      className="flex-1 bg-[#141417] border border-white/15 rounded px-1 py-1 text-[10px] text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="bonus">🎁 Bonus</option>
                      <option value="vuoto">❌ Vuoto</option>
                      <option value="2000">💎 2000p</option>
                      <option value="1000">🪙 1000p</option>
                    </select>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Team words (3 parole per squadra) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {teamMeta.map(({ key, label, accent }) => (
              <div
                key={key}
                className={`rounded-xl border bg-[#141417]/80 p-4 space-y-3 ${accent.split(' ')[0]}`}
              >
                <h4 className={`text-xs font-bold uppercase tracking-wider ${accent.split(' ').slice(1).join(' ')}`}>
                  {label} — 3 parole
                </h4>
                <div className="space-y-2.5">
                  {[0, 1, 2].map((wordIdx) => (
                    <div key={wordIdx} className="bg-black/30 rounded-lg p-2.5 border border-white/5 space-y-1">
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase">
                        Parola {wordIdx + 1}
                      </label>
                      <input
                        type="text"
                        placeholder={`Parola ${wordIdx + 1}...`}
                        value={currentQ3[key][wordIdx].parola}
                        onChange={(e) =>
                          updateSquadraWord(key, wordIdx, { parola: e.target.value })
                        }
                        className="w-full bg-[#1c1c21] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* 14 Suggerimenti per tutta la Manche */}
          <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-yellow-400 uppercase tracking-wider flex items-center gap-1.5">
                  <span>💡 Lista Suggerimenti Manche #{currentQ3Num} (14 Parole)</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Queste 14 parole saranno disponibili per l'intera manche. I prescelti sull'iPad o il relatore potranno cliccare su una di queste parole per inviarla alla presentazione.
                </p>
              </div>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 self-start sm:self-auto">
                {(currentQ3.suggerimenti || []).filter(Boolean).length} / 14 impostate
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-2">
              {Array.from({ length: 14 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-[#141417] p-2 rounded-lg border border-white/10 hover:border-yellow-500/50 transition-colors focus-within:border-yellow-400 focus-within:ring-1 focus-within:ring-yellow-400/50"
                >
                  <label className="block text-[10px] font-bold text-yellow-400 uppercase mb-1 flex items-center justify-between">
                    <span>Parola {idx + 1}</span>
                    <span className="text-[9px] text-slate-500 font-mono">#{idx + 1}</span>
                  </label>
                  <input
                    type="text"
                    placeholder={`Suggerimento ${idx + 1}...`}
                    value={(currentQ3.suggerimenti || [])[idx] || ''}
                    onChange={(e) => updateSuggerimento(idx, e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs font-semibold text-white placeholder:text-white/20 focus:outline-none focus:border-yellow-400"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Bomba + nulle */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-white/5 p-4 rounded-xl border border-white/5">
            <div>
              <label className="block text-xs font-semibold text-red-400 mb-1.5">
                💣 Parola bomba
              </label>
              <input
                type="text"
                placeholder="Parola bomba..."
                value={currentQ3.parolaBomba}
                onChange={(e) =>
                  updateQ3((prev) => ({ ...prev, parolaBomba: e.target.value }))
                }
                className="w-full bg-[#141417] border border-red-500/30 rounded-lg px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Parola nulla 1
              </label>
              <input
                type="text"
                placeholder="Parola nulla 1..."
                value={currentQ3.paroleNulle[0]}
                onChange={(e) =>
                  updateQ3((prev) => ({
                    ...prev,
                    paroleNulle: [e.target.value, prev.paroleNulle[1]],
                  }))
                }
                className="w-full bg-[#141417] border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Parola nulla 2
              </label>
              <input
                type="text"
                placeholder="Parola nulla 2..."
                value={currentQ3.paroleNulle[1]}
                onChange={(e) =>
                  updateQ3((prev) => ({
                    ...prev,
                    paroleNulle: [prev.paroleNulle[0], e.target.value],
                  }))
                }
                className="w-full bg-[#141417] border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Note del Presentatore Box 3 */}
          <div className="bg-[#141417] p-4 rounded-xl border border-white/5 space-y-2 mt-4">
            <label className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
              <span>📝 Note del Presentatore (Manche {currentQ3Num})</span>
              <span className="text-[10px] text-slate-500 font-normal">(Visibili sul display dell'iPad)</span>
            </label>
            <textarea
              rows={2}
              placeholder={`Inserisci qui note, parole chiave o suggerimenti per il conduttore durante la Manche ${currentQ3Num} di Password...`}
              value={currentQ3.notePresentatore || ''}
              onChange={(e) =>
                updateQ3((prev) => ({
                  ...prev,
                  notePresentatore: e.target.value,
                }))
              }
              className="w-full bg-black/40 border border-white/10 rounded-lg p-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500 transition-colors resize-none"
            />
          </div>
            </>
          )}
                          </>
                        )}

                        {slot.moduleType === 'frase_tempo' && (
                          <>
            {/* Configurazione Nome e Sottotitolo Gioco 4 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white/5 p-3.5 rounded-xl border border-cyan-500/30 max-w-xl">
              <div>
                <label className="block text-xs font-bold text-white mb-1 flex items-center gap-1.5">
                  <span>✏️</span> Nome / Titolo Gioco 4:
                </label>
                <input
                  type="text"
                  value={state.gioco4?.titolo ?? 'Frase Tempo'}
                  placeholder="Frase Tempo"
                  onChange={(e) => setState(prev => ({
                    ...prev,
                    gioco4: { ...prev.gioco4, titolo: e.target.value }
                  }))}
                  className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white font-bold placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Sottotitolo Gioco 4:
                </label>
                <input
                  type="text"
                  value={state.gioco4?.sottotitolo ?? 'Corsa contro il Cronometro'}
                  placeholder="Corsa contro il Cronometro"
                  onChange={(e) => setState(prev => ({
                    ...prev,
                    gioco4: { ...prev.gioco4, sottotitolo: e.target.value }
                  }))}
                  className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            {/* Sfondo Generale Box 4 */}
            <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <span>🖼️ Sfondo Generale Box 4</span>
                <span className="text-[10px] text-slate-500 font-normal normal-case">(Utilizzato come default per tutte le frasi)</span>
              </div>
              <div className="flex items-center gap-3 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                {state.gioco4.sfondoGenerale?.startsWith('data:') || state.gioco4.sfondoGenerale?.startsWith('idb://') ? (
                  <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                    <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                      {(() => {
                        const info = formatBase64Info(state.gioco4.sfondoGenerale);
                        return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                      })()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, gioco4: { ...prev.gioco4, sfondoGenerale: '' } }))}
                      className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                    >
                      Rimuovi
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    placeholder="Percorso URL / immagine di sfondo generale per tutte le frasi..."
                    value={state.gioco4.sfondoGenerale || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setState((prev) => ({
                        ...prev,
                        gioco4: { ...prev.gioco4, sfondoGenerale: val }
                      }));
                    }}
                    className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-500"
                  />
                )}
                <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                  🖼️ Sfoglia
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      handleFileUpload(e, (base64) =>
                        setState((prev) => ({ ...prev, gioco4: { ...prev.gioco4, sfondoGenerale: base64 } }))
                      )
                    }
                  />
                </label>
              </div>
            </div>

            {/* Spiegazione Regole Box 4 */}
            <div className="bg-[#18181b]/80 p-4 rounded-xl border border-cyan-500/20 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                  <span>🗺️</span> Spiegazione Regole Box 4 (Frase Tempo)
                </span>
                <span className="text-[10px] text-cyan-400/60">Mostrata prima della Frase #1</span>
              </div>

              {/* 1. Sfondo Spiegazione Box 4 */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Sfondo Spiegazione Box 4:
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco4.sfondoSpiegazione?.startsWith('data:') || state.gioco4.sfondoSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🖼️ {formatBase64Info(state.gioco4.sfondoSpiegazione)?.name || 'Sfondo Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, sfondoSpiegazione: '' } }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso URL sfondo (default: /Icone/sfondi/sfondo_box4_orologi_tempo.jpg)..."
                      value={state.gioco4.sfondoSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, sfondoSpiegazione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🖼️ Sfoglia
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, sfondoSpiegazione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
                {state.gioco4.sfondoSpiegazione && (
                  <div className="relative w-full h-28 rounded-lg overflow-hidden border border-white/10 bg-black/40 mt-2">
                    <img
                      src={assetUrl(state.gioco4.sfondoSpiegazione)}
                      alt="Anteprima Sfondo Spiegazione Box 4"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* 2. Audio Spiegazione Box 4 */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Audio Spiegazione Box 4 (Voce Narrante / Audio):
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco4.audioSpiegazione?.startsWith('data:') || state.gioco4.audioSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎵 {formatBase64Info(state.gioco4.audioSpiegazione)?.name || 'Audio Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, audioSpiegazione: '' } }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso URL audio spiegazione..."
                      value={state.gioco4.audioSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, audioSpiegazione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                    />
                  )}
                  {state.gioco4.audioSpiegazione && (
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(state.gioco4.audioSpiegazione!)}
                      className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                        previewAudioUrl === state.gioco4.audioSpiegazione
                          ? 'bg-cyan-500 text-slate-950 font-black'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {previewAudioUrl === state.gioco4.audioSpiegazione ? '⏸ Ferma' : '▶ Ascolta'}
                    </button>
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎵 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, audioSpiegazione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* Canzone Transizione Mappa (Marcia Omini) Box 4 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Canzone Transizione Mappa (Marcia Omini):
                  </label>
                  <span className="text-[10px] text-white/40">Musica quando gli omini si muovono verso questo gioco</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco4.audioTransizione?.startsWith('data:') || state.gioco4.audioTransizione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎵 {formatBase64Info(state.gioco4.audioTransizione)?.name || 'Audio Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO } }))}
                        className="text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Ripristina Default
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder={`Percorso audio (default: ${DEFAULT_MAPPA_TRANSIZIONE_AUDIO})...`}
                      value={state.gioco4.audioTransizione !== undefined ? state.gioco4.audioTransizione : DEFAULT_MAPPA_TRANSIZIONE_AUDIO}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, audioTransizione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => togglePreviewAudio(state.gioco4.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)}
                    className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                      previewAudioUrl === (state.gioco4.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)
                        ? 'bg-cyan-500 text-slate-950 font-black'
                        : 'bg-white/10 hover:bg-white/15 text-white'
                    }`}
                  >
                    {previewAudioUrl === (state.gioco4.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO) ? '⏸ Ferma' : '▶ Ascolta'}
                  </button>
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎵 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco4: { ...prev.gioco4, audioTransizione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* 3. Video Spiegazione Box 4 (Opzionale) */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Video Spiegazione Box 4 (Opzionale):
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco4.videoSpiegazione?.startsWith('data:') || state.gioco4.videoSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎬 {formatBase64Info(state.gioco4.videoSpiegazione)?.name || 'Video Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({
                          ...prev,
                          gioco4: { ...prev.gioco4, videoSpiegazione: '' }
                        }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso o URL video spiegazione (es. /Video/spiegazione_box4.mp4)..."
                      value={state.gioco4.videoSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({
                          ...prev,
                          gioco4: { ...prev.gioco4, videoSpiegazione: val }
                        }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-500"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎬 Sfoglia
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({
                            ...prev,
                            gioco4: { ...prev.gioco4, videoSpiegazione: base64 }
                          }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Lista delle frasi */}
            <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1">
              {(state.gioco4?.frasi || []).map((rawFrase, idx) => {
                const frase = normalizeFraseTempoItem(rawFrase);
                const tokens = parsePhraseTokens(frase.testo);
                return (
                <div key={idx} className="bg-[#141417] p-3 rounded-xl border border-white/10 hover:border-cyan-500/30 transition-colors space-y-3">
                  <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-cyan-400/80 w-16 shrink-0">
                    Frase {idx + 1}:
                  </span>
                  <input
                    type="text"
                    value={frase.testo}
                    onChange={(e) => handleGioco4FraseChange(idx, e.target.value)}
                    placeholder={`Inserisci la frase ${idx + 1}...`}
                    className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded-lg px-3 py-2 text-xs text-white uppercase placeholder:normal-case placeholder:text-white/30 focus:outline-none focus:border-cyan-500 transition-colors"
                  />
                  {(state.gioco4?.frasi?.length || 0) > 1 && (
                    <div className="flex items-center gap-1 shrink-0 bg-black/40 p-0.5 rounded-lg border border-cyan-500/30">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveGioco4Frase(idx, 'up')}
                        className="px-2 py-1 text-xs font-bold text-cyan-300 hover:text-white bg-cyan-500/10 hover:bg-cyan-500/25 disabled:opacity-25 disabled:pointer-events-none rounded transition-all cursor-pointer"
                        title="Sposta prima (scambia con la frase precedente)"
                      >
                        ⬆️
                      </button>
                      <button
                        type="button"
                        disabled={idx === (state.gioco4?.frasi?.length || 0) - 1}
                        onClick={() => handleMoveGioco4Frase(idx, 'down')}
                        className="px-2 py-1 text-xs font-bold text-cyan-300 hover:text-white bg-cyan-500/10 hover:bg-cyan-500/25 disabled:opacity-25 disabled:pointer-events-none rounded transition-all cursor-pointer"
                        title="Sposta dopo (scambia con la frase successiva)"
                      >
                        ⬇️
                      </button>
                      <select
                        value={idx}
                        onChange={(e) => handleMoveGioco4Frase(idx, Number(e.target.value))}
                        className="bg-transparent border-0 text-[11px] font-bold text-cyan-300 px-1 py-1 focus:outline-none cursor-pointer"
                        title="Sposta direttamente alla posizione scelta"
                      >
                        {(state.gioco4?.frasi || []).map((_, fIdx) => (
                          <option key={fIdx} value={fIdx} className="bg-[#141417] text-white">
                            Pos. #{fIdx + 1}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {(state.gioco4?.frasi?.length || 0) > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveGioco4Frase(idx)}
                      className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300 border border-red-500/20 transition-colors shrink-0"
                      title="Elimina frase"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pl-0 md:pl-[76px]">
                    {/* Sfondo Immagine */}
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">🖼️ Sfondo della frase</label>
                      <div className="flex gap-2">
                        {frase.sfondo?.startsWith('data:') || frase.sfondo?.startsWith('idb://') ? (
                          <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                            <span className="text-emerald-400 font-medium truncate max-w-[150px]">
                              {formatBase64Info(frase.sfondo)?.name || 'Caricato'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleGioco4BackgroundChange(idx, '')}
                              className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[10px] bg-transparent border-0"
                            >
                              Rimuovi
                            </button>
                          </div>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={frase.sfondo || ''}
                              onChange={(e) => handleGioco4BackgroundChange(idx, e.target.value)}
                              placeholder="URL o percorso immagine..."
                              className="min-w-0 flex-1 bg-black/40 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-500"
                            />
                            <label className="px-2.5 py-2 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0">
                              🖼️ Sfoglia
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleFileUpload(e, (base64) => handleGioco4BackgroundChange(idx, base64))}
                              />
                            </label>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Canzone a Conferma / Stacchetto MP3 */}
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">🎵 Canzone a Conferma / Stacchetto</label>
                      <div className="flex gap-2">
                        {frase.confermaAudio?.startsWith('data:') || frase.confermaAudio?.startsWith('idb://') ? (
                          <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                            <span className="text-emerald-400 font-medium truncate max-w-[150px]">
                              {formatBase64Info(frase.confermaAudio)?.name || 'Caricato'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleGioco4ConfermaAudioChange(idx, '')}
                              className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[10px] bg-transparent border-0"
                            >
                              Rimuovi
                            </button>
                          </div>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={frase.confermaAudio || ''}
                              onChange={(e) => handleGioco4ConfermaAudioChange(idx, e.target.value)}
                              placeholder="URL o file MP3 stacchetto..."
                              className="min-w-0 flex-1 bg-black/40 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-500"
                            />
                            <label className="px-2.5 py-2 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0">
                              🎵 Sfoglia MP3
                              <input
                                type="file"
                                accept="audio/*"
                                className="hidden"
                                onChange={(e) => handleFileUpload(e, (base64) => handleGioco4ConfermaAudioChange(idx, base64))}
                              />
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Lettere già visibili */}
                  <div className="pl-0 md:pl-[76px] pt-2 border-t border-white/5">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Lettere già visibili all'avvio</label>
                    <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
                      {tokens.map((token, tokenIndex) => token.trim() && isPhraseLetterToken(token) ? (
                        <button
                          key={tokenIndex}
                          type="button"
                          title={`Posizione ${tokenIndex + 1}`}
                          onClick={() => toggleGioco4VisibleLetter(idx, tokenIndex)}
                          className={`w-7 h-7 rounded border text-xs font-black transition-colors ${frase.lettereVisibili?.includes(tokenIndex) ? 'bg-cyan-400 border-cyan-200 text-black' : 'bg-black/40 border-white/15 text-white/60 hover:border-cyan-400/60'}`}
                        >
                          {token[0]}
                        </button>
                      ) : null)}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">Clicca le singole lettere da mostrare all’avvio.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pl-0 md:pl-[76px] pt-2 border-t border-white/5">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">Frase Indizio</label>
                      <input
                        type="text"
                        value={frase.indizio || ''}
                        onChange={(e) => handleGioco4IndizioChange(idx, e.target.value)}
                        placeholder="Es: Ha a che fare col mattino..."
                        className="w-full bg-black/40 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-500 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">Bonus Associato</label>
                      <select
                        value={frase.bonus || ''}
                        onChange={(e) => handleGioco4BonusChange(idx, e.target.value)}
                        className="w-full bg-black/40 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 transition-colors"
                      >
                        <option value="">❌ Nessun Bonus</option>
                        <option value="dado">🎲 Dado</option>
                        <option value="switch">🔄 Switch</option>
                        <option value="arco">🏹 Arco</option>
                        <option value="scudo">🛡️ Scudo</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">Punti in palio</label>
                      <input
                        type="number"
                        value={frase.punti ?? 1000}
                        onChange={(e) => handleGioco4PuntiChange(idx, parseInt(e.target.value) || 0)}
                        placeholder="Es: 5000"
                        className="w-full bg-black/40 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 transition-colors"
                      />
                    </div>
                  </div>

                  {/* Note del Presentatore Frase */}
                  <div className="pl-0 md:pl-[76px] pt-2 border-t border-white/5">
                    <label className="block text-[10px] font-semibold text-amber-400 mb-1 flex items-center gap-1.5">
                      <span>📝 Note del Presentatore (Frase {idx + 1})</span>
                      <span className="text-[9px] text-slate-500 font-normal">(Visibili sul display dell'iPad)</span>
                    </label>
                    <textarea
                      rows={2}
                      value={frase.notePresentatore || ''}
                      onChange={(e) => handleGioco4NoteChange(idx, e.target.value)}
                      placeholder="Appunti o curiosità per il conduttore su questa frase..."
                      className="w-full bg-black/40 border border-white/15 rounded-lg p-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-500 transition-colors resize-none"
                    />
                  </div>
                </div>
                );
              })}
            </div>

            {/* Pulsanti azione */}
            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={handleAddGioco4Frase}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/30 transition-all flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Aggiungi Frase
              </button>

              <span className="text-[11px] text-slate-400">
                Totale: <strong className="text-white">{state.gioco4?.frasi?.length || 0}</strong> frasi salvate
              </span>
            </div>
                          </>
                        )}

                        {slot.moduleType === 'finale_squadre' && (
                          <>
            {/* Configurazione Nome e Sottotitolo Gioco 5 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white/5 p-3.5 rounded-xl border border-red-500/30 max-w-xl">
              <div>
                <label className="block text-xs font-bold text-white mb-1 flex items-center gap-1.5">
                  <span>✏️</span> Nome / Titolo Gioco 5 (Finale):
                </label>
                <input
                  type="text"
                  value={state.gioco5?.titolo ?? 'Finale a Squadre'}
                  placeholder="Finale a Squadre"
                  onChange={(e) => setState(prev => ({
                    ...prev,
                    gioco5: { ...prev.gioco5, titolo: e.target.value }
                  }))}
                  className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white font-bold placeholder:text-white/30 focus:outline-none focus:border-red-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Sottotitolo Gioco 5:
                </label>
                <input
                  type="text"
                  value={state.gioco5?.sottotitolo ?? 'Sfida con dado, omini sui cubi 3D e 4 bonus per squadra'}
                  placeholder="Sfida con dado, omini sui cubi 3D..."
                  onChange={(e) => setState(prev => ({
                    ...prev,
                    gioco5: { ...prev.gioco5, sottotitolo: e.target.value }
                  }))}
                  className="w-full bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-red-400"
                />
              </div>
            </div>

            {/* Sfondo Generale Box 5 */}
            <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  🖼️ Sfondo Generale Box 5 (Comune per tutte e tre le squadre)
                </span>
                <span className="text-[10px] text-slate-500 font-normal">Default: Panorama Giungla & Canyon 16:9</span>
              </div>
              <div className="flex items-center gap-3 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                {state.gioco5?.sfondoGenerale?.startsWith('data:') || state.gioco5?.sfondoGenerale?.startsWith('idb://') ? (
                  <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                    <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                      {(() => {
                        const info = formatBase64Info(state.gioco5.sfondoGenerale);
                        return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                      })()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, gioco5: { ...prev.gioco5, sfondoGenerale: '/sfondo_finale_acqua.jpg' } }))}
                      className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                    >
                      Ripristina Default
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    placeholder="Percorso URL / immagine di sfondo (default: /sfondo_finale_acqua.jpg)..."
                    value={state.gioco5?.sfondoGenerale || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setState((prev) => ({
                        ...prev,
                        gioco5: { ...prev.gioco5, sfondoGenerale: val }
                      }));
                    }}
                    className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-red-500"
                  />
                )}
                <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                  🖼️ Sfoglia
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      handleFileUpload(e, (base64) =>
                        setState((prev) => ({ ...prev, gioco5: { ...prev.gioco5, sfondoGenerale: base64 } }))
                      )
                    }
                  />
                </label>
              </div>

              {/* Thumbnail Preview */}
              {state.gioco5?.sfondoGenerale && (
                <div className="relative w-full h-36 rounded-lg overflow-hidden border border-white/10 bg-black/40">
                  <img
                    src={assetUrl(state.gioco5.sfondoGenerale)}
                    alt="Anteprima sfondo finale"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end p-2.5">
                    <span className="text-[11px] text-white/80 font-medium">Anteprima Sfondo Arena Finale</span>
                  </div>
                </div>
              )}
            </div>

            {/* Spiegazione Regole Box 5 */}
            <div className="bg-[#18181b]/80 p-4 rounded-xl border border-red-500/20 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-red-400 uppercase tracking-wider flex items-center gap-1.5">
                  <span>🗺️</span> Spiegazione Regole Box 5 (Finale a Squadre)
                </span>
                <span className="text-[10px] text-red-400/60">Mostrata prima dell'inizio del gioco</span>
              </div>

              {/* 1. Sfondo Spiegazione Box 5 */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Sfondo Spiegazione Box 5:
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco5.sfondoSpiegazione?.startsWith('data:') || state.gioco5.sfondoSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🖼️ {formatBase64Info(state.gioco5.sfondoSpiegazione)?.name || 'Sfondo Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, sfondoSpiegazione: '' } }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso URL sfondo spiegazione..."
                      value={state.gioco5.sfondoSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, sfondoSpiegazione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-red-400"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🖼️ Sfoglia
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, sfondoSpiegazione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
                {state.gioco5.sfondoSpiegazione && (
                  <div className="relative w-full h-28 rounded-lg overflow-hidden border border-white/10 bg-black/40 mt-2">
                    <img
                      src={assetUrl(state.gioco5.sfondoSpiegazione)}
                      alt="Anteprima Sfondo Spiegazione Box 5"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* 2. Audio Spiegazione Box 5 */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Audio Spiegazione Box 5 (Voce Narrante / Audio):
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco5.audioSpiegazione?.startsWith('data:') || state.gioco5.audioSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎵 {formatBase64Info(state.gioco5.audioSpiegazione)?.name || 'Audio Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioSpiegazione: '' } }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso URL audio spiegazione..."
                      value={state.gioco5.audioSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioSpiegazione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-red-400"
                    />
                  )}
                  {state.gioco5.audioSpiegazione && (
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(state.gioco5.audioSpiegazione!)}
                      className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                        previewAudioUrl === state.gioco5.audioSpiegazione
                          ? 'bg-red-500 text-white font-black'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {previewAudioUrl === state.gioco5.audioSpiegazione ? '⏸ Ferma' : '▶ Ascolta'}
                    </button>
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎵 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioSpiegazione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* Canzone Transizione Mappa (Marcia Omini) Box 5 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Canzone Transizione Mappa (Marcia Omini):
                  </label>
                  <span className="text-[10px] text-white/40">Musica quando gli omini si muovono verso questo gioco</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco5.audioTransizione?.startsWith('data:') || state.gioco5.audioTransizione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎵 {formatBase64Info(state.gioco5.audioTransizione)?.name || 'Audio Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioTransizione: DEFAULT_MAPPA_TRANSIZIONE_AUDIO } }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Ripristina Default
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder={`Percorso audio (default: ${DEFAULT_MAPPA_TRANSIZIONE_AUDIO})...`}
                      value={state.gioco5.audioTransizione !== undefined ? state.gioco5.audioTransizione : DEFAULT_MAPPA_TRANSIZIONE_AUDIO}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioTransizione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-red-400"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => togglePreviewAudio(state.gioco5.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)}
                    className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                      previewAudioUrl === (state.gioco5.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO)
                        ? 'bg-red-500 text-white font-black'
                        : 'bg-white/10 hover:bg-white/15 text-white'
                    }`}
                  >
                    {previewAudioUrl === (state.gioco5.audioTransizione || DEFAULT_MAPPA_TRANSIZIONE_AUDIO) ? '⏸ Ferma' : '▶ Ascolta'}
                  </button>
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎵 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioTransizione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* Audio Coppa / Squadra Vincitrice (Opzionale) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-amber-300">
                    🏆 Audio Coppa / Squadra Vincitrice (Opzionale):
                  </label>
                  <span className="text-[10px] text-white/40">Parte automaticamente quando appare la coppa finale</span>
                </div>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-amber-500/20">
                  {state.gioco5.audioCoppa?.startsWith('data:') || state.gioco5.audioCoppa?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎵 {formatBase64Info(state.gioco5.audioCoppa)?.name || 'Audio Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioCoppa: '' } }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso audio (es. /Audio/vittoria.mp3) o clicca Sfoglia..."
                      value={state.gioco5.audioCoppa || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioCoppa: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                    />
                  )}
                  {state.gioco5.audioCoppa && (
                    <button
                      type="button"
                      onClick={() => togglePreviewAudio(state.gioco5.audioCoppa!)}
                      className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                        previewAudioUrl === state.gioco5.audioCoppa
                          ? 'bg-red-500 text-white font-black'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {previewAudioUrl === state.gioco5.audioCoppa ? '⏸ Ferma' : '▶ Ascolta'}
                    </button>
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 rounded cursor-pointer shrink-0 text-center">
                    🎵 Sfoglia
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, audioCoppa: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>

              {/* 3. Video Spiegazione Box 5 (Opzionale) */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Video Spiegazione Box 5 (Opzionale):
                </label>
                <div className="flex items-center gap-2 bg-[#141417] p-1.5 rounded-lg border border-white/5">
                  {state.gioco5.videoSpiegazione?.startsWith('data:') || state.gioco5.videoSpiegazione?.startsWith('idb://') ? (
                    <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white">
                      <span className="text-emerald-400 font-medium truncate max-w-[200px]">
                        🎬 {formatBase64Info(state.gioco5.videoSpiegazione)?.name || 'Video Caricato'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setState(prev => ({
                          ...prev,
                          gioco5: { ...prev.gioco5, videoSpiegazione: '' }
                        }))}
                        className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-[10px] bg-transparent border-0"
                      >
                        Rimuovi
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Percorso o URL video spiegazione (es. /Video/spiegazione_box5.mp4)..."
                      value={state.gioco5.videoSpiegazione || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, videoSpiegazione: val } }));
                      }}
                      className="flex-1 bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-red-500"
                    />
                  )}
                  <label className="px-2.5 py-1 text-[10px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                    🎬 Sfoglia
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) =>
                        handleFileUpload(e, (base64) =>
                          setState(prev => ({ ...prev, gioco5: { ...prev.gioco5, videoSpiegazione: base64 } }))
                        )
                      }
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Impostazioni Titolo, Sottotitolo e Domande */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  Titolo Schermata:
                </label>
                <input
                  type="text"
                  value={state.gioco5?.titolo || ''}
                  onChange={(e) => setState((prev) => ({ ...prev, gioco5: { ...prev.gioco5, titolo: e.target.value } }))}
                  placeholder="GIOCO 5 - Finale a Squadre"
                  className="w-full bg-[#141417] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                />
              </div>

              <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  Sottotitolo / Regole Rapide:
                </label>
                <input
                  type="text"
                  value={state.gioco5?.sottotitolo || ''}
                  onChange={(e) => setState((prev) => ({ ...prev, gioco5: { ...prev.gioco5, sottotitolo: e.target.value } }))}
                  placeholder="Sfida ad eliminazione diretta con il dado"
                  className="w-full bg-[#141417] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                />
              </div>

              <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  Numero Domande Totali:
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={state.gioco5?.numeroDomande || 15}
                  onChange={(e) => setState((prev) => ({ ...prev, gioco5: { ...prev.gioco5, numeroDomande: parseInt(e.target.value, 10) || 15 } }))}
                  className="w-full bg-[#141417] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                />
              </div>

              <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  Note per il Presentatore:
                </label>
                <input
                  type="text"
                  value={state.gioco5?.notePresentatore || ''}
                  onChange={(e) => setState((prev) => ({ ...prev, gioco5: { ...prev.gioco5, notePresentatore: e.target.value } }))}
                  placeholder="Note, suggerimenti o promemoria..."
                  className="w-full bg-[#141417] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                />
              </div>
            </div>

            {/* Tabella Domande Finale (Presente, Passato, Futuro) */}
            <div className={`bg-white/5 rounded-xl border border-white/5 transition-all ${box5DomandeCollapsed ? 'px-4 py-3' : 'p-4 space-y-4'}`}>
              <div
                onClick={() => setBox5DomandeCollapsed((prev) => !prev)}
                className="flex items-center justify-between flex-wrap gap-2 cursor-pointer select-none"
              >
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>📋</span> Domande Finale a Squadre
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-white/10 text-slate-300 border border-white/10">
                      {(state.gioco5?.domande || []).length} domande
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Tabella delle domande per il relatore (stampata nel PDF di riepilogo, nascosta nello schermo pubblico delle squadre).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setBox5DomandeCollapsed(false);
                      setState((prev) => {
                        const currentDomande = prev.gioco5?.domande || [];
                        const nextNum = currentDomande.length + 1;
                        const defaultTempo: TempoDomandaGioco5 =
                          nextNum % 3 === 1 ? 'presente' : nextNum % 3 === 2 ? 'passato' : 'futuro';
                        const newDomande: Gioco5DomandaItem[] = [
                          ...currentDomande,
                          { numero: nextNum, tempo: defaultTempo, testo: '', risposta: '' },
                        ];
                        return {
                          ...prev,
                          gioco5: {
                            ...prev.gioco5,
                            numeroDomande: Math.max(prev.gioco5?.numeroDomande || 15, newDomande.length),
                            domande: newDomande,
                          },
                        };
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow transition-all cursor-pointer"
                  >
                    <span>+</span> Aggiungi Domanda
                  </button>
                  <button
                    type="button"
                    aria-expanded={!box5DomandeCollapsed}
                    onClick={(e) => {
                      e.stopPropagation();
                      setBox5DomandeCollapsed((prev) => !prev);
                    }}
                    title={box5DomandeCollapsed ? 'Espandi Elenco Domande Finale' : 'Riduci Elenco Domande Finale'}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
                      box5DomandeCollapsed
                        ? 'bg-white/10 hover:bg-white/15 text-white border-white/20'
                        : 'bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border-white/10'
                    }`}
                  >
                    {box5DomandeCollapsed ? '▼ Espandi' : '▲ Riduci'}
                  </button>
                </div>
              </div>

              {/* Table */}
              {!box5DomandeCollapsed && (
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-xs text-slate-200">
                  <thead className="bg-[#141417] text-slate-400 uppercase text-[10px] tracking-wider border-b border-white/10">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-12 font-black">#</th>
                      <th className="py-2.5 px-3 text-center w-36 font-black">Tempo</th>
                      <th className="py-2.5 px-3 font-black">Testo Domanda</th>
                      <th className="py-2.5 px-3 font-black w-64">Risposta</th>
                      <th className="py-2.5 px-2 text-center w-14 font-black">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 bg-[#1a1a20]/60">
                    {(state.gioco5?.domande || []).map((dom, dIdx) => (
                      <tr key={dIdx} className="hover:bg-white/5 transition-colors">
                        <td className="py-2 px-3 text-center font-bold text-slate-400">
                          {dom.numero || dIdx + 1}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <select
                            value={dom.tempo}
                            onChange={(e) => {
                              const val = e.target.value as TempoDomandaGioco5;
                              setState((prev) => {
                                const newDomande = [...(prev.gioco5?.domande || [])];
                                newDomande[dIdx] = { ...newDomande[dIdx], tempo: val };
                                return { ...prev, gioco5: { ...prev.gioco5, domande: newDomande } };
                              });
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer focus:outline-none ${
                              dom.tempo === 'passato'
                                ? 'bg-sky-950/80 border-sky-500/50 text-sky-300'
                                : dom.tempo === 'futuro'
                                ? 'bg-amber-950/80 border-amber-500/50 text-amber-300'
                                : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                            }`}
                          >
                            <option value="presente" className="bg-slate-900 text-emerald-300">Presente</option>
                            <option value="passato" className="bg-slate-900 text-sky-300">Passato</option>
                            <option value="futuro" className="bg-slate-900 text-amber-300">Futuro</option>
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={dom.testo}
                            placeholder={`Testo domanda #${dom.numero || dIdx + 1}...`}
                            onChange={(e) => {
                              const val = e.target.value;
                              setState((prev) => {
                                const newDomande = [...(prev.gioco5?.domande || [])];
                                newDomande[dIdx] = { ...newDomande[dIdx], testo: val };
                                return { ...prev, gioco5: { ...prev.gioco5, domande: newDomande } };
                              });
                            }}
                            className="w-full bg-[#141417] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-red-500"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={dom.risposta}
                            placeholder="Risposta esatta..."
                            onChange={(e) => {
                              const val = e.target.value;
                              setState((prev) => {
                                const newDomande = [...(prev.gioco5?.domande || [])];
                                newDomande[dIdx] = { ...newDomande[dIdx], risposta: val };
                                return { ...prev, gioco5: { ...prev.gioco5, domande: newDomande } };
                              });
                            }}
                            className="w-full bg-[#141417] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold text-amber-200 focus:outline-none focus:border-amber-500"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setState((prev) => {
                                const newDomande = (prev.gioco5?.domande || [])
                                  .filter((_, idx) => idx !== dIdx)
                                  .map((d, idx) => ({ ...d, numero: idx + 1 }));
                                return { ...prev, gioco5: { ...prev.gioco5, domande: newDomande } };
                              });
                            }}
                            className="w-6 h-6 rounded-md bg-red-600/20 hover:bg-red-600/40 text-red-300 border border-red-500/30 text-xs font-bold inline-flex items-center justify-center transition-all cursor-pointer"
                            title="Elimina domanda"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    ))}
                    {(!state.gioco5?.domande || state.gioco5.domande.length === 0) && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-slate-500 italic">
                          Nessuna domanda inserita. Clicca su "+ Aggiungi Domanda" per iniziare.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              )}
            </div>

            {/* ==================== BOX 5 — STEP #2: TITOLI DI CODA ==================== */}
            <div className={`bg-gradient-to-br from-[#14151f] to-[#0f1018] rounded-2xl border border-amber-500/35 shadow-xl transition-all ${box5TitoliCodaCollapsed ? 'px-5 py-3.5' : 'p-5 space-y-5'}`}>
              <div
                onClick={() => setBox5TitoliCodaCollapsed((prev) => !prev)}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none ${
                  box5TitoliCodaCollapsed ? '' : 'border-b border-amber-500/20 pb-3.5'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-lg shrink-0">
                    🎬
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-amber-200 uppercase tracking-wider flex items-center gap-2 flex-wrap">
                      <span>STEP #2 — Titoli di Coda</span>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30">
                        BOX 5 • #2
                      </span>
                      {box5TitoliCodaCollapsed && (
                        <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-white/10 text-slate-300 border border-white/10 normal-case tracking-normal">
                          {titoliDiCodaData.modalita === 'video'
                            ? 'Modalità Video'
                            : `Automatici • ${(titoliDiCodaData.sezioni || []).length} sezioni`}
                        </span>
                      )}
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Riprodotto dopo lo Scontro Finale (#1): genera automaticamente i titoli di coda scorrevoli dal Setup oppure carica un video già pronto.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 flex-wrap">
                  {/* Switch Modalità: Automatico vs Video */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1.5 bg-black/40 p-1 rounded-xl border border-white/10"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setBox5TitoliCodaCollapsed(false);
                        updateTitoliDiCoda((prev) => ({ ...prev, modalita: 'auto' }));
                      }}
                      className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                        titoliDiCodaData.modalita !== 'video'
                          ? 'bg-amber-500 text-black shadow-md shadow-amber-500/25'
                          : 'text-white/60 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <span>✨</span>
                      <span>Titoli Automatici</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setBox5TitoliCodaCollapsed(false);
                        updateTitoliDiCoda((prev) => ({ ...prev, modalita: 'video' }));
                      }}
                      className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                        titoliDiCodaData.modalita === 'video'
                          ? 'bg-amber-500 text-black shadow-md shadow-amber-500/25'
                          : 'text-white/60 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <span>🎬</span>
                      <span>Video (.mp4)</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-expanded={!box5TitoliCodaCollapsed}
                    onClick={(e) => {
                      e.stopPropagation();
                      setBox5TitoliCodaCollapsed((prev) => !prev);
                    }}
                    title={box5TitoliCodaCollapsed ? 'Espandi Titoli di Coda' : 'Riduci Titoli di Coda'}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
                      box5TitoliCodaCollapsed
                        ? 'bg-white/10 hover:bg-white/15 text-white border-white/20'
                        : 'bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border-white/10'
                    }`}
                  >
                    {box5TitoliCodaCollapsed ? '▼ Espandi' : '▲ Riduci'}
                  </button>
                </div>
              </div>

              {!box5TitoliCodaCollapsed && (
                titoliDiCodaData.modalita === 'video' ? (
                /* MODALITÀ VIDEO PERSONALIZZATO */
                <div className="bg-black/30 p-4 rounded-xl border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                      🎬 File Video Titoli di Coda (.mp4 / .mov / .webm)
                    </label>
                    <span className="text-[10px] text-white/40">Riprodotto a schermo intero con controlli sul relatore</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#14141a] p-2 rounded-lg border border-white/10">
                    {titoliDiCodaData.videoUrl?.startsWith('data:') || titoliDiCodaData.videoUrl?.startsWith('idb://') ? (
                      <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                        <span className="text-emerald-300 font-medium truncate max-w-[260px]">
                          {(() => {
                            const info = formatBase64Info(titoliDiCodaData.videoUrl || '');
                            return info ? `${info.label}: ${info.name} (${info.size})` : 'Video caricato';
                          })()}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateTitoliDiCoda((prev) => ({ ...prev, videoUrl: '' }))}
                          className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-xs bg-transparent border-0 ml-2"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="Percorso video (es. /Video/titoli_di_coda.mp4)..."
                        value={titoliDiCodaData.videoUrl || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateTitoliDiCoda((prev) => ({ ...prev, videoUrl: val }));
                        }}
                        className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                      />
                    )}
                    <label className="px-3 py-1.5 text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 rounded cursor-pointer shrink-0 text-center transition-all">
                      🎬 Sfoglia Video
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFileUpload(e, (base64) =>
                            updateTitoliDiCoda((prev) => ({ ...prev, videoUrl: base64 }))
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              ) : (
                /* MODALITÀ TITOLI AUTOMATICI (GENERATI DAL VIVO SENZA POST-PRODUZIONE) */
                <div className="space-y-4">
                  {/* Intestazione & Velocità */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-bold text-slate-300">Titolo Principale</label>
                      <input
                        type="text"
                        placeholder="es. IMPERIO VIII"
                        value={titoliDiCodaData.titolo || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateTitoliDiCoda((prev) => ({ ...prev, titolo: val }));
                        }}
                        className="bg-black/40 border border-white/15 rounded-lg px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-bold text-slate-300">Sottotitolo</label>
                      <input
                        type="text"
                        placeholder="es. TITOLI DI CODA"
                        value={titoliDiCodaData.sottotitolo || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateTitoliDiCoda((prev) => ({ ...prev, sottotitolo: val }));
                        }}
                        className="bg-black/40 border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-bold text-slate-300">Velocità Scorrimento</label>
                      <div className="grid grid-cols-3 gap-1 bg-black/40 p-1 rounded-lg border border-white/15">
                        {([
                          { id: 'lenta', label: '🐢 Lenta' },
                          { id: 'normale', label: '🎬 Normale' },
                          { id: 'veloce', label: '⚡ Veloce' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateTitoliDiCoda((prev) => ({ ...prev, velocita: opt.id }))}
                            className={`py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                              (titoliDiCodaData.velocita || 'normale') === opt.id
                                ? 'bg-amber-500 text-black shadow'
                                : 'text-white/60 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Sfondo (Nero o Immagine Personalizzata) & Musica di Sottofondo */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Sfondo */}
                    <div className="bg-black/30 p-3.5 rounded-xl border border-white/10 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                          🖼️ Sfondo (opzionale)
                        </label>
                        <span className="text-[10px] text-white/45">
                          {titoliDiCodaData.sfondo ? 'Immagine attiva' : 'Vuoto = Nero cinematografico'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 bg-[#14141a] p-2 rounded-lg border border-white/10">
                        {titoliDiCodaData.sfondo?.startsWith('data:') || titoliDiCodaData.sfondo?.startsWith('idb://') ? (
                          <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                            <span className="text-amber-300 font-medium truncate max-w-[180px]">
                              {formatBase64Info(titoliDiCodaData.sfondo)?.name || 'Immagine caricata'}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateTitoliDiCoda((prev) => ({ ...prev, sfondo: '' }))}
                              className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-xs bg-transparent border-0"
                            >
                              Torna al Nero
                            </button>
                          </div>
                        ) : (
                          <input
                            type="text"
                            placeholder="Lascia vuoto per sfondo nero, oppure inserisci immagine..."
                            value={titoliDiCodaData.sfondo || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateTitoliDiCoda((prev) => ({ ...prev, sfondo: val }));
                            }}
                            className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                          />
                        )}
                        <label className="px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 transition-all">
                          🖼️ Sfoglia
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleFileUpload(e, (base64) =>
                                updateTitoliDiCoda((prev) => ({ ...prev, sfondo: base64 }))
                              )
                            }
                          />
                        </label>
                      </div>
                      {titoliDiCodaData.sfondo && (
                        <div className="flex items-center gap-3 pt-1">
                          <img
                            src={assetUrl(titoliDiCodaData.sfondo)}
                            alt="Anteprima sfondo titoli"
                            className="w-20 h-11 rounded object-cover border border-white/15 shrink-0"
                          />
                          <div className="flex-1 space-y-1">
                            <div className="flex items-center justify-between text-[10px] text-white/60">
                              <span>Oscuramento sfondo (leggibilità scritte)</span>
                              <span className="font-mono font-bold text-amber-300">{titoliDiCodaData.oscuramentoSfondo ?? 60}%</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={90}
                              step={5}
                              value={titoliDiCodaData.oscuramentoSfondo ?? 60}
                              onChange={(e) =>
                                updateTitoliDiCoda((prev) => ({
                                  ...prev,
                                  oscuramentoSfondo: Number(e.target.value),
                                }))
                              }
                              className="w-full accent-amber-400 cursor-pointer"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Musica di sottofondo */}
                    <div className="bg-black/30 p-3.5 rounded-xl border border-white/10 space-y-2.5 flex flex-col justify-between">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                            🎵 Musica di Sottofondo (opzionale)
                          </label>
                          <span className="text-[10px] text-white/45">Parte con i titoli e sfuma al termine</span>
                        </div>
                        <div className="flex items-center gap-2 bg-[#14141a] p-2 rounded-lg border border-white/10">
                          {titoliDiCodaData.audioUrl?.startsWith('data:') || titoliDiCodaData.audioUrl?.startsWith('idb://') ? (
                            <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                              <span className="text-emerald-300 font-medium truncate max-w-[180px]">
                                {formatBase64Info(titoliDiCodaData.audioUrl)?.name || 'Audio caricato'}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateTitoliDiCoda((prev) => ({ ...prev, audioUrl: '' }))}
                                className="text-red-400 hover:text-red-300 font-semibold cursor-pointer text-xs bg-transparent border-0"
                              >
                                Rimuovi
                              </button>
                            </div>
                          ) : (
                            <input
                              type="text"
                              placeholder="Percorso audio (es. /Audio/stacchetto/...)..."
                              value={titoliDiCodaData.audioUrl || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateTitoliDiCoda((prev) => ({ ...prev, audioUrl: val }));
                              }}
                              className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                            />
                          )}
                          <label className="px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 transition-all">
                            📁 Sfoglia
                            <input
                              type="file"
                              accept="audio/*"
                              className="hidden"
                              onChange={(e) =>
                                handleFileUpload(e, (base64) =>
                                  updateTitoliDiCoda((prev) => ({ ...prev, audioUrl: base64 }))
                                )
                              }
                            />
                          </label>
                        </div>
                      </div>
                      {titoliDiCodaData.audioUrl && (
                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => toggleNadiaAudio(titoliDiCodaData.audioUrl || '')}
                            className={`px-3 py-1 text-xs font-bold rounded-lg border flex items-center gap-1.5 transition-all cursor-pointer ${
                              nadiaAudioPlaying && currentNadiaAudioSrc === titoliDiCodaData.audioUrl
                                ? 'bg-red-500/20 border-red-500 text-red-300 animate-pulse'
                                : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                            }`}
                          >
                            {nadiaAudioPlaying && currentNadiaAudioSrc === titoliDiCodaData.audioUrl ? '⏹ Interrompi' : '▶ Ascolta Audio'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Lista Collaboratori / Sezioni */}
                  <div className="bg-black/30 p-4 rounded-xl border border-white/10 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                          👥 Collaboratori & Ringraziamenti ({(titoliDiCodaData.sezioni || []).length} sezioni)
                        </div>
                        <p className="text-[11px] text-white/45 mt-0.5">
                          Inserisci il ruolo/titolo a sinistra e i nomi a destra (uno per riga andando a capo). Le sezioni vuote vengono saltate in automatico.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateTitoliDiCoda((prev) => ({
                            ...prev,
                            sezioni: [
                              ...(prev.sezioni || []),
                              { id: `tc_${Date.now()}`, ruolo: '', nomi: '' },
                            ],
                          }))
                        }
                        className="px-3 py-1.5 text-xs font-black bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 rounded-lg transition-all cursor-pointer"
                      >
                        + Aggiungi Sezione
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {(titoliDiCodaData.sezioni || []).map((sec, sIdx) => (
                        <div
                          key={sec.id || sIdx}
                          className="grid grid-cols-1 md:grid-cols-[240px_1fr_auto] gap-2.5 items-start bg-[#14141c] p-3 rounded-xl border border-white/10"
                        >
                          <div className="flex flex-col gap-1">
                            <span className="text-[10px] font-bold text-amber-300/80 uppercase">Ruolo / Categoria</span>
                            <input
                              type="text"
                              placeholder="es. IDEAZIONE & REGIA"
                              value={sec.ruolo}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateTitoliDiCoda((prev) => {
                                  const next = [...(prev.sezioni || [])];
                                  next[sIdx] = { ...next[sIdx], ruolo: val };
                                  return { ...prev, sezioni: next };
                                });
                              }}
                              className="w-full bg-black/50 border border-white/15 rounded-lg px-2.5 py-2 text-xs font-bold text-amber-100 placeholder:text-white/25 focus:outline-none focus:border-amber-400"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="text-[10px] font-bold text-white/50 uppercase">Nomi (uno per riga)</span>
                            <textarea
                              rows={Math.max(2, Math.min(6, (sec.nomi || '').split('\n').length))}
                              placeholder={'Mario Rossi\nLuca Bianchi\nGiulia Verdi'}
                              value={sec.nomi}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateTitoliDiCoda((prev) => {
                                  const next = [...(prev.sezioni || [])];
                                  next[sIdx] = { ...next[sIdx], nomi: val };
                                  return { ...prev, sezioni: next };
                                });
                              }}
                              className="w-full bg-black/50 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white placeholder:text-white/25 focus:outline-none focus:border-amber-400 leading-relaxed resize-y"
                            />
                          </div>
                          <div className="flex md:flex-col items-center gap-1 pt-0 md:pt-5">
                            <button
                              type="button"
                              disabled={sIdx === 0}
                              onClick={() =>
                                updateTitoliDiCoda((prev) => {
                                  if (sIdx === 0) return prev;
                                  const next = [...(prev.sezioni || [])];
                                  [next[sIdx - 1], next[sIdx]] = [next[sIdx], next[sIdx - 1]];
                                  return { ...prev, sezioni: next };
                                })
                              }
                              className="w-7 h-7 rounded-md bg-white/5 hover:bg-white/15 disabled:opacity-25 text-white/70 text-xs font-bold flex items-center justify-center cursor-pointer"
                              title="Sposta su"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={sIdx === (titoliDiCodaData.sezioni || []).length - 1}
                              onClick={() =>
                                updateTitoliDiCoda((prev) => {
                                  const next = [...(prev.sezioni || [])];
                                  if (sIdx >= next.length - 1) return prev;
                                  [next[sIdx + 1], next[sIdx]] = [next[sIdx], next[sIdx + 1]];
                                  return { ...prev, sezioni: next };
                                })
                              }
                              className="w-7 h-7 rounded-md bg-white/5 hover:bg-white/15 disabled:opacity-25 text-white/70 text-xs font-bold flex items-center justify-center cursor-pointer"
                              title="Sposta giù"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateTitoliDiCoda((prev) => ({
                                  ...prev,
                                  sezioni: (prev.sezioni || []).filter((_, idx) => idx !== sIdx),
                                }))
                              }
                              className="w-7 h-7 rounded-md bg-red-600/20 hover:bg-red-600/40 text-red-300 border border-red-500/30 text-xs font-bold flex items-center justify-center cursor-pointer"
                              title="Elimina sezione"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Frase Conclusiva Finale */}
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold text-slate-300">
                      ✨ Frase Finale (resta centrata sullo schermo al termine dello scorrimento)
                    </label>
                    <input
                      type="text"
                      placeholder="es. GRAZIE A TUTTI PER AVER PARTECIPATO!"
                      value={titoliDiCodaData.fraseFinale || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateTitoliDiCoda((prev) => ({ ...prev, fraseFinale: val }));
                      }}
                      className="bg-black/40 border border-white/15 rounded-lg px-3 py-2 text-xs font-bold text-amber-200 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              )
              )}
            </div>
                          </>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* BOX PUNTEGGI — Impostazioni dei Punteggi */}
        <div className={collapsedSections.punteggi ? '' : 'pt-2'}>
          <div
            className={`bg-[#1c1c21] rounded-2xl border border-white/10 flex flex-col shadow-lg transition-all ${
              collapsedSections.punteggi ? 'px-6 py-4' : 'p-6 gap-5'
            }`}
          >
            <div
              onClick={() => toggleSectionCollapsed('punteggi')}
              className={`flex items-center justify-between gap-2 cursor-pointer select-none ${
                collapsedSections.punteggi ? '' : 'border-b border-white/10 pb-4'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-400 font-extrabold flex items-center justify-center text-sm shadow-inner shrink-0">
                  🏆
                </span>
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    IMPOSTAZIONI PUNTEGGI — Tabellone e Classifica
                  </h3>
                  <p className="text-xs text-slate-400">
                    Configura l'aspetto estetico, i nomi delle tre squadre e l'icona per i bonus.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  Punteggi
                </span>
                {renderSectionToggleButton('punteggi', 'Impostazioni Punteggi')}
              </div>
            </div>

            {!collapsedSections.punteggi && (
              <>
            {/* Sfondo Classifica */}
            <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <span>🖼️ Sfondo Classifica</span>
                <span className="text-[10px] text-slate-500 font-normal normal-case">(Immagine per il tabellone generale dei punti)</span>
              </div>
              <div className="flex items-center gap-3 bg-[#141417] p-2.5 rounded-lg border border-white/5">
                {state.punteggi?.sfondo?.startsWith('data:') || state.punteggi?.sfondo?.startsWith('idb://') ? (
                  <div className="flex-1 flex items-center justify-between bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white">
                    <span className="text-emerald-400 font-medium truncate max-w-[200px] sm:max-w-xs">
                      {(() => {
                        const info = formatBase64Info(state.punteggi.sfondo);
                        return info ? `${info.label}: ${info.name} (${info.size})` : 'File caricato';
                      })()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({
                        ...prev,
                        punteggi: { ...(prev.punteggi || { nomiSquadre: ['', '', ''] }), sfondo: '' }
                      }))}
                      className="text-red-400 hover:text-red-300 font-semibold cursor-pointer ml-2 text-[11px] bg-transparent border-0"
                    >
                      Rimuovi
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    placeholder="Percorso URL / immagine di sfondo per il tabellone dei punteggi..."
                    value={state.punteggi?.sfondo || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setState((prev) => ({
                        ...prev,
                        punteggi: { ...(prev.punteggi || { nomiSquadre: ['', '', ''] }), sfondo: val }
                      }));
                    }}
                    className="flex-1 bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-500"
                  />
                )}
                <label className="px-3 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-white rounded cursor-pointer shrink-0 text-center">
                  🖼️ Sfoglia
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      handleFileUpload(e, (base64) =>
                        setState((prev) => ({
                          ...prev,
                          punteggi: { ...(prev.punteggi || { nomiSquadre: ['', '', ''] }), sfondo: base64 }
                        }))
                      )
                    }
                  />
                </label>
              </div>
            </div>

            {/* Nomi delle Squadre */}
            <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                👥 Nomi delle Squadre
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[0, 1, 2].map((idx) => {
                  const colors = [
                    { border: 'focus:border-red-500', label: 'Squadra 1 (Rossa)', placeholder: 'SQUADRA 1' },
                    { border: 'focus:border-blue-500', label: 'Squadra 2 (Blu)', placeholder: 'SQUADRA 2' },
                    { border: 'focus:border-green-500', label: 'Squadra 3 (Verde)', placeholder: 'SQUADRA 3' }
                  ];
                  return (
                    <div key={idx} className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-medium text-slate-400">{colors[idx].label}</label>
                      <input
                        type="text"
                        placeholder={colors[idx].placeholder}
                        value={state.punteggi?.nomiSquadre?.[idx] || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setState((prev) => {
                            const current = prev.punteggi || { nomiSquadre: ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'] };
                            const updatedNames = [...(current.nomiSquadre || ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'])];
                            updatedNames[idx] = val;
                            return {
                              ...prev,
                              punteggi: { ...current, nomiSquadre: updatedNames }
                            };
                          });
                        }}
                        className={`bg-[#141417] border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none ${colors[idx].border} transition-colors`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4 Bonus Standard Emojis */}
            <div className="bg-white/5 p-5 rounded-xl border border-white/5 space-y-4">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex flex-col gap-1">
                <span className="flex items-center gap-1.5">🎁 I 4 Bonus di Gioco Standard (Emoji)</span>
                <span className="text-[10px] text-slate-500 font-normal normal-case">I bonus sono unificati con emoji fisse utilizzate automaticamente in tutti i giochi e nella Classifica Generale:</span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { key: 'dado', label: '1. Dado', emoji: '🎲', desc: 'Bonus Dado' },
                  { key: 'switch', label: '2. Switch', emoji: '🔄', desc: 'Bonus Switch' },
                  { key: 'arco', label: '3. Arco', emoji: '🏹', desc: 'Bonus Arco' },
                  { key: 'scudo', label: '4. Scudo', emoji: '🛡️', desc: 'Bonus Scudo' },
                ].map(({ label, emoji, desc }, idx) => (
                  <div key={idx} className="bg-[#141417] p-4 rounded-xl border border-white/10 flex flex-col items-center justify-center text-center space-y-2">
                    <span className="text-4xl">{emoji}</span>
                    <span className="text-xs font-bold text-white">{label}</span>
                    <span className="text-[10px] text-slate-400">{desc}</span>
                  </div>
                ))}
              </div>
            </div>
              </>
            )}

          </div>
        </div>

      </main>

      <EditionsManagerModal
        isOpen={editionsModalOpen}
        initialView={editionsModalInitialView}
        editions={editions}
        activeEditionId={activeEditionId}
        rootDir={editionsRootDir}
        busyAction={editionsBusyAction}
        onClose={() => setEditionsModalOpen(false)}
        onActivate={handleActivateEdition}
        onCreate={handleCreateEdition}
        onDuplicate={handleDuplicateEdition}
        onUpdateMeta={handleUpdateEditionMeta}
        onDelete={handleDeleteEdition}
        onPruneMedia={handlePruneEditionMedia}
        onExportPackage={handleExportEditionPackage}
        onImportPackage={handleImportEditionPackage}
        onOpenFolder={handleOpenEditionsFolder}
      />
      <GameSlotPickerModal
        isOpen={gamePickerState.open}
        mode={gamePickerState.mode}
        targetBoxNum={gamePickerState.targetBoxNum}
        currentSlot={
          gamePickerState.targetSlotId
            ? gameSlots.find((s) => s.id === gamePickerState.targetSlotId) || null
            : null
        }
        onClose={() => setGamePickerState({ open: false, mode: 'add' })}
        onConfirm={handleConfirmGamePicker}
      />
    </div>
  );
}

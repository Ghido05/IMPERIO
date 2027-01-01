import { createDefaultFraseTempoItem, normalizeFraseTempoItem } from './fraseTempoUtils';
import type {
  Gioco1Question,
  Gioco2Question,
  Gioco3Question,
  Gioco4Setup,
  Gioco5Setup,
  QuizSetupState,
  TempoDomandaGioco5,
} from '../views/QuizSetupView';

export type GameModuleType =
  | 'nessuno'
  | 'classifiche'
  | 'password'
  | 'frase_tempo'
  | 'finale_squadre'
  | 'cruciverba'
  | 'custom_quiz'
  | 'battaglia_navale';

export interface CruciverbaWordEntry {
  parola: string;
  definizione?: string;
}

export interface CruciverbaLevelSetup {
  id: string;
  tema: string;
  sfondo?: string;
  parole: CruciverbaWordEntry[];
  notePresentatore?: string;
}

export interface CruciverbaSlotSetup {
  titolo?: string;
  sottotitolo?: string;
  sfondoGenerale?: string;
  videoSpiegazione?: string;
  sfondoSpiegazione?: string;
  audioSpiegazione?: string;
  audioTransizione?: string;
  selectedLevel?: number;
  livelli: CruciverbaLevelSetup[];
}

export type CustomQuizQuestionMode = 'multiple_choice' | 'open';

export interface CustomQuizQuestionItem {
  id: string;
  modalita: CustomQuizQuestionMode;
  domanda: string;
  categoria?: string;
  opzioni: [string, string, string, string]; // A, B, C, D (vuote = nascoste)
  rispostaCorrettaIdx: number; // 0..3 per scelta multipla
  rispostaAperta: string; // soluzione per domanda aperta
  indizi: string[]; // 0..4 indizi progressivi per domanda aperta
  mediaUrl?: string; // immagine, audio o video
  sfondo?: string;
  punti: number;
  timerSecondi: number; // 0 = disattivato
  notePresentatore?: string;
}

export interface CustomQuizSlotSetup {
  titolo?: string;
  sottotitolo?: string;
  regoleDescrizione?: string;
  sfondoGenerale?: string;
  videoSpiegazione?: string;
  sfondoSpiegazione?: string;
  audioSpiegazione?: string;
  audioTransizione?: string;
  puntiDefault: number;
  timerDefault: number;
  selectedQuestion?: number;
  domande: CustomQuizQuestionItem[];
}

export interface BattagliaNavaleMancheItem {
  id: string;
  domanda: string;
  categoria?: string;
  lista10: string[]; // posizioni 1..10 (1-5 Blu=2 colpi, 6-8 Verde=3 colpi, 9-10 Gialla=5 colpi)
  sfondo?: string;
  notePresentatore?: string;
}

export interface BattagliaNavaleSlotSetup {
  titolo?: string;
  sottotitolo?: string;
  sfondoGenerale?: string;
  videoSpiegazione?: string;
  sfondoSpiegazione?: string;
  audioSpiegazione?: string;
  audioTransizione?: string;
  submarinePoints: number;
  islandMinPoints: number;
  islandMaxPoints: number;
  islandCount: number;
  rockPenalty: number;
  rockCount: number;
  selectedManche?: number;
  manches: BattagliaNavaleMancheItem[];
}

export interface GameSlot {
  id: string;
  moduleType: GameModuleType;
  phase: 1 | 2 | 3;
  titolo: string;
  sottotitolo: string;
  data: any;
}

export interface GameModuleCatalogItem {
  id: string;
  moduleType: GameModuleType;
  group: 'classic' | 'extra' | 'custom_new';
  name: string;
  shortName: string;
  subtitle: string;
  description: string;
  emoji: string;
  accentColor: string;
  badgeClass: string;
  defaultPhase: 1 | 2 | 3;
  createData: (customTitle?: string) => any;
}

const DEFAULT_TRANSIZIONE = '/Audio/strumenti/0_1_2_3_4_5YO CONTIGO TU CONMIGO BREVE.mp3';

export function makeEmptyNessunoQuestion(tipo: 'canzone' | 'immagine' = 'canzone'): Gioco1Question {
  return {
    tipo,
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

export function makeEmptyClassificheQuestion(tipo: 'canzone' | 'immagine' = 'canzone'): Gioco2Question {
  return {
    tipo,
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

export function makeEmptyPasswordManche(): Gioco3Question {
  return {
    sfondo: '',
    musicaIntro: '',
    squadra1: [{ parola: '' }, { parola: '' }, { parola: '' }],
    squadra2: [{ parola: '' }, { parola: '' }, { parola: '' }],
    squadra3: [{ parola: '' }, { parola: '' }, { parola: '' }],
    parolaBomba: '',
    paroleNulle: ['', ''],
    suggerimenti: Array(14).fill(''),
    bussolotti: {
      immagine_premio: '',
      immagine_premio_squadra1: 'dado',
      immagine_premio_squadra2: 'dado',
      immagine_premio_squadra3: 'dado',
      schede_2_posto: ['bonus', 'vuoto', 'vuoto'],
      schede_3_posto: ['vuoto', 'vuoto', 'vuoto', 'vuoto', 'bonus'],
    },
    notePresentatore: '',
  };
}

export function createEmptyCruciverbaLevel(idx = 1): CruciverbaLevelSetup {
  return {
    id: `cruc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    tema: `LIVELLO ${idx}`,
    sfondo: '',
    parole: [
      { parola: '', definizione: '' },
      { parola: '', definizione: '' },
      { parola: '', definizione: '' },
    ],
    notePresentatore: '',
  };
}

export function createEmptyCustomQuizQuestion(
  modalita: CustomQuizQuestionMode = 'multiple_choice',
  punti = 1000,
  timerSecondi = 0
): CustomQuizQuestionItem {
  return {
    id: `cq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    modalita,
    domanda: '',
    categoria: '',
    opzioni: ['', '', '', ''],
    rispostaCorrettaIdx: 0,
    rispostaAperta: '',
    indizi: ['', '', ''],
    mediaUrl: '',
    sfondo: '',
    punti,
    timerSecondi,
    notePresentatore: '',
  };
}

export function createEmptyBattagliaNavaleManche(): BattagliaNavaleMancheItem {
  return {
    id: `bn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    domanda: '',
    categoria: '',
    lista10: ['', '', '', '', '', '', '', '', '', ''],
    sfondo: '',
    notePresentatore: '',
  };
}

export function createDefaultSlotData(
  moduleType: GameModuleType,
  opts?: {
    title?: string;
    subtitle?: string;
    customMode?: CustomQuizQuestionMode;
    puntiDefault?: number;
    timerDefault?: number;
    withSharedDefaults?: boolean;
  }
): any {
  const shared = opts?.withSharedDefaults !== false;
  if (moduleType === 'nessuno') {
    const questions: Record<number, Gioco1Question> = {};
    for (let i = 1; i <= 10; i++) {
      questions[i] = makeEmptyNessunoQuestion(i % 2 === 1 ? 'canzone' : 'immagine');
    }
    return {
      titolo: opts?.title || 'Il mio nome è nessuno',
      sottotitolo: opts?.subtitle || 'Musica & Immagini',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: shared ? '/Mappa/spiegazione_box1_ambientazione.jpg' : '',
      audioSpiegazione: shared ? '/Audio/Spiegazioni/Spiegazione_box1.mp3' : '',
      audioTransizione: shared ? DEFAULT_TRANSIZIONE : '',
      sfondoGenerale: shared ? '/Icone/sfondi/sfondo_box1_foresta_musicale.jpg' : '',
      questions,
    };
  }
  if (moduleType === 'classifiche') {
    const questions: Record<number, Gioco2Question> = {};
    for (let i = 1; i <= 6; i++) {
      questions[i] = makeEmptyClassificheQuestion(i % 2 === 1 ? 'canzone' : 'immagine');
    }
    return {
      titolo: opts?.title || 'Classifiche',
      sottotitolo: opts?.subtitle || 'Classifica & Classifica Musicale',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: shared ? '/Audio/Spiegazioni/Spiegazione_box2.mp3' : '',
      audioTransizione: shared ? DEFAULT_TRANSIZIONE : '',
      sfondoGenerale: shared ? '/Icone/sfondi/sfondo_box2_cristalli.jpg' : '',
      questions,
    };
  }
  if (moduleType === 'password') {
    return {
      titolo: opts?.title || 'Password & Bussolotti',
      sottotitolo: opts?.subtitle || 'Sfida a Squadre & Bussolotti',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: shared ? '/Icone/sfondi/sfondo_box3_forzieri.jpg' : '',
      audioSpiegazione: shared ? '/Audio/Spiegazioni/Spiegazione_box3.mp3' : '',
      audioTransizione: shared ? DEFAULT_TRANSIZIONE : '',
      sfondoGenerale: '',
      questions: {
        1: makeEmptyPasswordManche(),
        2: makeEmptyPasswordManche(),
        3: makeEmptyPasswordManche(),
      },
    };
  }
  if (moduleType === 'frase_tempo') {
    return {
      titolo: opts?.title || 'Frase Tempo',
      sottotitolo: opts?.subtitle || 'Corsa contro il Cronometro',
      videoSpiegazione: '',
      sfondoSpiegazione: shared ? '/Icone/sfondi/sfondo_box4_orologi_tempo.jpg' : '',
      audioSpiegazione: shared ? '/Audio/Spiegazioni/Spiegazione_box4.mp3' : '',
      audioTransizione: shared ? DEFAULT_TRANSIZIONE : '',
      note: '',
      frasi: [createDefaultFraseTempoItem('')],
      sfondoGenerale: '',
    } satisfies Gioco4Setup;
  }
  if (moduleType === 'finale_squadre') {
    return {
      titolo: opts?.title || 'Finale a Squadre',
      sottotitolo: opts?.subtitle || 'Sfida con dado, omini sui cubi 3D e 4 bonus per squadra',
      videoSpiegazione: '',
      sfondoSpiegazione: shared ? '/Icone/sfondi/sfondo_box5_arena_acqua.jpg' : '',
      audioSpiegazione: shared ? '/Audio/Spiegazioni/Spiegazione_box5.mp3' : '',
      audioTransizione: shared ? DEFAULT_TRANSIZIONE : '',
      audioCoppa: '',
      sfondoGenerale: shared ? '/sfondo_finale_acqua.jpg' : '',
      numeroDomande: 15,
      domande: Array.from({ length: 15 }, (_, i) => ({
        numero: i + 1,
        tempo: (i % 3 === 0 ? 'presente' : i % 3 === 1 ? 'passato' : 'futuro') as TempoDomandaGioco5,
        testo: '',
        risposta: '',
      })),
      notePresentatore: '',
      titoliDiCoda: {
        modalita: 'auto',
        videoUrl: '',
        titolo: 'IMPERIO',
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
      },
    } satisfies Gioco5Setup;
  }
  if (moduleType === 'cruciverba') {
    return {
      titolo: opts?.title || 'Cruciverba',
      sottotitolo: opts?.subtitle || 'Griglia di Parole Crociate',
      sfondoGenerale: '',
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '',
      audioTransizione: shared ? DEFAULT_TRANSIZIONE : '',
      selectedLevel: 0,
      livelli: [createEmptyCruciverbaLevel(1)],
    } satisfies CruciverbaSlotSetup;
  }
  if (moduleType === 'battaglia_navale') {
    return {
      titolo: opts?.title || 'Battaglia Navale',
      sottotitolo: opts?.subtitle || 'Domande Liste & Caccia al Sottomarino',
      sfondoGenerale: '',
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '',
      audioTransizione: shared ? DEFAULT_TRANSIZIONE : '',
      submarinePoints: 7000,
      islandMinPoints: 1000,
      islandMaxPoints: 3000,
      islandCount: 30,
      rockPenalty: 1000,
      rockCount: 20,
      selectedManche: 0,
      manches: [createEmptyBattagliaNavaleManche()],
    } satisfies BattagliaNavaleSlotSetup;
  }
  const mode = opts?.customMode || 'multiple_choice';
  const puntiDefault = opts?.puntiDefault ?? 1000;
  const timerDefault = opts?.timerDefault ?? 0;
  return {
    titolo: opts?.title || (mode === 'multiple_choice' ? 'Quiz a Scelta Multipla' : 'Domande con Indizi & Pulsantiera'),
    sottotitolo: opts?.subtitle || (mode === 'multiple_choice' ? 'Sfida A / B / C / D' : 'Prenotazione e Soluzione'),
    regoleDescrizione:
      mode === 'multiple_choice'
        ? 'Prenotatevi con la pulsantiera e scegliete la risposta esatta tra le opzioni proposte sullo schermo.'
        : 'Ascoltate gli indizi progressivi, osservate eventuali contenuti multimediali e prenotatevi appena conoscete la risposta.',
    sfondoGenerale: '',
    videoSpiegazione: '',
    sfondoSpiegazione: '',
    audioSpiegazione: '',
    audioTransizione: shared ? DEFAULT_TRANSIZIONE : '',
    puntiDefault,
    timerDefault,
    selectedQuestion: 0,
    domande: [createEmptyCustomQuizQuestion(mode, puntiDefault, timerDefault)],
  } satisfies CustomQuizSlotSetup;
}

export const GAME_MODULE_CATALOG: GameModuleCatalogItem[] = [
  {
    id: 'nessuno',
    moduleType: 'nessuno',
    group: 'classic',
    name: 'Il mio nome è nessuno',
    shortName: 'Nessuno',
    subtitle: 'Musica & Immagini',
    description: 'Indovina la canzone da 5 strumenti audio oppure il soggetto dalla griglia a tasselli progressivi.',
    emoji: '🎵',
    accentColor: '#f59e0b',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    defaultPhase: 1,
    createData: (title) => createDefaultSlotData('nessuno', { title }),
  },
  {
    id: 'classifiche',
    moduleType: 'classifiche',
    group: 'classic',
    name: 'Classifiche',
    shortName: 'Classifiche',
    subtitle: 'Classifica & Classifica Musicale',
    description: '10 indizi a punteggio crescente oppure 7 tracce strumentali sovrapponibili per comporre un brano.',
    emoji: '📊',
    accentColor: '#3b82f6',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    defaultPhase: 1,
    createData: (title) => createDefaultSlotData('classifiche', { title }),
  },
  {
    id: 'password',
    moduleType: 'password',
    group: 'classic',
    name: 'Password & Bussolotti',
    shortName: 'Password',
    subtitle: 'Sfida a Squadre & Bussolotti',
    description: '3 manche a turni con griglia parole, parola bomba, suggerimenti e premiazione finale a Bussolotti.',
    emoji: '🗝️',
    accentColor: '#10b981',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    defaultPhase: 2,
    createData: (title) => createDefaultSlotData('password', { title }),
  },
  {
    id: 'frase_tempo',
    moduleType: 'frase_tempo',
    group: 'classic',
    name: 'Frase Tempo',
    shortName: 'Frase Tempo',
    subtitle: 'Corsa contro il Cronometro',
    description: 'Indovina la frase nascosta entro 30 secondi con punteggio decrescente e svelamento lettere.',
    emoji: '⏱️',
    accentColor: '#8b5cf6',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    defaultPhase: 2,
    createData: (title) => createDefaultSlotData('frase_tempo', { title }),
  },
  {
    id: 'finale_squadre',
    moduleType: 'finale_squadre',
    group: 'classic',
    name: 'Finale a Squadre (Termopili)',
    shortName: 'Finale',
    subtitle: 'Arena 3D, Dado, Bonus & Titoli di Coda',
    description: 'Scontro finale sui cubi 3D con dado, 4 bonus di squadra, domande presente/passato/futuro e Titoli di Coda.',
    emoji: '⚔️',
    accentColor: '#ef4444',
    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/30',
    defaultPhase: 3,
    createData: (title) => createDefaultSlotData('finale_squadre', { title }),
  },
  {
    id: 'cruciverba',
    moduleType: 'cruciverba',
    group: 'extra',
    name: 'Cruciverba',
    shortName: 'Cruciverba',
    subtitle: 'Parole Crociate Interattive',
    description: 'Griglia dinamica generata automaticamente dalle tue parole: digita lettere o svela parole intere per tema.',
    emoji: '🧩',
    accentColor: '#06b6d4',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    defaultPhase: 2,
    createData: (title) => createDefaultSlotData('cruciverba', { title }),
  },
  {
    id: 'battaglia_navale',
    moduleType: 'battaglia_navale',
    group: 'extra',
    name: 'Battaglia Navale',
    shortName: 'Battaglia Navale',
    subtitle: 'Domande Liste & Griglia 10×10',
    description: '10 opzioni stile Scalata dei Cristalli per guadagnare 2, 3 o 5 colpi sul tabellone 10×10: 1 sottomarino (+7.000), 30 isole, 20 scogli (-1.000 nascosti in un’isola) e 49 acqua.',
    emoji: '⚓',
    accentColor: '#0ea5e9',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    defaultPhase: 2,
    createData: (title) => createDefaultSlotData('battaglia_navale', { title }),
  },
  {
    id: 'custom_multiple_choice',
    moduleType: 'custom_quiz',
    group: 'custom_new',
    name: 'Nuovo Gioco: Quiz A / B / C / D',
    shortName: 'Quiz Multipla',
    subtitle: 'Scelta Multipla con Pulsantiera & Media',
    description: 'Crea un nuovo gioco a scelta multipla (2–4 opzioni) con immagine/audio/video, timer opzionale, punti liberi e pulsantiera.',
    emoji: '🎯',
    accentColor: '#f97316',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    defaultPhase: 1,
    createData: (title) =>
      createDefaultSlotData('custom_quiz', {
        title: title || 'Quiz a Scelta Multipla',
        subtitle: 'Sfida A / B / C / D',
        customMode: 'multiple_choice',
        puntiDefault: 1000,
        timerDefault: 0,
      }),
  },
  {
    id: 'custom_open_clues',
    moduleType: 'custom_quiz',
    group: 'custom_new',
    name: 'Nuovo Gioco: Domanda & Indizi',
    shortName: 'Quiz Libero',
    subtitle: 'Domanda Aperta, Indizi Progressivi & Media',
    description: 'Crea un nuovo gioco a risposta aperta con indizi svelabili uno alla volta, foto/audio/video, timer e prenotazione squadre.',
    emoji: '💡',
    accentColor: '#ec4899',
    badgeClass: 'bg-pink-500/15 text-pink-300 border-pink-500/30',
    defaultPhase: 1,
    createData: (title) =>
      createDefaultSlotData('custom_quiz', {
        title: title || 'Sfida a Indizi',
        subtitle: 'Domanda Aperta & Pulsantiera',
        customMode: 'open',
        puntiDefault: 2000,
        timerDefault: 0,
      }),
  },
  {
    id: 'custom_media_speed',
    moduleType: 'custom_quiz',
    group: 'custom_new',
    name: 'Nuovo Gioco: Sfida Lampo a Tempo',
    shortName: 'Sfida Lampo',
    subtitle: 'Timer 20s + Audio / Video / Immagine',
    description: 'Crea un gioco veloce a cronometro con clip video, brani audio o immagini e punti rapidi via pulsantiera.',
    emoji: '⚡',
    accentColor: '#eab308',
    badgeClass: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30',
    defaultPhase: 2,
    createData: (title) =>
      createDefaultSlotData('custom_quiz', {
        title: title || 'Sfida Lampo',
        subtitle: 'Cronometro & Media',
        customMode: 'open',
        puntiDefault: 1500,
        timerDefault: 20,
      }),
  },
];

export function getModuleMeta(moduleType: GameModuleType): GameModuleCatalogItem {
  return (
    GAME_MODULE_CATALOG.find((item) => item.moduleType === moduleType) || GAME_MODULE_CATALOG[0]
  );
}

export function createGameSlotFromCatalog(
  catalogId: string,
  options?: { title?: string; phase?: 1 | 2 | 3 }
): GameSlot {
  const catalogItem =
    GAME_MODULE_CATALOG.find((c) => c.id === catalogId) ||
    GAME_MODULE_CATALOG.find((c) => c.moduleType === catalogId) ||
    GAME_MODULE_CATALOG[0];
  const data = catalogItem.createData(options?.title);
  const title = (options?.title || data.titolo || catalogItem.name).trim();
  const subtitle = (data.sottotitolo || catalogItem.subtitle).trim();
  data.titolo = title;
  data.sottotitolo = subtitle;
  return {
    id: `slot_${catalogItem.moduleType}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    moduleType: catalogItem.moduleType,
    phase: options?.phase || catalogItem.defaultPhase,
    titolo: title,
    sottotitolo: subtitle,
    data,
  };
}

/**
 * Converte qualsiasi QuizSetupState (legacy IMPERIO VIII o nuovo modulare) nella lista ordinata di GameSlot.
 * - Se `setup.gameSlots` è presente (anche array vuoto in Tabula Rasa!), rispetta esattamente quella lista.
 * - Se `setup.gameSlots` è assente (IMPERIO VIII e JSON legacy), costruisce i 5 slot classici da gioco1..gioco5.
 */
export function resolveGameSlots(setup: QuizSetupState | null | undefined): GameSlot[] {
  if (!setup) return [];
  if (Array.isArray(setup.gameSlots)) {
    return setup.gameSlots.map((slot, idx) => {
      const meta = getModuleMeta(slot.moduleType);
      const data = slot.data && typeof slot.data === 'object' ? slot.data : createDefaultSlotData(slot.moduleType);
      const titolo =
        slot.titolo !== undefined
          ? slot.titolo
          : data.titolo !== undefined
            ? data.titolo
            : meta.name;
      const sottotitolo =
        slot.sottotitolo !== undefined
          ? slot.sottotitolo
          : data.sottotitolo !== undefined
            ? data.sottotitolo
            : meta.subtitle;
      const phase: 1 | 2 | 3 = slot.phase === 1 || slot.phase === 2 || slot.phase === 3 ? slot.phase : meta.defaultPhase;
      return {
        id: slot.id || `slot_${idx + 1}`,
        moduleType: slot.moduleType,
        phase,
        titolo,
        sottotitolo,
        data,
      };
    });
  }

  // Fallback 100% retrocompatibile per IMPERIO VIII e configurazioni pre-modulari
  return [
    {
      id: 'slot_gioco1',
      moduleType: 'nessuno',
      phase: 1,
      titolo: setup.gioco1?.titolo !== undefined ? setup.gioco1.titolo : 'Il mio nome è nessuno',
      sottotitolo: setup.gioco1?.sottotitolo !== undefined ? setup.gioco1.sottotitolo : 'Musica & Immagini',
      data: setup.gioco1,
    },
    {
      id: 'slot_gioco2',
      moduleType: 'classifiche',
      phase: 1,
      titolo: setup.gioco2?.titolo !== undefined ? setup.gioco2.titolo : 'Classifiche',
      sottotitolo: setup.gioco2?.sottotitolo !== undefined ? setup.gioco2.sottotitolo : 'Classifica & Classifica Musicale',
      data: setup.gioco2,
    },
    {
      id: 'slot_gioco3',
      moduleType: 'password',
      phase: 2,
      titolo: setup.gioco3?.titolo !== undefined ? setup.gioco3.titolo : 'Password & Bussolotti',
      sottotitolo: setup.gioco3?.sottotitolo !== undefined ? setup.gioco3.sottotitolo : 'Sfida a Squadre & Bussolotti',
      data: setup.gioco3,
    },
    {
      id: 'slot_gioco4',
      moduleType: 'frase_tempo',
      phase: 2,
      titolo: setup.gioco4?.titolo !== undefined ? setup.gioco4.titolo : 'Frase Tempo',
      sottotitolo: setup.gioco4?.sottotitolo !== undefined ? setup.gioco4.sottotitolo : 'Corsa contro il Cronometro',
      data: setup.gioco4,
    },
    {
      id: 'slot_gioco5',
      moduleType: 'finale_squadre',
      phase: 3,
      titolo: setup.gioco5?.titolo !== undefined ? setup.gioco5.titolo : 'Finale a Squadre',
      sottotitolo: setup.gioco5?.sottotitolo !== undefined ? setup.gioco5.sottotitolo : 'Sfida con dado, omini sui cubi 3D e 4 bonus per squadra',
      data: setup.gioco5,
    },
  ];
}

/**
 * Aggiorna `gameSlots` nello stato e mantiene sincronizzati i campi legacy `gioco1..gioco5`
 * con il primo slot corrispondente di ciascun tipo classico.
 */
export function applyGameSlotsToState(state: QuizSetupState, nextSlots: GameSlot[]): QuizSetupState {
  const firstByType = (t: GameModuleType) => nextSlots.find((s) => s.moduleType === t);
  const s1 = firstByType('nessuno');
  const s2 = firstByType('classifiche');
  const s3 = firstByType('password');
  const s4 = firstByType('frase_tempo');
  const s5 = firstByType('finale_squadre');

  return {
    ...state,
    gameSlots: nextSlots,
    gioco1: s1?.data ? s1.data : state.gioco1,
    gioco2: s2?.data ? s2.data : state.gioco2,
    gioco3: s3?.data ? s3.data : state.gioco3,
    gioco4: s4?.data ? s4.data : state.gioco4,
    gioco5: s5?.data ? s5.data : state.gioco5,
  };
}

/**
 * Riordina due slot e riallinea automaticamente `targetBox` in Nadia e Max
 * affinché gli interventi restino agganciati allo stesso gioco anche dopo lo spostamento.
 */
export function reorderGameSlotsInState(
  state: QuizSetupState,
  fromIdx: number,
  toIdx: number
): QuizSetupState {
  const slots = resolveGameSlots(state);
  if (fromIdx < 0 || fromIdx >= slots.length || toIdx < 0 || toIdx >= slots.length || fromIdx === toIdx) {
    return state;
  }

  const oldBoxNumbers = slots.map((_, i) => i + 1);
  const [movedBoxNum] = oldBoxNumbers.splice(fromIdx, 1);
  oldBoxNumbers.splice(toIdx, 0, movedBoxNum);

  const oldToNewBox: Record<number, number> = {};
  oldBoxNumbers.forEach((oldBox, newIdx) => {
    oldToNewBox[oldBox] = newIdx + 1;
  });

  const nextSlots = [...slots];
  const [moved] = nextSlots.splice(fromIdx, 1);
  nextSlots.splice(toIdx, 0, moved);

  const remappedNadia = state.nadia
    ? {
        ...state.nadia,
        domande: (state.nadia.domande || [])
          .map((q) => ({
            ...q,
            targetBox: oldToNewBox[Number(q.targetBox)] ?? q.targetBox,
          }))
          .sort((a, b) => Number(a.targetBox) * 1000 + Number(a.targetQuestion) - (Number(b.targetBox) * 1000 + Number(b.targetQuestion))),
      }
    : state.nadia;

  const remappedMax = state.max
    ? {
        ...state.max,
        targetBox: oldToNewBox[Number(state.max.targetBox)] ?? state.max.targetBox,
      }
    : state.max;

  return applyGameSlotsToState(
    {
      ...state,
      nadia: remappedNadia,
      max: remappedMax,
    },
    nextSlots
  );
}

/** Numero di slide/domande navigabili (escluso lo step 0 = Mappa & Spiegazione) */
export function getSlotQuestionCount(slot: GameSlot): number {
  const d = slot.data || {};
  switch (slot.moduleType) {
    case 'nessuno': {
      const keys = Object.keys(d.questions || {}).map(Number).filter((n) => !Number.isNaN(n) && n >= 1);
      return keys.length > 0 ? Math.max(...keys) : 1;
    }
    case 'classifiche': {
      const keys = Object.keys(d.questions || {}).map(Number).filter((n) => !Number.isNaN(n) && n >= 1);
      return keys.length > 0 ? Math.max(...keys) : 1;
    }
    case 'password': {
      const keys = Object.keys(d.questions || {}).map(Number).filter((n) => !Number.isNaN(n) && n >= 1);
      return keys.length > 0 ? keys.length : 3;
    }
    case 'frase_tempo': {
      const frasi = Array.isArray(d.frasi) ? d.frasi : [];
      return Math.max(1, frasi.length);
    }
    case 'finale_squadre':
      return 2; // #1 Scontro Finale, #2 Titoli di Coda
    case 'cruciverba': {
      const livelli = Array.isArray(d.livelli) ? d.livelli : [];
      return Math.max(1, livelli.length);
    }
    case 'battaglia_navale': {
      const manches = Array.isArray(d.manches) ? d.manches : [];
      return Math.max(1, manches.length);
    }
    case 'custom_quiz': {
      const domande = Array.isArray(d.domande) ? d.domande : [];
      return Math.max(1, domande.length);
    }
    default:
      return 1;
  }
}

/** Conta le domande/elementi effettivamente compilati dentro uno slot */
export function countSlotFilledQuestions(slot: GameSlot): number {
  const d = slot.data || {};
  switch (slot.moduleType) {
    case 'nessuno':
      return Object.values(d.questions || {}).filter((item: any) => {
        if (!item) return false;
        return (
          Boolean(item.canzone?.titolo?.trim()) ||
          Boolean(item.canzone?.soluzioneAudio?.trim()) ||
          (Array.isArray(item.canzone?.audioFiles) && item.canzone.audioFiles.some((f: string) => Boolean(f?.trim()))) ||
          Boolean(item.immagine?.soluzione?.trim()) ||
          Boolean(item.immagine?.immagineJpg?.trim())
        );
      }).length;
    case 'classifiche':
      return Object.values(d.questions || {}).filter((item: any) => {
        if (!item) return false;
        return (
          Boolean(item.canzone?.titolo?.trim()) ||
          Boolean(item.canzone?.domanda?.trim()) ||
          Boolean(item.immagine?.soluzioneTesto?.trim()) ||
          Boolean(item.immagine?.domanda?.trim()) ||
          Boolean(item.immagine?.immagineJpg?.trim())
        );
      }).length;
    case 'password':
      return Object.values(d.questions || {}).filter((item: any) => {
        if (!item) return false;
        return (
          ['squadra1', 'squadra2', 'squadra3'].some(
            (k) => Array.isArray(item[k]) && item[k].some((w: any) => Boolean((typeof w === 'string' ? w : w?.parola)?.trim()))
          ) || Boolean(item.parolaBomba?.trim())
        );
      }).length;
    case 'frase_tempo':
      return (Array.isArray(d.frasi) ? d.frasi : []).filter((f: any) => Boolean(normalizeFraseTempoItem(f).testo.trim())).length;
    case 'finale_squadre':
      return (Array.isArray(d.domande) ? d.domande : []).filter((q: any) => Boolean(q?.testo?.trim() || q?.risposta?.trim())).length;
    case 'cruciverba':
      return (Array.isArray(d.livelli) ? d.livelli : []).filter(
        (lv: any) => Array.isArray(lv?.parole) && lv.parole.some((p: any) => Boolean((typeof p === 'string' ? p : p?.parola)?.trim()))
      ).length;
    case 'battaglia_navale':
      return (Array.isArray(d.manches) ? d.manches : []).filter(
        (m: any) => Boolean(m?.domanda?.trim()) || (Array.isArray(m?.lista10) && m.lista10.some((w: string) => Boolean(w?.trim())))
      ).length;
    case 'custom_quiz':
      return (Array.isArray(d.domande) ? d.domande : []).filter(
        (q: any) => Boolean(q?.domanda?.trim() || q?.rispostaAperta?.trim() || q?.mediaUrl?.trim())
      ).length;
    default:
      return 0;
  }
}

import { createDefaultFraseTempoItem } from './fraseTempoUtils';
import { getDeterministicNadiaOrder } from './nadiaUtils';
import type {
  Gioco1Question,
  Gioco2Question,
  Gioco3Question,
  QuizSetupState,
  TempoDomandaGioco5,
} from '../views/QuizSetupView';

const SHARED_TRANSIZIONE_AUDIO = '/Audio/strumenti/0_1_2_3_4_5YO CONTIGO TU CONMIGO BREVE.mp3';

function makeEmptyGioco1Question(tipo: 'canzone' | 'immagine'): Gioco1Question {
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

function makeEmptyGioco2Question(tipo: 'canzone' | 'immagine'): Gioco2Question {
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

function makeEmptyGioco3Question(): Gioco3Question {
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

function makeEmptyGioco5Domande(count = 15) {
  return Array.from({ length: count }, (_, i) => ({
    numero: i + 1,
    tempo: (i % 3 === 0 ? 'presente' : i % 3 === 1 ? 'passato' : 'futuro') as TempoDomandaGioco5,
    testo: '',
    risposta: '',
  }));
}

/**
 * Nuova Edizione da Template Base:
 * Azzera completamente domande, indizi, risposte, soluzioni, note, frasi, password,
 * domande Nadia, nomi squadre e media specifici dell'edizione, ma mantiene
 * l'ossatura fissa riutilizzabile (sfondi default dei box, titoli fasi, audio spiegazioni/transizioni base).
 */
export function buildTemplateEditionConfig(editionName: string): QuizSetupState {
  const cleanTitle = (editionName || 'NUOVA EDIZIONE').trim().toUpperCase();

  const q1: Record<number, Gioco1Question> = {};
  for (let i = 1; i <= 10; i++) {
    q1[i] = makeEmptyGioco1Question(i % 2 === 1 ? 'canzone' : 'immagine');
  }

  const q2: Record<number, Gioco2Question> = {};
  for (let i = 1; i <= 6; i++) {
    q2[i] = makeEmptyGioco2Question(i % 2 === 1 ? 'canzone' : 'immagine');
  }

  const q3: Record<number, Gioco3Question> = {
    1: makeEmptyGioco3Question(),
    2: makeEmptyGioco3Question(),
    3: makeEmptyGioco3Question(),
  };

  return {
    nadia: {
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
    },
    max: {
      targetBox: 2,
      targetQuestion: 3,
      sfondo: '',
      audio: '',
    },
    box0: {
      scenetta: {
        sfondo: '',
        titolo: cleanTitle,
        sottotitolo: 'I Prodromi dello Scontro',
        testo: '',
        notePresentatore: '',
      },
      videoPreSigla: '',
      videoPreSiglaNote: '',
      videoSigla: '',
      videoSiglaNote: '',
      presentazioneSquadre: {
        titolo: 'PRESENTAZIONE SQUADRE',
        sottotitolo: `I contendenti di ${cleanTitle}`,
        sfondo: '',
        musicaIngresso: '',
        notePresentatore: '',
      },
      provaPulsantiera: {
        titolo: 'PROVA PULSANTIERA',
        sottotitolo: 'Test di reattività e prenotazione',
        sfondo: '',
        notePresentatore: '',
      },
      introduzioneNadia: {
        titolo: 'MILLE E UNA NADIA',
        sottotitolo: 'Il Jolly del Sultano — Regole e Meccanica',
        video: '',
        sfondo: '',
        audioStacchetto: '',
        audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_nadia.mp3',
        notePresentatore: '',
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
    },
    scaletta: {
      isGenerated: false,
      startTime: '20:30',
      breakMinutes: 0,
      mediaDurations: {},
      customDurations: {},
      itemNotes: {},
      box0Note: '',
      pausaNote: '',
    },
    gioco1: {
      titolo: 'Il mio nome è nessuno',
      sottotitolo: 'Musica & Immagini',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '/Mappa/spiegazione_box1_ambientazione.jpg',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box1.mp3',
      audioTransizione: SHARED_TRANSIZIONE_AUDIO,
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
      audioTransizione: SHARED_TRANSIZIONE_AUDIO,
      questions: q2,
      sfondoGenerale: '/Icone/sfondi/sfondo_box2_cristalli.jpg',
    },
    gioco3: {
      titolo: 'Password & Bussolotti',
      sottotitolo: 'Sfida a Squadre & Bussolotti',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '/Icone/sfondi/sfondo_box3_forzieri.jpg',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box3.mp3',
      audioTransizione: SHARED_TRANSIZIONE_AUDIO,
      questions: q3,
      sfondoGenerale: '',
    },
    gioco4: {
      titolo: 'Frase Tempo',
      sottotitolo: 'Corsa contro il Cronometro',
      videoSpiegazione: '',
      sfondoSpiegazione: '/Icone/sfondi/sfondo_box4_orologi_tempo.jpg',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box4.mp3',
      audioTransizione: SHARED_TRANSIZIONE_AUDIO,
      note: '',
      frasi: [createDefaultFraseTempoItem('')],
      sfondoGenerale: '',
    },
    gioco5: {
      titolo: 'Finale a Squadre',
      sottotitolo: 'Sfida con dado, omini sui cubi 3D e 4 bonus per squadra',
      videoSpiegazione: '',
      sfondoSpiegazione: '/Icone/sfondi/sfondo_box5_arena_acqua.jpg',
      audioSpiegazione: '/Audio/Spiegazioni/Spiegazione_box5.mp3',
      audioTransizione: SHARED_TRANSIZIONE_AUDIO,
      audioCoppa: '',
      sfondoGenerale: '/sfondo_finale_acqua.jpg',
      numeroDomande: 15,
      domande: makeEmptyGioco5Domande(15),
      notePresentatore: '',
      titoliDiCoda: {
        modalita: 'auto',
        videoUrl: '',
        titolo: cleanTitle,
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
    },
    punteggi: {
      sfondo: '/Icone/sfondi/sfondo_generale_torneo.jpg',
      nomiSquadre: ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'],
      iconeBonus: ['', '', '', ''],
    },
  };
}

/**
 * Nuova Edizione Completamente Vuota (tabula rasa):
 * Azzera al 100% titoli, sottotitoli, fasi, sfondi, audio, video, domande,
 * frasi, Nadia, titoli di coda, nomi squadre e parte con 0 schede gioco pronte da scegliere!
 */
export function buildBlankEditionConfig(editionName: string): QuizSetupState {
  const cleanTitle = (editionName || '').trim();
  return {
    gameSlots: [],
    nadia: {
      sfondo: '',
      musicaStacchetto: '',
      canzoneStacchetto: '',
      domande: [],
    },
    max: {
      targetBox: 1,
      targetQuestion: 1,
      sfondo: '',
      audio: '',
    },
    box0: {
      scenetta: {
        sfondo: '',
        titolo: cleanTitle,
        sottotitolo: '',
        testo: '',
        notePresentatore: '',
      },
      videoPreSigla: '',
      videoPreSiglaNote: '',
      videoSigla: '',
      videoSiglaNote: '',
      presentazioneSquadre: {
        titolo: '',
        sottotitolo: '',
        sfondo: '',
        musicaIngresso: '',
        notePresentatore: '',
      },
      provaPulsantiera: {
        titolo: '',
        sottotitolo: '',
        sfondo: '',
        notePresentatore: '',
      },
      introduzioneNadia: {
        titolo: '',
        sottotitolo: '',
        video: '',
        sfondo: '',
        audioStacchetto: '',
        audioSpiegazione: '',
        notePresentatore: '',
      },
      sfondoSpiegazione: '',
      videoSpiegazione: '',
      audioSpiegazione: '',
      fase1Titolo: '',
      fase2Titolo: '',
      fase3Titolo: '',
      gioco1Titolo: '',
      gioco2Titolo: '',
      gioco3Titolo: '',
      gioco4Titolo: '',
      gioco5Titolo: '',
    },
    scaletta: {
      isGenerated: false,
      startTime: '20:30',
      breakMinutes: 0,
      mediaDurations: {},
      customDurations: {},
      itemNotes: {},
      box0Note: '',
      pausaNote: '',
    },
    gioco1: {
      titolo: '',
      sottotitolo: '',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '',
      audioTransizione: '',
      questions: {
        1: makeEmptyGioco1Question('canzone'),
      },
      sfondoGenerale: '',
    },
    gioco2: {
      titolo: '',
      sottotitolo: '',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '',
      audioTransizione: '',
      questions: {
        1: makeEmptyGioco2Question('canzone'),
      },
      sfondoGenerale: '',
    },
    gioco3: {
      titolo: '',
      sottotitolo: '',
      selectedQuestion: 1,
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '',
      audioTransizione: '',
      questions: {
        1: makeEmptyGioco3Question(),
        2: makeEmptyGioco3Question(),
        3: makeEmptyGioco3Question(),
      },
      sfondoGenerale: '',
    },
    gioco4: {
      titolo: '',
      sottotitolo: '',
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '',
      audioTransizione: '',
      note: '',
      frasi: [],
      sfondoGenerale: '',
    },
    gioco5: {
      titolo: '',
      sottotitolo: '',
      videoSpiegazione: '',
      sfondoSpiegazione: '',
      audioSpiegazione: '',
      audioTransizione: '',
      audioCoppa: '',
      sfondoGenerale: '',
      numeroDomande: 0,
      domande: [],
      notePresentatore: '',
      titoliDiCoda: {
        modalita: 'auto',
        videoUrl: '',
        titolo: cleanTitle,
        sottotitolo: '',
        sfondo: '',
        oscuramentoSfondo: 60,
        audioUrl: '',
        velocita: 'normale',
        fraseFinale: '',
        sezioni: [],
      },
    },
    punteggi: {
      sfondo: '',
      nomiSquadre: ['', '', ''],
      iconeBonus: ['', '', '', ''],
    },
  };
}

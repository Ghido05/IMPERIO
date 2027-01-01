import { useState } from 'react';
import { ScoreProvider } from './context/ScoreContext';
import { GameDataProvider } from './context/GameDataContext';
import ImgBoard from './Il mio nome è nessuno_img_Board';
import MusicBoard from './Il mio nome è nessuno_musicale_Board';
import ClassificaBoard from './Gioco classifica_Board';
import ClassificaMusicaleBoard from './Gioco classifica musicale_Board';
import CruciverbaBoard from './Gioco cruciverba_Board';
import BattagliaNavaleBoard from './Gioco battaglia_navale_Board';
import GiocoFraseTempoBoard from './Gioco frasetempo_Board';
import PasswordSquadreBoard from './Gioco password_squadre_Board';
import PasswordPresceltiBoard from './Gioco password_prescelti_Board';
import ClassificaGeneraleBoard from './ClassificaGenerale_Board';
import FinaleSquadreBoard from './FinaleSquadre_Board';
import SpiegazioneFasiBoard from './SpiegazioneFasiBoard';
import SpiegazioneBox1Board from './SpiegazioneBox1Board';
import SpiegazioneBox2Board from './SpiegazioneBox2Board';
import SpiegazioneBox3Board from './SpiegazioneBox3Board';
import SpiegazioneBox4Board from './SpiegazioneBox4Board';
import SpiegazioneBox5Board from './SpiegazioneBox5Board';

import defaultImgData from './data/Il mio nome è nessuno_img_Data.json';
import defaultMusicData from './data/Il mio nome è nessuno_musicale_Data.json';
import defaultClassificaData from './data/Gioco classifica_Data.json';
import defaultClassificaMusicaleData from './data/Gioco classifica musicale_Data.json';
import defaultCruciverbaData from './data/Gioco cruciverba_Data.json';
import defaultFraseTempoData from './data/Gioco frasetempo_Data.json';
import defaultPasswordData from './data/Gioco password_Data.json';

const defaultGameDataMap: Record<string, any> = {
  img: defaultImgData,
  music: defaultMusicData,
  classifica: defaultClassificaData,
  classifica_musicale: defaultClassificaMusicaleData,
  cruciverba: defaultCruciverbaData,
  battaglia_navale: {},
  gioco_frase_tempo: defaultFraseTempoData,
  password_squadre: defaultPasswordData,
  password_prescelti: defaultPasswordData,
  classifica_generale: {}, // Non ha JSON
  finale_squadre: {},
  spiegazione_fasi: {},
  spiegazione_box1: {},
  spiegazione_box2: {},
  spiegazione_box3: {},
  spiegazione_box4: {},
  spiegazione_box5: {},
};

function App() {
  const [game, setGame] = useState<'img' | 'music' | 'classifica' | 'classifica_musicale' | 'cruciverba' | 'battaglia_navale' | 'gioco_frase_tempo' | 'password_squadre' | 'password_prescelti' | 'classifica_generale' | 'finale_squadre' | 'spiegazione_fasi' | 'spiegazione_box1' | 'spiegazione_box2' | 'spiegazione_box3' | 'spiegazione_box4' | 'spiegazione_box5'>(() => {
    const params = new URLSearchParams(window.location.search);
    const gameParam = params.get('game');
    if (gameParam === 'musica') return 'music';
    if (gameParam === 'classifica') return 'classifica';
    if (gameParam === 'classifica_musicale') return 'classifica_musicale';
    if (gameParam === 'cruciverba') return 'cruciverba';
    if (gameParam === 'battaglia_navale') return 'battaglia_navale';
    if (gameParam === 'gioco_frase_tempo') return 'gioco_frase_tempo';
    if (gameParam === 'password_squadre') return 'password_squadre';
    if (gameParam === 'password_prescelti') return 'password_prescelti';
    if (gameParam === 'classifica_generale') return 'classifica_generale';
    if (gameParam === 'finale_squadre') return 'finale_squadre';
    if (gameParam === 'spiegazione_fasi') return 'spiegazione_fasi';
    if (gameParam === 'spiegazione_box1') return 'spiegazione_box1';
    if (gameParam === 'spiegazione_box2') return 'spiegazione_box2';
    if (gameParam === 'spiegazione_box3') return 'spiegazione_box3';
    if (gameParam === 'spiegazione_box4') return 'spiegazione_box4';
    if (gameParam === 'spiegazione_box5') return 'spiegazione_box5';
    return 'img';
  });

  const changeGame = (newGame: typeof game) => {
    setGame(newGame);
    // Aggiorna l'URL senza ricaricare la pagina
    const url = new URL(window.location.href);
    if (newGame === 'img') {
      url.searchParams.delete('game');
    } else {
      const paramMap: Record<string, string> = {
        'music': 'musica',
        'classifica': 'classifica',
        'classifica_musicale': 'classifica_musicale',
        'cruciverba': 'cruciverba',
        'battaglia_navale': 'battaglia_navale',
        'gioco_frase_tempo': 'gioco_frase_tempo',
        'password_squadre': 'password_squadre',
        'password_prescelti': 'password_prescelti',
        'classifica_generale': 'classifica_generale',
        'finale_squadre': 'finale_squadre',
        'spiegazione_fasi': 'spiegazione_fasi',
        'spiegazione_box1': 'spiegazione_box1'
      };
      url.searchParams.set('game', paramMap[newGame] || newGame);
    }
    window.history.pushState({}, '', url);
  };

  const isProjecting = new URLSearchParams(window.location.search).get('project') === 'true';

  return (
    <ScoreProvider>
      <GameDataProvider data={defaultGameDataMap[game]}>
        {game === 'img' && <ImgBoard />}
        {game === 'music' && <MusicBoard />}
        {game === 'classifica' && <ClassificaBoard isPresenter={!isProjecting} />}
        {game === 'classifica_musicale' && <ClassificaMusicaleBoard isPresenter={!isProjecting} />}
        {game === 'cruciverba' && <CruciverbaBoard />}
        {game === 'battaglia_navale' && <BattagliaNavaleBoard isPresenter={!isProjecting} />}
        {game === 'gioco_frase_tempo' && <GiocoFraseTempoBoard />}
        {game === 'password_squadre' && <PasswordSquadreBoard />}
        {game === 'password_prescelti' && <PasswordPresceltiBoard />}
        {game === 'classifica_generale' && <ClassificaGeneraleBoard />}
        {game === 'finale_squadre' && <FinaleSquadreBoard isPresenter={!isProjecting} />}
        {game === 'spiegazione_fasi' && <SpiegazioneFasiBoard />}
        {game === 'spiegazione_box1' && <SpiegazioneBox1Board />}
        {game === 'spiegazione_box2' && <SpiegazioneBox2Board />}
        {game === 'spiegazione_box3' && <SpiegazioneBox3Board />}
        {game === 'spiegazione_box4' && <SpiegazioneBox4Board />}
        {game === 'spiegazione_box5' && <SpiegazioneBox5Board />}
      </GameDataProvider>
      
      {/* Piccolo selettore rapido in alto a sinistra - Nascosto in modalità proiezione */}
      {!isProjecting && (
        <div className="fixed top-2 left-2 z-[1000] opacity-20 hover:opacity-100 transition-opacity flex flex-wrap gap-2 max-w-2xl">
          <button 
            onClick={() => changeGame('img')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'img' ? 'bg-orange-500 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            IMMAGINE
          </button>
          <button 
            onClick={() => changeGame('music')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'music' ? 'bg-blue-500 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            MUSICA
          </button>
          <button 
            onClick={() => changeGame('classifica')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'classifica' ? 'bg-purple-500 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            CLASSIFICA
          </button>
          <button 
            onClick={() => changeGame('classifica_musicale')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'classifica_musicale' ? 'bg-indigo-500 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            CLASS. MUSICALE
          </button>
          <button 
            onClick={() => changeGame('cruciverba')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'cruciverba' ? 'bg-red-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            CRUCIVERBA
          </button>
          <button 
            onClick={() => changeGame('battaglia_navale')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'battaglia_navale' ? 'bg-sky-500 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            BATTAGLIA NAVALE
          </button>
          <button 
            onClick={() => changeGame('gioco_frase_tempo')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'gioco_frase_tempo' ? 'bg-cyan-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            G. FRASE TEMPO
          </button>
          <button 
            onClick={() => changeGame('password_squadre')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'password_squadre' ? 'bg-pink-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            PASS. SQUADRE
          </button>
          <button 
            onClick={() => changeGame('password_prescelti')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'password_prescelti' ? 'bg-fuchsia-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            PASS. PRESCELTI
          </button>
          <button 
            onClick={() => changeGame('finale_squadre')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'finale_squadre' ? 'bg-red-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            FINALE SQUADRE
          </button>
          <button 
            onClick={() => changeGame('spiegazione_fasi')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'spiegazione_fasi' ? 'bg-amber-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            SPIEGAZIONE FASI
          </button>
          <button 
            onClick={() => changeGame('spiegazione_box1')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'spiegazione_box1' ? 'bg-cyan-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            SPIEGAZIONE BOX 1
          </button>
          <button 
            onClick={() => changeGame('spiegazione_box2')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'spiegazione_box2' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            SPIEGAZIONE BOX 2
          </button>
          <button 
            onClick={() => changeGame('spiegazione_box3')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'spiegazione_box3' ? 'bg-emerald-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            SPIEGAZIONE BOX 3
          </button>
          <button 
            onClick={() => changeGame('spiegazione_box4')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'spiegazione_box4' ? 'bg-purple-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            SPIEGAZIONE BOX 4
          </button>
          <button 
            onClick={() => changeGame('spiegazione_box5')}
            className={`px-3 py-1 rounded text-xs font-bold ${game === 'spiegazione_box5' ? 'bg-red-600 text-white' : 'bg-gray-800 text-gray-400'}`}
          >
            SPIEGAZIONE BOX 5
          </button>
          <button 
            onClick={() => window.open('?game=classifica_generale&project=true', '_blank', 'width=1280,height=720')}
            className="px-3 py-1 rounded text-xs font-bold bg-yellow-500 text-black hover:bg-yellow-400"
            title="Apri classifica in una nuova finestra per proiezione"
          >
            PROIETTA ↗
          </button>
        </div>
      )}
    </ScoreProvider>
  );
}

export default App;

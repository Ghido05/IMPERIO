import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGameData } from './context/GameDataContext';
import { useSyncedState } from './hooks/useSyncedState';
import { useScores } from './context/ScoreContext';
import { assetUrl } from './lib/assetUrl';
import AutoFitText from './components/AutoFitText';
import { battleshipSoundFX } from './lib/battleshipSoundFX';
import {
  COL_LETTERS,
  DEFAULT_BATTLESHIP_RULES,
  type BattleshipCell,
  type BattleshipRulesConfig,
  type BattleshipShotFeedback,
  type BattleshipShotLogEntry,
  computeBoardStats,
  formatItalianPoints,
  generateBattleshipBoard,
  getShotsForPosition,
  getTierLabel,
} from './lib/battleshipUtils';

export interface BattagliaNavaleSlideData {
  slideId?: string;
  titoloGioco?: string;
  sottotitoloGioco?: string;
  domanda: string;
  categoria?: string;
  lista10: string[];
  sfondo?: string;
  notePresentatore?: string;
  rules?: Partial<BattleshipRulesConfig>;
  questionNumber?: number;
  totalQuestions?: number;
}

interface BattagliaNavaleBoardProps {
  interactive?: boolean;
  revealAll?: boolean;
  isPresenter?: boolean;
}

const DEFAULT_SAMPLE_DATA: BattagliaNavaleSlideData = {
  slideId: 'battaglia_navale_sandbox',
  titoloGioco: 'Battaglia Navale',
  domanda: '10 città italiane famose sul mare',
  categoria: 'GEOGRAFIA ITALIANA',
  lista10: [
    'Napoli',
    'Genova',
    'Venezia',
    'Palermo',
    'Bari',
    'Trieste',
    'Cagliari',
    'Ancona',
    'Taranto',
    'Amalfi',
  ],
  rules: DEFAULT_BATTLESHIP_RULES,
};

const TEAM_STYLES = [
  {
    name: 'Squadra 1',
    bg: 'bg-sky-500/20',
    border: 'border-sky-400',
    text: 'text-sky-300',
    solid: 'bg-sky-500',
    glow: 'shadow-[0_0_30px_rgba(56,189,248,0.55)]',
    ring: 'ring-sky-400/70',
    hex: '#38bdf8',
  },
  {
    name: 'Squadra 2',
    bg: 'bg-rose-500/20',
    border: 'border-rose-400',
    text: 'text-rose-300',
    solid: 'bg-rose-500',
    glow: 'shadow-[0_0_30px_rgba(251,113,133,0.55)]',
    ring: 'ring-rose-400/70',
    hex: '#fb7185',
  },
  {
    name: 'Squadra 3',
    bg: 'bg-amber-500/20',
    border: 'border-amber-400',
    text: 'text-amber-300',
    solid: 'bg-amber-500',
    glow: 'shadow-[0_0_30px_rgba(251,191,36,0.55)]',
    ring: 'ring-amber-400/70',
    hex: '#fbbf24',
  },
] as const;

const TIER_VISUALS = {
  yellow: {
    border: 'linear-gradient(135deg, #fffbeb 0%, #fde047 35%, #ca8a04 70%, #fef08a 100%)',
    body: 'linear-gradient(145deg, rgba(254,240,138,0.96) 0%, rgba(234,179,8,0.90) 40%, rgba(161,98,7,0.92) 100%)',
    glow: 'drop-shadow(0 0 14px rgba(234,179,8,0.45))',
    badgeUnrevealedBg: 'linear-gradient(145deg, #2a2212 0%, #17120a 55%, #2f2310 100%)',
    badgeUnrevealedText: 'text-amber-300',
    rowTextRevealed: 'text-neutral-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.65)]',
    rowTextHidden: 'text-amber-950/60',
    label: 'GIALLA • 5 COLPI',
    pillClass: 'bg-amber-400 text-neutral-950 border-amber-200',
  },
  green: {
    border: 'linear-gradient(135deg, #f0fdf4 0%, #86efac 35%, #15803d 70%, #bbf7d0 100%)',
    body: 'linear-gradient(145deg, rgba(134,239,172,0.95) 0%, rgba(34,197,94,0.90) 40%, rgba(21,128,61,0.92) 100%)',
    glow: 'drop-shadow(0 0 14px rgba(34,197,94,0.45))',
    badgeUnrevealedBg: 'linear-gradient(145deg, #132418 0%, #0a170e 55%, #172b1d 100%)',
    badgeUnrevealedText: 'text-emerald-300',
    rowTextRevealed: 'text-neutral-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.6)]',
    rowTextHidden: 'text-emerald-950/60',
    label: 'VERDE • 3 COLPI',
    pillClass: 'bg-emerald-400 text-neutral-950 border-emerald-200',
  },
  blue: {
    border: 'linear-gradient(135deg, #f0f9ff 0%, #7dd3fc 35%, #0369a1 70%, #bae6fd 100%)',
    body: 'linear-gradient(145deg, rgba(125,211,252,0.95) 0%, rgba(14,165,233,0.90) 40%, rgba(3,105,161,0.92) 100%)',
    glow: 'drop-shadow(0 0 14px rgba(14,165,233,0.45))',
    badgeUnrevealedBg: 'linear-gradient(145deg, #0e202e 0%, #07131e 55%, #12283a 100%)',
    badgeUnrevealedText: 'text-cyan-300',
    rowTextRevealed: 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]',
    rowTextHidden: 'text-sky-950/55',
    label: 'BLU • 2 COLPI',
    pillClass: 'bg-sky-400 text-neutral-950 border-sky-200',
  },
} as const;

const CRYSTAL_CLIP =
  'polygon(14px 0, calc(100% - 14px) 0, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0 calc(100% - 14px), 0 14px)';
const DIAMOND_CLIP =
  'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)';

export default function BattagliaNavaleBoard({
  interactive = true,
  revealAll = false,
  isPresenter,
}: BattagliaNavaleBoardProps): React.JSX.Element {
  const rawData = useGameData<BattagliaNavaleSlideData>();
  const data = rawData && (rawData.domanda !== undefined || Array.isArray(rawData.lista10))
    ? rawData
    : DEFAULT_SAMPLE_DATA;

  const slideId = data.slideId || 'battaglia_navale_sandbox';
  const rules: BattleshipRulesConfig = useMemo(
    () => ({
      submarinePoints: data.rules?.submarinePoints ?? DEFAULT_BATTLESHIP_RULES.submarinePoints,
      islandMinPoints: data.rules?.islandMinPoints ?? DEFAULT_BATTLESHIP_RULES.islandMinPoints,
      islandMaxPoints: data.rules?.islandMaxPoints ?? DEFAULT_BATTLESHIP_RULES.islandMaxPoints,
      islandCount: data.rules?.islandCount ?? DEFAULT_BATTLESHIP_RULES.islandCount,
      rockPenalty: data.rules?.rockPenalty ?? DEFAULT_BATTLESHIP_RULES.rockPenalty,
      rockCount: data.rules?.rockCount ?? DEFAULT_BATTLESHIP_RULES.rockCount,
    }),
    [data.rules]
  );

  const isPresenterMode = useMemo(() => {
    if (isPresenter !== undefined) return isPresenter;
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('sandbox') === 'true') return true;
    const mode = params.get('mode');
    if (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'ipad' ||
      mode === 'obs-remote'
    ) {
      return false;
    }
    return true;
  }, [isPresenter]);

  const canPlayAudio = interactive && isPresenterMode;
  const { scores, addScore } = useScores();

  // Nomi squadre sincronizzati
  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);
  const [fallbackTeamNames] = useState<string[]>(() => {
    try {
      const raw =
        localStorage.getItem('imperio_quiz_setup_config_v1') ||
        localStorage.getItem('imperio_quiz_setup');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.punteggi?.nomiSquadre) && parsed.punteggi.nomiSquadre.length === 3) {
          return parsed.punteggi.nomiSquadre;
        }
      }
    } catch {}
    return ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];
  });
  const teamNames =
    (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3 ? syncedTeamNames : null) ||
    fallbackTeamNames;

  // ── Stato sincronizzato multi-finestra ────────────────────────────────────
  // Step 1: appare la domanda lista con 10 opzioni celate
  // Step 2: appare anche il tabellone 10x10 a sinistra
  // Step 3: fase risposta lista (clicca 1-10 o Non in Lista)
  // Step 4: tabellone zoomato al centro con i colpi disponibili per la squadra di turno
  const [step, setStep] = useSyncedState<number>(`playstate_${slideId}_step`, revealAll ? 2 : 1);
  const [revealedList, setRevealedList] = useSyncedState<Record<number, boolean>>(
    `playstate_${slideId}_list_revealed`,
    {}
  );
  const [activeTeamIdx, setActiveTeamIdx] = useSyncedState<number>(
    `playstate_${slideId}_active_team`,
    0
  );
  const [shotsRemaining, setShotsRemaining] = useSyncedState<number>(
    `playstate_${slideId}_shots_left`,
    0
  );
  const [shotsTotal, setShotsTotal] = useSyncedState<number>(
    `playstate_${slideId}_shots_total`,
    0
  );
  const [lastAnswerPos, setLastAnswerPos] = useSyncedState<number | null>(
    `playstate_${slideId}_last_pos`,
    null
  );
  const [board, setBoard] = useSyncedState<BattleshipCell[]>(
    `playstate_${slideId}_board`,
    []
  );
  const [lastShotFeedback, setLastShotFeedback] = useSyncedState<BattleshipShotFeedback | null>(
    `playstate_${slideId}_shot_feedback`,
    null
  );
  const [shotLog, setShotLog] = useSyncedState<BattleshipShotLogEntry[]>(
    `playstate_${slideId}_shot_log`,
    []
  );
  const [showError, setShowError] = useSyncedState<boolean>(
    `playstate_${slideId}_show_error`,
    false
  );
  const [revealMapAll, setRevealMapAll] = useSyncedState<boolean>(
    `playstate_${slideId}_reveal_map`,
    false
  );

  // Stato LOCALE (solo finestra Relatore — mai trasmesso al pubblico!)
  const [presenterPeek, setPresenterPeek] = useState(false);
  const [hoveredCoord, setHoveredCoord] = useState<string | null>(null);
  const [visibleFeedbackId, setVisibleFeedbackId] = useState<number | null>(null);
  const [idbTick, setIdbTick] = useState(0);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onLoaded = () => setIdbTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', onLoaded);
    return () => window.removeEventListener('idb-file-loaded', onLoaded);
  }, []);

  // Inizializza la griglia randomica 1+30+20+49 se è vuota (solo quando interattivo e su Relatore, o al primo caricamento)
  useEffect(() => {
    if (!interactive) return;
    if (Array.isArray(board) && board.length === 100) return;
    if (!isPresenterMode) return;
    setBoard(generateBattleshipBoard(rules));
  }, [interactive, isPresenterMode, board, rules, setBoard]);

  // Griglia visuale di fallback per le miniature non-interattive (nessun random flicker)
  const effectiveBoard: BattleshipCell[] = useMemo(() => {
    if (Array.isArray(board) && board.length === 100) return board;
    return Array.from({ length: 100 }, (_, i) => ({
      index: i,
      row: Math.floor(i / 10),
      col: i % 10,
      coord: `${COL_LETTERS[i % 10]}${Math.floor(i / 10) + 1}`,
      type: 'water' as const,
      baseValue: 0,
      chestBonus: 0,
      chestOwners: [],
      revealed: false,
      revealedByTeam: null,
    }));
  }, [board]);

  const boardStats = useMemo(() => computeBoardStats(effectiveBoard), [effectiveBoard]);
  const lista10 = useMemo(() => {
    const raw = Array.isArray(data.lista10) ? data.lista10 : [];
    return Array.from({ length: 10 }, (_, i) => (raw[i] ?? '').toString());
  }, [data.lista10]);

  const resolvedBg = useMemo(
    () => (data.sfondo ? assetUrl(data.sfondo) : ''),
    [data.sfondo, idbTick]
  );

  // Gestione timer overlay feedback dello sparo (sincronizzato su tutte le finestre)
  useEffect(() => {
    if (!lastShotFeedback) {
      setVisibleFeedbackId(null);
      return;
    }
    setVisibleFeedbackId(lastShotFeedback.id);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    const delay = lastShotFeedback.cellType === 'submarine' ? 3800 : 2500;
    feedbackTimerRef.current = setTimeout(() => {
      setVisibleFeedbackId((cur) => (cur === lastShotFeedback.id ? null : cur));
    }, delay);
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [lastShotFeedback]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      if (stepAdvanceTimerRef.current) clearTimeout(stepAdvanceTimerRef.current);
    };
  }, []);

  const safeActiveTeamIdx = Math.max(0, Math.min(2, activeTeamIdx || 0));
  const activeTeamStyle = TEAM_STYLES[safeActiveTeamIdx];
  const activeTeamName = teamNames[safeActiveTeamIdx] || activeTeamStyle.name;

  const effectiveStep = revealAll ? 2 : Math.max(1, Math.min(4, step || 1));
  const showBoard = effectiveStep >= 2;
  const isBoardCentered = effectiveStep === 4;

  // ── Azioni di gioco ───────────────────────────────────────────────────────
  const advanceToNextTeam = useCallback(() => {
    setActiveTeamIdx((prev) => (prev + 1) % 3);
    setShotsRemaining(0);
    setShotsTotal(0);
    setLastAnswerPos(null);
  }, [setActiveTeamIdx, setShotsRemaining, setShotsTotal, setLastAnswerPos]);

  const handleEndVolleyAndNextTeam = useCallback(() => {
    if (!interactive) return;
    setStep(3);
    advanceToNextTeam();
  }, [interactive, setStep, advanceToNextTeam]);

  const handleWrongListAnswer = useCallback(() => {
    if (!interactive) return;
    if (canPlayAudio) battleshipSoundFX.playListWrong();
    setShowError(true);
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    errorTimerRef.current = setTimeout(() => {
      setShowError(false);
    }, 1500);
    // Passa alla squadra successiva
    setActiveTeamIdx((prev) => (prev + 1) % 3);
    setShotsRemaining(0);
    setShotsTotal(0);
    setLastAnswerPos(null);
    if (effectiveStep < 3) setStep(3);
  }, [interactive, canPlayAudio, setShowError, setActiveTeamIdx, setShotsRemaining, setShotsTotal, setLastAnswerPos, effectiveStep, setStep]);

  const handleRevealListAnswer = useCallback(
    (pos: number) => {
      if (!interactive) return;
      if (pos < 1 || pos > 10) return;
      const alreadyRevealed = Boolean(revealedList[pos]);
      if (alreadyRevealed) return;

      const shots = getShotsForPosition(pos);
      if (canPlayAudio) battleshipSoundFX.playListCorrect(shots);

      setRevealedList((prev) => ({ ...prev, [pos]: true }));
      setLastAnswerPos(pos);
      setShotsTotal(shots);
      setShotsRemaining(shots);

      // Se eravamo allo Step 1 o 2, porta subito a Step 3 e poi transizione morbida a Step 4 (tabellone al centro!)
      if (effectiveStep < 3) {
        setStep(3);
      }
      if (stepAdvanceTimerRef.current) clearTimeout(stepAdvanceTimerRef.current);
      stepAdvanceTimerRef.current = setTimeout(() => {
        if (canPlayAudio) battleshipSoundFX.playBoardZoom();
        setStep(4);
      }, 900);
    },
    [
      interactive,
      revealedList,
      canPlayAudio,
      effectiveStep,
      setRevealedList,
      setLastAnswerPos,
      setShotsTotal,
      setShotsRemaining,
      setStep,
    ]
  );

  const handleFireCell = useCallback(
    (cellIndex: number) => {
      if (!interactive) return;
      if (!isPresenterMode) return; // Solo il relatore scatena effetti e punteggi per evitare doppi accrediti!
      if (!Array.isArray(board) || board.length !== 100) return;
      const target = board[cellIndex];
      if (!target || target.revealed) return;

      // In Step 4 spara con il contatore colpi (permette anche sparo libero se il relatore vuole cliccare direttamente)
      const shouldConsumeShot = shotsRemaining > 0;
      const nextBoard = board.map((c) => ({ ...c, chestOwners: [...(c.chestOwners || [])] }));
      const cell = nextBoard[cellIndex];
      cell.revealed = true;
      cell.revealedByTeam = safeActiveTeamIdx;

      let totalDelta = 0;
      let chestHiddenOnCoord: string | null = null;
      let chestHiddenSuccess = false;
      const chestBonusWon = cell.type === 'island' ? cell.chestBonus : 0;

      if (cell.type === 'submarine') {
        totalDelta = cell.baseValue;
        addScore(safeActiveTeamIdx, totalDelta);
        if (canPlayAudio) battleshipSoundFX.playSubmarineFound();
      } else if (cell.type === 'island') {
        totalDelta = cell.baseValue + cell.chestBonus;
        addScore(safeActiveTeamIdx, totalDelta);
        if (canPlayAudio) battleshipSoundFX.playIslandTreasure(cell.chestBonus > 0);
      } else if (cell.type === 'rock') {
        const penalty = Math.abs(cell.baseValue || rules.rockPenalty);
        totalDelta = -penalty;
        addScore(safeActiveTeamIdx, totalDelta);
        if (canPlayAudio) battleshipSoundFX.playRockPenalty();

        // Nascondi i 1.000 punti persi in un'isola random ancora coperta!
        const closedIslands = nextBoard.filter((c) => c.type === 'island' && !c.revealed);
        if (closedIslands.length > 0) {
          const recipient = closedIslands[Math.floor(Math.random() * closedIslands.length)];
          recipient.chestBonus = (recipient.chestBonus || 0) + penalty;
          recipient.chestOwners = [...(recipient.chestOwners || []), safeActiveTeamIdx];
          chestHiddenOnCoord = recipient.coord;
          chestHiddenSuccess = true;
        }
      } else {
        totalDelta = 0;
        if (canPlayAudio) battleshipSoundFX.playWaterSplash();
      }

      setBoard(nextBoard);

      const feedback: BattleshipShotFeedback = {
        id: Date.now(),
        coord: cell.coord,
        cellType: cell.type,
        teamIdx: safeActiveTeamIdx,
        baseValue: cell.baseValue,
        chestBonus: chestBonusWon,
        totalDelta,
        chestHiddenOnCoord,
        chestHiddenSuccess,
      };
      setLastShotFeedback(feedback);

      setShotLog((prev) => [
        {
          id: feedback.id,
          coord: cell.coord,
          cellType: cell.type,
          teamIdx: safeActiveTeamIdx,
          totalDelta,
          chestBonus: chestBonusWon,
        },
        ...prev.slice(0, 5),
      ]);

      if (shouldConsumeShot) {
        setShotsRemaining((prev) => Math.max(0, prev - 1));
      }
    },
    [
      interactive,
      isPresenterMode,
      board,
      shotsRemaining,
      safeActiveTeamIdx,
      rules.rockPenalty,
      canPlayAudio,
      addScore,
      setBoard,
      setLastShotFeedback,
      setShotLog,
      setShotsRemaining,
    ]
  );

  const handleRegenerateBoard = useCallback(() => {
    if (!interactive || !isPresenterMode) return;
    const anyRevealed = effectiveBoard.some((c) => c.revealed);
    if (
      anyRevealed &&
      !window.confirm('Vuoi davvero rimescolare tutta la griglia? Le caselle scoperte verranno azzerate.')
    ) {
      return;
    }
    setBoard(generateBattleshipBoard(rules));
    setRevealMapAll(false);
    setShotLog([]);
    setLastShotFeedback(null);
  }, [interactive, isPresenterMode, effectiveBoard, rules, setBoard, setRevealMapAll, setShotLog, setLastShotFeedback]);

  // ── Scorciatoie da tastiera ───────────────────────────────────────────────
  useEffect(() => {
    if (!interactive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        if (effectiveStep === 4 && shotsRemaining === 0) {
          handleEndVolleyAndNextTeam();
        } else {
          setStep((s) => Math.min(4, s + 1));
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStep((s) => Math.max(1, s - 1));
      } else if ((e.key === 'x' || e.key === 'X' || e.key === 'e' || e.key === 'E') && !e.shiftKey) {
        e.preventDefault();
        handleWrongListAnswer();
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleEndVolleyAndNextTeam();
      } else if ((e.key === 'p' || e.key === 'P') && isPresenterMode) {
        e.preventDefault();
        setPresenterPeek((v) => !v);
      } else if (e.key === 'R' && e.shiftKey && isPresenterMode) {
        e.preventDefault();
        setRevealMapAll((v) => !v);
      } else if (/^[0-9]$/.test(e.key) && effectiveStep >= 2 && effectiveStep <= 3) {
        const pos = e.key === '0' ? 10 : parseInt(e.key, 10);
        if (!revealedList[pos]) {
          e.preventDefault();
          handleRevealListAnswer(pos);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    interactive,
    effectiveStep,
    shotsRemaining,
    isPresenterMode,
    revealedList,
    handleEndVolleyAndNextTeam,
    handleWrongListAnswer,
    handleRevealListAnswer,
    setStep,
    setRevealMapAll,
  ]);

  const activeFeedback =
    lastShotFeedback && visibleFeedbackId === lastShotFeedback.id ? lastShotFeedback : null;

  // ── Rendering singola cella della griglia 10x10 ───────────────────────────
  const renderCell = (cell: BattleshipCell) => {
    const isShown = cell.revealed || revealMapAll || revealAll;
    const isPeeking = !isShown && isPresenterMode && presenterPeek;
    const isHovered = hoveredCoord === cell.coord && !cell.revealed && interactive && isPresenterMode;
    const canClick = interactive && isPresenterMode && !cell.revealed && isBoardCentered;

    let bgClass =
      'bg-gradient-to-br from-[#0f2f4d]/95 via-[#0a223a]/95 to-[#07182b]/95 border-cyan-400/20 hover:border-cyan-300/70 hover:bg-[#134268]';
    let content: React.ReactNode = (
      <span className="text-[11px] font-mono font-bold text-cyan-200/35 select-none">
        {cell.coord}
      </span>
    );

    if (isShown) {
      if (cell.type === 'submarine') {
        bgClass =
          'bg-gradient-to-br from-amber-400 via-yellow-500 to-orange-600 border-yellow-100 shadow-[0_0_24px_rgba(251,191,36,0.9)] z-10';
        content = (
          <div className="flex flex-col items-center justify-center leading-none">
            <span className="text-[22px] drop-shadow">🚢</span>
            <span className="text-[9px] font-black text-neutral-950 tracking-tighter">
              +{Math.round(cell.baseValue / 1000)}K
            </span>
          </div>
        );
      } else if (cell.type === 'island') {
        const hasChest = cell.chestBonus > 0;
        bgClass = hasChest
          ? 'bg-gradient-to-br from-emerald-500 via-teal-600 to-amber-500 border-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.75)]'
          : 'bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 border-emerald-300/80';
        content = (
          <div className="flex flex-col items-center justify-center leading-none relative w-full h-full">
            <span className="text-[18px] drop-shadow">{hasChest ? '🎁' : '🏝️'}</span>
            <span className="text-[9px] font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] tracking-tighter">
              {formatItalianPoints(cell.baseValue + cell.chestBonus)}
            </span>
            {hasChest && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-300 border border-amber-900 animate-ping" />
            )}
          </div>
        );
      } else if (cell.type === 'rock') {
        bgClass =
          'bg-gradient-to-br from-rose-900 via-red-900 to-slate-900 border-rose-400/80 shadow-[inset_0_0_14px_rgba(244,63,94,0.45)]';
        content = (
          <div className="flex flex-col items-center justify-center leading-none">
            <span className="text-[17px]">🪨</span>
            <span className="text-[9px] font-black text-rose-200 tracking-tighter">
              {formatItalianPoints(-Math.abs(cell.baseValue || rules.rockPenalty))}
            </span>
          </div>
        );
      } else {
        bgClass = 'bg-[#061322]/90 border-sky-500/25';
        content = (
          <div className="flex flex-col items-center justify-center opacity-70 leading-none">
            <span className="text-[16px]">🌊</span>
          </div>
        );
      }
    } else if (isPeeking) {
      // Sbirciatina SOLO sul monitor del Relatore
      if (cell.type === 'submarine') {
        bgClass = 'bg-amber-950/80 border-amber-400/70';
        content = <span className="text-[16px] opacity-85">🚢</span>;
      } else if (cell.type === 'island') {
        bgClass = cell.chestBonus > 0 ? 'bg-amber-900/50 border-amber-300/70' : 'bg-emerald-950/70 border-emerald-400/40';
        content = (
          <div className="flex flex-col items-center leading-none opacity-80">
            <span className="text-[11px]">{cell.chestBonus > 0 ? '🎁' : '🏝️'}</span>
            <span className="text-[8px] font-bold text-emerald-200">
              {formatItalianPoints(cell.baseValue + cell.chestBonus)}
            </span>
          </div>
        );
      } else if (cell.type === 'rock') {
        bgClass = 'bg-rose-950/75 border-rose-400/50';
        content = <span className="text-[13px] opacity-80">🪨</span>;
      }
    }

    // Pallino del colore della squadra che ha colpito la casella
    const ownerColor =
      cell.revealed && cell.revealedByTeam !== null ? TEAM_STYLES[cell.revealedByTeam]?.hex : null;

    return (
      <button
        key={cell.index}
        type="button"
        disabled={!canClick}
        onClick={() => handleFireCell(cell.index)}
        onMouseEnter={() => canClick && setHoveredCoord(cell.coord)}
        onMouseLeave={() => setHoveredCoord(null)}
        title={
          isPeeking
            ? `[RELATORE] ${cell.coord}: ${
                cell.type === 'submarine'
                  ? `Sottomarino (+${cell.baseValue})`
                  : cell.type === 'island'
                    ? `Isola (+${cell.baseValue}${cell.chestBonus > 0 ? ` + forziere ${cell.chestBonus}` : ''})`
                    : cell.type === 'rock'
                      ? `Scoglio (-${Math.abs(cell.baseValue)})`
                      : 'Acqua'
              }`
            : cell.coord
        }
        className={`relative rounded-[6px] border transition-all duration-300 flex items-center justify-center overflow-hidden ${bgClass} ${
          canClick ? 'cursor-crosshair active:scale-90 hover:scale-[1.06] hover:z-10' : 'cursor-default'
        } ${isHovered ? 'ring-2 ring-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.65)]' : ''}`}
      >
        {content}
        {ownerColor && (
          <span
            className="absolute bottom-[2px] right-[2px] w-2 h-2 rounded-full border border-black/60"
            style={{ backgroundColor: ownerColor }}
          />
        )}
      </button>
    );
  };

  // ── Rendering blocco di cristallo (Gialla 9-10 / Verde 6-8 / Blu 1-5) ─────
  const renderCrystalTierGroup = (tier: 'yellow' | 'green' | 'blue', positions: number[]) => {
    const visual = TIER_VISUALS[tier];
    return (
      <div key={tier} className="w-full flex flex-col gap-1.5">
        {/* Badge di fascia con colpi assegnati */}
        <div className="flex items-center justify-between px-2">
          <span
            className={`px-3 py-0.5 rounded-full text-[13px] font-black uppercase tracking-wider border shadow ${visual.pillClass}`}
          >
            {visual.label}
          </span>
          <span className="text-[11px] font-bold text-cyan-200/70 uppercase tracking-widest">
            Pos. {positions[0]}–{positions[positions.length - 1]}
          </span>
        </div>

        {/* Guscio cristallino ottagonale */}
        <div
          className="w-full p-[2.5px]"
          style={{
            clipPath: CRYSTAL_CLIP,
            background: visual.border,
            filter: visual.glow,
          }}
        >
          <div
            className="relative w-full p-2.5 flex flex-col gap-2 overflow-hidden"
            style={{
              clipPath: CRYSTAL_CLIP,
              background: visual.body,
            }}
          >
            {/* Glint speculare */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(115deg, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0.12) 28%, transparent 55%)',
              }}
            />
            {positions.map((pos) => {
              const isRevealed = Boolean(revealedList[pos]) || revealAll;
              const isLatest = lastAnswerPos === pos && isRevealed;
              const answerText = (lista10[pos - 1] || '').trim() || `Risposta ${pos}`;
              return (
                <div
                  key={pos}
                  onClick={() => !isRevealed && effectiveStep >= 2 && handleRevealListAnswer(pos)}
                  className={`relative z-10 flex items-center gap-3 px-3 py-1.5 rounded-xl transition-all duration-300 ${
                    !isRevealed && interactive && effectiveStep >= 2
                      ? 'cursor-pointer hover:bg-white/20 active:scale-[0.98]'
                      : ''
                  } ${isLatest ? 'ring-2 ring-white bg-white/25 scale-[1.01]' : ''}`}
                  title={
                    !isRevealed && effectiveStep >= 2
                      ? `Clicca per rivelare #${pos} (${getShotsForPosition(pos)} colpi alla squadra di turno)`
                      : undefined
                  }
                >
                  {/* Slot testo risposta */}
                  <div className="flex-1 h-[42px] flex items-center justify-center px-3 rounded-lg bg-black/15">
                    {isRevealed ? (
                      <AutoFitText
                        text={answerText}
                        maxFontSize={28}
                        minFontSize={14}
                        maxLines={1}
                        fallbackWidth={520}
                        fallbackHeight={42}
                        align="center"
                        className={`font-black uppercase tracking-tight ${visual.rowTextRevealed}`}
                      />
                    ) : (
                      <span
                        className={`text-[18px] font-black tracking-[0.35em] uppercase select-none ${visual.rowTextHidden}`}
                      >
                        • • • • • • •
                      </span>
                    )}
                  </div>

                  {/* Gemma ottagonale numerica (1..10) */}
                  <div
                    className="w-[46px] h-[46px] shrink-0 p-[2px] flex items-center justify-center"
                    style={{
                      clipPath: DIAMOND_CLIP,
                      background: visual.border,
                    }}
                  >
                    <div
                      className="w-full h-full flex items-center justify-center"
                      style={{
                        clipPath: DIAMOND_CLIP,
                        background: isRevealed ? visual.body : visual.badgeUnrevealedBg,
                      }}
                    >
                      <span
                        className={`font-black text-[22px] leading-none tabular-nums ${
                          isRevealed ? visual.rowTextRevealed : visual.badgeUnrevealedText
                        }`}
                      >
                        {pos}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // Posizione/dimensione animata del tabellone 10x10 (Step 2-3: sinistra, Step 4: ZOOM al centro!)
  const boardContainerStyle: React.CSSProperties = isBoardCentered
    ? {
        left: '50%',
        top: '54%',
        width: '770px',
        transform: 'translate(-50%, -50%) scale(1)',
        opacity: 1,
        zIndex: 30,
      }
    : showBoard
      ? {
          left: '4.2%',
          top: '52%',
          width: '720px',
          transform: 'translate(0, -50%) scale(1)',
          opacity: 1,
          zIndex: 20,
        }
      : {
          left: '4.2%',
          top: '52%',
          width: '720px',
          transform: 'translate(-12%, -50%) scale(0.9)',
          opacity: 0,
          pointerEvents: 'none',
          zIndex: 10,
        };

  // Pannello destro (Domanda Lista): sempre nitido in Step 1-3, si ritira morbidamente in Step 4
  const listContainerStyle: React.CSSProperties = isBoardCentered
    ? {
        right: '3%',
        top: '52%',
        width: '680px',
        transform: 'translate(18%, -50%) scale(0.84)',
        opacity: 0.2,
        filter: 'blur(2px)',
        pointerEvents: 'none',
        zIndex: 5,
      }
    : {
        right: '4.2%',
        top: '52%',
        width: '740px',
        transform: 'translate(0, -50%) scale(1)',
        opacity: 1,
        filter: 'none',
        zIndex: 15,
      };

  return (
    <div className="relative w-full h-screen min-h-[1080px] overflow-hidden select-none bg-[#04101e] text-white">
      {/* ── Sfondo oceanico tattico ──────────────────────────────────────── */}
      {resolvedBg ? (
        <>
          <img
            src={resolvedBg}
            alt="Sfondo Battaglia Navale"
            className="absolute inset-0 w-full h-full object-cover opacity-40 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-[#020b18]/85 via-[#051a30]/70 to-[#020912]/90 pointer-events-none" />
        </>
      ) : (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 25% 40%, rgba(14,165,233,0.22), transparent 50%), radial-gradient(circle at 75% 30%, rgba(121,43,166,0.22), transparent 48%), linear-gradient(160deg, #031122 0%, #051c33 45%, #020c18 100%)',
          }}
        />
      )}

      {/* Griglia sonar di sfondo */}
      <div
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, #38bdf8 1px, transparent 1px), linear-gradient(to bottom, #38bdf8 1px, transparent 1px)',
          backgroundSize: '60px 60px',
        }}
      />

      {/* ── Barra Superiore Titolo & Squadra di Turno ────────────────────── */}
      <div className="absolute top-[24px] left-[4.2%] right-[4.2%] z-40 flex items-center justify-between gap-4 pointer-events-none">
        <div className="flex items-center gap-3 pointer-events-auto">
          <div className="px-4 py-1.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 backdrop-blur-md flex items-center gap-2">
            <span className="text-lg">⚓</span>
            <span className="text-sm font-black uppercase tracking-widest text-cyan-200">
              {data.titoloGioco || 'BATTAGLIA NAVALE'}
            </span>
          </div>
          {data.categoria && (
            <div className="px-3.5 py-1.5 rounded-full bg-purple-600/30 border border-purple-400/50 text-xs font-black uppercase tracking-wider text-purple-200">
              {data.categoria}
            </div>
          )}
        </div>

        {/* Squadra di turno + punteggi rapidi */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {TEAM_STYLES.map((st, idx) => {
            const isCurrent = idx === safeActiveTeamIdx;
            return (
              <button
                key={idx}
                type="button"
                disabled={!interactive}
                onClick={() => isPresenterMode && setActiveTeamIdx(idx)}
                className={`px-4 py-1.5 rounded-full border-2 transition-all flex items-center gap-2.5 ${
                  isCurrent
                    ? `${st.bg} ${st.border} ${st.glow} scale-105`
                    : 'bg-slate-950/60 border-white/10 opacity-65 hover:opacity-100'
                } ${interactive && isPresenterMode ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${st.solid}`} />
                <span className={`text-xs font-black uppercase tracking-wider ${isCurrent ? 'text-white' : 'text-slate-300'}`}>
                  {teamNames[idx] || st.name}
                </span>
                <span className="text-xs font-mono font-bold text-white/90">
                  {formatItalianPoints(scores[idx] || 0).replace(/^\+/, '')}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Banner Colpi Rimanenti al centro (visibile nello Step 4) ─────── */}
      {isBoardCentered && (
        <div className="absolute top-[78px] left-1/2 -translate-x-1/2 z-40 animate-in fade-in duration-500">
          <div
            className={`px-7 py-2.5 rounded-2xl border-2 backdrop-blur-xl flex items-center gap-5 ${activeTeamStyle.bg} ${activeTeamStyle.border} ${activeTeamStyle.glow}`}
          >
            <div className="flex flex-col leading-tight">
              <span className="text-[10px] font-black uppercase tracking-[0.22em] text-white/75">
                {lastAnswerPos
                  ? `RISPOSTA #${lastAnswerPos} • ${getTierLabel(lastAnswerPos)}`
                  : 'FASE DI FUOCO'}
              </span>
              <span className={`text-xl font-black uppercase tracking-wide ${activeTeamStyle.text}`}>
                {activeTeamName}
              </span>
            </div>

            <div className="h-9 w-[1px] bg-white/25" />

            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-white/85">
                COLPI
              </span>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: Math.max(shotsTotal, shotsRemaining, 0) }).map((_, i) => {
                  const active = i < shotsRemaining;
                  return (
                    <div
                      key={i}
                      className={`w-7 h-7 rounded-full border-2 flex items-center justify-center text-sm transition-all duration-300 ${
                        active
                          ? 'bg-amber-400 border-yellow-100 text-neutral-950 scale-110 shadow-[0_0_16px_rgba(251,191,36,0.9)]'
                          : 'bg-slate-900/70 border-white/20 text-white/25 scale-90'
                      }`}
                    >
                      {active ? '🎯' : '•'}
                    </div>
                  );
                })}
                {Math.max(shotsTotal, shotsRemaining) === 0 && (
                  <span className="text-sm font-black text-white/70">0</span>
                )}
              </div>
              <span className="ml-1 text-2xl font-black font-mono tabular-nums text-white">
                {shotsRemaining}
                {shotsTotal > 0 ? `/${shotsTotal}` : ''}
              </span>
            </div>

            {interactive && isPresenterMode && shotsRemaining === 0 && (
              <button
                type="button"
                onClick={handleEndVolleyAndNextTeam}
                className="ml-2 px-4 py-1.5 rounded-xl bg-white text-slate-950 font-black text-xs uppercase tracking-wider hover:bg-amber-300 transition-colors cursor-pointer shadow-lg animate-pulse"
              >
                Fine Turno →
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── SINISTRA (o CENTRO in Step 4): TABELLONE 10×10 ───────────────── */}
      <div
        className="absolute transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col gap-2.5"
        style={boardContainerStyle}
      >
        <div
          className={`relative rounded-3xl p-3.5 backdrop-blur-xl border-2 transition-all duration-700 ${
            isBoardCentered
              ? `bg-[#051526]/95 ${activeTeamStyle.border} ${activeTeamStyle.glow}`
              : 'bg-[#051526]/88 border-cyan-400/50 shadow-[0_18px_60px_rgba(0,0,0,0.65)]'
          }`}
        >
          {/* Intestazione colonne A..J */}
          <div className="grid grid-cols-[34px_repeat(10,minmax(0,1fr))] gap-[5px] mb-1">
            <div className="flex items-center justify-center text-xs text-cyan-300/60 font-black">
              ⚓
            </div>
            {COL_LETTERS.map((letter) => (
              <div
                key={letter}
                className="text-center font-black text-sm text-cyan-200 tracking-wider select-none"
              >
                {letter}
              </div>
            ))}
          </div>

          {/* Griglia 10 righe x 10 colonne */}
          <div className="flex flex-col gap-[5px]">
            {Array.from({ length: 10 }, (_, rowIdx) => (
              <div
                key={rowIdx}
                className={`grid grid-cols-[34px_repeat(10,minmax(0,1fr))] gap-[5px] ${
                  isBoardCentered ? 'h-[60px]' : 'h-[55px]'
                }`}
              >
                <div className="flex items-center justify-center font-black text-sm text-cyan-200 tabular-nums select-none">
                  {rowIdx + 1}
                </div>
                {Array.from({ length: 10 }, (_, colIdx) =>
                  renderCell(effectiveBoard[rowIdx * 10 + colIdx])
                )}
              </div>
            ))}
          </div>

          {/* Legenda compatta e contatori live */}
          <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200">
              <span>🚢</span>
              <span>Sottomarino: {boardStats.submarineFound ? 'TROVATO' : '1'} (+{formatItalianPoints(rules.submarinePoints).replace(/^\+/, '')})</span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-200">
              <span>🏝️</span>
              <span>Isole: {boardStats.islandsRemaining}/{boardStats.islandsTotal} ({formatItalianPoints(rules.islandMinPoints).replace(/^\+/, '')}–{formatItalianPoints(rules.islandMaxPoints).replace(/^\+/, '')})</span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-400/35 text-rose-200">
              <span>🪨</span>
              <span>Scogli: {boardStats.rocksRemaining}/{boardStats.rocksTotal} (-{formatItalianPoints(rules.rockPenalty).replace(/^\+/, '')})</span>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-400/35 text-sky-200">
              <span>🌊</span>
              <span>Acqua: {boardStats.waterRemaining}</span>
            </div>
            {boardStats.hiddenChestsCount > 0 && (
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-yellow-400/25 border border-yellow-300 text-yellow-200 animate-pulse">
                <span>🎁</span>
                <span>
                  {boardStats.hiddenChestsCount} {boardStats.hiddenChestsCount === 1 ? 'forziere' : 'forzieri'} nascosti (+{formatItalianPoints(boardStats.hiddenChestsTotalPoints).replace(/^\+/, '')})
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── DESTRA: DOMANDA LISTA (Stile Scalata dei Cristalli) ──────────── */}
      <div
        className="absolute transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col gap-3.5"
        style={listContainerStyle}
      >
        {/* Pill domanda (identica all'estetica Box 2 Scalata dei Cristalli) */}
        <div
          className="w-full px-8 py-5 bg-[#792ba6] border-[#0f2d54] flex items-center justify-center shadow-[0_0_40px_rgba(121,43,166,0.5)]"
          style={{
            borderWidth: '8px',
            borderRadius: '999px',
          }}
        >
          <AutoFitText
            text={data.domanda || 'Domanda Lista'}
            maxFontSize={38}
            minFontSize={18}
            maxLines={2}
            lineHeight={1.08}
            fallbackWidth={660}
            fallbackHeight={78}
            align="center"
            className="text-white font-black uppercase tracking-tight"
          />
        </div>

        {/* 3 blocchi cristallini: Gialla (9-10 = 5 colpi), Verde (6-8 = 3 colpi), Blu (1-5 = 2 colpi) */}
        <div className="flex flex-col gap-3">
          {renderCrystalTierGroup('yellow', [9, 10])}
          {renderCrystalTierGroup('green', [6, 7, 8])}
          {renderCrystalTierGroup('blue', [1, 2, 3, 4, 5])}
        </div>
      </div>

      {/* ── Ultimi spari log (lato sinistro in Step 4, discreto) ─────────── */}
      {isBoardCentered && shotLog.length > 0 && (
        <div className="absolute left-[2.5%] top-[54%] -translate-y-1/2 z-30 w-[230px] flex flex-col gap-1.5 pointer-events-none">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-200/70 px-1">
            Ultimi colpi
          </span>
          {shotLog.slice(0, 5).map((entry) => {
            const ts = TEAM_STYLES[entry.teamIdx] || TEAM_STYLES[0];
            return (
              <div
                key={entry.id}
                className="px-3 py-1.5 rounded-xl bg-slate-950/80 border border-white/10 backdrop-blur-md flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${ts.solid}`} />
                  <span className="font-mono font-black text-white">{entry.coord}</span>
                  <span>
                    {entry.cellType === 'submarine'
                      ? '🚢'
                      : entry.cellType === 'island'
                        ? entry.chestBonus > 0
                          ? '🎁'
                          : '🏝️'
                        : entry.cellType === 'rock'
                          ? '🪨'
                          : '🌊'}
                  </span>
                </div>
                <span
                  className={`font-mono font-black ${
                    entry.totalDelta > 0
                      ? 'text-emerald-300'
                      : entry.totalDelta < 0
                        ? 'text-rose-300'
                        : 'text-slate-400'
                  }`}
                >
                  {formatItalianPoints(entry.totalDelta)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Overlay GRANDE X ROSSA ("Non in Lista") ──────────────────────── */}
      {showError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm pointer-events-none animate-in fade-in duration-150">
          <div className="flex flex-col items-center gap-4">
            <div className="w-[260px] h-[260px] rounded-full bg-red-600/25 border-8 border-red-500 flex items-center justify-center shadow-[0_0_90px_rgba(239,68,68,0.85)] animate-pulse">
              <span className="text-[170px] font-black text-red-500 leading-none drop-shadow-[0_0_25px_rgba(239,68,68,0.9)]">
                ✕
              </span>
            </div>
            <div className="px-8 py-2.5 rounded-full bg-red-950/95 border-2 border-red-400 text-2xl font-black uppercase tracking-widest text-red-100 shadow-2xl">
              NON IN LISTA — PASSA IL TURNO!
            </div>
          </div>
        </div>
      )}

      {/* ── Overlay Risultato Sparo (sincronizzato su tutte le finestre) ─── */}
      {activeFeedback && (
        <div className="absolute inset-x-0 bottom-[82px] z-50 flex justify-center pointer-events-none animate-in fade-in zoom-in-95 duration-200">
          <div
            className={`px-9 py-4 rounded-3xl border-4 backdrop-blur-xl shadow-2xl flex items-center gap-5 ${
              activeFeedback.cellType === 'submarine'
                ? 'bg-amber-500/95 border-yellow-100 text-neutral-950 shadow-[0_0_70px_rgba(251,191,36,0.95)]'
                : activeFeedback.cellType === 'island'
                  ? 'bg-emerald-950/95 border-emerald-300 text-white shadow-[0_0_50px_rgba(16,185,129,0.7)]'
                  : activeFeedback.cellType === 'rock'
                    ? 'bg-rose-950/95 border-rose-400 text-white shadow-[0_0_50px_rgba(244,63,94,0.7)]'
                    : 'bg-sky-950/92 border-sky-400/70 text-sky-100 shadow-[0_0_30px_rgba(14,165,233,0.4)]'
            }`}
          >
            <span className="text-5xl">
              {activeFeedback.cellType === 'submarine'
                ? '🚢'
                : activeFeedback.cellType === 'island'
                  ? activeFeedback.chestBonus > 0
                    ? '🎁'
                    : '🏝️'
                  : activeFeedback.cellType === 'rock'
                    ? '🪨'
                    : '🌊'}
            </span>
            <div className="flex flex-col leading-tight">
              <span className="text-xs font-black uppercase tracking-[0.2em] opacity-80">
                {activeFeedback.coord} • {teamNames[activeFeedback.teamIdx] || TEAM_STYLES[activeFeedback.teamIdx]?.name}
              </span>
              <span className="text-3xl font-black uppercase tracking-tight">
                {activeFeedback.cellType === 'submarine'
                  ? 'SOTTOMARINO TROVATO!'
                  : activeFeedback.cellType === 'island'
                    ? activeFeedback.chestBonus > 0
                      ? 'ISOLA + FORZIERE!'
                      : 'ISOLA DEL TESORO!'
                    : activeFeedback.cellType === 'rock'
                      ? 'SCOGLIO COLPITO!'
                      : 'ACQUA!'}
              </span>
              {activeFeedback.cellType === 'island' && activeFeedback.chestBonus > 0 && (
                <span className="text-sm font-black text-amber-300">
                  Tesoro {formatItalianPoints(activeFeedback.baseValue)} + Forziere {formatItalianPoints(activeFeedback.chestBonus)}!
                </span>
              )}
              {activeFeedback.cellType === 'rock' && (
                <span className="text-sm font-bold text-rose-200">
                  {activeFeedback.chestHiddenSuccess
                    ? `${formatItalianPoints(Math.abs(activeFeedback.baseValue)).replace(/^\+/, '')} pt nascosti in un'isola segreta!`
                    : 'Nessuna isola coperta rimasta per il forziere.'}
                  {isPresenterMode && activeFeedback.chestHiddenOnCoord && (
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-black/50 text-amber-300 text-xs font-mono">
                      [Solo Relatore: {activeFeedback.chestHiddenOnCoord}]
                    </span>
                  )}
                </span>
              )}
            </div>
            <div
              className={`ml-2 px-4 py-2 rounded-2xl font-mono font-black text-3xl ${
                activeFeedback.cellType === 'submarine'
                  ? 'bg-neutral-950/15 text-neutral-950'
                  : activeFeedback.totalDelta > 0
                    ? 'bg-emerald-500/25 text-emerald-200'
                    : activeFeedback.totalDelta < 0
                      ? 'bg-rose-500/30 text-rose-200'
                      : 'bg-white/10 text-sky-200'
              }`}
            >
              {formatItalianPoints(activeFeedback.totalDelta)} PT
            </div>
          </div>
        </div>
      )}

      {/* ── Barra Controlli Relatore (SOLO Presenter / Sandbox) ──────────── */}
      {interactive && isPresenterMode && (
        <div className="absolute bottom-[14px] left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-slate-950/92 border border-white/15 backdrop-blur-xl shadow-2xl whitespace-nowrap">
          {[
            { n: 1, label: '1: Lista' },
            { n: 2, label: '2: Tabellone' },
            { n: 3, label: '3: Risposte' },
            { n: 4, label: '4: Fuoco (Centro)' },
          ].map((s) => (
            <button
              key={s.n}
              type="button"
              onClick={() => {
                if (s.n === 4 && canPlayAudio && effectiveStep !== 4) battleshipSoundFX.playBoardZoom();
                setStep(s.n);
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer ${
                effectiveStep === s.n
                  ? s.n === 4
                    ? 'bg-cyan-400 text-slate-950 ring-2 ring-cyan-200'
                    : 'bg-amber-400 text-slate-950 ring-2 ring-amber-200'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300'
              }`}
            >
              {s.label}
            </button>
          ))}

          <div className="h-4 w-[1px] bg-white/15 mx-1" />

          <button
            type="button"
            onClick={handleWrongListAnswer}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-black bg-red-600 hover:bg-red-500 text-white cursor-pointer"
            title="Tasto [X]: Mostra X rossa e passa alla squadra successiva"
          >
            ✕ Non in Lista [X]
          </button>

          <button
            type="button"
            onClick={handleEndVolleyAndNextTeam}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-black bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
            title="Tasto [N]: Torna alla lista e passa alla squadra successiva"
          >
            Prossima Squadra [N]
          </button>

          <div className="h-4 w-[1px] bg-white/15 mx-1" />

          <button
            type="button"
            onClick={() => setPresenterPeek((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer ${
              presenterPeek
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-700'
            }`}
            title="Tasto [P]: Mostra solo a te la posizione di sottomarino, isole, scogli e forzieri"
          >
            {presenterPeek ? '👁️ Sbirciatina ON' : '👁️ Sbirciatina [P]'}
          </button>

          <button
            type="button"
            onClick={() => setRevealMapAll((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-black bg-purple-900/80 hover:bg-purple-800 border border-purple-400/50 text-purple-100 cursor-pointer"
            title="Tasto [Shift+R]: Rivela tutta la griglia senza assegnare punti"
          >
            {revealMapAll ? 'Nascondi Mappa' : 'Rivela Mappa'}
          </button>

          <button
            type="button"
            onClick={handleRegenerateBoard}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-black bg-slate-800 hover:bg-slate-700 border border-white/15 text-cyan-200 cursor-pointer"
            title="Genera una nuova disposizione casuale 1+30+20+49"
          >
            🔀 Rimescola
          </button>
        </div>
      )}
    </div>
  );
}

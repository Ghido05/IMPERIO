// =========================================================================
// LOGICA E TIPI — GIOCO "BATTAGLIA NAVALE" (CON DOMANDE LISTE)
// 100 caselle esatte: 1 sottomarino (+7.000 pt), 30 isole (1.000–3.000 pt),
// 20 scogli (-1.000 pt nascosti come forziere in un'isola random), 49 acqua.
// =========================================================================

export type BattleshipCellType = 'submarine' | 'island' | 'rock' | 'water';

export interface BattleshipCell {
  index: number; // 0..99
  row: number;   // 0..9 (1..10)
  col: number;   // 0..9 (A..J)
  coord: string; // es. "A1", "D7", "J10"
  type: BattleshipCellType;
  baseValue: number;      // 7000 per sottomarino, 1000..3000 per isola, -1000 per scoglio, 0 per acqua
  chestBonus: number;     // forzieri da +1000 accumulati quando altre squadre prendono uno scoglio
  chestOwners: number[];  // indici squadra (0,1,2) i cui punti persi sono nascosti qui
  revealed: boolean;
  revealedByTeam: number | null;
}

export interface BattleshipRulesConfig {
  submarinePoints: number;   // default 7000
  islandMinPoints: number;   // default 1000
  islandMaxPoints: number;   // default 3000
  islandCount: number;       // default 30
  rockPenalty: number;       // default 1000 (valore positivo da sottrarre e nascondere)
  rockCount: number;         // default 20
}

export const DEFAULT_BATTLESHIP_RULES: BattleshipRulesConfig = {
  submarinePoints: 7000,
  islandMinPoints: 1000,
  islandMaxPoints: 3000,
  islandCount: 30,
  rockPenalty: 1000,
  rockCount: 20,
};

export const COL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;

export function getCoordLabel(row: number, col: number): string {
  return `${COL_LETTERS[col] ?? '?'}${row + 1}`;
}

export function getTierForPosition(pos: number): 'yellow' | 'green' | 'blue' {
  if (pos >= 9) return 'yellow';
  if (pos >= 6) return 'green';
  return 'blue';
}

/** Numero di colpi assegnati in base alla posizione nella lista 1..10 */
export function getShotsForPosition(pos: number): number {
  if (pos >= 9) return 5; // Gialla: 9, 10
  if (pos >= 6) return 3; // Verde: 6, 7, 8
  return 2;               // Blu: 1, 2, 3, 4, 5
}

export function getTierLabel(pos: number): string {
  if (pos >= 9) return 'GIALLA';
  if (pos >= 6) return 'VERDE';
  return 'BLU';
}

/** Mescola un array in-place con Fisher-Yates */
function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Genera un valore tesoro casuale multiplo di 500 tra min e max inclusi (es. 1000, 1500, 2000, 2500, 3000) */
function randomIslandValue(minPts: number, maxPts: number): number {
  const min = Math.max(0, Math.min(minPts, maxPts));
  const max = Math.max(min, maxPts);
  const step = max - min >= 500 ? 500 : 100;
  const stepsCount = Math.floor((max - min) / step);
  return min + Math.floor(Math.random() * (stepsCount + 1)) * step;
}

/**
 * Genera la griglia 10x10 (100 caselle):
 * - 1 Sottomarino (7.000 pt)
 * - 30 Isole (valore nascosto 1.000..3.000 pt)
 * - 20 Scogli (-1.000 pt nascosti in un'isola random)
 * - 49 Acqua (0 pt)
 */
export function generateBattleshipBoard(rules?: Partial<BattleshipRulesConfig>): BattleshipCell[] {
  const cfg: BattleshipRulesConfig = {
    submarinePoints: rules?.submarinePoints ?? DEFAULT_BATTLESHIP_RULES.submarinePoints,
    islandMinPoints: rules?.islandMinPoints ?? DEFAULT_BATTLESHIP_RULES.islandMinPoints,
    islandMaxPoints: rules?.islandMaxPoints ?? DEFAULT_BATTLESHIP_RULES.islandMaxPoints,
    islandCount: Math.max(1, Math.min(80, rules?.islandCount ?? DEFAULT_BATTLESHIP_RULES.islandCount)),
    rockPenalty: Math.max(0, rules?.rockPenalty ?? DEFAULT_BATTLESHIP_RULES.rockPenalty),
    rockCount: Math.max(0, Math.min(80, rules?.rockCount ?? DEFAULT_BATTLESHIP_RULES.rockCount)),
  };

  // Garantisce sempre esattamente 100 caselle
  const submarineCount = 1;
  const maxIslands = Math.max(0, 99);
  const islands = Math.min(cfg.islandCount, maxIslands);
  const maxRocks = Math.max(0, 100 - submarineCount - islands);
  const rocks = Math.min(cfg.rockCount, maxRocks);
  const water = Math.max(0, 100 - submarineCount - islands - rocks);

  const types: BattleshipCellType[] = [
    ...Array<BattleshipCellType>(submarineCount).fill('submarine'),
    ...Array<BattleshipCellType>(islands).fill('island'),
    ...Array<BattleshipCellType>(rocks).fill('rock'),
    ...Array<BattleshipCellType>(water).fill('water'),
  ];

  const shuffledTypes = shuffle(types);

  return shuffledTypes.map((type, index) => {
    const row = Math.floor(index / 10);
    const col = index % 10;
    let baseValue = 0;
    if (type === 'submarine') baseValue = cfg.submarinePoints;
    else if (type === 'island') baseValue = randomIslandValue(cfg.islandMinPoints, cfg.islandMaxPoints);
    else if (type === 'rock') baseValue = -cfg.rockPenalty;

    return {
      index,
      row,
      col,
      coord: getCoordLabel(row, col),
      type,
      baseValue,
      chestBonus: 0,
      chestOwners: [],
      revealed: false,
      revealedByTeam: null,
    };
  });
}

export interface BattleshipBoardStats {
  totalUnrevealed: number;
  submarineFound: boolean;
  islandsRemaining: number;
  islandsTotal: number;
  rocksRemaining: number;
  rocksTotal: number;
  waterRemaining: number;
  hiddenChestsCount: number;
  hiddenChestsTotalPoints: number;
}

export function computeBoardStats(board: BattleshipCell[]): BattleshipBoardStats {
  let totalUnrevealed = 0;
  let submarineFound = false;
  let islandsRemaining = 0;
  let islandsTotal = 0;
  let rocksRemaining = 0;
  let rocksTotal = 0;
  let waterRemaining = 0;
  let hiddenChestsCount = 0;
  let hiddenChestsTotalPoints = 0;

  for (const cell of board) {
    if (!cell.revealed) totalUnrevealed++;
    if (cell.type === 'submarine' && cell.revealed) submarineFound = true;
    if (cell.type === 'island') {
      islandsTotal++;
      if (!cell.revealed) {
        islandsRemaining++;
        if (cell.chestBonus > 0) {
          hiddenChestsCount += cell.chestOwners?.length || 1;
          hiddenChestsTotalPoints += cell.chestBonus;
        }
      }
    }
    if (cell.type === 'rock') {
      rocksTotal++;
      if (!cell.revealed) rocksRemaining++;
    }
    if (cell.type === 'water' && !cell.revealed) waterRemaining++;
  }

  return {
    totalUnrevealed,
    submarineFound,
    islandsRemaining,
    islandsTotal,
    rocksRemaining,
    rocksTotal,
    waterRemaining,
    hiddenChestsCount,
    hiddenChestsTotalPoints,
  };
}

export interface BattleshipShotFeedback {
  id: number;
  coord: string;
  cellType: BattleshipCellType;
  teamIdx: number;
  baseValue: number;
  chestBonus: number;
  totalDelta: number;
  chestHiddenOnCoord?: string | null; // salvato internamente solo per il relatore (mai mostrato al pubblico!)
  chestHiddenSuccess?: boolean;
}

export interface BattleshipShotLogEntry {
  id: number;
  coord: string;
  cellType: BattleshipCellType;
  teamIdx: number;
  totalDelta: number;
  chestBonus: number;
}

export function formatItalianPoints(points: number): string {
  const abs = Math.abs(Math.round(points));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (points > 0) return `+${formatted}`;
  if (points < 0) return `-${formatted}`;
  return '0';
}

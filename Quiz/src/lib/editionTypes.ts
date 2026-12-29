export interface EditionStats {
  gioco1Count: number;
  gioco2Count: number;
  gioco3Count: number;
  gioco4Count: number;
  gioco5Count: number;
  nadiaCount: number;
  mediaFilesCount: number;
  mediaSizeBytes: number;
}

export interface EditionMeta {
  id: string;
  name: string;
  year?: number;
  description?: string;
  locked: boolean;
  createdAt: string;
  updatedAt: string;
  stats: EditionStats;
}

export interface EditionsListResponse {
  success: boolean;
  rootDir: string;
  activeEditionId: string | null;
  editions: EditionMeta[];
  error?: string;
}

export type NewEditionMode = 'template' | 'blank' | 'from-current';

export function formatEditionBytes(bytes: number | undefined | null): string {
  const safe = typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(0)} KB`;
  if (safe < 1024 * 1024 * 1024) return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

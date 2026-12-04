export interface ObsConfigSummary {
  enabled: boolean;
  host: string;
  port: number;
  hasPassword: boolean;
}

export interface ObsState {
  connected: boolean;
  connecting: boolean;
  authError: string;
  lastError: string;
  currentScene: string;
  scenes: string[];
  recording: boolean;
  recordingPaused: boolean;
  recordingDurationMs: number;
  config: ObsConfigSummary;
}

export const INITIAL_OBS_STATE: ObsState = {
  connected: false,
  connecting: false,
  authError: '',
  lastError: '',
  currentScene: '',
  scenes: [],
  recording: false,
  recordingPaused: false,
  recordingDurationMs: 0,
  config: {
    enabled: true,
    host: '127.0.0.1',
    port: 4455,
    hasPassword: false,
  },
};

export function formatObsDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

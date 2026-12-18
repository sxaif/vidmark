export const DEFAULT_PLAYBACK_SPEED = 1;
export const MIN_PLAYBACK_SPEED = 0.1;
export const MAX_PLAYBACK_SPEED = 16;
export const PLAYBACK_SPEED_STEP = 0.25;
export const SITE_RULES_STORAGE_KEY = 'vidmark.siteRules.v1';
export const LOCAL_FILE_HOSTNAME = '__local_file__';

export function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed)) {
    return DEFAULT_PLAYBACK_SPEED;
  }
  const clamped = Math.min(MAX_PLAYBACK_SPEED, Math.max(MIN_PLAYBACK_SPEED, speed));
  return Math.round(clamped * 100) / 100;
}

export function stepSpeed(current: number, direction: -1 | 1, step = PLAYBACK_SPEED_STEP): number {
  return clampSpeed(clampSpeed(current) + direction * step);
}

export function formatSpeed(speed: number): string {
  const normalized = clampSpeed(speed);
  return `${Number(normalized.toFixed(2))}x`;
}

/** Lecture / écriture dans le localStorage, avec valeurs par défaut et contrôle des données. */
import { defaultCalcSettings, WEEKDAYS, type CalcSettings, type DayEntry, type DayKind } from './calc';

export interface AppSettings extends CalcSettings {
  /** afficher le bouton « Programmer l'alarme » (Raccourci iPhone) */
  alarmEnabled: boolean;
  /** nom exact du Raccourci iOS à lancer */
  shortcutName: string;
}

export interface Meta {
  /** permission de notification déjà demandée une fois */
  notifAsked: boolean;
  /** dernière notification envoyée : « AAAA-MM-JJ@minutes » */
  notified: string | null;
  /** dernière alarme programmée via le Raccourci */
  alarm: { date: string; time: number } | null;
  /** bandeau « installe l'app » masqué */
  installHintDismissed: boolean;
}

const KEYS = {
  settings: 'pointage.settings.v1',
  days: 'pointage.days.v1',
  meta: 'pointage.meta.v1',
} as const;

export function defaultAppSettings(): AppSettings {
  return { ...defaultCalcSettings(), alarmEnabled: true, shortcutName: 'Alarme départ' };
}

function defaultMeta(): Meta {
  return { notifAsked: false, notified: null, alarm: null, installHintDismissed: false };
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage plein ou indisponible : on continue sans planter
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isMinute = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1440;
const clampInt = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;

const KINDS: readonly DayKind[] = ['work', 'conge', 'ferie', 'half-am', 'half-pm'];

export function sanitizeSettings(raw: unknown): AppSettings {
  const s = defaultAppSettings();
  if (!isObj(raw)) return s;
  if (isObj(raw.rules)) {
    for (const wd of WEEKDAYS) {
      const r = (raw.rules as Record<string, unknown>)[wd];
      if (isObj(r)) {
        if (isMinute(r.objective)) s.rules[wd].objective = r.objective;
        if (typeof r.hasPause === 'boolean') s.rules[wd].hasPause = r.hasPause;
      }
    }
  }
  s.defaultPause = clampInt(raw.defaultPause, 0, 600, s.defaultPause);
  s.minPause = clampInt(raw.minPause, 0, 600, s.minPause);
  if (typeof raw.alarmEnabled === 'boolean') s.alarmEnabled = raw.alarmEnabled;
  if (typeof raw.shortcutName === 'string' && raw.shortcutName.trim()) s.shortcutName = raw.shortcutName.trim();
  return s;
}

export function sanitizeDays(raw: unknown): Record<string, DayEntry> {
  const out: Record<string, DayEntry> = {};
  if (!isObj(raw)) return out;
  for (const [key, v] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !isObj(v)) continue;
    const time = (x: unknown): number | null => (isMinute(x) ? x : null);
    out[key] = {
      kind: KINDS.includes(v.kind as DayKind) ? (v.kind as DayKind) : 'work',
      arrival: time(v.arrival),
      pauseStart: time(v.pauseStart),
      pauseEnd: time(v.pauseEnd),
      departure: time(v.departure),
    };
  }
  return out;
}

export const loadSettings = (): AppSettings => sanitizeSettings(read(KEYS.settings));
export const saveSettings = (s: AppSettings): void => write(KEYS.settings, s);

export const loadDays = (): Record<string, DayEntry> => sanitizeDays(read(KEYS.days));
export const saveDays = (d: Record<string, DayEntry>): void => write(KEYS.days, d);

export function loadMeta(): Meta {
  const raw = read(KEYS.meta);
  return isObj(raw) ? { ...defaultMeta(), ...(raw as Partial<Meta>) } : defaultMeta();
}
export const saveMeta = (m: Meta): void => write(KEYS.meta, m);

export function clearAll(): void {
  for (const key of Object.values(KEYS)) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* rien */
    }
  }
}

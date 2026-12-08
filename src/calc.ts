/**
 * Logique de calcul pure : aucune dépendance au DOM, à l'horloge ni au stockage.
 * Toutes les heures sont des minutes depuis minuit (8h00 → 480).
 * Les jours sont des clés « AAAA-MM-JJ ». Le passage de minuit n'est pas géré.
 */

export type Minutes = number;

/** work = journée normale ; conge / ferie = journée entière ; half-am / half-pm = ½ congé matin / après-midi */
export type DayKind = 'work' | 'conge' | 'ferie' | 'half-am' | 'half-pm';

export interface DayEntry {
  kind: DayKind;
  arrival: Minutes | null;
  pauseStart: Minutes | null;
  pauseEnd: Minutes | null;
  departure: Minutes | null;
}

export interface DayRule {
  /** temps à faire ce jour-là */
  objective: Minutes;
  /** pause midi ce jour-là */
  hasPause: boolean;
}

/** 1 = lundi … 5 = vendredi */
export type Weekday = 1 | 2 | 3 | 4 | 5;
export const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5];

export interface CalcSettings {
  rules: Record<Weekday, DayRule>;
  /** pause utilisée pour l'estimation tant que la vraie pause n'est pas saisie */
  defaultPause: Minutes;
  /** pause minimale décomptée les jours avec pause (0 = durée réelle) */
  minPause: Minutes;
}

export function defaultCalcSettings(): CalcSettings {
  return {
    rules: {
      1: { objective: 7 * 60 + 45, hasPause: true },
      2: { objective: 7 * 60 + 45, hasPause: true },
      3: { objective: 7 * 60 + 45, hasPause: true },
      4: { objective: 7 * 60 + 45, hasPause: true },
      5: { objective: 4 * 60, hasPause: false },
    },
    defaultPause: 45,
    minPause: 0,
  };
}

export function emptyDay(kind: DayKind = 'work'): DayEntry {
  return { kind, arrival: null, pauseStart: null, pauseEnd: null, departure: null };
}

// ---------------------------------------------------------------------------
// Heures et durées
// ---------------------------------------------------------------------------

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** "08:05", "8:05", "8h05", "8h" → minutes ; null si invalide. */
export function parseTime(text: string): Minutes | null {
  const m = /^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?\s*$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] === undefined ? 0 : Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 990 → "16:30" (format des champs heure) */
export function formatClock(minutes: Minutes): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

/** 465 → "7h45" (valeur absolue, sans signe) */
export function formatDuration(minutes: Minutes): string {
  const m = Math.abs(Math.round(minutes));
  return `${Math.floor(m / 60)}h${pad2(m % 60)}`;
}

/** 30 → "+0h30", -65 → "−1h05", 0 → "0h00" */
export function formatSigned(minutes: Minutes): string {
  if (minutes === 0) return '0h00';
  return `${minutes > 0 ? '+' : '−'}${formatDuration(minutes)}`;
}

/** Durée courte pour le compte à rebours : 45 → "45 min", 134 → "2h14" */
export function formatRemaining(minutes: Minutes): string {
  return minutes < 60 ? `${minutes} min` : formatDuration(minutes);
}

// ---------------------------------------------------------------------------
// Dates (clés AAAA-MM-JJ, calculs en UTC pour ignorer l'heure d'été)
// ---------------------------------------------------------------------------

/** Clé du jour local d'un objet Date */
export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function keyToUtc(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function utcToKey(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** 1 = lundi … 7 = dimanche */
export function weekdayOf(key: string): number {
  const day = keyToUtc(key).getUTCDay();
  return day === 0 ? 7 : day;
}

export function addDays(key: string, n: number): string {
  const d = keyToUtc(key);
  d.setUTCDate(d.getUTCDate() + n);
  return utcToKey(d);
}

export function mondayOf(key: string): string {
  return addDays(key, 1 - weekdayOf(key));
}

/** Les 5 jours ouvrés (lundi → vendredi) de la semaine contenant `key` */
export function weekKeys(key: string): string[] {
  const monday = mondayOf(key);
  return [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
}

/** Règle du jour : objectif et pause. Samedi et dimanche : rien à faire. */
export function ruleFor(key: string, settings: CalcSettings): DayRule {
  const wd = weekdayOf(key);
  return wd <= 5 ? settings.rules[wd as Weekday] : { objective: 0, hasPause: false };
}

// ---------------------------------------------------------------------------
// Une journée
// ---------------------------------------------------------------------------

export function isOff(kind: DayKind): boolean {
  return kind === 'conge' || kind === 'ferie';
}

export function isHalf(kind: DayKind): boolean {
  return kind === 'half-am' || kind === 'half-pm';
}

/** La pause midi s'applique-t-elle ? Pas pour les demi-journées ni les jours sans pause. */
export function usesPause(entry: DayEntry, rule: DayRule): boolean {
  return entry.kind === 'work' && rule.hasPause;
}

/**
 * Temps crédité sans être travaillé : tout l'objectif pour un congé ou un férié,
 * la moitié arrondie à la minute supérieure pour une demi-journée (7h45 → 3h53).
 */
export function creditFor(kind: DayKind, objective: Minutes): Minutes {
  if (isOff(kind)) return objective;
  if (isHalf(kind)) return Math.ceil(objective / 2);
  return 0;
}

export type Field = 'arrival' | 'pauseStart' | 'pauseEnd' | 'departure';

/** Champs à saisir ce jour-là, dans l'ordre */
export function fieldsFor(entry: DayEntry, rule: DayRule): Field[] {
  if (isOff(entry.kind)) return [];
  return usesPause(entry, rule) ? ['arrival', 'pauseStart', 'pauseEnd', 'departure'] : ['arrival', 'departure'];
}

const FIELD_NOUN: Record<Field, string> = {
  arrival: "l'arrivée",
  pauseStart: 'le début de pause',
  pauseEnd: 'la fin de pause',
  departure: 'le départ',
};

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Vérifie l'ordre des heures saisies. Renvoie un message d'erreur ou null. */
export function validateDay(entry: DayEntry, rule: DayRule): string | null {
  const fields = fieldsFor(entry, rule);
  if (fields.includes('pauseEnd') && entry.pauseEnd !== null && entry.pauseStart === null) {
    return 'Saisis aussi le début de pause.';
  }
  let prev: Field | null = null;
  for (const f of fields) {
    const v = entry[f];
    if (v === null) continue;
    if (prev !== null && v < (entry[prev] as number)) {
      return `${capitalize(FIELD_NOUN[f])} doit être après ${FIELD_NOUN[prev]}.`;
    }
    prev = f;
  }
  return null;
}

export interface DayResult {
  /** journée prise en compte dans le solde */
  complete: boolean;
  /** aucun badgeage saisi */
  empty: boolean;
  /** temps réellement travaillé (pause déduite) */
  worked: Minutes;
  /** heures comptées = travaillées + crédit congé */
  done: Minutes;
  /** done − objectif (0 si la journée est incomplète) */
  delta: Minutes;
  /** message si les heures sont incohérentes ou incomplètes alors que le départ est saisi */
  error: string | null;
}

export function dayResult(entry: DayEntry, rule: DayRule, settings: CalcSettings): DayResult {
  const objective = rule.objective;
  if (isOff(entry.kind)) {
    return { complete: true, empty: false, worked: 0, done: objective, delta: 0, error: null };
  }
  const fields = fieldsFor(entry, rule);
  const empty = fields.every((f) => entry[f] === null);
  const incomplete = (error: string | null = null): DayResult => ({ complete: false, empty, worked: 0, done: 0, delta: 0, error });

  if (empty && entry.kind === 'work' && objective === 0) {
    // jour sans objectif (non travaillé) : neutre
    return { complete: true, empty, worked: 0, done: 0, delta: 0, error: null };
  }

  const error = validateDay(entry, rule);
  if (error) return incomplete(error);
  if (entry.departure === null) return incomplete();
  if (entry.arrival === null) return incomplete("Saisis aussi l'heure d'arrivée.");

  let pause = 0;
  if (usesPause(entry, rule)) {
    if (entry.pauseStart !== null && entry.pauseEnd === null) return incomplete('Saisis aussi la fin de pause.');
    const real = entry.pauseStart !== null && entry.pauseEnd !== null ? entry.pauseEnd - entry.pauseStart : 0;
    pause = Math.max(real, settings.minPause);
  }

  const worked = Math.max(0, entry.departure - entry.arrival - pause);
  const done = worked + creditFor(entry.kind, objective);
  return { complete: true, empty, worked, done, delta: done - objective, error: null };
}

/** Temps déjà travaillé à l'instant `now` (pause terminée ou en cours déduite), pour suivre la journée en direct. */
export function workedSoFar(entry: DayEntry, rule: DayRule, now: Minutes): Minutes {
  if (isOff(entry.kind) || entry.arrival === null) return 0;
  const end = entry.departure ?? now;
  let pause = 0;
  if (usesPause(entry, rule) && entry.pauseStart !== null && entry.pauseStart <= end) {
    pause = Math.min(entry.pauseEnd ?? end, end) - entry.pauseStart;
  }
  return Math.max(0, end - entry.arrival - pause);
}

// ---------------------------------------------------------------------------
// Solde de la semaine
// ---------------------------------------------------------------------------

export interface Balance {
  /** somme des (heures faites − objectif) des jours complets */
  balance: Minutes;
  /** jours passés incomplets, non comptés (« à compléter ») */
  incomplete: string[];
}

function sumBalance(keys: string[], days: Record<string, DayEntry>, settings: CalcSettings): Balance {
  let balance = 0;
  const incomplete: string[] = [];
  for (const key of keys) {
    const r = dayResult(days[key] ?? emptyDay(), ruleFor(key, settings), settings);
    if (r.complete) balance += r.delta;
    else incomplete.push(key);
  }
  return { balance, incomplete };
}

/** Solde des jours de la semaine strictement avant `key` (remis à zéro chaque lundi). */
export function balanceBefore(key: string, days: Record<string, DayEntry>, settings: CalcSettings): Balance {
  return sumBalance(weekKeys(key).filter((k) => k < key), days, settings);
}

/**
 * Solde affiché de la semaine au jour `today` : jours passés complets,
 * plus aujourd'hui dès que la journée est complète (départ badgé).
 */
export function weekBalance(today: string, days: Record<string, DayEntry>, settings: CalcSettings): Balance {
  const before = balanceBefore(today, days, settings);
  if (weekdayOf(today) > 5) return before;
  const r = dayResult(days[today] ?? emptyDay(), ruleFor(today, settings), settings);
  return { balance: before.balance + (r.complete ? r.delta : 0), incomplete: before.incomplete };
}

// ---------------------------------------------------------------------------
// Heure de départ
// ---------------------------------------------------------------------------

export interface DayPlan {
  /** objectif du jour (réglages) */
  objective: Minutes;
  /** temps crédité par un congé (journée ou demi-journée) */
  credit: Minutes;
  /** solde des jours précédents utilisé */
  balance: Minutes;
  /** temps à travailler aujourd'hui = objectif − crédit − solde, jamais négatif */
  target: Minutes;
  /** pause comptée dans le calcul */
  pause: Minutes;
  /** vrai tant que la pause n'est pas entièrement saisie (estimation) */
  pauseEstimated: boolean;
  /** heure de départ, null sans arrivée ou en congé */
  departure: Minutes | null;
  /** le solde couvre toute la journée : départ libre */
  anytime: boolean;
}

/**
 * Heure de départ = arrivée + objectif ajusté + pause.
 * Pause : réelle si saisie (au moins la pause minimale), sinon la pause par défaut ;
 * si la pause a commencé mais pas fini, on prend le plus long entre la pause par défaut
 * et la pause en cours (`now`).
 */
export function planDay(
  entry: DayEntry,
  rule: DayRule,
  settings: CalcSettings,
  balance: Minutes,
  now: Minutes | null,
): DayPlan {
  const objective = rule.objective;
  const credit = creditFor(entry.kind, objective);
  const target = Math.max(0, objective - credit - balance);
  const base = { objective, credit, balance, target };

  if (isOff(entry.kind) || entry.arrival === null) {
    return { ...base, pause: 0, pauseEstimated: false, departure: null, anytime: target === 0 };
  }
  if (target === 0) {
    return { ...base, pause: 0, pauseEstimated: false, departure: entry.arrival, anytime: true };
  }

  let pause = 0;
  let pauseEstimated = false;
  if (usesPause(entry, rule)) {
    const fallback = Math.max(settings.defaultPause, settings.minPause);
    if (entry.pauseStart !== null && entry.pauseEnd !== null) {
      pause = Math.max(entry.pauseEnd - entry.pauseStart, settings.minPause);
    } else if (entry.pauseStart !== null) {
      const elapsed = now !== null ? now - entry.pauseStart : 0;
      pause = Math.max(fallback, elapsed);
      pauseEstimated = true;
    } else if (entry.departure !== null) {
      pause = settings.minPause; // journée finie sans pause
    } else {
      pause = fallback;
      pauseEstimated = true;
    }
  }

  return { ...base, pause, pauseEstimated, departure: entry.arrival + target + pause, anytime: false };
}

// ---------------------------------------------------------------------------
// Compte à rebours
// ---------------------------------------------------------------------------

export type Countdown =
  | { kind: 'before'; minutes: number } // « Encore 2h14 » (arrondi à la minute supérieure)
  | { kind: 'leave' } // première minute : « Tu peux partir »
  | { kind: 'overtime'; minutes: number }; // temps sup en cours

/** `nowSeconds` = secondes depuis minuit */
export function countdown(departure: Minutes, nowSeconds: number): Countdown {
  const remaining = departure * 60 - nowSeconds;
  if (remaining > 0) return { kind: 'before', minutes: Math.ceil(remaining / 60) };
  const over = Math.floor(-remaining / 60);
  return over >= 1 ? { kind: 'overtime', minutes: over } : { kind: 'leave' };
}

// ---------------------------------------------------------------------------
// Alarme iPhone via un Raccourci
// ---------------------------------------------------------------------------

/** Lien qui lance le Raccourci `name` en lui passant l'heure (ex. "16:30") en texte. */
export function shortcutUrl(name: string, time: string): string {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(time)}`;
}

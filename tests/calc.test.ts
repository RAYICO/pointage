import { describe, expect, it } from 'vitest';
import {
  addDays,
  balanceBefore,
  countdown,
  creditFor,
  dayResult,
  defaultCalcSettings,
  emptyDay,
  formatClock,
  formatDuration,
  formatRemaining,
  formatSigned,
  mondayOf,
  parseTime,
  planDay,
  ruleFor,
  shortcutUrl,
  validateDay,
  weekBalance,
  weekdayOf,
  weekKeys,
  workedSoFar,
  type CalcSettings,
  type DayEntry,
} from '../src/calc';

const t = (s: string): number => {
  const v = parseTime(s);
  if (v === null) throw new Error(`heure invalide : ${s}`);
  return v;
};

const day = (partial: Partial<Record<keyof DayEntry, string | null>> & { kind?: DayEntry['kind'] } = {}): DayEntry => {
  const e = emptyDay(partial.kind ?? 'work');
  for (const f of ['arrival', 'pauseStart', 'pauseEnd', 'departure'] as const) {
    const v = partial[f];
    if (typeof v === 'string') e[f] = t(v);
  }
  return e;
};

const S: CalcSettings = defaultCalcSettings();
const withSettings = (patch: Partial<CalcSettings>): CalcSettings => ({ ...defaultCalcSettings(), ...patch });

// Semaine du lundi 7 au vendredi 11 décembre 2026
const MON = '2026-12-07';
const TUE = '2026-12-08';
const WED = '2026-12-09';
const THU = '2026-12-10';
const FRI = '2026-12-11';
const SAT = '2026-12-12';

describe('heures et durées', () => {
  it('lit les heures', () => {
    expect(parseTime('08:00')).toBe(480);
    expect(parseTime('8:05')).toBe(485);
    expect(parseTime('16h30')).toBe(990);
    expect(parseTime('8h')).toBe(480);
    expect(parseTime('00:00')).toBe(0);
    expect(parseTime('23:59')).toBe(1439);
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('12:60')).toBeNull();
    expect(parseTime('')).toBeNull();
    expect(parseTime('abc')).toBeNull();
  });

  it('formate les heures et les durées à la minute', () => {
    expect(formatClock(990)).toBe('16:30');
    expect(formatClock(485)).toBe('08:05');
    expect(formatDuration(465)).toBe('7h45');
    expect(formatDuration(5)).toBe('0h05');
    expect(formatDuration(600)).toBe('10h00');
    expect(formatSigned(30)).toBe('+0h30');
    expect(formatSigned(-65)).toBe('−1h05');
    expect(formatSigned(0)).toBe('0h00');
    expect(formatRemaining(45)).toBe('45 min');
    expect(formatRemaining(134)).toBe('2h14');
  });
});

describe('dates', () => {
  it('jour de la semaine et lundi', () => {
    expect(weekdayOf(MON)).toBe(1);
    expect(weekdayOf(FRI)).toBe(5);
    expect(weekdayOf('2026-12-13')).toBe(7);
    expect(mondayOf(SAT)).toBe(MON);
    expect(mondayOf(MON)).toBe(MON);
    expect(weekKeys(WED)).toEqual([MON, TUE, WED, THU, FRI]);
  });

  it('gère les changements de mois, d’année et d’heure d’été', () => {
    expect(mondayOf('2026-01-01')).toBe('2025-12-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    // dimanche 29 mars 2026 : passage à l'heure d'été
    expect(mondayOf('2026-03-29')).toBe('2026-03-23');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
  });

  it('règles par défaut : 35h, vendredi 4h sans pause', () => {
    const total = weekKeys(MON).reduce((s, k) => s + ruleFor(k, S).objective, 0);
    expect(total).toBe(35 * 60);
    expect(ruleFor(TUE, S)).toEqual({ objective: 465, hasPause: true });
    expect(ruleFor(FRI, S)).toEqual({ objective: 240, hasPause: false });
    expect(ruleFor(SAT, S)).toEqual({ objective: 0, hasPause: false });
  });
});

describe('heure de départ', () => {
  it('exemple : mardi, solde 0, arrivée 8h00, pause 12h00–12h45 → départ 16h30', () => {
    const plan = planDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45' }), ruleFor(TUE, S), S, 0, t('13:00'));
    expect(plan.departure).toBe(t('16:30'));
    expect(plan.pause).toBe(45);
    expect(plan.pauseEstimated).toBe(false);
    expect(plan.target).toBe(465);
  });

  it('exemple : vendredi, arrivée 8h30 → départ 12h30 (sans pause)', () => {
    const plan = planDay(day({ arrival: '08:30' }), ruleFor(FRI, S), S, 0, t('09:00'));
    expect(plan.departure).toBe(t('12:30'));
    expect(plan.pause).toBe(0);
    expect(plan.pauseEstimated).toBe(false);
  });

  it('vendredi : des heures de pause éventuellement présentes sont ignorées', () => {
    const plan = planDay(day({ arrival: '08:30', pauseStart: '10:00', pauseEnd: '10:30' }), ruleFor(FRI, S), S, 0, null);
    expect(plan.departure).toBe(t('12:30'));
  });

  it('arrivée seule : estimation avec la pause par défaut (45 min)', () => {
    const plan = planDay(day({ arrival: '08:00' }), ruleFor(TUE, S), S, 0, t('09:00'));
    expect(plan.departure).toBe(t('16:30'));
    expect(plan.pauseEstimated).toBe(true);
  });

  it('pause par défaut modifiable', () => {
    const s = withSettings({ defaultPause: 60 });
    const plan = planDay(day({ arrival: '08:00' }), ruleFor(TUE, s), s, 0, t('09:00'));
    expect(plan.departure).toBe(t('16:45'));
  });

  it('recalcule avec la vraie pause dès qu’elle est saisie', () => {
    const plan = planDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:30' }), ruleFor(TUE, S), S, 0, t('13:00'));
    expect(plan.departure).toBe(t('16:15'));
  });

  it('pause commencée mais pas finie : la pause en cours remplace l’estimation quand elle dépasse 45 min', () => {
    const entry = day({ arrival: '08:00', pauseStart: '12:00' });
    expect(planDay(entry, ruleFor(TUE, S), S, 0, t('12:20')).departure).toBe(t('16:30'));
    const late = planDay(entry, ruleFor(TUE, S), S, 0, t('13:10'));
    expect(late.departure).toBe(t('16:55'));
    expect(late.pauseEstimated).toBe(true);
  });

  it('pause minimale décomptée', () => {
    const s = withSettings({ minPause: 45 });
    const plan = planDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:30' }), ruleFor(TUE, s), s, 0, null);
    expect(plan.pause).toBe(45);
    expect(plan.departure).toBe(t('16:30'));
  });

  it('solde positif : +30 min → départ 30 min plus tôt', () => {
    const plan = planDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45' }), ruleFor(TUE, S), S, 30, null);
    expect(plan.target).toBe(435);
    expect(plan.departure).toBe(t('16:00'));
  });

  it('solde négatif : −20 min → départ 20 min plus tard', () => {
    const plan = planDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45' }), ruleFor(TUE, S), S, -20, null);
    expect(plan.target).toBe(485);
    expect(plan.departure).toBe(t('16:50'));
  });

  it('solde négatif le vendredi', () => {
    const plan = planDay(day({ arrival: '08:30' }), ruleFor(FRI, S), S, -15, null);
    expect(plan.departure).toBe(t('12:45'));
  });

  it('solde supérieur à l’objectif : départ libre', () => {
    const plan = planDay(day({ arrival: '08:30' }), ruleFor(FRI, S), S, 300, null);
    expect(plan.target).toBe(0);
    expect(plan.anytime).toBe(true);
    expect(plan.departure).toBe(t('08:30'));
  });

  it('pas d’arrivée : pas d’heure de départ', () => {
    expect(planDay(emptyDay(), ruleFor(TUE, S), S, 0, null).departure).toBeNull();
  });

  it('congé ou férié : pas d’heure de départ, rien à faire', () => {
    const plan = planDay(day({ kind: 'ferie' }), ruleFor(TUE, S), S, 0, null);
    expect(plan.departure).toBeNull();
    expect(plan.target).toBe(0);
  });

  it('demi-journée : moitié de l’objectif créditée, sans pause', () => {
    expect(creditFor('half-am', 465)).toBe(233);
    expect(creditFor('half-pm', 240)).toBe(120);
    const plan = planDay(day({ kind: 'half-am', arrival: '13:30' }), ruleFor(TUE, S), S, 0, null);
    expect(plan.target).toBe(232);
    expect(plan.pause).toBe(0);
    expect(plan.departure).toBe(t('17:22'));
  });

  it('demi-journée avec solde', () => {
    const plan = planDay(day({ kind: 'half-pm', arrival: '08:00' }), ruleFor(WED, S), S, 30, null);
    expect(plan.departure).toBe(t('11:22'));
  });
});

describe('résultat d’une journée', () => {
  it('heures faites avec pause', () => {
    const r = dayResult(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45', departure: '16:30' }), ruleFor(TUE, S), S);
    expect(r).toMatchObject({ complete: true, worked: 465, done: 465, delta: 0, error: null });
  });

  it('heures sup et heures en moins', () => {
    const plus = dayResult(day({ arrival: '07:50', pauseStart: '12:00', pauseEnd: '12:40', departure: '16:45' }), ruleFor(MON, S), S);
    expect(plus.delta).toBe(30);
    const moins = dayResult(day({ arrival: '08:30' }), ruleFor(FRI, S), S);
    expect(moins.complete).toBe(false);
    const moins2 = dayResult(day({ arrival: '08:30', departure: '12:10' }), ruleFor(FRI, S), S);
    expect(moins2.delta).toBe(-20);
  });

  it('vendredi sans pause : départ − arrivée', () => {
    const r = dayResult(day({ arrival: '08:30', departure: '12:30' }), ruleFor(FRI, S), S);
    expect(r).toMatchObject({ complete: true, worked: 240, delta: 0 });
  });

  it('jour avec pause mais pause non prise : de l’arrivée au départ', () => {
    const r = dayResult(day({ arrival: '08:00', departure: '15:45' }), ruleFor(TUE, S), S);
    expect(r).toMatchObject({ complete: true, worked: 465, delta: 0 });
  });

  it('pause minimale appliquée au résultat', () => {
    const s = withSettings({ minPause: 45 });
    const r = dayResult(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:20', departure: '16:30' }), ruleFor(TUE, s), s);
    expect(r.worked).toBe(465);
  });

  it('congé et férié comptent comme l’objectif fait', () => {
    expect(dayResult(day({ kind: 'conge' }), ruleFor(MON, S), S)).toMatchObject({ complete: true, done: 465, delta: 0 });
    expect(dayResult(day({ kind: 'ferie' }), ruleFor(FRI, S), S)).toMatchObject({ complete: true, done: 240, delta: 0 });
  });

  it('demi-journée : crédit + heures travaillées', () => {
    const r = dayResult(day({ kind: 'half-am', arrival: '13:30', departure: '17:30' }), ruleFor(TUE, S), S);
    expect(r).toMatchObject({ complete: true, worked: 240, done: 473, delta: 8 });
  });

  it('journée vide ou incomplète : non comptée', () => {
    expect(dayResult(emptyDay(), ruleFor(MON, S), S)).toMatchObject({ complete: false, empty: true });
    expect(dayResult(day({ arrival: '08:00', pauseStart: '12:00' }), ruleFor(MON, S), S)).toMatchObject({ complete: false, empty: false, error: null });
  });

  it('départ saisi mais pause incomplète : erreur', () => {
    const r = dayResult(day({ arrival: '08:00', pauseStart: '12:00', departure: '16:30' }), ruleFor(MON, S), S);
    expect(r.complete).toBe(false);
    expect(r.error).toBe('Saisis aussi la fin de pause.');
  });

  it('jour sans objectif et sans saisie : neutre', () => {
    const s = withSettings({ rules: { ...S.rules, 5: { objective: 0, hasPause: false } } });
    expect(dayResult(emptyDay(), ruleFor(FRI, s), s)).toMatchObject({ complete: true, delta: 0 });
  });
});

describe('temps déjà fait (journée en cours)', () => {
  const r = ruleFor(TUE, S);
  it('avant, pendant et après la pause', () => {
    expect(workedSoFar(day({ arrival: '08:00' }), r, t('10:00'))).toBe(120);
    expect(workedSoFar(day({ arrival: '08:00', pauseStart: '12:00' }), r, t('12:20'))).toBe(240);
    expect(workedSoFar(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45' }), r, t('14:16'))).toBe(331);
    expect(workedSoFar(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45', departure: '16:30' }), r, t('18:00'))).toBe(465);
  });
  it('sans arrivée ou en congé : 0', () => {
    expect(workedSoFar(emptyDay(), r, t('10:00'))).toBe(0);
    expect(workedSoFar(day({ kind: 'conge' }), r, t('10:00'))).toBe(0);
  });
});

describe('validation (passage de minuit exclu)', () => {
  it('heures dans le désordre', () => {
    expect(validateDay(day({ arrival: '08:00', departure: '07:00' }), ruleFor(FRI, S))).toBe("Le départ doit être après l'arrivée.");
    expect(validateDay(day({ arrival: '08:00', pauseStart: '07:30' }), ruleFor(MON, S))).toBe("Le début de pause doit être après l'arrivée.");
    expect(validateDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '11:00' }), ruleFor(MON, S))).toBe(
      'La fin de pause doit être après le début de pause.',
    );
    expect(validateDay(day({ arrival: '08:00', pauseEnd: '12:45' }), ruleFor(MON, S))).toBe('Saisis aussi le début de pause.');
  });

  it('un départ après minuit est refusé', () => {
    const r = dayResult(day({ arrival: '22:00', departure: '00:30' }), ruleFor(FRI, S), S);
    expect(r.complete).toBe(false);
    expect(r.error).toBe("Le départ doit être après l'arrivée.");
  });

  it('heures dans l’ordre : pas d’erreur', () => {
    expect(validateDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45', departure: '16:30' }), ruleFor(MON, S))).toBeNull();
  });
});

describe('solde de la semaine', () => {
  const lundiPlus30 = day({ arrival: '07:50', pauseStart: '12:00', pauseEnd: '12:40', departure: '16:45' }); // +0h30

  it('lundi : solde toujours à zéro, même avec des données la semaine d’avant', () => {
    const days = { '2026-12-04': day({ arrival: '08:00', departure: '14:00' }), [MON]: lundiPlus30 };
    expect(balanceBefore(MON, days, S)).toEqual({ balance: 0, incomplete: [] });
  });

  it('+30 min lundi → mardi part 30 min plus tôt', () => {
    const days = { [MON]: lundiPlus30 };
    const { balance } = balanceBefore(TUE, days, S);
    expect(balance).toBe(30);
    const plan = planDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45' }), ruleFor(TUE, S), S, balance, null);
    expect(plan.departure).toBe(t('16:00'));
  });

  it('solde négatif cumulé', () => {
    const days = {
      [MON]: day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45', departure: '16:00' }), // −0h30
      [TUE]: day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45', departure: '16:20' }), // −0h10
    };
    expect(balanceBefore(WED, days, S).balance).toBe(-40);
    const plan = planDay(day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45' }), ruleFor(WED, S), S, -40, null);
    expect(plan.departure).toBe(t('17:10'));
  });

  it('jour férié : compte comme l’objectif fait, sans effet sur le solde', () => {
    const days = { [MON]: day({ kind: 'ferie' }), [TUE]: lundiPlus30 };
    expect(balanceBefore(WED, days, S)).toEqual({ balance: 30, incomplete: [] });
  });

  it('jour passé incomplet : non compté et signalé', () => {
    const days = { [MON]: lundiPlus30, [TUE]: day({ arrival: '08:00' }) };
    expect(balanceBefore(THU, days, S)).toEqual({ balance: 30, incomplete: [TUE, WED] });
  });

  it('solde affiché : inclut aujourd’hui seulement une fois le départ badgé', () => {
    const days: Record<string, DayEntry> = { [MON]: lundiPlus30, [TUE]: day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45' }) };
    expect(weekBalance(TUE, days, S).balance).toBe(30);
    days[TUE] = day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45', departure: '16:10' }); // −0h20
    expect(weekBalance(TUE, days, S).balance).toBe(10);
  });

  it('le week-end : solde final de la semaine', () => {
    const days = {
      [MON]: lundiPlus30,
      [TUE]: day({ kind: 'conge' }),
      [WED]: day({ kind: 'half-pm', arrival: '08:00', departure: '11:52' }), // 0
      [THU]: day({ arrival: '08:00', pauseStart: '12:00', pauseEnd: '12:45', departure: '16:35' }), // +0h05
      [FRI]: day({ arrival: '08:30', departure: '12:20' }), // −0h10
    };
    expect(weekBalance(SAT, days, S)).toEqual({ balance: 25, incomplete: [] });
  });
});

describe('compte à rebours', () => {
  const dep = t('16:30');
  const sec = (hhmm: string, s = 0): number => t(hhmm) * 60 + s;

  it('avant l’heure : minutes restantes arrondies au-dessus', () => {
    expect(countdown(dep, sec('14:16'))).toEqual({ kind: 'before', minutes: 134 });
    expect(countdown(dep, sec('14:15', 30))).toEqual({ kind: 'before', minutes: 135 });
    expect(countdown(dep, sec('16:29', 59))).toEqual({ kind: 'before', minutes: 1 });
  });

  it('à l’heure : « Tu peux partir », puis temps sup', () => {
    expect(countdown(dep, sec('16:30'))).toEqual({ kind: 'leave' });
    expect(countdown(dep, sec('16:30', 59))).toEqual({ kind: 'leave' });
    expect(countdown(dep, sec('16:31'))).toEqual({ kind: 'overtime', minutes: 1 });
    expect(countdown(dep, sec('17:42', 10))).toEqual({ kind: 'overtime', minutes: 72 });
  });
});

describe('raccourci iPhone', () => {
  it('construit le lien shortcuts://', () => {
    expect(shortcutUrl('Alarme départ', '16:30')).toBe('shortcuts://run-shortcut?name=Alarme%20d%C3%A9part&input=text&text=16%3A30');
  });
});

import './style.css';
import {
  balanceBefore,
  countdown,
  creditFor,
  dateKey,
  dayResult,
  emptyDay,
  fieldsFor,
  formatClock,
  formatDuration,
  formatRemaining,
  formatSigned,
  isHalf,
  isOff,
  parseTime,
  planDay,
  ruleFor,
  shortcutUrl,
  usesPause,
  weekBalance,
  weekdayOf,
  weekKeys,
  workedSoFar,
  WEEKDAYS,
  type DayEntry,
  type DayKind,
  type DayPlan,
  type DayRule,
  type Field,
  type Weekday,
} from './calc';
import { clearAll, loadDays, loadMeta, loadSettings, saveDays, saveMeta, saveSettings } from './storage';
import { isIOS, isStandalone, notifState, registerServiceWorker, requestNotifPermission, showNotification } from './platform';

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------

const app = document.querySelector<HTMLDivElement>('#app')!;

let settings = loadSettings();
let days = loadDays();
let meta = loadMeta();
let screen: 'main' | 'settings' = location.hash === '#reglages' ? 'settings' : 'main';
let viewKey = dateKey(new Date()); // jour affiché (aujourd'hui, ou un jour de la semaine à corriger)
let lastToday = viewKey;
let builtSig = ''; // ce qui a servi à construire le DOM actuel

// ---------------------------------------------------------------------------
// Textes
// ---------------------------------------------------------------------------

const WEEKDAY_NAMES = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const WEEKDAY_SHORT = ['', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const FIELD_LABEL: Record<Field, string> = {
  arrival: 'Arrivée',
  pauseStart: 'Début de pause',
  pauseEnd: 'Fin de pause',
  departure: 'Départ',
};
const FIELD_PHRASE: Record<Field, string> = {
  arrival: "l'heure d'arrivée",
  pauseStart: 'le début de pause',
  pauseEnd: 'la fin de pause',
  departure: "l'heure de départ",
};
const KIND_LABEL: Record<DayKind, string> = {
  work: 'Journée de travail',
  conge: 'Congé (journée entière)',
  ferie: 'Jour férié',
  'half-am': '½ journée de congé : matin',
  'half-pm': '½ journée de congé : après-midi',
};

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

function el<T extends HTMLElement = HTMLElement>(selector: string): T | null {
  return app.querySelector<T>(selector);
}

function setText(node: Element | null, text: string): void {
  if (node && node.textContent !== text) node.textContent = text;
}

function setHidden(node: HTMLElement | null, hidden: boolean): void {
  if (node && node.hidden !== hidden) node.hidden = hidden;
}

function now(): { today: string; min: number; sec: number } {
  const d = new Date();
  return { today: dateKey(d), min: d.getHours() * 60 + d.getMinutes(), sec: d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() };
}

function longDate(key: string): string {
  const [, m, d] = key.split('-').map(Number);
  return `${WEEKDAY_NAMES[weekdayOf(key)]} ${d}${d === 1 ? 'er' : ''} ${MONTHS[m - 1]}`;
}

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const entryFor = (key: string): DayEntry => days[key] ?? emptyDay();
const rule = (key: string): DayRule => ruleFor(key, settings);

function setEntry(key: string, patch: Partial<DayEntry>): void {
  const next = { ...entryFor(key), ...patch };
  const blank = next.kind === 'work' && next.arrival === null && next.pauseStart === null && next.pauseEnd === null && next.departure === null;
  if (blank) delete days[key];
  else days[key] = next;
  saveDays(days);
}

const showAlarmButton = (): boolean => settings.alarmEnabled && isIOS();

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------

function render(): void {
  if (screen === 'settings') {
    if (builtSig !== 'settings') {
      buildSettings();
      builtSig = 'settings';
    }
    updateSettings();
    return;
  }
  const { today } = now();
  const sig = ['main', viewKey, today, entryFor(viewKey).kind, rule(viewKey).hasPause].join('|');
  if (sig !== builtSig) {
    buildMain(today);
    builtSig = sig;
  }
  updateMain();
}

// ----- Écran principal : structure -----

function buildMain(today: string): void {
  const isToday = viewKey === today;
  const weekend = weekdayOf(viewKey) > 5;
  const entry = entryFor(viewKey);
  const fields = weekend ? [] : fieldsFor(entry, rule(viewKey));

  const rows = fields
    .map(
      (f) => `
      <div class="badge-row">
        <div class="badge-head">
          <span>${FIELD_LABEL[f]}</span>
          <button type="button" class="link small" data-clear="${f}" hidden>Effacer</button>
        </div>
        <div class="badge-controls">
          <label class="time-wrap">
            <input type="time" class="time" data-field="${f}" aria-label="${FIELD_LABEL[f]}">
            <span class="ph" aria-hidden="true">--:--</span>
          </label>
          ${isToday ? `<button type="button" class="btn badge-now" data-now="${f}">Je badge maintenant</button>` : ''}
        </div>
      </div>`,
    )
    .join('');

  const kindOptions = (Object.keys(KIND_LABEL) as DayKind[]).map((k) => `<option value="${k}">${KIND_LABEL[k]}</option>`).join('');

  const installText = isIOS()
    ? "📲 Installe l'app : dans Safari, <b>Partager</b> → <b>Sur l'écran d'accueil</b>. Nécessaire pour la notification."
    : "📲 Installe l'app : menu du navigateur → <b>Installer l'application</b>.";

  app.innerHTML = `
    <header class="top">
      <div class="top-left">
        <div class="date" id="date-label"></div>
        <button type="button" class="link" data-action="today" id="back-today" hidden>← Revenir à aujourd'hui</button>
      </div>
      <button type="button" class="icon-btn" data-action="settings" aria-label="Réglages">⚙︎</button>
    </header>

    <section class="hero" id="hero">
      <div class="hero-label" id="hero-label"></div>
      <div class="hero-time" id="hero-time"></div>
      <div class="hero-line" id="hero-line"></div>
      <div class="hero-sub" id="hero-sub"></div>
      <a class="btn alarm" id="alarm-btn" data-action="alarm" hidden></a>
      <div class="hero-note" id="alarm-note"></div>
    </section>

    <div class="hint" id="install-hint" hidden>
      <span>${installText}</span>
      <button type="button" class="link small" data-action="dismiss-install" aria-label="Masquer">✕</button>
    </div>
    <div class="hint" id="notif-hint" hidden>
      <span>🔔 Notification à l'heure de départ (app ouverte)</span>
      <button type="button" class="btn small primary" data-action="notif">Activer</button>
    </div>

    ${
      weekend
        ? ''
        : `<section class="card">
      <label class="kind-label" for="kind">Type de journée</label>
      <select id="kind" class="select">${kindOptions}</select>
      <div class="kind-note" id="kind-note"></div>
      <div class="badges">${rows}</div>
      <div class="error" id="day-error" role="alert"></div>
    </section>`
    }

    <section class="card week">
      <div class="balance-row">
        <span>Solde de la semaine</span>
        <strong class="balance" id="balance"></strong>
      </div>
      <div class="note" id="balance-note"></div>
      <div class="recap">
        ${weekKeys(today)
          .map(
            (k) => `
          <button type="button" class="day-chip" data-day="${k}" aria-label="${longDate(k)}">
            <span class="d"></span><span class="v"></span><span class="o"></span>
          </button>`,
          )
          .join('')}
      </div>
      <p class="note center">Touche un jour pour le corriger.</p>
    </section>`;
}

// ----- Écran principal : mise à jour (chaque seconde) -----

interface HeroModel {
  tone: 'neutral' | 'wait' | 'go' | 'done' | 'warn' | 'off';
  label: string;
  big: string;
  line: string;
  sub: string;
  alarm: { time: number; estimated: boolean } | null;
}

function targetText(plan: DayPlan, entry: DayEntry, r: DayRule): string {
  const details: string[] = [];
  if (plan.credit || plan.balance) {
    details.push(`objectif ${formatDuration(plan.objective)}`);
    if (plan.credit) details.push(`½ congé −${formatDuration(plan.credit)}`);
    if (plan.balance) details.push(`solde ${formatSigned(plan.balance)}`);
  }
  let s = `À faire : ${formatDuration(plan.target)}`;
  if (details.length) s += ` (${details.join(', ')})`;
  if (usesPause(entry, r) && !plan.anytime) s += ` · pause ${formatDuration(plan.pause)}${plan.pauseEstimated ? ' estimée' : ''}`;
  return s;
}

function heroModel(entry: DayEntry, r: DayRule, n: ReturnType<typeof now>): HeroModel {
  const blank = { big: '', sub: '', alarm: null };
  const isToday = viewKey === n.today;

  if (weekdayOf(viewKey) > 5) {
    const wb = weekBalance(n.today, days, settings);
    return { ...blank, tone: 'off', label: 'Week-end', line: 'Bon week-end !', sub: `Solde de la semaine : ${formatSigned(wb.balance)}` };
  }
  if (isOff(entry.kind)) {
    return {
      ...blank,
      tone: 'off',
      label: entry.kind === 'ferie' ? 'Jour férié' : 'Congé',
      line: `${formatDuration(r.objective)} comptées`,
      sub: isToday ? 'Profite bien !' : '',
    };
  }

  const res = dayResult(entry, r, settings);
  const { balance } = balanceBefore(viewKey, days, settings);
  if (res.error) return { ...blank, tone: 'warn', label: 'Vérifie tes heures', line: res.error };

  if (res.complete && entry.departure !== null) {
    const plan = planDay(entry, r, settings, balance, null);
    const dayText = `Journée ${formatSigned(res.delta)} (objectif ${formatDuration(r.objective)}${plan.credit ? `, dont ${formatDuration(plan.credit)} de ½ congé` : ''})`;
    const departText = `${plan.departure !== null && !plan.anytime ? `départ visé ${formatClock(plan.departure)}, ` : ''}parti à ${formatClock(entry.departure)}`;
    return {
      ...blank,
      tone: 'done',
      label: 'Journée terminée · temps travaillé',
      big: formatDuration(res.worked),
      // aujourd'hui : on met en avant le solde de la semaine, qui inclut désormais la journée
      line: isToday ? `Solde semaine : ${formatSigned(weekBalance(n.today, days, settings).balance)}` : `Journée : ${formatSigned(res.delta)}`,
      sub: isToday ? `${dayText}\n${capitalize(departText)}` : capitalize(`objectif ${formatDuration(r.objective)} · ${departText}`),
    };
  }

  const plan = planDay(entry, r, settings, balance, isToday ? n.min : null);
  const past = viewKey < n.today;

  if (entry.arrival === null) {
    if (isToday) {
      const hypo = planDay({ ...entry, arrival: n.min }, r, settings, balance, n.min);
      const sub = hypo.anytime
        ? 'Ton solde couvre la journée 🎉'
        : `Si tu arrives maintenant : départ vers ${formatClock(hypo.departure ?? n.min)}\n${targetText(hypo, entry, r)}`;
      return { ...blank, tone: 'neutral', label: 'Pas encore badgé', big: '--:--', line: 'Badge ton arrivée', sub };
    }
    if (past) return { ...blank, tone: 'warn', label: 'Aucun badgeage', line: 'À compléter', sub: 'Saisis tes heures ci-dessous ou marque un congé.' };
    return { ...blank, tone: 'neutral', label: 'À venir', line: `Objectif : ${formatDuration(r.objective)}`, sub: 'Tu peux déjà marquer un congé ou un jour férié.' };
  }

  if (plan.anytime || plan.departure === null) {
    return { ...blank, tone: 'go', label: 'Ton solde couvre la journée', line: 'Tu peux partir quand tu veux', sub: targetText(plan, entry, r) };
  }

  const dep = plan.departure;
  let label = 'Heure de départ';
  if (plan.pauseEstimated) label = entry.pauseStart !== null ? 'Départ estimé · pause en cours' : `Départ estimé · pause de ${formatRemaining(plan.pause)}`;

  if (!isToday) {
    return { ...blank, tone: 'warn', label, big: formatClock(dep), line: past ? 'Journée à compléter' : '', sub: targetText(plan, entry, r) };
  }

  const cd = countdown(dep, n.sec);
  if (cd.kind === 'before') {
    return {
      tone: 'wait',
      label,
      big: formatClock(dep),
      line: `Encore ${formatRemaining(cd.minutes)}`,
      sub: targetText(plan, entry, r),
      alarm: { time: dep, estimated: plan.pauseEstimated },
    };
  }
  if (cd.kind === 'leave') return { ...blank, tone: 'go', label, big: formatClock(dep), line: 'Tu peux partir 🎉', sub: targetText(plan, entry, r) };
  return {
    ...blank,
    tone: 'go',
    label: 'Tu peux partir depuis',
    big: formatClock(dep),
    line: `Temps sup en cours : +${formatRemaining(cd.minutes)}`,
    sub: targetText(plan, entry, r),
  };
}

function kindNote(entry: DayEntry, r: DayRule): string {
  if (isOff(entry.kind)) return `Journée comptée comme faite (${formatDuration(r.objective)}).`;
  if (isHalf(entry.kind)) {
    const credit = creditFor(entry.kind, r.objective);
    return `${formatDuration(credit)} comptées en congé, ${formatDuration(r.objective - credit)} à travailler, sans pause.`;
  }
  if (r.objective === 0) return "Pas d'objectif ce jour-là (voir Réglages).";
  return '';
}

function updateMain(): void {
  const n = now();
  const isToday = viewKey === n.today;
  const entry = entryFor(viewKey);
  const r = rule(viewKey);

  setText(el('#date-label'), longDate(viewKey) + (isToday ? '' : ' · correction'));
  setHidden(el('#back-today'), isToday);

  // 1. Heure de départ et compte à rebours
  const hero = heroModel(entry, r, n);
  const heroEl = el('#hero')!;
  if (heroEl.dataset.tone !== hero.tone) heroEl.dataset.tone = hero.tone;
  setText(el('#hero-label'), hero.label);
  setText(el('#hero-time'), hero.big);
  setHidden(el('#hero-time'), !hero.big);
  setText(el('#hero-line'), hero.line);
  setText(el('#hero-sub'), hero.sub);
  setHidden(el('#hero-sub'), !hero.sub);
  updateAlarm(hero.alarm, n.today);

  // Bandeaux d'aide
  setHidden(el('#install-hint'), isStandalone() || meta.installHintDismissed);
  setHidden(el('#notif-hint'), notifState() !== 'default' || weekdayOf(n.today) > 5);

  // 2. Badgeages
  const kindSel = el<HTMLSelectElement>('#kind');
  if (kindSel) {
    if (document.activeElement !== kindSel && kindSel.value !== entry.kind) kindSel.value = entry.kind;
    const note = kindNote(entry, r);
    setText(el('#kind-note'), note);
    setHidden(el('#kind-note'), !note);
    const fields = fieldsFor(entry, r);
    const next = isToday ? fields.find((f) => entry[f] === null) : undefined;
    for (const f of fields) {
      const input = el<HTMLInputElement>(`input[data-field="${f}"]`);
      if (!input) continue;
      const v = entry[f];
      const text = v === null ? '' : formatClock(v);
      if (document.activeElement !== input && input.value !== text) input.value = text;
      input.parentElement?.classList.toggle('filled', v !== null);
      setHidden(el(`[data-clear="${f}"]`), v === null);
      el(`[data-now="${f}"]`)?.classList.toggle('primary', f === next);
    }
    setText(el('#day-error'), dayResult(entry, r, settings).error ?? '');
  }

  // 3. Solde et récap
  updateWeek(n.today, n.min);
}

function updateAlarm(alarm: HeroModel['alarm'], today: string): void {
  const btn = el<HTMLAnchorElement>('#alarm-btn');
  const note = el('#alarm-note');
  if (!btn) return;
  if (!alarm || !showAlarmButton()) {
    setHidden(btn, true);
    setText(note, '');
    return;
  }
  const time = formatClock(alarm.time);
  const href = shortcutUrl(settings.shortcutName, time);
  if (btn.getAttribute('href') !== href) btn.setAttribute('href', href);
  btn.dataset.time = String(alarm.time);
  setHidden(btn, false);
  const prev = meta.alarm && meta.alarm.date === today ? meta.alarm.time : null;
  if (prev === alarm.time) {
    btn.classList.add('done');
    setText(btn, `✓ Alarme programmée à ${time}`);
    setText(note, '');
  } else {
    btn.classList.remove('done');
    setText(btn, `⏰ ${prev !== null ? 'Reprogrammer' : 'Programmer'} l'alarme à ${time}${alarm.estimated ? ' (estimée)' : ''}`);
    setText(note, prev !== null ? `L'heure a changé : désactive l'alarme de ${formatClock(prev)} dans Horloge.` : '');
  }
}

function updateWeek(today: string, nowMin: number): void {
  const wb = weekBalance(today, days, settings);
  const balEl = el('#balance')!;
  setText(balEl, formatSigned(wb.balance));
  balEl.dataset.sign = wb.balance > 0 ? 'plus' : wb.balance < 0 ? 'minus' : 'zero';
  const missing = wb.incomplete.length;
  const s = missing > 1 ? 's' : '';
  setText(el('#balance-note'), missing ? `⚠ ${missing} jour${s} à compléter, non compté${s} dans le solde` : '');

  for (const chip of app.querySelectorAll<HTMLButtonElement>('.day-chip')) {
    const key = chip.dataset.day!;
    const e = entryFor(key);
    const r = rule(key);
    const res = dayResult(e, r, settings);
    const obj = formatDuration(r.objective);
    let value: string;
    let sub: string;
    let state: string;
    if (isOff(e.kind)) {
      [value, sub, state] = [e.kind === 'ferie' ? 'Férié' : 'Congé', obj, 'off'];
    } else if (res.error) {
      [value, sub, state] = ['⚠', 'à vérifier', 'warn'];
    } else if (res.complete) {
      [value, sub, state] = [formatDuration(res.done), `/ ${obj}`, res.delta >= 0 ? 'ok' : 'late'];
    } else if (key < today) {
      [value, sub, state] = ['⚠', 'à compléter', 'warn'];
    } else if (key === today) {
      // journée en cours : temps déjà fait, en direct
      [value, sub, state] = [e.arrival !== null ? formatDuration(workedSoFar(e, r, nowMin)) : '—', `/ ${obj}`, 'today'];
    } else {
      [value, sub, state] = ['—', `/ ${obj}`, 'future'];
    }
    setText(chip.querySelector('.d'), WEEKDAY_SHORT[weekdayOf(key)] + (isHalf(e.kind) ? ' ½' : ''));
    setText(chip.querySelector('.v'), value);
    setText(chip.querySelector('.o'), sub);
    if (chip.dataset.state !== state) chip.dataset.state = state;
    chip.classList.toggle('today', key === today);
    chip.classList.toggle('selected', key === viewKey && key !== today);
  }
}

// ----- Réglages -----

function buildSettings(): void {
  const dayRows = WEEKDAYS.map(
    (wd) => `
      <div class="set-row">
        <span class="set-day">${WEEKDAY_NAMES[wd]}</span>
        <label class="time-wrap compact filled">
          <input type="time" class="time" data-obj="${wd}" aria-label="Objectif du ${WEEKDAY_NAMES[wd].toLowerCase()}">
        </label>
        <label class="switch"><input type="checkbox" data-pause="${wd}"><span>Pause</span></label>
      </div>`,
  ).join('');

  app.innerHTML = `
    <header class="top">
      <button type="button" class="link" data-action="back">← Retour</button>
      <h1 class="title">Réglages</h1>
      <span class="top-spacer"></span>
    </header>

    <section class="card">
      <h2>Objectif par jour</h2>
      ${dayRows}
      <div class="total">Total semaine : <b id="week-total"></b></div>
    </section>

    <section class="card">
      <h2>Pause midi</h2>
      <label class="field">
        <span>Pause par défaut<small>utilisée pour l'estimation tant que la pause n'est pas badgée</small></span>
        <span class="num"><input type="number" inputmode="numeric" min="0" max="600" step="5" id="default-pause"> min</span>
      </label>
      <label class="field">
        <span>Pause minimale décomptée<small>0 = toujours la durée réelle</small></span>
        <span class="num"><input type="number" inputmode="numeric" min="0" max="600" step="5" id="min-pause"> min</span>
      </label>
    </section>

    <section class="card">
      <h2>Notification</h2>
      <p class="note" id="notif-status"></p>
      <div class="row-btns">
        <button type="button" class="btn primary" data-action="notif" id="notif-enable" hidden>Activer</button>
        <button type="button" class="btn" data-action="test-notif" id="notif-test" hidden>Tester</button>
      </div>
      <p class="note">Elle ne s'affiche que si l'app est ouverte à l'heure du départ : iOS met une web app en pause dès qu'elle passe en arrière-plan. Pour être prévenu app fermée, utilise l'alarme ci-dessous.</p>
    </section>

    <section class="card">
      <h2>Alarme iPhone (Raccourci)</h2>
      <label class="switch line"><input type="checkbox" id="alarm-enabled"><span>Bouton « Programmer l'alarme » sur l'écran principal</span></label>
      <label class="field stacked">
        <span>Nom exact du raccourci</span>
        <input type="text" id="shortcut-name" class="text" autocomplete="off" autocapitalize="off" spellcheck="false">
      </label>
      <a class="btn" id="alarm-test">Tester : alarme dans 2 min</a>
      <details class="help">
        <summary>Créer le raccourci (une seule fois)</summary>
        <ol>
          <li>Ouvre l'app <b>Raccourcis</b>, onglet <b>Raccourcis</b>, puis touche <b>+</b>.</li>
          <li>Touche le nom en haut et appelle le raccourci exactement <b id="shortcut-name-help"></b>.</li>
          <li>Touche <b>Ajouter une action</b>, cherche « alarme » et choisis <b>Créer une alarme</b> (Horloge).</li>
          <li>Touche le champ de l'heure, puis <b>Sélectionner une variable</b> → <b>Entrée du raccourci</b>.</li>
          <li>Facultatif : déplie les options et mets le libellé « Départ ».</li>
          <li>Touche <b>OK</b>, reviens ici et touche <b>Tester</b>. La première fois, iOS demande d'ouvrir Raccourcis et d'accéder à Horloge : réponds <b>Autoriser</b>.</li>
        </ol>
        <p class="note">Si l'alarme n'est pas créée à la bonne heure : ajoute juste avant « Créer une alarme » l'action <b>Date</b> avec <b>Entrée du raccourci</b> comme valeur, et utilise son résultat comme heure de l'alarme.</p>
        <p class="note">Chaque appui crée une nouvelle alarme ponctuelle. Une fois sonnées, elles restent désactivées dans Horloge : supprime-les de temps en temps d'un glissement.</p>
      </details>
    </section>

    <section class="card">
      <h2>Données</h2>
      <p class="note">Tout reste sur ce téléphone (stockage local). Aucun compte, aucun serveur. Supprimer l'app de l'écran d'accueil efface aussi les données.</p>
      <button type="button" class="btn danger" data-action="reset">Effacer toutes les données</button>
    </section>`;
}

function updateSettings(): void {
  let total = 0;
  for (const wd of WEEKDAYS) {
    const r = settings.rules[wd];
    total += r.objective;
    const input = el<HTMLInputElement>(`input[data-obj="${wd}"]`);
    if (input && document.activeElement !== input && input.value !== formatClock(r.objective)) input.value = formatClock(r.objective);
    const box = el<HTMLInputElement>(`input[data-pause="${wd}"]`);
    if (box) box.checked = r.hasPause;
  }
  setText(el('#week-total'), formatDuration(total));

  const setNum = (id: string, v: number): void => {
    const input = el<HTMLInputElement>(id);
    if (input && document.activeElement !== input && input.value !== String(v)) input.value = String(v);
  };
  setNum('#default-pause', settings.defaultPause);
  setNum('#min-pause', settings.minPause);

  const st = notifState();
  const status: Record<string, string> = {
    granted: '✓ Activées.',
    default: 'Pas encore activées.',
    denied: isIOS()
      ? 'Refusées. Pour les réactiver : Réglages de l’iPhone → Notifications → Pointage.'
      : 'Refusées dans les réglages du navigateur.',
    unsupported:
      isIOS() && !isStandalone()
        ? "Indisponibles dans Safari : installe l'app sur l'écran d'accueil et ouvre-la depuis son icône."
        : 'Ce navigateur ne gère pas les notifications.',
  };
  setText(el('#notif-status'), status[st]);
  setHidden(el('#notif-enable'), st !== 'default');
  setHidden(el('#notif-test'), st !== 'granted');

  const alarmBox = el<HTMLInputElement>('#alarm-enabled');
  if (alarmBox) alarmBox.checked = settings.alarmEnabled;
  const nameInput = el<HTMLInputElement>('#shortcut-name');
  if (nameInput && document.activeElement !== nameInput && nameInput.value !== settings.shortcutName) nameInput.value = settings.shortcutName;
  setText(el('#shortcut-name-help'), settings.shortcutName);
  const test = el<HTMLAnchorElement>('#alarm-test');
  const href = shortcutUrl(settings.shortcutName, formatClock(now().min + 2));
  if (test && test.getAttribute('href') !== href) test.setAttribute('href', href);
}

function onSettingsChange(target: HTMLInputElement): void {
  const toInt = (v: string, fallback: number): number => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? Math.min(600, Math.max(0, n)) : fallback;
  };
  if (target.dataset.obj) {
    const v = parseTime(target.value);
    if (v !== null) settings.rules[Number(target.dataset.obj) as Weekday].objective = v;
  } else if (target.dataset.pause) {
    settings.rules[Number(target.dataset.pause) as Weekday].hasPause = target.checked;
  } else if (target.id === 'default-pause') {
    settings.defaultPause = toInt(target.value, settings.defaultPause);
  } else if (target.id === 'min-pause') {
    settings.minPause = toInt(target.value, settings.minPause);
  } else if (target.id === 'alarm-enabled') {
    settings.alarmEnabled = target.checked;
  } else if (target.id === 'shortcut-name') {
    settings.shortcutName = target.value.trim() || 'Alarme départ';
  } else {
    return;
  }
  saveSettings(settings);
  render();
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Première demande de permission : au premier badgeage (geste de l'utilisateur, exigé par iOS). */
function maybeAskPermission(): void {
  if (meta.notifAsked || notifState() !== 'default') return;
  meta.notifAsked = true;
  saveMeta(meta);
  void requestNotifPermission().then(render);
}

function badgeNow(field: Field): void {
  const { min } = now();
  const current = entryFor(viewKey)[field];
  if (current === null) {
    maybeAskPermission();
  } else if (current !== min && !window.confirm(`Remplacer ${FIELD_PHRASE[field]} (${formatClock(current)}) par ${formatClock(min)} ?`)) {
    return;
  }
  setEntry(viewKey, { [field]: min });
  render();
}

function go(target: 'main' | 'settings'): void {
  if (target === 'settings') location.hash = 'reglages';
  else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  screen = target;
  builtSig = '';
  render();
  window.scrollTo(0, 0);
}

app.addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-action],[data-now],[data-clear],[data-day]');
  if (!t) return;
  if (t.dataset.now) return badgeNow(t.dataset.now as Field);
  if (t.dataset.clear) {
    setEntry(viewKey, { [t.dataset.clear]: null });
    return render();
  }
  if (t.dataset.day) {
    viewKey = t.dataset.day;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  switch (t.dataset.action) {
    case 'settings':
      return go('settings');
    case 'back':
      return go('main');
    case 'today':
      viewKey = now().today;
      return render();
    case 'alarm': {
      // le lien ouvre l'app Raccourcis ; on retient l'heure programmée
      meta.alarm = { date: now().today, time: Number(t.dataset.time) };
      saveMeta(meta);
      setTimeout(render, 300);
      return;
    }
    case 'notif':
      meta.notifAsked = true;
      saveMeta(meta);
      void requestNotifPermission().then(render);
      return;
    case 'test-notif':
      void showNotification('Test réussi 🔔', 'Tu seras prévenu ici à ton heure de départ.');
      return;
    case 'dismiss-install':
      meta.installHintDismissed = true;
      saveMeta(meta);
      return render();
    case 'reset':
      if (window.confirm('Effacer toutes tes heures et tes réglages ? Cette action est définitive.')) {
        clearAll();
        location.reload();
      }
      return;
  }
});

app.addEventListener('change', (ev) => {
  const target = ev.target as HTMLInputElement;
  if (target.matches('input[data-field]')) {
    const field = target.dataset.field as Field;
    setEntry(viewKey, { [field]: target.value ? parseTime(target.value) : null });
    render();
  } else if (target.id === 'kind') {
    setEntry(viewKey, { kind: target.value as DayKind });
    render();
  } else if (screen === 'settings') {
    onSettingsChange(target);
  }
});

window.addEventListener('hashchange', () => {
  const target = location.hash === '#reglages' ? 'settings' : 'main';
  if (target !== screen) {
    screen = target;
    builtSig = '';
    render();
  }
});

// ---------------------------------------------------------------------------
// Horloge : rafraîchissement et notification de départ
// ---------------------------------------------------------------------------

function checkDeparture(): void {
  const n = now();
  if (weekdayOf(n.today) > 5) return;
  const entry = entryFor(n.today);
  if (isOff(entry.kind) || entry.arrival === null || entry.departure !== null) return;
  const r = rule(n.today);
  if (dayResult(entry, r, settings).error) return;
  const plan = planDay(entry, r, settings, balanceBefore(n.today, days, settings).balance, n.min);
  if (plan.departure === null || plan.anytime) return;
  const late = n.sec - plan.departure * 60;
  const key = `${n.today}@${plan.departure}`;
  // on ne prévient que dans les 3 minutes qui suivent (inutile si l'app est rouverte bien après)
  if (late >= 0 && late < 180 && meta.notified !== key) {
    meta.notified = key;
    saveMeta(meta);
    void showNotification('Tu peux partir ! 🎉', `Heure de départ atteinte (${formatClock(plan.departure)}).`);
    navigator.vibrate?.([200, 100, 200]);
  }
}

function tick(): void {
  const { today } = now();
  if (today !== lastToday) {
    // passage à un nouveau jour, l'app restée ouverte
    if (viewKey === lastToday) viewKey = today;
    lastToday = today;
    builtSig = '';
  }
  if (document.visibilityState === 'visible') render();
  checkDeparture();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') tick();
});

render();
setInterval(tick, 1000);
registerServiceWorker();

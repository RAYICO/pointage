# Pointage

Web app (PWA) de pointage d'heures, pensée pour l'iPhone et installable sur l'écran d'accueil.
Tu saisis tes badgeages, elle calcule l'heure à laquelle tu peux partir en tenant compte du solde de la semaine.

- Interface en français, mode sombre, gros boutons.
- Fonctionne hors ligne.
- Données uniquement sur le téléphone (localStorage) : pas de compte, pas de serveur.

## Règles de calcul

| | |
|---|---|
| Objectifs par défaut | lundi → jeudi 7h45 avec pause midi, vendredi 4h sans pause (35h/semaine). Modifiables dans **Réglages**. |
| Heure de départ | arrivée + objectif ajusté + pause |
| Objectif ajusté | objectif du jour − solde des jours précédents de la semaine (jamais négatif : si le solde couvre la journée, « Tu peux partir quand tu veux ») |
| Pause | durée réelle dès que début et fin sont saisis. Tant qu'elle ne l'est pas : pause par défaut (45 min), ou la pause en cours si elle dure plus longtemps. Réglage « pause minimale décomptée » (0 par défaut = durée réelle). Jour avec pause mais sans pause saisie : de l'arrivée au départ. |
| Solde hebdo | somme des (heures faites − objectif) des jours complets de la semaine. Remis à zéro chaque lundi. Le solde affiché inclut aujourd'hui une fois le départ badgé. |
| Jour incomplet | un jour passé sans départ (ou sans aucun badgeage) n'est pas compté et apparaît « ⚠ à compléter » dans le récap. Touche-le pour le corriger. |
| Congé / férié | compte comme l'objectif du jour fait. |
| ½ journée de congé (matin ou après-midi) | la moitié de l'objectif est créditée, arrondie en ta faveur (7h45 → 3h53 créditées, 3h52 à travailler), sans pause. |
| Précision | à la minute (les secondes sont ignorées). Le passage de minuit n'est pas géré. |

Toute la logique est dans `src/calc.ts` (module pur, sans DOM ni horloge), testée dans `tests/calc.test.ts`.

## Notification et alarme : ce qui marche sur iPhone

- **Notification dans l'app** : quand l'heure de départ arrive **et que l'app est ouverte à l'écran**, une notification s'affiche. iOS met une web app en pause dès qu'elle passe en arrière-plan, et aucune API web ne permet de programmer une notification locale à l'avance. App fermée, il n'y aura donc pas de notification. La permission est demandée à ton premier « Je badge maintenant », et uniquement dans l'app installée : Safari ne propose pas les notifications aux sites web.
- **Alarme iPhone (fiable, même app fermée)** : le bouton « ⏰ Programmer l'alarme à 16:30 » lance un Raccourci iOS qui crée une vraie alarme dans Horloge. Elle sonne même téléphone verrouillé. Il faut créer le raccourci une fois (voir ci-dessous) et retaper le bouton si l'heure de départ change.

### Créer le raccourci (une seule fois)

1. Ouvre l'app **Raccourcis**, onglet **Raccourcis**, puis touche **+**.
2. Appelle-le exactement **Alarme départ**. Si tu choisis un autre nom, saisis-le dans Réglages → Alarme iPhone.
3. **Ajouter une action** → cherche « alarme » → **Créer une alarme** (Horloge).
4. Touche le champ de l'heure → **Sélectionner une variable** → **Entrée du raccourci**.
5. Facultatif : dans les options, mets le libellé « Départ ».
6. **OK**. Dans l'app Pointage, va dans Réglages → **Tester : alarme dans 2 min**. La première fois, iOS demande d'ouvrir Raccourcis et d'accéder à Horloge : réponds **Autoriser**.

Si l'heure de l'alarme est mal comprise, ajoute juste avant « Créer une alarme » l'action **Date** avec **Entrée du raccourci** comme valeur, et utilise son résultat comme heure.
Chaque appui crée une alarme ponctuelle. Une fois sonnées, elles restent désactivées dans Horloge : supprime-les de temps en temps.

## Mise en ligne gratuite en HTTPS (GitHub Pages)

1. Crée un compte sur github.com, puis un dépôt **public** nommé par exemple `pointage`. Le code est public, mais tes heures restent sur ton téléphone.
2. Envoie ce dossier dans le dépôt (branche `main`).
3. Dans le dépôt : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
4. Onglet **Actions** : le workflow « Tests et déploiement GitHub Pages » lance les tests, construit l'app et la publie. S'il a démarré avant l'étape 3, relance-le (**Re-run jobs**).
5. L'app est en ligne sur `https://<ton-pseudo>.github.io/pointage/`.

Chaque `git push` sur `main` republie l'app. Le téléphone récupère la nouvelle version à l'ouverture suivante. S'il garde l'ancienne, ferme complètement l'app et rouvre-la.

Les chemins sont relatifs (`base: './'`) : le même build marche aussi sur Netlify. Il suffit d'y glisser le dossier `dist`.

## Installer sur l'iPhone

1. Ouvre l'adresse dans **Safari**.
2. Touche **Partager** (carré avec une flèche) → **Sur l'écran d'accueil**. Vérifie que **Ouvrir comme app web** est activé → **Ajouter**.
3. Lance **Pointage** depuis son icône (pas depuis Safari), badge ton arrivée et accepte les notifications.
4. Crée le raccourci « Alarme départ » (voir plus haut).

Les données sont liées à l'app installée. Si tu supprimes l'icône, elles sont effacées.

## Développement

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

- `npm run dev` : serveur local (le service worker n'est actif qu'en build).
- `npm test` : tests unitaires (Vitest).
- `npm run build` : vérification TypeScript + build dans `dist/`.

### Structure

- `src/calc.ts` : calculs purs (heures, solde, départ, compte à rebours)
- `src/storage.ts` : lecture et écriture dans le localStorage, avec contrôle des données
- `src/platform.ts` : notifications, détection iOS et app installée, service worker
- `src/main.ts` : interface (écran principal et réglages)
- `sw-template.js` : service worker. `vite.config.ts` y injecte la liste des fichiers à mettre en cache.
- `.github/workflows/deploy.yml` : tests, build et déploiement GitHub Pages

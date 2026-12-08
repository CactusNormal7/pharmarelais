# PharmaRelais : plan du membre « front »

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases `- [ ]`.

**Objectif :** livrer le front des écrans 3 (comptoir) et 4 (ordonnance) de PharmaRelais, codé contre le serveur simulé Prism, et l'exercice gitleaks.

**Architecture :** le front n'appelle que `/api/comptoir/*` par le proxy Vite vers Prism (port 4010). Toute la logique (saisie du code, navigation, rôle, renouvellement, issues de la délivrance) vit dans des modules TypeScript purs testés avec Vitest ; les composants Vue ne font qu'afficher. La couche d'appel d'API (`types.ts`, `api.ts`, `countdown.ts`) est écrite par le membre back (sa tâche Back 2) : ce plan la consomme.

**Stack :** Vue 3.5, Pinia 3, Vite 7, TypeScript 5.8, Vitest 4 (mêmes versions que le front MediSlot de `../tp-coordination-front-back/frontend`), Docker (gitleaks).

**Spec :** `../TP_PharmaRelais_enonce.pdf`, résumé dans `RESUME_TP.md`. **Plan jumeau :** `2026-12-08-pharmarelais-back.md` (membre back).

## Contraintes globales (communes aux deux plans)

- **Claude ne commite jamais** (ni commit, ni push, ni `Co-Authored-By`). Chaque tâche finit par un « point de commit » : Claude propose le message, le membre front commite. Cela vaut aussi pour les commits de l'exercice gitleaks.
- Règles de clean code de `CLAUDE.md` : identifiants en anglais, champs d'API en français (imposés par l'énoncé), textes affichés en français, pas de magic numbers, guard clauses, pas de `catch` vide, pas de `console.log`.
- Git : une branche par tâche (`feature/front-…`), Conventional Commits, PR vers `staging`, l'autre membre relit et merge.
- **Périmètre :** ne modifier que les fichiers listés dans ce plan. `contracts/`, `scripts/`, le `package.json` racine et `front/src/types.ts`, `api.ts`, `countdown.ts` appartiennent au membre back : en cas de besoin, lui demander.
- Le front n'affiche **ni téléphone, ni motif, ni liste d'ordonnances, ni identifiant dans l'adresse**. Aucun secret ni clé dans le front.
- Message d'erreur affiché = `title` de la réponse problem+json, jamais un texte inventé. Le choix d'un comportement se fait sur `status` et `type`, jamais sur le texte.

## Coordination avec le membre back

| Quand | Le front livre / attend | Détail |
|-------|-------------------------|--------|
| Fin de Front 1 | **livre** le squelette `front/` | Le back en a besoin pour sa tâche Back 2 : le prévenir dès le merge |
| Avant Front 2 (composant) | **attend** Back 2 : `front/src/types.ts`, `api.ts`, `countdown.ts` | En attendant, commencer Front 2 par `navigation.ts` et le store |
| Tests manuels | **attend** Back 1 puis Back 3 | `npm run mock:comptoir` à la racine ; noms d'exemples Prism : `pharmacien`, `preparateur`, `renouvelable`, `dejaDelivree`, `tropTot`, `expiree`, `annulee` |

**Interfaces fournies par le back (Back 2), à utiliser telles quelles :**
- `types.ts` : `Role = 'PHARMACIEN' | 'PREPARATEUR'`, `Me {nom, role, pharmacie}`, `Prescription {id, patient{nom,prenom,dateNaissance}, prescripteur{nom,specialite,rpps}, emiseLe, valableJusquAu, lignes[{medicament,posologie,duree}], renouvellement}`, `Renewal {total, effectuees, prochaineDes}`, `DispenseResult {id, statut: 'DELIVREE' | 'A_RENOUVELER', numero, restantes, delivreeLe, prochaineDes?}`, `Problem {type, title, status, detail?}`.
- `api.ts` : `PROBLEM_TYPES` (`alreadyDispensed: '/erreurs/deja-delivree'`, `tooEarly: '/erreurs/trop-tot'`, `expired: '/erreurs/expiree'`, `cancelled: '/erreurs/annulee'`, …), `class ApiProblemError extends Error { status; problem: Problem; retryAfterSeconds: number | null }`, `fetchMe(): Promise<Me>`, `searchPrescription(code): Promise<Prescription>`, `dispense(id, code): Promise<DispenseResult>`, `requestValidation(id, code): Promise<void>`.
- `countdown.ts` : `parseRetryAfter(header): number`, `createCountdown(onTick): { start(seconds), stop() }`.

## Points d'attention de ce plan

1. **Ordonnance renouvelable entièrement délivrée** (`effectuees === total`) : pas de bouton, « Toutes les délivrances ont été effectuées. » → test dans Front 4.
2. **Rechargement ou URL saisie à la main** (`/comptoir/ordonnance` sans état, `/ordonnances/3187`, `/`) : retour à `/comptoir` → test dans Front 2.
3. **401 en cours de session** : l'énoncé dit « retour à l'écran de connexion » mais le TP n'en a pas ; afficher « Reconnectez-vous » et vider l'ordonnance en mémoire → Front 2.
4. **Saisie collée avec tirets, espaces, minuscules ou caractères ambigus** (`0`, `O`, `1`, `I`) → test dans Front 1.
5. **Préparateur qui force la délivrance depuis la console** : le 403 doit s'afficher même si le bouton est caché → test dans Front 4.

## Fichiers de ce plan

```
front/
├── package.json, vite.config.ts, vitest.config.ts, tsconfig.json, index.html
└── src/
    ├── main.ts, App.vue
    ├── code.ts                    saisie du code (F13)
    ├── navigation.ts              adresses sans identifiant (F16)
    ├── stores/prescription.ts     ordonnance en mémoire (F16)
    ├── format.ts                  dates françaises
    ├── dispense.ts                bouton selon le rôle, issues de la délivrance (F18, F19, F23)
    ├── renewal.ts                 affichage du renouvellement (F22)
    └── components/
        ├── CounterSearch.vue      écran 3
        └── PrescriptionView.vue   écran 4
docs/gitleaks/sorties.md, docs/gitleaks/.gitleaks.toml
essai-fuite/                       dépôt jetable, ignoré par le dépôt principal
```

Choix : pas de `vue-router` (deux adresses, gérées avec `history` comme dans le front MediSlot) ; pas de bibliothèque de test de composants (la logique est dans les modules purs).

---

### Front 1 : squelette du front et saisie du code (F12, F13)

**Fichiers :**
- Créer : `front/package.json`, `front/vite.config.ts`, `front/vitest.config.ts`, `front/tsconfig.json`, `front/index.html`, `front/src/main.ts`, `front/src/App.vue`, `front/src/code.ts`, `front/src/code.test.ts`

**Interfaces :**
- Produit (`code.ts`) : `CODE_LENGTH = 12`, `CODE_GROUP_SIZE = 4`, `normalizeCode(input: string): string`, `formatCode(code: string): string`, `isCompleteCode(code: string): boolean`.

- [ ] **Étape 1 : squelette**

Dépendances : `vue`, `pinia` ; dev : `@vitejs/plugin-vue`, `typescript`, `vite`, `vitest`, `vue-tsc` (versions du front MediSlot). Scripts `dev`, `build` (`vue-tsc --noEmit && vite build`), `test` (`vitest run`). `vitest.config.ts` : `include: ['src/**/*.test.ts']`. `vite.config.ts` : proxy `/api` → `http://127.0.0.1:4010` ; dans le hook `configure` du proxy, deux variables de dev pour jouer les cas Prism depuis le navigateur : `PRISM_PREFER` (en-tête `Prefer` ajouté aux requêtes POST) et `PRISM_ROLE` (`Prefer: example=<rôle>` ajouté à `GET /api/comptoir/moi`). Police : pile système, aucune police distante. `main.ts` installe Pinia.

- [ ] **Étape 2 : tests de `code.ts`** (point d'attention 4)

```ts
expect(normalizeCode('k7qm3xwp9tda')).toBe('K7QM3XWP9TDA');
expect(normalizeCode('K7QM-3XWP 9TDA')).toBe('K7QM3XWP9TDA');
expect(normalizeCode('K7QM3XWP9TDA99')).toBe('K7QM3XWP9TDA');
expect(normalizeCode('O0I1')).toBe('');
expect(formatCode('K7QM3XWP9TDA')).toBe('K7QM 3XWP 9TDA');
expect(formatCode('4821')).toBe('4821');
expect(formatCode('')).toBe('');
expect(isCompleteCode('4821')).toBe(false);
expect(isCompleteCode('K7QM3XWP9TDA')).toBe(true);
```

- [ ] **Étape 3 : `npm test` → échec.**
- [ ] **Étape 4 : implémenter `code.ts`.**
- [ ] **Étape 5 : `npm test` → vert ; `npm run build` → OK.**
- [ ] **Point de commit (membre front)** : `feat(front): squelette et saisie du code` ; prévenir le membre back.

### Front 2 : écran 3, recherche et navigation sans identifiant (F14, F15, F16)

**Fichiers :**
- Créer : `front/src/navigation.ts`, `front/src/navigation.test.ts`, `front/src/stores/prescription.ts`, `front/src/stores/prescription.test.ts`, `front/src/components/CounterSearch.vue`
- Modifier : `front/src/App.vue`

**Interfaces :**
- Consomme : `code.ts` ; `searchPrescription`, `ApiProblemError`, `parseRetryAfter`, `createCountdown` (back).
- Produit (`navigation.ts`) : `COUNTER_PATH = '/comptoir'`, `PRESCRIPTION_PATH = '/comptoir/ordonnance'`, `resolveView(pathname: string, hasPrescription: boolean): { view: 'counter' | 'prescription'; redirectTo: string | null }`.
- Produit (`stores/prescription.ts`) : `usePrescriptionStore` avec `prescription: Prescription | null`, `code: string | null`, `open(prescription, code)`, `clear()`.

- [ ] **Étape 1 : tests** (point d'attention 2)

`navigation.test.ts` :
- `('/comptoir', false)` → `{view:'counter', redirectTo:null}`
- `('/comptoir/ordonnance', true)` → `{view:'prescription', redirectTo:null}`
- `('/comptoir/ordonnance', false)` → `{view:'counter', redirectTo:'/comptoir'}`
- `('/ordonnances/3187', false)` et `('/', false)` → `{view:'counter', redirectTo:'/comptoir'}`

`prescription.test.ts` : `open` remplit `prescription` et `code` ; `clear` les remet à `null`.

- [ ] **Étape 2 : `npm test` → échec.**
- [ ] **Étape 3 : implémenter `navigation.ts` et le store.**
- [ ] **Étape 4 : `CounterSearch.vue` et `App.vue`** (nécessite Back 2)

Écran 3 : champ code (valeur stockée normalisée, affichée avec `formatCode`, `autocomplete="off"`) ; « Rechercher » désactivé tant que `!isCompleteCode` ou pendant le décompte 429 ; « Scanner le QR code » met le focus sur le champ (la douchette tape le code comme un clavier) ; aide « 12 caractères, comme sur l'écran de la patiente. ». **Pas de liste « En attente ».** Sous le champ : `problem.title` ; sur 429 : décompte « Réessayez dans N s » via `createCountdown(parseRetryAfter…)` ; sur 401 : « Reconnectez-vous » et `store.clear()` (point d'attention 3). Sur 200 : `store.open(prescription, code)` puis `history.pushState(null, '', PRESCRIPTION_PATH)`.
`App.vue` : au montage et sur `popstate`, applique `resolveView` (`history.replaceState` si `redirectTo`) ; revenir à l'écran 3 appelle `store.clear()`.

- [ ] **Étape 5 : `npm test`, `npm run build` → OK. Manuel** (Prism lancé par `npm run mock:comptoir` à la racine, `npm run dev` dans `front/`) : `document.cookie = "SESSION=essai"` ; code `K7QM3XWP9TDA` → adresse `/comptoir/ordonnance` ; F5 → retour à `/comptoir` ; `PRISM_PREFER=code=404` → « Aucune ordonnance ne correspond à ce code. » ; `PRISM_PREFER=code=429` → bouton grisé avec décompte.
- [ ] **Point de commit (membre front)** : `feat(front): écran 3 de recherche par code`

### Front 3 : écran 4, affichage et bouton selon le rôle (F17, F18)

**Fichiers :**
- Créer : `front/src/format.ts`, `front/src/format.test.ts`, `front/src/dispense.ts`, `front/src/dispense.test.ts`, `front/src/components/PrescriptionView.vue`
- Modifier : `front/src/App.vue`

**Interfaces :**
- Consomme : store ; `fetchMe`, `dispense`, `requestValidation` (back).
- Produit (`format.ts`) : `formatDate(isoDate: string): string` (`'2026-12-08'` → `'08/12/2026'`), `formatDateTime(isoDateTime: string): { date: string; time: string }` en fuseau `Europe/Paris` (`'2026-12-09T10:42:00+01:00'` → `{date:'09/12/2026', time:'10 h 42'}`).
- Produit (`dispense.ts`) : `actionForRole(role: Role): { label: string; send: (id: string, code: string) => Promise<DispenseResult | void> }`.

- [ ] **Étape 1 : tests**
- `formatDate` et `formatDateTime` avec les valeurs ci-dessus.
- `actionForRole('PHARMACIEN').label === 'Délivrer'` et `send` appelle `dispense` ; `actionForRole('PREPARATEUR').label === 'Demander la validation'` et `send` appelle `requestValidation` (`vi.mock('./api')`).

- [ ] **Étape 2 : `npm test` → échec.**
- [ ] **Étape 3 : implémenter `format.ts` et `actionForRole`.**
- [ ] **Étape 4 : `PrescriptionView.vue`.** `fetchMe()` au montage. Affiche uniquement : « Camille Leroy · née le 14/03/1991 », « Dr Julien Roche, cardiologue · RPPS 10000000000 », « Émise le 08/12/2026 · valable jusqu'au 08/03/2027 », une ligne par médicament (`medicament · posologie · duree`). Ni téléphone, ni motif, ni identifiant. Boutons « Retour » (écran 3) et l'action du rôle.
- [ ] **Étape 5 : `npm test`, `npm run build` → OK. Manuel :** `PRISM_ROLE=preparateur npm run dev` → « Demander la validation » ; sans variable → « Délivrer ».
- [ ] **Point de commit (membre front)** : `feat(front): écran 4 et bouton selon le rôle`

### Front 4 : issues de la délivrance, renouvellement, annulation (F19, F22, F23)

**Fichiers :**
- Créer : `front/src/renewal.ts`, `front/src/renewal.test.ts`
- Modifier : `front/src/dispense.ts`, `front/src/dispense.test.ts`, `front/src/components/PrescriptionView.vue`

**Interfaces :**
- Produit (`renewal.ts`) : `describeRenewal(renewal: Renewal, today: string): { progress: string | null; buttonSuffix: string; canDispense: boolean; notice: string | null; isWaiting: boolean }`.
- Produit (`dispense.ts`) : `describeSuccess(result: DispenseResult | void): string`, `describeFailure(error: ApiProblemError): { message: string; detail: string | null; badge: 'Annulée' | 'Bloquée' | null; hidesAction: boolean }`.

- [ ] **Étape 1 : tests**

`renewal.test.ts` (aujourd'hui = `'2026-12-09'`) :
- `{total:1, effectuees:0, prochaineDes:'2026-12-08'}` → `progress null`, `buttonSuffix ''`, `canDispense true`, `notice null`.
- `{total:3, effectuees:1, prochaineDes:'2026-12-04'}` → `progress 'Délivrance 2 sur 3'`, `notice 'Possible depuis le 04/12/2026'`, `buttonSuffix ' (2/3)'`, `canDispense true`.
- `{total:3, effectuees:2, prochaineDes:'2027-01-04'}` → `canDispense false`, `isWaiting true`, `notice 'Pas avant le 04/01/2027'`.
- `{total:3, effectuees:0, prochaineDes:'2027-01-04'}` → `canDispense true` (la première délivrance n'attend pas).
- `{total:3, effectuees:3, prochaineDes:'2027-02-04'}` → `canDispense false`, `notice 'Toutes les délivrances ont été effectuées.'` (point d'attention 1).

`dispense.test.ts` :
- `describeSuccess({statut:'DELIVREE', delivreeLe:'2026-12-09T10:42:00+01:00', …})` → `'Délivrée le 09/12/2026 à 10 h 42'`.
- `describeSuccess({statut:'A_RENOUVELER', numero:2, restantes:1, delivreeLe:'2026-12-09T10:42:00+01:00', prochaineDes:'2027-01-04', …})` → `'Délivrance 2 enregistrée le 09/12/2026 10:42. Reste 1 délivrance(s), la prochaine à partir du 04/01/2027.'`
- `describeSuccess(undefined)` (202) → `'Demande envoyée au pharmacien'`.
- 403 → `message 'Seul un pharmacien peut valider la délivrance.'`, `hidesAction false` (point d'attention 5).
- 409 `deja-delivree` → `hidesAction true`, `badge null` ; 409 `trop-tot` → `detail 'Possible à partir du 04/01/2027.'`, `hidesAction true`.
- 410 `/erreurs/annulee` → `badge 'Annulée'`, `detail` présent, `hidesAction true` ; 410 `/erreurs/expiree` → `badge 'Bloquée'`.

- [ ] **Étape 2 : `npm test` → échec.**
- [ ] **Étape 3 : implémenter `renewal.ts`, `describeSuccess`, `describeFailure`.**
- [ ] **Étape 4 : brancher dans `PrescriptionView.vue`.** Si `total > 1` : barre d'avancement (`effectuees / total`) et `progress`. Si `isWaiting` : bandeau orange, pas de bouton. Libellé du bouton = action + `buttonSuffix`. Après réponse : bandeau de succès, ou `message` + `detail` + badge, bouton retiré si `hidesAction`.
- [ ] **Étape 5 : `npm test`, `npm run build` → OK. Manuel** avec `PRISM_PREFER` : `example=renouvelable`, `code=409, example=tropTot`, `code=410, example=annulee`, `code=410, example=expiree`, `code=403`.
- [ ] **Point de commit (membre front)** : `feat(front): renouvellement, annulation et refus de délivrance`

### Front 5 : exercice gitleaks (F26)

**Fichiers :**
- Créer : `docs/gitleaks/sorties.md`, `docs/gitleaks/.gitleaks.toml`
- Dossier jetable : `essai-fuite/` (dépôt Git imbriqué, déjà ignoré par le `.gitignore` racine)

Les commandes `git commit` de l'exercice sont lancées **par le membre front** : Claude prépare les fichiers et donne les commandes.

- [ ] **Étape 1 : copie.** Commandes de F26 adaptées au TypeScript : copier `front/src`, `front/index.html`, `front/package.json`, `front/tsconfig.json`, `front/vite.config.ts` dans `essai-fuite/`, `npm install`, `.gitignore` (`node_modules`, `dist`), `git init`. **Membre front** : `git add . && git commit -m "départ"`.
- [ ] **Étape 2 : provoquer la fuite.** `.env` avec la ligne de l'énoncé ; dans `src/api.ts`, ajouter l'en-tête `X-MediSlot-Secret` depuis `import.meta.env.VITE_MEDISLOT_SECRET`. **Membre front** : commit `"ajout du secret"`. Puis `npx vite build`.
- [ ] **Étape 3 : constater.** `grep -o "mslt_[A-Za-z0-9]*" dist/assets/*.js` → le secret en clair.
- [ ] **Étape 4 : règles par défaut** sur `.env` (1 fuite) puis `dist` (aucune). Ouvrir le JS compilé autour du secret et rédiger la réponse au « pourquoi » dans `sorties.md`.
- [ ] **Étape 5 : règle MediSlot.** `.gitleaks.toml` de l'énoncé (règle `medislot-secret-client`) ; scan de `dist` → `RuleID: medislot-secret-client leaks found: 1`. Copier le fichier dans `docs/gitleaks/`.
- [ ] **Étape 6 : historique.** `git rm --cached .env`, `.env` ajouté au `.gitignore` ; **membre front** : commit `"retire .env"`. Scan `git` → la fuite reste dans le commit « ajout du secret ». Noter : un secret poussé se révoque, le supprimer ne suffit pas.
- [ ] **Étape 7 : corriger.** Retirer l'en-tête et `.env`, `npx vite build`, scan de `dist` → `no leaks found`.
- [ ] **Étape 8 : `sorties.md`** : sorties des étapes 4 à 7 et la réponse à la question.
- [ ] **Point de commit (membre front, dépôt principal)** : `docs(gitleaks): exercice de fuite de secret`

### Front 6 : vérification finale de la partie front

- [ ] `cd front && npm test && npm run build` → vert.
- [ ] `grep -rniE "telephone|motif|mslt_|ordonnances/[0-9]" front/src` → aucune occurrence hors tests.
- [ ] Manuel : chaque erreur du contrat s'affiche (`400` impossible depuis l'écran car le bouton exige 12 caractères), aucune liste, aucun identifiant dans l'adresse, les deux rôles.
- [ ] `docs/gitleaks/` complet ; dernier scan de `dist` sans fuite.
- [ ] Avec le membre back : relire ensemble la checklist « Avant de rendre » de `RESUME_TP.md`.

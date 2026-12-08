# PharmaRelais : plan du membre « back »

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases `- [ ]`.

**Objectif :** livrer les trois contrats OpenAPI (comptoir, partenaire, médecin) testés contre Prism, la couche d'appel d'API du front, et le rapport ZAP.

**Architecture :** les contrats sont la source de vérité. Prism les sert (4010 comptoir, 4011 partenaire, 4012 médecin) et un script `curl` par contrat vérifie chaque fonctionnalité ; ces scripts sont les tests des contrats. Le membre back écrit aussi `front/src/types.ts`, `api.ts` et `countdown.ts` : la traduction du contrat en TypeScript, que le membre front consomme.

**Stack :** OpenAPI 3.1, `@redocly/cli`, `@stoplight/prism-cli`, bash + curl, TypeScript 5.8, Vitest 4, Docker (ZAP).

**Spec :** `../TP_PharmaRelais_enonce.pdf`, résumé dans `RESUME_TP.md`. **Plan jumeau :** `2026-12-08-pharmarelais-front.md` (membre front).

## Contraintes globales (communes aux deux plans)

- **Claude ne commite jamais** (ni commit, ni push, ni `Co-Authored-By`). Chaque tâche finit par un « point de commit » : Claude propose le message, le membre back commite.
- Règles de clean code de `CLAUDE.md` : identifiants en anglais, champs d'API en français (imposés par l'énoncé), textes affichés en français, pas de magic numbers, guard clauses, pas de `catch` vide, pas de `console.log`.
- Git : `main` puis `staging` créés au premier commit ; une branche par tâche (`feature/back-…`), Conventional Commits, PR vers `staging`, l'autre membre relit et merge.
- **Périmètre :** ne modifier que les fichiers listés dans ce plan. Les autres fichiers de `front/` appartiennent au membre front.
- Code de l'ordonnance : `^[A-HJ-NP-Z2-9]{12}$`. Identifiants : UUID. RPPS : `^[0-9]{11}$`.
- Erreurs : `application/problem+json`, `{type, title, status, detail?}`, avec les `type` et `title` exacts du catalogue de `RESUME_TP.md`.
- Aucune route de liste dans le contrat du comptoir. Aucun `telephone`, `motif`, `adresse`, `numeroSecu`, statut modifiable ou identifiant numérique dans les réponses du comptoir.
- Données des exemples : celles de l'énoncé (`ID=6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40`, `R=0b7e4d21-8c3a-4f6e-a1d5-7e9c2b4f6a18`, `A=9a4e1c7b-2d5f-4b8a-b3e6-0c1d2e3f4a5b`, code `K7QM3XWP9TDA`).

## Coordination avec le membre front

| Quand | Ce que le back livre | Ce que le front en fait |
|-------|----------------------|-------------------------|
| Fin de Back 1 | `contracts/pharmarelais-comptoir.openapi.json` + `npm run mock:comptoir` | Lance Prism pour ses tests manuels |
| Fin de Back 2 | `front/src/types.ts`, `api.ts`, `countdown.ts` | Écrans 3 et 4 (Front 2 à 4) |
| Fin de Back 3 | Noms d'exemples Prism : `pharmacien`, `preparateur`, `renouvelable`, `dejaDelivree`, `tropTot`, `expiree`, `annulee` | Tests manuels avec `PRISM_PREFER` / `PRISM_ROLE` |

**Back 2 dépend de Front 1** (squelette `front/` : `package.json`, `vitest.config.ts`). Faire Back 1 pendant que le front fait Front 1.

## Points d'attention de ce plan

1. **Réponse d'erreur non JSON ou réseau coupé** (Prism arrêté, proxy en erreur) : message « Le service est momentanément indisponible. » → test dans Back 2.
2. **`Retry-After` absent ou invalide sur un 429** : 60 s par défaut → test dans Back 2.
3. **Prism préfère un 422 au 400** s'il en trouve un : ne jamais déclarer de 422 → vérifié par les scripts (Back 1).
4. **Ordre des exemples** : sans `example=`, Prism renvoie le premier ; `dejaDelivree` doit être premier en 409, `expiree` premier en 410 → test dans Back 3.
5. **Champ sensible ajouté par erreur à un schéma** : le script vérifie l'absence de `telephone`, `motif`, `adresse`, `numeroSecu` dans la réponse de recherche → Back 1.

## Fichiers de ce plan

```
pharmarelais/
├── .gitignore                         node_modules, dist, .env, essai-fuite/
├── package.json                       outils des contrats et scripts
├── redocly.yaml                       extends: recommended
├── contracts/
│   ├── pharmarelais-comptoir.openapi.json
│   ├── medislot-partenaire.openapi.json
│   └── medislot-medecin.openapi.json
├── scripts/
│   ├── assert.sh                      expect_status / expect_body / expect_header / finish
│   ├── check-comptoir.sh
│   ├── check-partenaire.sh
│   └── check-medecin.sh
├── front/src/types.ts, api.ts, api.test.ts, countdown.ts, countdown.test.ts
└── docs/zap/rapport_zap.html, docs/zap/analyse.md
```

Choix : les trois contrats sont autonomes (pas de `$ref` entre fichiers) pour que ZAP et Prism les lisent seuls ; la duplication des schémas entre comptoir et partenaire est assumée (deux API distinctes, l'énoncé exige « les mêmes schémas »).

---

### Back 1 : contrat du comptoir, routes et validation (F1-F8)

**Fichiers :**
- Créer : `.gitignore`, `package.json`, `redocly.yaml`, `contracts/pharmarelais-comptoir.openapi.json`, `scripts/assert.sh`, `scripts/check-comptoir.sh`

**Interfaces :**
- Produit : `npm run lint:contracts`, `npm run mock:comptoir` (Prism sur 127.0.0.1:4010), `npm run check:comptoir`.
- Produit : `assert.sh` expose `expect_status <attendu> <description> <args curl…>`, `expect_body <motif|!motif> <description> <args curl…>` (le `!` vérifie l'absence), un compteur d'échecs et `finish` (sortie 1 si un échec).
- Produit : schémas `Moi`, `CodeRequest`, `OrdonnanceComptoir`, `Delivrance`, `Problem`.

- [ ] **Étape 1 : outillage**

`package.json` racine (privé), devDependencies `@redocly/cli` et `@stoplight/prism-cli` épinglées (justification : versions identiques pour le binôme). Scripts : `lint:contracts` → `redocly lint contracts/*.openapi.json` ; `mock:comptoir` → `prism mock -p 4010 contracts/pharmarelais-comptoir.openapi.json` ; idem `mock:partenaire` (4011), `mock:medecin` (4012) ; `check:<nom>` → `bash scripts/check-<nom>.sh`.
`.gitignore` : `node_modules`, `dist`, `.env`, `essai-fuite/` (dépôt d'essai gitleaks du membre front).

- [ ] **Étape 2 : écrire `scripts/check-comptoir.sh` (le test)**

Base `U=http://127.0.0.1:4010`, cookie `SESSION=essai`.

| Cas | Attendu |
|-----|---------|
| F1 `GET /api/comptoir/moi` | 200, `"role":"PHARMACIEN"` |
| F1 idem + `Prefer: example=preparateur` | 200, `"role":"PREPARATEUR"` |
| F2 `POST /api/comptoir/recherche {"code":"K7QM3XWP9TDA"}` | 200, contient `renouvellement` ; ni `telephone`, ni `motif`, ni `adresse`, ni `numeroSecu` |
| F3 `{"code":"K7QM3XWP9TDA","status":"DELIVREE"}` | 400, `/erreurs/invalide` |
| F4 `{"code":"4821"}` | 400 |
| F5 `POST /api/comptoir/ordonnances/$ID/delivrance {"code":…}` | 200, `"statut":"DELIVREE"` |
| F5 `POST …/ordonnances/3187/delivrance` | 400 |
| F5 `POST …/$ID/delivrance {}` | 400 |
| F6 `POST …/$ID/demande-validation` | 202 |
| F7 `GET /api/comptoir/ordonnances` | 404 |
| F8 `POST /recherche` sans cookie | 401, `/erreurs/session` |

- [ ] **Étape 3 : `npm run check:comptoir` → échec** (connexion refusée, sortie 1).

- [ ] **Étape 4 : écrire le contrat**

OpenAPI 3.1.0, `info.license`, `servers: [{url: http://127.0.0.1:4010}]`, `operationId` et `summary` sur chaque opération (règles `recommended`).
- `securitySchemes.session` : `apiKey`, `in: cookie`, `name: SESSION` ; `security` global.
- `CodeRequest` : `{code}` requis, pattern du code, `additionalProperties: false` ; corps de la recherche, de la délivrance et de la demande de validation.
- `OrdonnanceComptoir` : champs exacts de F2 (`id` uuid, `patient{nom,prenom,dateNaissance:date}`, `prescripteur{nom,specialite,rpps}`, `emiseLe`, `valableJusquAu`, `lignes[{medicament,posologie,duree}]`, `renouvellement{total≥1,effectuees≥0,prochaineDes:date}`), tous requis, `additionalProperties: false` à chaque niveau.
- `Delivrance` : `{id, statut: DELIVREE|A_RENOUVELER, numero, restantes, delivreeLe: date-time, prochaineDes?: date}`.
- `Moi` : `{nom, role: PHARMACIEN|PREPARATEUR, pharmacie}` ; exemples nommés `pharmacien` (premier, Nadia Benali) et `preparateur` (Léo Garcia).
- Paramètre `id` : `format: uuid`.
- Réponses de cette tâche : 200/202 avec exemples F1, F2, F5 ; 400 et 401 problem+json (exemples F3, F8). Pas de 422.

- [ ] **Étape 5 : `npm run lint:contracts` → `0 errors` ; Prism lancé, `npm run check:comptoir` → tout vert.**
- [ ] **Point de commit (membre back)** : `feat(contrat): routes et validation du contrat comptoir`

### Back 2 : couche d'appel d'API du front (F15, côté données)

Prérequis : Front 1 mergée (squelette `front/`).

**Fichiers :**
- Créer : `front/src/types.ts`, `front/src/api.ts`, `front/src/api.test.ts`, `front/src/countdown.ts`, `front/src/countdown.test.ts`

**Interfaces (consommées par le membre front, ne pas les changer sans le prévenir) :**
- `types.ts` : `Role = 'PHARMACIEN' | 'PREPARATEUR'`, `Me`, `Prescription`, `Renewal`, `DispenseResult`, `Problem`, mêmes champs que le contrat.
- `api.ts` : `PROBLEM_TYPES = { invalid: '/erreurs/invalide', session: '/erreurs/session', notFound: '/erreurs/introuvable', alreadyDispensed: '/erreurs/deja-delivree', tooEarly: '/erreurs/trop-tot', expired: '/erreurs/expiree', cancelled: '/erreurs/annulee', tooManyAttempts: '/erreurs/trop-d-essais' }`, `UNAVAILABLE_MESSAGE = 'Le service est momentanément indisponible.'`, `class ApiProblemError extends Error { status: number; problem: Problem; retryAfterSeconds: number | null }`, `fetchMe(): Promise<Me>`, `searchPrescription(code: string): Promise<Prescription>`, `dispense(id: string, code: string): Promise<DispenseResult>`, `requestValidation(id: string, code: string): Promise<void>`.
- `countdown.ts` : `DEFAULT_RETRY_SECONDS = 60`, `parseRetryAfter(header: string | null): number`, `createCountdown(onTick: (secondsLeft: number) => void): { start(seconds: number): void; stop(): void }`.

- [ ] **Étape 1 : tests**

`api.test.ts` (`vi.stubGlobal('fetch', …)`) :
- 200 sur recherche → renvoie la prescription ; requête `POST /api/comptoir/recherche`, corps `{"code":"K7QM3XWP9TDA"}`, `credentials: 'same-origin'`.
- 404 problem+json → `ApiProblemError`, `problem.title === 'Aucune ordonnance ne correspond à ce code.'`.
- 429 avec `Retry-After: 60` → `retryAfterSeconds === 60`.
- 502 avec corps HTML → `problem.title === UNAVAILABLE_MESSAGE` (point d'attention 1).
- `fetch` qui rejette → même message.
- 202 sur `requestValidation` → résout `undefined`.
- `dispense` appelle `POST /api/comptoir/ordonnances/<id>/delivrance` avec le code dans le corps.

`countdown.test.ts` (faux minuteurs) :
- `parseRetryAfter('60') === 60`, `parseRetryAfter(null) === 60`, `parseRetryAfter('abc') === 60` (point d'attention 2).
- `start(3)` → `onTick` reçoit 3, 2, 1, 0 puis plus rien ; `stop()` arrête les appels.

- [ ] **Étape 2 : `cd front && npm test` → échec.**
- [ ] **Étape 3 : implémenter.** Le message d'erreur est toujours `problem.title` ; seul `UNAVAILABLE_MESSAGE` est un message local.
- [ ] **Étape 4 : `npm test` → vert ; `npm run build` → OK.**
- [ ] **Point de commit (membre back)** : `feat(front): couche d'appel de l'API comptoir` ; prévenir le membre front.

### Back 3 : catalogue d'erreurs, renouvellement, annulation (F9, F20, F21)

**Fichiers :**
- Modifier : `contracts/pharmarelais-comptoir.openapi.json`, `scripts/check-comptoir.sh`, `scripts/assert.sh` (ajout de `expect_header`)

**Interfaces :**
- Produit : exemples `renouvelable` (200 recherche et délivrance), `dejaDelivree` et `tropTot` (409), `expiree` et `annulee` (410).

- [ ] **Étape 1 : ajouter les cas**

| Cas | Attendu |
|-----|---------|
| recherche + `Prefer: code=404` | 404, `/erreurs/introuvable` |
| délivrance + `code=409` (sans exemple) | 409, `/erreurs/deja-delivree` (point d'attention 4) |
| recherche + `code=410` (sans exemple) | 410, `/erreurs/expiree` |
| recherche + `code=429` | 429, en-tête `Retry-After: 60` |
| délivrance + `code=403` | 403, `Seul un pharmacien peut valider la délivrance.` |
| recherche + `example=renouvelable` | 200, `"total":3` |
| délivrance `$R` + `example=renouvelable` | 200, `"statut":"A_RENOUVELER"` |
| délivrance + `code=409, example=tropTot` | 409, `/erreurs/trop-tot` |
| recherche, délivrance et demande de validation + `code=410, example=annulee` | 410, `/erreurs/annulee` |

- [ ] **Étape 2 : `check:comptoir` → les nouveaux cas échouent.**
- [ ] **Étape 3 : compléter le contrat** (problem+json, `examples` nommés, `title` exacts) :
  - recherche : 400, 401, 404, 410 (`expiree`, `annulee`), 429 (+ en-tête `Retry-After` entier) ;
  - délivrance : 400, 401, 403, 404, 409 (`dejaDelivree`, `tropTot`), 410 (`expiree`, `annulee`), 429 ;
  - demande de validation : 400, 401, 404, 409 (`dejaDelivree`), 410 (`expiree`, `annulee`), 429 ;
  - le 409 `deja-delivree` ne dit ni où ni quand ; le 410 `annulee` ne donne pas la raison médicale.
- [ ] **Étape 4 : lint `0 errors` ; `check:comptoir` tout vert.**
- [ ] **Point de commit (membre back)** : `feat(contrat): erreurs, renouvellement et annulation du comptoir` ; prévenir le membre front (noms d'exemples).

### Back 4 : contrat partenaire MediSlot (F10, F11)

**Fichiers :**
- Créer : `contracts/medislot-partenaire.openapi.json`, `scripts/check-partenaire.sh`

- [ ] **Étape 1 : `check-partenaire.sh`** (base `:4011`, `Authorization: Bearer essai`, `Idempotency-Key: 0b8e4a52-6c1d-4f3a-9e27-5d1c8f0a3b64`)

| Cas | Attendu |
|-----|---------|
| `POST /partner/prescriptions/lookup {"code"}` | 200 |
| lookup sans `Authorization` | 401 |
| lookup avec champ en trop | 400 |
| `POST /partner/prescriptions/$ID/dispense {"code","pharmacienRpps":"10000000001"}` | 200 |
| dispense sans `Idempotency-Key` | 400 |
| dispense sans `pharmacienRpps` | 400 |
| dispense + `Prefer: code=410, example=annulee` | 410, `/erreurs/annulee` |
| dispense `$R` + `example=renouvelable` | 200, `A_RENOUVELER` |

- [ ] **Étape 2 : lancer, vérifier l'échec.**
- [ ] **Étape 3 : écrire le contrat.** `securitySchemes.pharmacie` exactement comme F10 (`oauth2`, `clientCredentials`, `tokenUrl: https://auth.medislot.test/oauth2/token`, scopes `prescriptions:read`, `prescriptions:dispense`) ; lookup exige `prescriptions:read`, dispense `prescriptions:dispense`. En-tête `Idempotency-Key` requis, `format: uuid`, description : une clé par délivrance, une nouvelle pour chaque renouvellement. Corps dispense `{code, pharmacienRpps}` requis, `additionalProperties: false`. Schémas et erreurs recopiés de Back 1 et Back 3, plus 403 « scope insuffisant ». `servers` : `http://127.0.0.1:4011`.
- [ ] **Étape 4 : lint `0 errors` ; `check:partenaire` tout vert.**
- [ ] **Point de commit (membre back)** : `feat(contrat): API partenaire MediSlot`

### Back 5 : contrat médecin MediSlot (F24)

**Fichiers :**
- Créer : `contracts/medislot-medecin.openapi.json`, `scripts/check-medecin.sh`

- [ ] **Étape 1 : `check-medecin.sh`** (base `:4012`, `Cookie: SESSION_PRO=essai`)

| Cas | Attendu |
|-----|---------|
| `GET /api/medecin/ordonnances` | 200, ne contient pas `pharmacie` |
| `GET /api/medecin/ordonnances?statut=ANNULEE` | 200 |
| `POST /api/medecin/ordonnances/$A/annulation {"motif":"ERREUR_POSOLOGIE"}` | 200, `"statut":"ANNULEE"` |
| annulation `{"motif":"ERREUR_POSOLOGIE","statut":"ANNULEE"}` | 400 |
| annulation `{"motif":"INCONNU"}` | 400 |
| annulation + `Prefer: code=409, example=dejaDelivree` | 409 |
| annulation sans cookie | 401 |

- [ ] **Étape 2 : lancer, vérifier l'échec.**
- [ ] **Étape 3 : écrire le contrat.** Cookie `SESSION_PRO`. Liste : paramètre `statut` facultatif (`EN_ATTENTE|A_RENOUVELER|DELIVREE|EXPIREE|ANNULEE`), éléments `{id, patient{nom,prenom}, emiseLe, statut, delivreeLe?}`, **sans nom de pharmacie**. Annulation : corps `{motif (6 valeurs de F24), commentaire?: string maxLength 500}`, `additionalProperties: false`, aucun identifiant de médecin ; 200 `{id, statut: ANNULEE, annuleeLe, delivrancesAnnulees}` ; 400, 401, 404 (description : « inexistante ou d'un autre médecin »), 409 `dejaDelivree`. `servers` : `http://127.0.0.1:4012`.
- [ ] **Étape 4 : lint `0 errors` ; `check:medecin` tout vert.**
- [ ] **Point de commit (membre back)** : `feat(contrat): API médecin MediSlot`

### Back 6 : scan OWASP ZAP du contrat du comptoir (F25)

**Fichiers :**
- Créer : `docs/zap/rapport_zap.html` (généré), `docs/zap/analyse.md`

- [ ] **Étape 1 :** `npx prism mock contracts/pharmarelais-comptoir.openapi.json -h 0.0.0.0 -p 4010`.
- [ ] **Étape 2 :** depuis `contracts/`, la commande ZAP exacte de F25 (`-t /zap/wrk/pharmarelais-comptoir.openapi.json`, `-O http://host.docker.internal:4010`, remplacement du cookie `SESSION=essai`), puis déplacer `rapport_zap.html` dans `docs/zap/`. Attendu : `FAIL-NEW: 0` ; sinon corriger le contrat et relancer `check:comptoir` puis ZAP.
- [ ] **Étape 3 : `analyse.md`** : une ligne par alerte (nom, niveau, routes, cause : contrat, Prism ou front, ce que le vrai back doit faire), puis un paragraphe sur ce que le scan ne voit pas (rôles, limite d'essais, double délivrance) car Prism est sans état.
- [ ] **Point de commit (membre back)** : `docs(zap): rapport et analyse du scan du contrat comptoir`

### Back 7 : vérification finale de la partie back

- [ ] `npm run lint:contracts` → `0 errors` sur les trois contrats.
- [ ] Les trois mocks lancés : `check:comptoir`, `check:partenaire`, `check:medecin` → tout vert.
- [ ] `cd front && npm test` → les tests de `api.ts` et `countdown.ts` passent.
- [ ] `grep -rn "mslt_" contracts front/src` → aucune occurrence.
- [ ] `docs/zap/` complet, chaque alerte expliquée.
- [ ] Avec le membre front : relire ensemble la checklist « Avant de rendre » de `RESUME_TP.md`.

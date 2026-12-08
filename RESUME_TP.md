# TP PharmaRelais : des écrans au contrat d'API (résumé)

> M2 · Coordination Front & Back · en binôme : **back** (contrats + serveur simulé), **front** (écrans du comptoir)

## Livrables

- `pharmarelais-comptoir.openapi.json` : l'API que le front du comptoir appelle (OpenAPI 3.1)
- `medislot-partenaire.openapi.json` : l'API MediSlot que seul le back PharmaRelais appelle
- `medislot-medecin.openapi.json` : l'API de l'écran 5 (liste du médecin + annulation)
- Le **front des écrans 3 et 4** (Vue 3 + Vite, le framework du projet MediSlot)
- Le **rapport OWASP ZAP** (chaque alerte expliquée) et les **sorties gitleaks** + `.gitleaks.toml`

Outils : Node.js 18+, Redocly (lint), Prism (serveurs simulés), Vitest, OWASP ZAP (Docker), gitleaks (Docker).

## Contexte

MediSlot ajoute l'ordonnance numérique :

1. Le **Dr Julien Roche** rédige une ordonnance (MediSlot Pro).
2. La patiente **Camille Leroy** reçoit un code.
3. Elle le présente dans **la pharmacie de son choix**.
4. La pharmacie (logiciel **PharmaRelais**) retrouve l'ordonnance avec ce code et enregistre la délivrance.

**Règles métier :**

- Le front du comptoir n'appelle **que** le back PharmaRelais. Seul ce back appelle l'API partenaire MediSlot, avec une **clé propre à chaque pharmacie**.
- Un code ne sert qu'**une fois**.
- C'est la **patiente** qui choisit sa pharmacie.
- Le **préparateur** prépare ; seul le **pharmacien** valide la délivrance.
- Une ordonnance est valable **3 mois**.

## Les 5 écrans (maquettes du designer)

> ⚠️ Les maquettes contiennent **au moins 4 défauts de sécurité non signalés**. Ils ne se corrigent pas dans les images mais dans le **contrat**, le **front**, ou les deux.

| # | Écran | Acteur | Rôle |
|---|-------|--------|------|
| 1 | MediSlot Pro, rédiger l'ordonnance | Médecin | Patient, prescripteur (liste déroulante), motif, lignes, « Signer et émettre » |
| 2 | MediSlot, la patiente et son code | Patiente | Lignes, QR code, code à 4 chiffres, validité, PDF |
| 3 | PharmaRelais, le comptoir | Préparateur | Saisie du code, scan QR, liste « En attente à Lyon » |
| 4 | PharmaRelais, l'ordonnance | Préparateur | Patient (avec téléphone), prescripteur, motif, lignes, « Délivrer » |
| 5 | MediSlot Pro, suivi du médecin | Médecin | Filtres par statut, statut, « Annuler » avec motif |

### Défauts de sécurité repérés dans les maquettes

| Défaut | Où | Correction |
|--------|----|-----------|
| Code à **4 chiffres** (`4821`), devinable | Écrans 2, 3 | Code de **12 caractères** `^[A-HJ-NP-Z2-9]{12}$` (~60 bits) |
| **Liste « En attente à Lyon »** : expose les ordonnances de tous les patients | Écran 3 | **Aucune route de liste**, colonne supprimée |
| **Identifiant séquentiel** `3187` dans l'URL | Écrans 2, 4 | **UUID** + code redonné dans le corps ; aucun id dans l'adresse du front |
| **Téléphone et motif de consultation** affichés au comptoir | Écran 4 | Réponse réduite au strict nécessaire, ni téléphone ni motif |
| Bouton « Délivrer » pour le **préparateur** | Écran 4 | Bouton selon le rôle (`/moi`) + **403** côté back |
| Médecin prescripteur **choisi dans une liste** | Écran 1 | Le médecin vient de la **session**, pas du corps |

## Architecture

```
[Front PharmaRelais] --cookie SESSION--> [Back PharmaRelais (BFF)] --OAuth2 Bearer--> [API partenaire MediSlot] --> [Base MediSlot]
   (aucune clé)                              vérifie session/rôle → 403         client credentials
                                             limite les essais → 429            un client par pharmacie
                                             garde le secret OAuth (coffre)     scopes prescriptions:read / :dispense
                                             Idempotency-Key par délivrance
                                             erreurs problem+json (RFC 9457)

[MediSlot Pro (médecin)] --cookie SESSION_PRO--> [API médecin] --annulation--> [Base MediSlot]
```

- **Prism** (serveurs simulés) : `4010` comptoir · `4011` partenaire · `4012` médecin
- Annulation : le médecin annule → la base marque `ANNULEE` → l'API partenaire répond **410 `/erreurs/annulee`** → le back relaie → le front affiche « Annulée » **sans le motif médical**.

## Étapes du travail

Back et front avancent **en parallèle** : le contrat (étape 1) est le point de rencontre.

### Étape 1 · Contrat du comptoir (back)

`pharmarelais-comptoir.openapi.json` :

1. `GET /api/comptoir/moi` → nom, pharmacie, rôle (`PHARMACIEN` | `PREPARATEUR`), **un exemple nommé par rôle**.
2. `POST /api/comptoir/recherche` → corps `{"code"}` seul, `additionalProperties: false`, pattern `^[A-HJ-NP-Z2-9]{12}$`.
3. `POST /api/comptoir/ordonnances/{id}/delivrance` et `.../demande-validation` → `id` en **UUID**, code redonné dans le corps.
4. Réponse de recherche : **schéma dédié**, uniquement les données utiles.
5. **Aucune route de liste**.
6. Cookie `SESSION` sur **toutes** les routes.
7. Erreurs `application/problem+json` avec exemple : **400, 401, 403** (préparateur), **404, 409, 410, 429** (+ `Retry-After`).
8. Objet `renouvellement` dans la réponse (F20) ; **410 distinct** pour l'annulation médecin (F21).

### Étape 2 · Serveur simulé (back)

```bash
npx @redocly/cli lint pharmarelais-comptoir.openapi.json
npx @stoplight/prism-cli mock -p 4010 pharmarelais-comptoir.openapi.json
```

- Zéro erreur au lint.
- Vérifier avec `curl` : champ en trop / code à 4 chiffres / id séquentiel → **400** ; sans cookie → **401**.
- Forcer les réponses avec `Prefer: code=409` et `Prefer: example=preparateur`.

### Étape 3 · Écran 3, le comptoir (front)

1. Proxy Vite `/api` → `http://127.0.0.1:4010` ; cookie via `document.cookie = "SESSION=essai"`.
2. Champ code : 12 caractères, majuscules, affiché par groupes de 4, envoyé sans espace.
3. « Rechercher » → `POST /api/comptoir/recherche`. **Pas de liste « En attente à Lyon »**.
4. Afficher le `title` de chaque erreur ; sur **429**, bloquer le bouton pendant `Retry-After` secondes.
5. Sur 200 → écran 4 à `/comptoir/ordonnance` **sans identifiant** ; au rechargement → retour à l'écran 3.

### Étape 4 · Écran 4, l'ordonnance (front)

1. Afficher patient (nom, prénom, date de naissance), prescripteur, dates, lignes. **Ni téléphone, ni motif.**
2. Lire `/moi` : pharmacien → « Délivrer » (`.../delivrance`) ; préparateur → « Demander la validation » (`.../demande-validation`).
3. **Garder la gestion du 403** même si le bouton est caché.
4. Tester les deux rôles et les erreurs 403, 409, 410 via `Prefer`.
5. Gérer le renouvellement et l'annulation (F22, F23).

### Étape 5 · Contrat partenaire MediSlot (back)

`medislot-partenaire.openapi.json` :

1. `POST /partner/prescriptions/lookup`, corps `{"code"}` seul.
2. `POST /partner/prescriptions/{id}/dispense`, corps `{"code", "pharmacienRpps"}`, en-tête `Idempotency-Key`.
3. OAuth 2 **client credentials**, un client par pharmacie ; scopes `prescriptions:read` et `prescriptions:dispense`.
4. Mêmes schémas et erreurs qu'à l'étape 1 (renouvellement + annulation) ; zéro erreur au lint.
5. Écrire aussi `medislot-medecin.openapi.json` (liste du médecin + annulation, F24).

### Étape 6 · Contrôles automatiques (à deux)

1. Scanner le contrat du comptoir avec **OWASP ZAP** (F25), rapport rendu avec chaque alerte expliquée.
2. Exercice **gitleaks** (F26) : provoquer une fuite, la détecter, la corriger.

## Fonctionnalités à livrer (F1 → F26)

Variables des exemples : `U=http://127.0.0.1:4010`, `ID=6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40`, `R=0b7e4d21-8c3a-4f6e-a1d5-7e9c2b4f6a18` (renouvelable), `M=http://127.0.0.1:4012`, `A=9a4e1c7b-2d5f-4b8a-b3e6-0c1d2e3f4a5b`.

### Back : contrat du comptoir

| F | Fonctionnalité | Points clés |
|---|----------------|-------------|
| F1 | Qui est connecté | `/moi` → `{"nom","role","pharmacie"}` ; exemples `PHARMACIEN` (Nadia Benali) et `preparateur` (Léo Garcia) |
| F2 | Recherche par code | Réponse : `id`, `patient{nom,prenom,dateNaissance}`, `prescripteur{nom,specialite,rpps}`, `emiseLe`, `valableJusquAu`, `lignes[]`, `renouvellement{total,effectuees,prochaineDes}`. **Jamais** : `telephone`, `motif`, `adresse`, `numeroSecu`, statut modifiable, id numérique |
| F3 | Champ en trop refusé | `additionalProperties: false` → 400 `/erreurs/invalide` |
| F4 | Code devinable refusé | `"4821"` → 400 (pattern) |
| F5 | Délivrer par UUID + code | 200 `{"id","statut":"DELIVREE","numero","restantes","delivreeLe"}` ; `3187` → 400 (format uuid) ; `{}` → 400 (required) |
| F6 | Demande de validation | Préparateur → **202 Accepted** |
| F7 | Aucune route de liste | `GET /api/comptoir/ordonnances` → 404 |
| F8 | Session obligatoire | Sans cookie → 401 `/erreurs/session` « Reconnectez-vous » |
| F9 | Erreurs au même format | problem+json `type`, `title`, `status` (voir tableau ci-dessous) |

**Catalogue d'erreurs :**

| Code | `type` | `title` |
|------|--------|---------|
| 400 | `/erreurs/invalide` | Demande invalide |
| 401 | `/erreurs/session` | Reconnectez-vous |
| 403 | — | Seul un pharmacien peut valider la délivrance. |
| 404 | `/erreurs/introuvable` | Aucune ordonnance ne correspond à ce code. |
| 409 | `/erreurs/deja-delivree` | Cette ordonnance a déjà été délivrée. *(ni où ni quand)* |
| 409 | `/erreurs/trop-tot` | Le prochain renouvellement n'est pas encore possible. + `detail` |
| 410 | `/erreurs/expiree` | Cette ordonnance n'est plus valable. |
| 410 | `/erreurs/annulee` | Le prescripteur a annulé cette ordonnance. + `detail` « Ne délivrez pas. Orientez le patient vers son médecin. » |
| 429 | `/erreurs/trop-d-essais` | Trop de codes incorrects. Réessayez dans une minute. + `Retry-After: 60` |

> Plusieurs exemples sous un même code → `"examples"` (pluriel), nommés ; sélection via `Prefer: code=409, example=tropTot`.

### Back : contrat partenaire MediSlot

| F | Fonctionnalité | Points clés |
|---|----------------|-------------|
| F10 | Une clé par pharmacie | `securitySchemes.pharmacie` : `oauth2` / `clientCredentials`, `tokenUrl: https://auth.medislot.test/oauth2/token`, scopes `prescriptions:read` / `prescriptions:dispense` |
| F11 | Recherche et délivrance partenaire | `Authorization: Bearer`, `Idempotency-Key` (une nouvelle clé par délivrance mensuelle), corps `{"code","pharmacienRpps"}` ; le back relaie les réponses telles quelles |

### Front : écrans 3 et 4

| F | Fonctionnalité | Points clés |
|---|----------------|-------------|
| F12 | Appeler le mock | `vite.config.js` : `server.proxy: { "/api": "http://127.0.0.1:4010" }` |
| F13 | Saisir le code | `nettoyer` : majuscules, retire hors alphabet, coupe à 12 ; `afficher` : groupes de 4 ; bouton grisé si < 12 |
| F14 | Écran 3 sans liste | Champ, « Rechercher », « Scanner le QR code » uniquement |
| F15 | Afficher les erreurs | Message = `title` reçu ; 429 → bouton grisé avec décompte ; 401 → écran de connexion |
| F16 | Adresse sans identifiant | Ordonnance en mémoire (state/store) ; F5 sur `/comptoir/ordonnance` → retour `/comptoir` |
| F17 | Écran 4 = seulement la réponse | Chaque ligne affichée vient d'un champ de F2 |
| F18 | Bouton selon le rôle | `PHARMACIEN` → « Délivrer » ; `PREPARATEUR` → « Demander la validation » |
| F19 | Refus à l'écran 4 | 200 bandeau « Délivrée le… », bouton retiré ; 202 « Demande envoyée au pharmacien » ; 403/409/410 message + bouton retiré |

### Ordonnance numérique : renouvellement et annulation

| F | Fonctionnalité | Points clés |
|---|----------------|-------------|
| F20 | Renouvellement dans le contrat | `renouvellement` toujours présent (`total:1` si simple) ; délivrance renvoie `statut:"A_RENOUVELER"`, `numero`, `restantes`, `prochaineDes` ; avant la date → 409 `trop-tot` |
| F21 | Annulation par le médecin | 410 `annulee` ≠ 410 `expiree`, sur recherche, délivrance **et** demande de validation ; **jamais la raison médicale** |
| F22 | Renouvellement à l'écran 4 | « Délivrance 2 sur 3 », barre d'avancement, date ; avant `prochaineDes` → bandeau orange, pas de bouton (la 1re délivrance ne dépend pas de la date) ; afficher aussi le 409 `trop-tot` (`title` + `detail`) |
| F23 | Afficher l'annulation | Sur 410, lire le **`type`** (pas le texte) : `/erreurs/annulee` → badge « Annulée », sinon « Bloquée » ; afficher `title` + `detail` ; masquer le bouton |

### Côté médecin

| F | Fonctionnalité | Points clés |
|---|----------------|-------------|
| F24 | Annuler depuis l'écran 5 | `POST /api/medecin/ordonnances/{id}/annulation`, cookie `SESSION_PRO`, corps `{"motif"}` (enum fermé : `ERREUR_POSOLOGIE`, `ERREUR_MEDICAMENT`, `TRAITEMENT_ARRETE`, `INTERACTION`, `ERREUR_PATIENT`, `AUTRE`), commentaire libre facultatif ; ni statut ni id médecin dans le corps ; 200 `{"id","statut":"ANNULEE","annuleeLe","delivrancesAnnulees"}` ; déjà délivrée → 409 ; autre médecin → **404** ; front : « Annuler » seulement si en attente / à renouveler, avec confirmation |

### Contrôles automatiques

**F25 · OWASP ZAP**

```bash
npx @stoplight/prism-cli mock pharmarelais-comptoir.openapi.json -h 0.0.0.0 -p 4010

docker run --rm -v "$PWD:/zap/wrk:rw" -t zaproxy/zap-stable \
  zap-api-scan.py -f openapi \
  -t /zap/wrk/pharmarelais-comptoir.openapi.json \
  -O http://host.docker.internal:4010 \
  -r rapport_zap.html \
  -z "-config replacer.full_list(0).description=session \
      -config replacer.full_list(0).enabled=true \
      -config replacer.full_list(0).matchtype=REQ_HEADER \
      -config replacer.full_list(0).matchstr=Cookie \
      -config replacer.full_list(0).regex=false \
      -config replacer.full_list(0).replacement=SESSION=essai"
```

Attendu : `FAIL-NEW: 0  WARN-NEW: 2`. Pour chaque alerte, une ligne : **qui la provoque** (contrat, Prism ou front) et **ce que le vrai back doit faire**. Le scan ne voit pas les rôles, la limite d'essais, ni la double délivrance (Prism est sans état).

**F26 · gitleaks** (sur une copie `essai-fuite/`, secret fictif `mslt_` + 32 caractères)

1. Copier le front dans un dépôt Git d'essai.
2. Provoquer la fuite : `.env` avec `VITE_MEDISLOT_SECRET=mslt_…`, l'injecter en en-tête dans `src/api.js`, commit, `npx vite build`.
3. Constater : `grep -o "mslt_[A-Za-z0-9]*" dist/assets/*.js` → secret en clair dans le JS.
4. Scanner avec les règles par défaut : trouvé dans `.env`, **pas** dans `dist`. **Question à rendre : pourquoi ?** (indice : regarder ce qui entoure le secret dans le fichier compilé).
5. Écrire `.gitleaks.toml` avec une règle `medislot-secret-client` (`regex = mslt_[A-Za-z0-9]{32}`, `keywords = ["mslt_"]`, `useDefault = true`) → détecté dans `dist`.
6. Retirer `.env` du dépôt puis scanner l'historique : le secret est **toujours dans l'historique**. Un secret poussé est compromis : il faut le **révoquer** et en demander un nouveau.
7. Corriger : supprimer l'en-tête et `.env`, recompiler, rescanner → `no leaks found`.
8. Rendre : sorties des étapes 4 à 7, réponse à la question, `.gitleaks.toml`.

> Le secret vit dans le back PharmaRelais, qui l'échange contre un jeton (flux 5). Il n'a rien à faire dans le front.

## Checklist avant de rendre

- [ ] Les 3 contrats passent `redocly lint` sans erreur.
- [ ] Prism refuse le champ en trop, le code court, l'id séquentiel et la requête sans cookie.
- [ ] Le front n'affiche ni téléphone, ni motif, ni liste, ni identifiant dans l'adresse.
- [ ] Chaque erreur du contrat s'affiche à l'écran.
- [ ] Aucune clé de service dans le code du front.
- [ ] Rapport ZAP rendu, chaque alerte expliquée ou corrigée.
- [ ] Sorties gitleaks F26 rendues ; le dernier scan de `dist` ne trouve aucun secret.

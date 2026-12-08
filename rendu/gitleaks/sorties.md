# Exercice gitleaks (F26) : fuite d'un secret MediSlot dans le front

Fait sur une copie jetable du front (`essai-fuite/`, dépôt Git local sans remote, ignoré par le dépôt principal).
Outil : `zricethezav/gitleaks` v8.30.1 lancé avec Docker.

Le secret utilisé est **fictif** (`mslt_` + 32 caractères). Dans les sorties ci-dessous, il est masqué
(`mslt_4fQ9…cZ9a`) pour que ce fichier ne soit pas signalé à son tour par un scan du dépôt, et l'adresse
email de l'auteur est masquée. Tout le reste est recopié tel quel.

## Mise en place (étapes 1 à 3)

1. Copie de `front/src`, `index.html`, `package.json`, `tsconfig.json`, `vite.config.ts` ; `.gitignore` (`node_modules`, `dist`) ; `git init` ; commit `départ`.
2. `.env` : `VITE_MEDISLOT_SECRET=mslt_…` ; dans `src/api.ts`, chaque appel envoie l'en-tête `X-MediSlot-Secret` lu dans `import.meta.env.VITE_MEDISLOT_SECRET` ; commit `ajout du secret` (le `.env` est commité) ; `npx vite build`.
3. Constat :

```
$ grep -o "mslt_[A-Za-z0-9]*" dist/assets/*.js
mslt_4fQ9…cZ9a
```

Le secret est en clair dans le JavaScript servi au navigateur : n'importe quel visiteur peut le lire.

## Étape 4 : règles par défaut

Sur `.env` :

```
$ docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest dir /repo/.env -v
Finding:     VITE_MEDISLOT_SECRET=mslt_4fQ9…cZ9a
Secret:      mslt_4fQ9…cZ9a
RuleID:      generic-api-key
Entropy:     5.047291
File:        /repo/.env
Line:        1
Fingerprint: /repo/.env:generic-api-key:1
INF scanned ~59 bytes (59 bytes) in 1.97ms
WRN leaks found: 1
```

Sur `dist` :

```
$ docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest dir /repo/dist -v
Finding:     X-MediSlot-Secret":"mslt_4fQ9…cZ9a"
Secret:      mslt_4fQ9…cZ9a
RuleID:      generic-api-key
Entropy:     5.047291
File:        /repo/dist/assets/index-BxWHjUKs.js
Line:        1
Fingerprint: /repo/dist/assets/index-BxWHjUKs.js:generic-api-key:1
INF scanned ~85487 bytes (85.49 KB) in 77ms
WRN leaks found: 1
```

Code compilé autour du secret :

```
fetch(Ac+e,{...t,credentials:"same-origin",headers:{...t.headers,"X-MediSlot-Secret":"mslt_4fQ9…cZ9a"}})
```

### Question : pourquoi les règles par défaut trouvent le secret dans `.env` et (normalement) pas dans `dist` ?

Gitleaks n'a pas de règle pour un format `mslt_…` : il ne s'appuie que sur sa règle générique `generic-api-key`.
Cette règle ne signale une valeur à forte entropie que si un **mot-clé** (`secret`, `key`, `token`, `password`…)
se trouve juste devant, dans une forme d'affectation.

- Dans `.env`, le nom de la variable `VITE_MEDISLOT_SECRET` fournit le mot-clé : le secret est trouvé.
- Au build, Vite remplace `import.meta.env.VITE_MEDISLOT_SECRET` par la **valeur brute**, et la minification
  renomme tout le reste (`Ac`, `e`, `t`…). Le nom qui disait « secret » disparaît : la valeur se retrouve isolée
  au milieu du code, sans mot-clé autour, et la règle générique ne la voit plus.

**Ce que nous avons observé en plus.** Dans notre copie, le secret est quand même trouvé dans `dist`, parce que
l'en-tête choisi s'appelle `X-MediSlot-Secret` : ce nom, resté en clair dans le code compilé, redonne le mot-clé
juste devant la valeur. Contre-expérience : sur une copie du même fichier où seul le nom de l'en-tête devient
`X-MediSlot-Pharmacie`, le scan par défaut répond `no leaks found`. La détection par défaut dépend donc du
hasard des noms autour du secret : on ne peut pas compter dessus.

## Étape 5 : règle MediSlot (`.gitleaks.toml`)

Règle dédiée au format du secret, en plus des règles par défaut (fichier `rendu/gitleaks/.gitleaks.toml`) :

```toml
[extend]
useDefault = true

[[rules]]
id = "medislot-secret-client"
regex = '''mslt_[A-Za-z0-9]{32}'''
keywords = ["mslt_"]
```

```
$ docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest dir /repo/dist -c /repo/.gitleaks.toml -v
Finding:     mslt_4fQ9…cZ9a
Secret:      mslt_4fQ9…cZ9a
RuleID:      medislot-secret-client
Entropy:     5.047291
File:        /repo/dist/assets/index-BxWHjUKs.js
Line:        1
Fingerprint: /repo/dist/assets/index-BxWHjUKs.js:medislot-secret-client:1
INF scanned ~85487 bytes (85.49 KB) in 63.7ms
WRN leaks found: 1
```

La règle reconnaît le **format** du secret, quel que soit son entourage : elle le trouve aussi dans la
contre-expérience avec l'en-tête `X-MediSlot-Pharmacie` (`leaks found: 1`).

## Étape 6 : retirer `.env`, scanner l'historique

`git rm --cached .env`, `.env` ajouté au `.gitignore`, commit `retire .env`, puis scan de l'historique Git :

```
$ docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest git /repo -c /repo/.gitleaks.toml -v
Finding:     mslt_4fQ9…cZ9a
Secret:      mslt_4fQ9…cZ9a
RuleID:      medislot-secret-client
Entropy:     5.047291
File:        .env
Line:        1
Commit:      b1911b6045e5e942d603f1dfee1cbca087cd03c2
Author:      kruzeyy
Email:       [masqué]
Date:        2026-12-08T13:23:56Z
Fingerprint: b1911b6045e5e942d603f1dfee1cbca087cd03c2:.env:medislot-secret-client:1
INF 3 commits scanned.
INF scanned ~120713 bytes (120.71 KB) in 54.1ms
WRN leaks found: 1
```

Le fichier n'est plus suivi, mais le secret reste dans le commit `ajout du secret` : quiconque a cloné le dépôt
le possède. **Un secret poussé est compromis : il faut le révoquer et en demander un nouveau.** Le supprimer
du dépôt, ou même réécrire l'historique, ne suffit pas.

## Étape 7 : corriger

En-tête retiré de `src/api.ts`, `.env` supprimé, `npx vite build`, puis :

```
$ grep -o "mslt_[A-Za-z0-9]*" dist/assets/*.js
(aucun résultat)

$ docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest dir /repo/dist -c /repo/.gitleaks.toml -v
INF scanned ~85404 bytes (85.40 KB) in 79.5ms
INF no leaks found
```

## Conclusion

Une variable `VITE_*` est faite pour être **publiée** dans le JavaScript du navigateur : aucun secret ne doit y
passer. Le secret MediSlot vit dans le back PharmaRelais, qui l'échange contre un jeton OAuth 2 (client
credentials, un client par pharmacie). Le front n'appelle que `/api/comptoir/*` avec son cookie de session et
ne contient aucune clé.

# Back PharmaRelais

Back du comptoir (Fastify + TypeScript, exécuté directement par Node ≥ 22.18). Il sert le contrat
`contracts/pharmarelais-comptoir.openapi.json` sur le port 4010 et appelle MediSlot avec son propre
jeton OAuth 2 : aucune clé MediSlot n'arrive jamais dans le navigateur.

## Lancer

```bash
cp back/.env.example back/.env   # puis choisir un secret
npm install --prefix back
npm run dev                      # faux MediSlot (4011) + back (4010) + front (5173)
```

`npm run dev:mock` relance l'ancien mode, avec Prism à la place du back.

Aucun écran de connexion n'existe dans le périmètre du TP : en dev, le proxy Vite ajoute le cookie
`SESSION=essai` (pharmacien) aux requêtes qui n'en ont pas. Pour jouer le préparateur :
`DEV_SESSION=essai-preparateur npm run dev`.

Les scripts `npm run check:*` vérifient les contrats servis par Prism : arrêter `npm run dev`, qui occupe
le port 4010, puis lancer `npm run mock:comptoir` (ou `mock:partenaire`, `mock:medecin`).

## Ordonnances du faux MediSlot

| Code           | Cas                                        |
| -------------- | ------------------------------------------ |
| `K7QM3XWP9TDA` | simple, délivrable une seule fois          |
| `M3TF8RWQ2KHN` | renouvelable (2ᵉ délivrance sur 3)         |
| `P4XB7NC2DJ9V` | annulée par le prescripteur (410)          |
| `H8ZV3QK6RT2W` | expirée (410)                              |

L'état est en mémoire : redémarrer le faux MediSlot remet les ordonnances à zéro.

Les mêmes codes en QR code, plus un QR piégé (une adresse) qui doit être refusé : `back/dev/qr-codes/index.html`,
à ouvrir sur un téléphone ou un second écran devant la caméra du poste (bouton « Scanner avec la caméra »).

## Ce que le back garantit

- Session obligatoire sur toutes les routes (401), délivrance réservée au pharmacien (403), même en appel direct.
- Le RPPS envoyé à MediSlot vient de la session, jamais du navigateur.
- Corps validés avec les schémas du contrat ; un champ en trop est refusé (400).
- Réponses filtrées par les schémas du contrat : un champ que MediSlot ajouterait ne sort pas.
- Après 5 codes faux en 10 minutes, la session attend 60 s (429 + `Retry-After`).
- Délivrance envoyée avec une `Idempotency-Key`, réutilisée si l'appel est rejoué.
- Erreurs techniques de MediSlot masquées (502, déclaré dans le contrat) ; refus métier relayés tels quels.
- `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, pas de CORS ; cookies et `Authorization` masqués dans les logs.

## Tests

```bash
npm run test:back
npm --prefix back run typecheck
```

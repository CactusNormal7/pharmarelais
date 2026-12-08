# Scan OWASP ZAP du contrat du comptoir (F25)

Scan `zap-api-scan.py` de `contracts/pharmarelais-comptoir.openapi.json`, servi par Prism (`-h 0.0.0.0 -p 4010`), cookie `SESSION=essai` ajouté à chaque requête. Rapport complet : `rapport_zap.html`.

```
FAIL-NEW: 0   FAIL-INPROG: 0   WARN-NEW: 2   WARN-INPROG: 0   INFO: 0   IGNORE: 0   PASS: 118
```

## Alertes

| Alerte | Niveau | Routes | Qui la provoque | Ce que le vrai back doit faire |
|--------|--------|--------|-----------------|--------------------------------|
| X-Content-Type-Options Header Missing [10021] | WARN | `GET /api/comptoir/moi` (200) | Prism : il n'envoie pas d'en-têtes de sécurité. Le contrat ne les décrit pas non plus. | Envoyer `X-Content-Type-Options: nosniff` sur toutes les réponses, pour qu'un navigateur ne réinterprète jamais une réponse JSON comme du HTML ou du script. À poser une fois pour toutes dans le back ou le proxy (avec `Cache-Control: no-store`, puisque les réponses contiennent des données de santé). |
| Cross-Domain Misconfiguration [10098] | WARN | `/moi` (200), `/recherche`, `…/delivrance`, `…/demande-validation` (400) | Prism : son option `--cors` est active par défaut. Il renvoie l'origine de l'appelant dans `Access-Control-Allow-Origin` avec `Access-Control-Allow-Credentials: true`, donc n'importe quel site pourrait appeler l'API avec le cookie de session du poste. Ni le contrat ni le front n'en ont besoin : le front passe par le proxy, sur la même origine. | N'envoyer aucun en-tête CORS : le front est servi depuis la même origine que l'API. Si une autre origine devait un jour appeler l'API, lister exactement cette origine, jamais un reflet de l'en-tête `Origin`. Le cookie `SESSION` reste `HttpOnly` et `SameSite` (schéma d'architecture). |

Les quatre routes « 400 » de la deuxième alerte sont attendues : ZAP envoie `{id}` tel quel et des corps générés, que le contrat refuse (UUID, code de 12 caractères, `additionalProperties: false`). Ce sont des refus voulus, pas des failles.

## Ce que le scan ne voit pas

Prism n'a pas d'état : il contrôle la forme des requêtes et renvoie les exemples du contrat, quelle que soit la personne connectée ou l'historique des appels. Trois défauts restent donc à tester sur le vrai back :

- **Rôles** : un préparateur qui appelle `…/delivrance` doit recevoir 403. Prism renvoie 200 à tout le monde, sauf si on force `Prefer: code=403`.
- **Limite d'essais** : après plusieurs codes faux depuis un même poste, le back doit répondre 429 avec `Retry-After`. Prism ne compte pas les essais.
- **Double délivrance** : deux délivrances de la même ordonnance (double clic, nouvelle tentative réseau) ne doivent en compter qu'une, et la seconde doit renvoyer 409 ; côté MediSlot, c'est le rôle de l'en-tête `Idempotency-Key`. Prism accepte les deux.

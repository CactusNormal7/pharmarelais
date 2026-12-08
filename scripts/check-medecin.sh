#!/usr/bin/env bash
# Vérifie le contrat médecin MediSlot servi par Prism (npm run mock:medecin) : fonctionnalité F24 de l'énoncé.
set -u
source "$(dirname "$0")/assert.sh"

BASE_URL=http://127.0.0.1:4012/api/medecin/ordonnances
PRESCRIPTION_ID=9a4e1c7b-2d5f-4b8a-b3e6-0c1d2e3f4a5b
SESSION=(-H 'Cookie: SESSION_PRO=essai')
JSON=(-H 'Content-Type: application/json')
CANCEL=(-X POST "$BASE_URL/$PRESCRIPTION_ID/annulation" "${JSON[@]}")
VALID_CANCEL_BODY='{"motif":"ERREUR_POSOLOGIE"}'

echo 'Écran 5 · Liste des ordonnances du médecin'
expect_status 200 'liste du médecin connecté' "$BASE_URL" "${SESSION[@]}"
expect_body '!pharmacie' 'la liste ne nomme pas la pharmacie' "$BASE_URL" "${SESSION[@]}"
expect_status 200 'filtre par statut' "$BASE_URL?statut=ANNULEE" "${SESSION[@]}"
expect_status 400 'statut inconnu refusé' "$BASE_URL?statut=PERDUE" "${SESSION[@]}"

echo 'F24 · Annuler une ordonnance'
expect_body '"statut":"ANNULEE"' 'annulation avec un motif' "${CANCEL[@]}" "${SESSION[@]}" -d "$VALID_CANCEL_BODY"
expect_status 200 'commentaire libre facultatif accepté' "${CANCEL[@]}" "${SESSION[@]}" -d '{"motif":"AUTRE","commentaire":"Dose à revoir"}'
expect_status 400 'statut dans le corps refusé' "${CANCEL[@]}" "${SESSION[@]}" -d '{"motif":"ERREUR_POSOLOGIE","statut":"ANNULEE"}'
expect_status 400 'identifiant de médecin dans le corps refusé' "${CANCEL[@]}" "${SESSION[@]}" -d '{"motif":"ERREUR_POSOLOGIE","medecinId":42}'
expect_status 400 'motif hors liste refusé' "${CANCEL[@]}" "${SESSION[@]}" -d '{"motif":"INCONNU"}'
expect_status 400 'annulation sans motif refusée' "${CANCEL[@]}" "${SESSION[@]}" -d '{}'
expect_body '/erreurs/deja-delivree' 'ordonnance déjà délivrée' "${CANCEL[@]}" "${SESSION[@]}" -d "$VALID_CANCEL_BODY" -H 'Prefer: code=409, example=dejaDelivree'
expect_status 404 "ordonnance inexistante ou d'un autre médecin" "${CANCEL[@]}" "${SESSION[@]}" -d "$VALID_CANCEL_BODY" -H 'Prefer: code=404'
expect_status 401 'annulation sans session refusée' "${CANCEL[@]}" -d "$VALID_CANCEL_BODY"

finish

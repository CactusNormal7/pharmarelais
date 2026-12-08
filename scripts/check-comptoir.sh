#!/usr/bin/env bash
# Vérifie le contrat du comptoir servi par Prism (npm run mock:comptoir) : fonctionnalités F1 à F9, F20 et F21 de l'énoncé.
set -u
source "$(dirname "$0")/assert.sh"

BASE_URL=http://127.0.0.1:4010/api/comptoir
PRESCRIPTION_ID=6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40
RENEWABLE_PRESCRIPTION_ID=0b7e4d21-8c3a-4f6e-a1d5-7e9c2b4f6a18
SEQUENTIAL_ID=3187
VALID_CODE_BODY='{"code":"K7QM3XWP9TDA"}'
SESSION=(-H 'Cookie: SESSION=essai')
JSON=(-H 'Content-Type: application/json')
SEARCH=(-X POST "$BASE_URL/recherche" "${JSON[@]}")
DISPENSE_URL="$BASE_URL/ordonnances/$PRESCRIPTION_ID/delivrance"
VALIDATION_URL="$BASE_URL/ordonnances/$PRESCRIPTION_ID/demande-validation"
RENEWABLE_DISPENSE_URL="$BASE_URL/ordonnances/$RENEWABLE_PRESCRIPTION_ID/delivrance"
VALID_SEARCH=("${SEARCH[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY")
DISPENSE=(-X POST "$DISPENSE_URL" "${JSON[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY")

echo 'F1 · Savoir qui est connecté'
expect_body '"role":"PHARMACIEN"' 'rôle pharmacien par défaut' "$BASE_URL/moi" "${SESSION[@]}"
expect_body '"role":"PREPARATEUR"' 'rôle préparateur sur demande' "$BASE_URL/moi" "${SESSION[@]}" -H 'Prefer: example=preparateur'

echo 'F2 · Retrouver une ordonnance par son code'
expect_status 200 'recherche avec un code valide' "${SEARCH[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY"
expect_body '"renouvellement"' 'la réponse décrit le renouvellement' "${SEARCH[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY"
for sensitive_field in telephone motif adresse numeroSecu; do
  expect_body "!\"$sensitive_field\"" "la réponse ne contient pas $sensitive_field" "${SEARCH[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY"
done

echo 'F3 · Refuser un champ en trop'
expect_status 400 'champ status refusé' "${SEARCH[@]}" "${SESSION[@]}" -d '{"code":"K7QM3XWP9TDA","status":"DELIVREE"}'
expect_body '/erreurs/invalide' 'erreur de type invalide' "${SEARCH[@]}" "${SESSION[@]}" -d '{"code":"K7QM3XWP9TDA","status":"DELIVREE"}'

echo 'F4 · Refuser un code devinable'
expect_status 400 'code à quatre chiffres refusé' "${SEARCH[@]}" "${SESSION[@]}" -d '{"code":"4821"}'

echo 'F5 · Délivrer, par UUID et avec le code'
expect_body '"statut":"DELIVREE"' 'délivrance par UUID avec le code' -X POST "$DISPENSE_URL" "${JSON[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY"
expect_status 400 'identifiant séquentiel refusé' -X POST "$BASE_URL/ordonnances/$SEQUENTIAL_ID/delivrance" "${JSON[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY"
expect_status 400 'délivrance sans code refusée' -X POST "$DISPENSE_URL" "${JSON[@]}" "${SESSION[@]}" -d '{}'

echo 'F6 · Demander la validation'
expect_status 202 'demande de validation acceptée' -X POST "$BASE_URL/ordonnances/$PRESCRIPTION_ID/demande-validation" "${JSON[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY"

echo 'F7 · Aucune route de liste'
expect_status 404 'pas de liste des ordonnances' "$BASE_URL/ordonnances" "${SESSION[@]}"

echo 'F8 · Session obligatoire'
expect_status 401 'recherche sans cookie refusée' "${SEARCH[@]}" -d "$VALID_CODE_BODY"
expect_body '/erreurs/session' 'erreur de type session' "${SEARCH[@]}" -d "$VALID_CODE_BODY"

echo 'F9 · Toutes les erreurs au même format'
expect_status 404 'code inconnu' "${VALID_SEARCH[@]}" -H 'Prefer: code=404'
expect_body '/erreurs/introuvable' 'erreur de type introuvable' "${VALID_SEARCH[@]}" -H 'Prefer: code=404'
expect_body '/erreurs/deja-delivree' '409 par défaut : déjà délivrée' "${DISPENSE[@]}" -H 'Prefer: code=409'
expect_body '/erreurs/expiree' '410 par défaut : expirée' "${VALID_SEARCH[@]}" -H 'Prefer: code=410'
expect_status 429 "trop d'essais" "${VALID_SEARCH[@]}" -H 'Prefer: code=429'
expect_header 'Retry-After' '60' 'délai avant nouvel essai' "${VALID_SEARCH[@]}" -H 'Prefer: code=429'
expect_status 403 'délivrance refusée au préparateur' "${DISPENSE[@]}" -H 'Prefer: code=403'
expect_body 'Seul un pharmacien peut valider la délivrance.' 'message du refus de rôle' "${DISPENSE[@]}" -H 'Prefer: code=403'

echo 'F20 · Renouvellement'
expect_body '"total":3' "recherche d'une ordonnance renouvelable" "${VALID_SEARCH[@]}" -H 'Prefer: example=renouvelable'
expect_body '"statut":"A_RENOUVELER"' "délivrance d'un renouvellement" -X POST "$RENEWABLE_DISPENSE_URL" "${JSON[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY" -H 'Prefer: example=renouvelable'
expect_body '/erreurs/trop-tot' 'renouvellement trop tôt' "${DISPENSE[@]}" -H 'Prefer: code=409, example=tropTot'

echo 'F21 · Annulation par le médecin'
expect_body '/erreurs/annulee' "recherche d'une ordonnance annulée" "${VALID_SEARCH[@]}" -H 'Prefer: code=410, example=annulee'
expect_body '/erreurs/annulee' "délivrance d'une ordonnance annulée" "${DISPENSE[@]}" -H 'Prefer: code=410, example=annulee'
expect_body '/erreurs/annulee' "demande de validation d'une ordonnance annulée" -X POST "$VALIDATION_URL" "${JSON[@]}" "${SESSION[@]}" -d "$VALID_CODE_BODY" -H 'Prefer: code=410, example=annulee'

finish

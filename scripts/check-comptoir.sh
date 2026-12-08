#!/usr/bin/env bash
# Vérifie le contrat du comptoir servi par Prism (npm run mock:comptoir) : fonctionnalités F1 à F8 de l'énoncé.
set -u
source "$(dirname "$0")/assert.sh"

BASE_URL=http://127.0.0.1:4010/api/comptoir
PRESCRIPTION_ID=6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40
SEQUENTIAL_ID=3187
VALID_CODE_BODY='{"code":"K7QM3XWP9TDA"}'
SESSION=(-H 'Cookie: SESSION=essai')
JSON=(-H 'Content-Type: application/json')
SEARCH=(-X POST "$BASE_URL/recherche" "${JSON[@]}")
DISPENSE_URL="$BASE_URL/ordonnances/$PRESCRIPTION_ID/delivrance"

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

finish

#!/usr/bin/env bash
# Vérifie le contrat partenaire MediSlot servi par Prism (npm run mock:partenaire) : fonctionnalités F10 et F11 de l'énoncé.
set -u
source "$(dirname "$0")/assert.sh"

BASE_URL=http://127.0.0.1:4011/partner/prescriptions
PRESCRIPTION_ID=6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40
RENEWABLE_PRESCRIPTION_ID=0b7e4d21-8c3a-4f6e-a1d5-7e9c2b4f6a18
VALID_CODE_BODY='{"code":"K7QM3XWP9TDA"}'
DISPENSE_BODY='{"code":"K7QM3XWP9TDA","pharmacienRpps":"10000000001"}'
TOKEN=(-H 'Authorization: Bearer essai')
JSON=(-H 'Content-Type: application/json')
IDEMPOTENCY_KEY=(-H 'Idempotency-Key: 0b8e4a52-6c1d-4f3a-9e27-5d1c8f0a3b64')
LOOKUP=(-X POST "$BASE_URL/lookup" "${JSON[@]}")
DISPENSE=(-X POST "$BASE_URL/$PRESCRIPTION_ID/dispense" "${JSON[@]}" "${TOKEN[@]}")

echo 'F11 · Recherche par code'
expect_status 200 'recherche avec un jeton et un code valide' "${LOOKUP[@]}" "${TOKEN[@]}" -d "$VALID_CODE_BODY"
expect_body '"renouvellement"' 'la réponse décrit le renouvellement' "${LOOKUP[@]}" "${TOKEN[@]}" -d "$VALID_CODE_BODY"
expect_status 400 'champ en trop refusé' "${LOOKUP[@]}" "${TOKEN[@]}" -d '{"code":"K7QM3XWP9TDA","status":"DELIVREE"}'
expect_status 400 'code devinable refusé' "${LOOKUP[@]}" "${TOKEN[@]}" -d '{"code":"4821"}'

echo 'F10 · Jeton OAuth obligatoire'
expect_status 401 'recherche sans jeton refusée' "${LOOKUP[@]}" -d "$VALID_CODE_BODY"

echo 'F11 · Délivrance idempotente'
expect_body '"statut":"DELIVREE"' "délivrance avec clé d'idempotence" "${DISPENSE[@]}" "${IDEMPOTENCY_KEY[@]}" -d "$DISPENSE_BODY"
expect_status 400 "délivrance sans clé d'idempotence refusée" "${DISPENSE[@]}" -d "$DISPENSE_BODY"
expect_status 400 'délivrance sans RPPS du pharmacien refusée' "${DISPENSE[@]}" "${IDEMPOTENCY_KEY[@]}" -d "$VALID_CODE_BODY"
expect_status 400 'identifiant séquentiel refusé' -X POST "$BASE_URL/3187/dispense" "${JSON[@]}" "${TOKEN[@]}" "${IDEMPOTENCY_KEY[@]}" -d "$DISPENSE_BODY"
expect_body '"statut":"A_RENOUVELER"' "délivrance d'un renouvellement" -X POST "$BASE_URL/$RENEWABLE_PRESCRIPTION_ID/dispense" "${JSON[@]}" "${TOKEN[@]}" "${IDEMPOTENCY_KEY[@]}" -d "$DISPENSE_BODY" -H 'Prefer: example=renouvelable'

echo 'F20, F21 · Mêmes erreurs que le comptoir'
expect_body '/erreurs/trop-tot' 'renouvellement trop tôt' "${DISPENSE[@]}" "${IDEMPOTENCY_KEY[@]}" -d "$DISPENSE_BODY" -H 'Prefer: code=409, example=tropTot'
expect_body '/erreurs/annulee' 'ordonnance annulée par le médecin' "${DISPENSE[@]}" "${IDEMPOTENCY_KEY[@]}" -d "$DISPENSE_BODY" -H 'Prefer: code=410, example=annulee'
expect_body '/erreurs/expiree' '410 par défaut : expirée' "${LOOKUP[@]}" "${TOKEN[@]}" -d "$VALID_CODE_BODY" -H 'Prefer: code=410'
expect_header 'Retry-After' '60' 'délai avant nouvel essai' "${LOOKUP[@]}" "${TOKEN[@]}" -d "$VALID_CODE_BODY" -H 'Prefer: code=429'

finish

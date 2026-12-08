#!/usr/bin/env bash
# Lance chaque commande reçue en parallèle ; la dernière reste au premier plan.
# Quand elle s'arrête (Ctrl+C), toutes les autres sont arrêtées aussi, pour ne pas laisser de port occupé.
set -u
trap 'trap - EXIT; kill 0' EXIT INT TERM
last=$#
for ((i = 1; i < last; i++)); do
  bash -c "${!i}" &
done
bash -c "${!last}"

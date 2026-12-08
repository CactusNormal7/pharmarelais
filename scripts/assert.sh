# Assertions partagées par les scripts check-*.sh.
# Chaque assertion lance curl avec les arguments reçus, affiche le résultat et compte les échecs ;
# finish termine le script en échec s'il y en a eu au moins un.

failures=0

pass() {
  printf '  ok     %s\n' "$1"
}

fail() {
  printf '  ÉCHEC  %s (%s)\n' "$1" "$2"
  failures=$((failures + 1))
}

# expect_status <code attendu> <description> <arguments curl…>
expect_status() {
  local expected=$1 description=$2
  shift 2
  local actual
  actual=$(curl -s -o /dev/null -w '%{http_code}' "$@")
  if [[ $actual == "$expected" ]]; then
    pass "$description"
  else
    fail "$description" "reçu $actual, attendu $expected"
  fi
}

# expect_body <motif> <description> <arguments curl…>
# Un motif préfixé par « ! » doit être absent du corps de la réponse.
expect_body() {
  local pattern=$1 description=$2
  shift 2
  local body
  if ! body=$(curl -s "$@"); then
    fail "$description" "aucune réponse du serveur"
    return
  fi
  if [[ $pattern == !* ]]; then
    if grep -qF -- "${pattern#!}" <<<"$body"; then
      fail "$description" "« ${pattern#!} » ne doit pas apparaître"
    else
      pass "$description"
    fi
    return
  fi
  if grep -qF -- "$pattern" <<<"$body"; then
    pass "$description"
  else
    fail "$description" "« $pattern » absent du corps"
  fi
}

# expect_header <nom> <valeur attendue> <description> <arguments curl…>
expect_header() {
  local name=$1 expected=$2 description=$3
  shift 3
  local headers
  if ! headers=$(curl -s -o /dev/null -D - "$@"); then
    fail "$description" "aucune réponse du serveur"
    return
  fi
  if grep -qi -- "^$name: $expected" <<<"$headers"; then
    pass "$description"
  else
    fail "$description" "en-tête « $name: $expected » absent"
  fi
}

finish() {
  if ((failures > 0)); then
    printf '\n%d échec(s).\n' "$failures"
    exit 1
  fi
  printf '\nTous les cas passent.\n'
}

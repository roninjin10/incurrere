#!/usr/bin/env bash
# e2e.sh — black-box end-to-end verification for incurrere.
# Implements SPEC.md "Definition of done" steps 1-8, exactly.
# Run from the repo root: ./e2e.sh
set -euo pipefail

cd "$(dirname "$0")"

STEP=0

fail() {
  echo "E2E FAIL (step $STEP): $*" >&2
  exit 1
}

# Restore any drift left behind by a previous run so the script is idempotent.
cleanup() {
  rm -rf example/dist
  git checkout -- example/routes.gen.ts 2>/dev/null || true
}
trap cleanup EXIT

cleanup

# --- Step 1: bun install -----------------------------------------------------
STEP=1
echo "STEP 1: bun install"
bun install || fail "bun install failed"
echo "STEP 1 OK"

# --- Step 2: codegen is deterministic and drift-free --------------------------
STEP=2
echo "STEP 2: bun src/bin.ts generate example/commands"
bun src/bin.ts generate example/commands || fail "incurrere generate failed"
if ! git diff --exit-code example/routes.gen.ts >/dev/null; then
  git diff example/routes.gen.ts >&2 || true
  fail "generate produced drift vs committed example/routes.gen.ts"
fi
echo "STEP 2 OK"

# --- Step 3: typecheck ---------------------------------------------------------
STEP=3
echo "STEP 3: bunx tsc --noEmit"
bunx tsc --noEmit || fail "tsc --noEmit reported errors (src + example must be clean)"
echo "STEP 3 OK"

# --- Step 4: --help lists commands with descriptions (lazy) --------------------
STEP=4
echo "STEP 4: bun example/cli.ts --help"
HELP_OUT="$(bun example/cli.ts --help)" || fail "--help exited nonzero"
for expected in \
  "Deploy apps and manage domains" \
  "deploy" \
  "Deploy an application" \
  "domains" \
  "logs"; do
  grep -qF "$expected" <<<"$HELP_OUT" || fail "--help output missing: $expected"
done
GROUP_HELP="$(bun example/cli.ts domains --help)" || fail "domains --help exited nonzero"
grep -qF "List attached domains" <<<"$GROUP_HELP" || fail "domains --help missing: List attached domains"
echo "STEP 4 OK"

# --- Step 5: domains list + auth middleware ------------------------------------
STEP=5
echo "STEP 5: domains list with/without DEPLOY_TOKEN"
LIST_OUT="$(DEPLOY_TOKEN=x bun example/cli.ts domains list)" \
  || fail "domains list with DEPLOY_TOKEN exited nonzero"
grep -qF "acme.com" <<<"$LIST_OUT" || fail "domains list output missing acme.com"
grep -qF "staging.acme.com" <<<"$LIST_OUT" || fail "domains list output missing staging.acme.com"

set +e
NOAUTH_OUT="$(env -u DEPLOY_TOKEN bun example/cli.ts domains list 2>&1)"
NOAUTH_CODE=$?
set -e
[ "$NOAUTH_CODE" -ne 0 ] || fail "domains list without DEPLOY_TOKEN must exit nonzero"
grep -qF 'Not logged in. Run `deployctl login` first.' <<<"$NOAUTH_OUT" \
  || fail "domains list without DEPLOY_TOKEN missing login error message"
echo "STEP 5 OK"

# --- Step 6: deploy staging returns url; production without --force fails -------
STEP=6
echo "STEP 6: deploy staging / deploy production"
DEPLOY_OUT="$(DEPLOY_TOKEN=x bun example/cli.ts deploy staging)" \
  || fail "deploy staging exited nonzero"
grep -qF "https://staging.acme.example.com" <<<"$DEPLOY_OUT" \
  || fail "deploy staging output missing url https://staging.acme.example.com"

set +e
PROD_OUT="$(DEPLOY_TOKEN=x bun example/cli.ts deploy production 2>&1)"
PROD_CODE=$?
set -e
[ "$PROD_CODE" -ne 0 ] || fail "deploy production without --force must exit nonzero"
grep -qF "Refusing to deploy to production without --force" <<<"$PROD_OUT" \
  || fail "deploy production without --force missing refusal message"
echo "STEP 6 OK"

# --- Step 7: vite build produces a working single artifact ----------------------
STEP=7
echo "STEP 7: vite build + run example/dist/cli.js"
rm -rf example/dist
(cd example && bunx vite build) || fail "vite build failed"
[ -f example/dist/cli.js ] || fail "example/dist/cli.js not produced by vite build"
DIST_OUT="$(DEPLOY_TOKEN=x bun example/dist/cli.js domains list)" \
  || fail "built artifact: domains list exited nonzero"
grep -qF "acme.com" <<<"$DIST_OUT" || fail "built artifact: output missing acme.com"
echo "STEP 7 OK"

# --- Step 8: bun test -----------------------------------------------------------
STEP=8
echo "STEP 8: bun test"
bun test || fail "bun test failed"
echo "STEP 8 OK"

echo "E2E PASS"

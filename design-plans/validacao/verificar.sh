#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
export SOLARIS_EVIDENCE="$PWD/design-plans/validacao/evidencias"
export SOLARIS_BINARY="$PWD/release/Solaris-darwin-arm64/Solaris.app/Contents/MacOS/Solaris"
test -x "$SOLARIS_BINARY"
mkdir -p "$SOLARIS_EVIDENCE"
status="$SOLARIS_EVIDENCE/suites.txt"
: > "$status"
failed=0
run_suite() {
  name="$1"
  shift
  echo "Iniciando $name"
  rc=0
  "$@" > "$SOLARIS_EVIDENCE/$name.log" 2>&1 || rc=$?
  echo "$name $rc" | tee -a "$status"
  if [ "$rc" != 0 ]; then
    tail -28 "$SOLARIS_EVIDENCE/$name.log"
    failed=1
  fi
}
run_suite unidades npm test
for name in integrity search links history exports long-files layout compact continuity desktop pdf-original annotation-tools youtube-board board-gestures; do
  run_suite "$name" node "tests/$name.mjs"
done
run_suite horizontal env SOLARIS_HORIZONTAL=1 node tests/board-gestures.mjs
for name in casos percursos desempenho; do
  run_suite "$name" node "design-plans/validacao/$name.mjs"
done
if [ "${SOLARIS_TEST_MAC_TRASH:-0}" = "1" ]; then
  run_suite native-trash node tests/native-trash.mjs
fi
exit "$failed"

#!/bin/sh
# Screenshots for the speed and picker round (fast-). Build first. sh scripts/shots-fast.sh
set -u
cd "$(dirname "$0")/.."
fail=0
run() { node scripts/shot.mjs "$@" || fail=1; }
W() { echo "style:.bench{grid-template-columns:300px minmax(0,1fr) $1px !important}"; }
BETWEEN='click:role=radio[name="Between two positions"]'
LOOP='click:role=radio[name="Round a loop"]'
for w in 300 400 500; do run --out shots/fast-pos-$w.png --do "$(W $w)"; done
run --out shots/fast-typed-value.png --do "$(W 400); click:input[aria-label=\"White dot: round the hole\"]; press:Control+A; press:2; press:0; press:0; press:Enter; click:button[aria-label=\"White dot: round the tube, more\"]; click:button[aria-label=\"White dot: round the tube, more\"]" --wait 600
run --out shots/fast-typing.png --do "$(W 400); click:input[aria-label=\"White dot: round the hole\"]; press:Control+A; press:2; press:0; press:0" --wait 200
run --out shots/fast-between-opening.png --do "$(W 400); $BETWEEN" --wait 800
run --out shots/fast-between-moved-white.png --do "$(W 400); $BETWEEN; dragxy:600,600->560,640" --wait 800
run --out shots/fast-between-moved-hollow.png --do "$(W 400); $BETWEEN; click:button[aria-label=\"Hollow dot: round the hole, more\"]; click:button[aria-label=\"Hollow dot: round the hole, more\"]; click:button[aria-label=\"Hollow dot: round the hole, more\"]; click:button[aria-label=\"Hollow dot: round the hole, more\"]" --wait 800
run --out shots/fast-loop-moved-dot.png --do "$(W 400); $LOOP; dragxy:600,600->520,640" --wait 1200
run --out shots/fast-four-loop.png --do "$(W 400); click:text=Four at once; $LOOP" --wait 1500
exit $fail

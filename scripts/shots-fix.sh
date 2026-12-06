#!/bin/sh
# Screenshots for the review fixes (fix-) and contours (contour-). Build first. sh scripts/shots-fix.sh
set -u
cd "$(dirname "$0")/.."
fail=0
run() { node scripts/shot.mjs "$@" || fail=1; }
SH() { echo "click:.strip-group[aria-label=\"SHAPE\"] >> role=radio[name=\"$1\"]"; }
RE() { echo "click:.strip-group[aria-label=\"RELIEF\"] >> role=radio[name=\"$1\"]"; }
PRE() { echo "click:text=Presets; click:.menu >> text=$1"; }
LOOP='click:role=radio[name="Round a loop"]'
BETWEEN='click:role=radio[name="Between two positions"]'
CHIP() { echo "click:.chips >> text=\"$1\""; }
keys() { k=""; i=0; while [ $i -lt $2 ]; do k="$k; press:$1"; i=$((i+1)); done; echo "focus:.stagebox$k"; }

run --out shots/fix-01-one-drop-3.png --do "$(PRE 'One whole number'); $(CHIP 3)" --wait 600
run --out shots/fix-02-no-change-at-3.png --do "$(CHIP 1)" --wait 300
run --out shots/fix-03-spike-loop-pit.png --do "$(PRE 'Every whole number'); $LOOP; click:text=Stop" --wait 600
run --out shots/fix-04-2.5-loop-no-join.png --do "click:.chip-wide; $LOOP; click:text=Stop" --wait 600
run --out shots/fix-05-circle-across-0.png --do "$LOOP; click:role=radio[name=\"Small circle\"]; $(keys ArrowLeft 13)" --wait 600
run --out shots/fix-06-between-short-way.png --do "$BETWEEN; $(keys ArrowRight 57); $(keys Shift+ArrowLeft 23)" --wait 600
run --out shots/fix-07-disc-ops-undo.png --do "$(SH Disc); click:text=Whole numbers +1; hover:120,437" --wait 900
run --out shots/fix-08-sheet-rate-words.png --do "$(SH 'Flat sheet'); hover:70,467" --wait 400

run --out shots/contour-01-donut.png --do "click:text=Contours"
run --out shots/contour-02-disc-relief-x.png --do "$(SH Disc); $(PRE 'One whole number'); $(RE x); click:role=button[name=\"Relief size: more\"]; click:text=Contours"
run --out shots/contour-03-sheet-beat.png --do "$(SH 'Flat sheet'); $(PRE 'Two neighbours'); click:text=Contours"
run --out shots/contour-04-saddle-length.png --do "$(SH Saddle); click:.strip-group[aria-label=\"PAINT\"] >> role=radio[name=\"Length\"]; click:text=Contours"
run --out shots/contour-05-sphere-length.png --do "$(SH Sphere); click:.strip-group[aria-label=\"PAINT\"] >> role=radio[name=\"Length\"]; click:text=Contours"
run --out shots/contour-06-donut-relief-1920.png --size 1920x1080 --do "$(RE Length); click:text=Contours"
exit $fail

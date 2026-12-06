#!/bin/sh
# Take the M2 screenshot set of dist/donut-sim.html into shots/ (names start m2-). Build first.
# Usage: sh scripts/shots-m2.sh
set -u
cd "$(dirname "$0")/.."
fail=0
run() { node scripts/shot.mjs "$@" || fail=1; }

P3='click:text=Presets; click:text=One whole number (3)'
BETWEEN='click:role=radio[name="Between two positions"]'
LOOP='click:role=radio[name="Round a loop"]'
DOWN12='focus:.stagebox; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown; press:ArrowDown'

run --out shots/m2-01-opening.png
run --out shots/m2-02-between-opening.png --do "$BETWEEN"
run --out shots/m2-03-between-pattern3.png --do "$P3; $BETWEEN"
run --out shots/m2-04-loop-round-A.png --do "$LOOP" --wait 2500
run --out shots/m2-05-loop-round-B-spiral.png --do "click:text=Presets; click:text=A spiral; $LOOP; click:role=radio[name=\"Once round B\"]" --wait 1500
run --out shots/m2-06-disc-circle-pit.png --do "click:role=radio[name=\"Disc\"]; $P3; $LOOP; click:role=radio[name=\"Small circle\"]; $DOWN12" --wait 1500
run --out shots/m2-07-disc-circle-no-pit.png --do "click:role=radio[name=\"Disc\"]; $P3; $LOOP; click:role=radio[name=\"Small circle\"]" --wait 1500
run --out shots/m2-08-sphere-loop-A.png --do "click:role=radio[name=\"Sphere\"]; $P3; $LOOP" --wait 1500
run --out shots/m2-09-drag-dot.png --do "dragxy:751,423->600,560" --wait 600
run --out shots/m2-10-ops-menu.png --do "click:text=Operations"
run --out shots/m2-11-after-rate.png --do "click:text=Operations; click:text=Rate of change along A" --wait 1200
run --out shots/m2-12-after-times1.png --do "click:text=Operations; click:text=Multiply by pattern 1" --wait 1200
run --out shots/m2-13-donut-2.5-seam.png --do "click:text=Empty the donut; click:.chip-wide" --wait 1500
run --out shots/m2-14-relief-size-3.png --do "click:role=button[name=\"Relief size: more\"]; click:role=button[name=\"Relief size: more\"]" --wait 1200
run --out shots/m2-15-spike-size-3.png --do "click:text=Presets; click:text=a spike; click:role=button[name=\"Relief size: more\"]; click:role=button[name=\"Relief size: more\"]" --wait 1200
run --out shots/m2-16-tube-between.png --do "click:role=radio[name=\"Tube\"]; $P3; $BETWEEN"
run --out shots/m2-17-sheet-loop.png --do "click:role=radio[name=\"Flat sheet\"]; $P3; $LOOP" --wait 1500
run --out shots/m2-18-saddle-between.png --do "click:role=radio[name=\"Saddle\"]; $P3; $BETWEEN"
run --out shots/m2-19-labels-off-dark.png --theme dark --do "click:text=Labels on; $LOOP" --wait 1500
exit $fail

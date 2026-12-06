#!/bin/sh
# Take the M1 screenshot set of dist/donut-sim.html into shots/. Run `npm run build` first.
# Usage: sh scripts/shots.sh            (from the project folder)
set -u
cd "$(dirname "$0")/.."
S="node scripts/shot.mjs"
fail=0
run() { $S "$@" || fail=1; }

STAGE_X=720; STAGE_Y=480   # a point on the shape in the opening view at 1440x900
P3='click:text=Presets; click:text=One whole number (3)'
RX='click:role=radiogroup[name="Relief"] >> role=radio[name="x"]'

run --out shots/01-opening.png
for s in Donut Tube "Flat sheet" Disc Saddle Sphere; do
  f=$(echo "$s" | tr 'A-Z ' 'a-z-')
  run --out "shots/02-$f-p3-relief-x.png" --do "click:role=radio[name=\"$s\"]; $P3; $RX"
done
run --out shots/03-disc-p2-relief-x.png --do "click:role=radio[name=\"Disc\"]; click:text=Empty the disc; click:.chip >> text=\"2\"; $RX"
run --out shots/04-donut-2.5-dropped.png --do "click:text=Empty the donut; drag:.chip-wide->$STAGE_X,$STAGE_Y; wait:1500"
run --out shots/05-chip-mid-drag.png --do "hold:.chip >> text=\"3\"->$STAGE_X,$STAGE_Y" --wait 200
run --out shots/06-just-dropped.png --do "drag:.chip >> text=\"3\"->$STAGE_X,$STAGE_Y" --wait 250
run --out shots/07-hover-tip.png --do "hover:$STAGE_X,$STAGE_Y" --wait 400
run --out shots/08-sphere-opening-sum.png --do "click:role=radio[name=\"Sphere\"]"
run --out shots/09-labels-off-dark.png --theme dark --do "click:text=Labels on"
exit $fail

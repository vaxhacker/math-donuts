#!/bin/sh
# The restyle screenshot set (names start look-). Build first. Usage: sh scripts/shots-look.sh
set -u
cd "$(dirname "$0")/.."
fail=0
run() { node scripts/shot.mjs "$@" || fail=1; }
P3='click:text=Presets; click:text=One whole number (3)'
SH() { echo "click:.strip-group[aria-label=\"SHAPE\"] >> role=radio[name=\"$1\"]"; }
PA() { echo "click:.strip-group[aria-label=\"PAINT\"] >> role=radio[name=\"$1\"]"; }
RE() { echo "click:.strip-group[aria-label=\"RELIEF\"] >> role=radio[name=\"$1\"]"; }

for size in 1440x900 1920x1080; do
  run --size $size --out shots/look-01-opening-$size.png
done
for s in Donut Tube "Flat sheet" Disc Saddle Sphere; do
  f=$(echo "$s" | tr 'A-Z ' 'a-z-')
  run --out "shots/look-02-$f.png" --do "$(SH "$s"); $P3"
done
for p in x y Length; do
  run --out "shots/look-03-paint-$p.png" --do "$(PA "$p")"
done
run --out shots/look-04-relief-length.png --do "$(RE Length)"
run --out shots/look-04-relief-x-disc.png --do "$(SH Disc); $P3; $(RE x); click:role=button[name=\"Relief size: more\"]"
run --out shots/look-04-beat.png --do "click:text=Presets; click:text=Two neighbours"
run --out shots/look-05-between.png --do "click:role=radio[name=\"Between two positions\"]"
run --out shots/look-05-loop.png --do "click:role=radio[name=\"Round a loop\"]" --wait 2000
run --out shots/look-05-loop-sphere-1920.png --size 1920x1080 --do "$(SH Sphere); $P3; click:role=radio[name=\"Round a loop\"]" --wait 2000
run --out shots/look-06-ops-hover.png --do "hover:220,492" --wait 300
run --out shots/look-06-after-rate.png --do "click:text=Rate of change" --wait 1200
run --out shots/look-07-donut-2.5.png --do "click:text=Empty; click:.chip-wide" --wait 1500
run --out shots/look-08-presets-menu.png --do "click:text=Presets"
run --out shots/look-09-labels-off.png --do "click:.fig-panel >> role=button[name=\"Labels\"]"
run --out shots/look-10-four-at-once.png --do "click:text=Four at once"
run --out shots/look-10-four-at-once-1920.png --size 1920x1080 --do "click:text=Four at once; $(RE Length)"
exit $fail

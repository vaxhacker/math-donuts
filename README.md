# Math Donuts

The Donut Simulator: one big 3D shape (a donut, a sphere, a Möbius strip and more) that you drop
whole numbers into. Each number is a wave on the shape; the picture shows what every place on the
shape stores when the waves are added up.

**Open it:** https://vaxhacker.github.io/math-donuts/

It is one self-contained HTML file. Nothing is installed, and the copy at that link records nothing
and sends nothing.

## Build it

```
npm install
node scripts/build.mjs      # writes dist/donut-sim.html
npm test
```

TypeScript, React and three.js.

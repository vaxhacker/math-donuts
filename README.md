# Math Donuts

## ▶ [Click here to open the simulator](https://vaxhacker.github.io/math-donuts/)

It opens in your browser. Nothing to install.

Or download [`index.html`](index.html) from this page and double-click it: that one file is the
whole simulator, and it works offline.

---

**What it is.** The Donut Simulator: one big 3D shape (a donut, a sphere, a Möbius strip and more)
that you drop whole numbers into. Each number is a wave on the shape; the picture shows what every
place on the shape stores when the waves are added up.

The copy at the link records nothing and sends nothing.

## For developers

The source is TypeScript, React and three.js, in `src/`. The files in `scripts/` are the build and
check tools.

```
npm install
node scripts/build.mjs      # writes dist/donut-sim.html
npm test
```

/* Figure 1's maths (SPEC.md section 63.2): how the picture of the shape is made, behind the "maths"
   button in the figure's title bar. It was the PICTURE row of the maths box. Reads the stores itself
   (it lives in the title bar). No kernel. */

import type { ReactNode } from 'react';
import { SHAPES, fmtNum, roundFlips, MESH_STEPS_PER_CYCLE } from '../core';
import { SPREAD_WORDS, FAN_TRUE_D } from '../core/rings';
import { useStore } from '../store';
import { GRID, meshSize } from './grid';
import { Fx } from '../ui/Fx';
import { useFigFacts } from '../app/figFacts';
import { MathsNotes } from '../app/panelMaths';

export function PictureMaths(): JSX.Element {
  const shapeId = useStore((s) => s.shapeId);
  const terms = useStore((s) => s.terms);
  const multi = useStore((s) => s.paint === 'multiplicity' && !s.paintAll);
  const width = useFigFacts((s) => s.width);
  const shape = SHAPES[shapeId];
  const spread = useStore((s) => s.spread);
  const rings = spread !== 'stripes';
  const sz = meshSize(shapeId, terms, spread);
  const [g0u, g0v] = GRID[shapeId];
  const fastest = Math.max(sz.cyclesU, sz.cyclesV);
  const w = spread !== 'stripes' ? SPREAD_WORDS[spread] : null;
  // the steps the fastest number needs, printed so that the factors multiply to the product shown
  // (on a spread it is rarely whole: "8 × 40.7 = 325.6", never "8 × 41 = 326")
  const each = Math.round(fastest * 100) / 100;
  const M = MESH_STEPS_PER_CYCLE;
  const notes: [ReactNode, ReactNode][] = w ? [
    ['Mesh size', `at least ${g0u} × ${g0v}, and ${M} steps for each ${w.mark} the fastest number makes along a coordinate, from a fixed list of sizes`],
    ['Less work', spread === 'rings'
      ? 'every row depends on d alone: d is worked out at each corner, then the rows added up at that d are read from a table made once for the list'
      : `every row depends on ${w.g} alone: it is worked out at each corner, then the rows added up there are read from a table made once for the list`],
  ] : [
    ['Mesh size', `at least ${g0u} × ${g0v}, and ${M} steps for each time the fastest pattern goes round, from a fixed list of sizes`],
    ['Less work', 'at each corner every term is worked out as one factor along each coordinate, multiplied: the same numbers as the formula, with fewer cos and sin'],
  ];
  if (sz.shortU || sz.shortV) notes.push(['Too coarse', 'this is the largest mesh and it is still too coarse for the fastest pattern: the picture says so in one line']);
  if (w) notes.push([`Fine ${w.marks}`, `where ${w.marks} are finer than a pixel the graphics card averages them toward their middle colour (mipmapping)`]);
  // (SPEC 60.3: where g jumps, and where every colour meets, the mesh blends; said, not hidden)
  const flat = shape.family === 'sheet' || shape.family === 'disc';
  if (w && (spread === 'cross' || spread === 'fan' || spread === 'swirl') && (!flat || spread !== 'cross')) {
    notes.push(['The seam', `where the ${w.marks} meet with a jump the colour is blended across one mesh step`]);
  }
  if (w && (spread === 'fan' || spread === 'swirl')) {
    notes.push(['The dot', `every colour meets at the white dot: the mesh is sized to follow them from ${FAN_TRUE_D}° of a and b away from it; nearer, it blends them`]);
  }
  // (the stripes' own notes only on Stripes: a spread round the dot has its "Fine …" note above)
  if (w) { /* nothing more */ } else if (!multi) notes.push(['Fine stripes', `where stripes are finer than a pixel the graphics card averages them toward their middle colour (mipmapping): at the far edge seen side-on${sz.cyclesU > 0 && width / sz.cyclesU < 8 ? `, and now over most of the shape (a pattern goes round ${fmtNum(sz.cyclesU)} times)` : ''}`]);
  else notes.push(['Lines', 'the multiplicity lines are laid on the surface exactly where they are, not rounded to the mesh']);
  if (roundFlips(shape) && !rings) notes.push(['The join', 'the mesh column at 360° is painted from the rule there and lies on the column at 0° turned end to end; the shading on each side is the surface’s own, not an average across the join']);
  return (
    <>
      <Fx title="The picture: a mesh" nameWidth={0} lines={[
        { id: 'm', formula: <>mesh: {sz.NU} × {sz.NV} steps, so {fmtNum((sz.NU + 1) * (sz.NV + 1), 0)} corners</> },
        { id: 'p', formula: 'the stored pair is worked out at every corner; the colour is blended between corners' },
        { id: 'n', formula: <>steps needed: {M} for each {w ? w.mark : 'time round'} of the fastest {w ? 'number' : 'pattern'}: {M} × {fmtNum(each)} = {fmtNum(M * each)}; never fewer than {g0u} × {g0v}</> },
      ]} />
      <MathsNotes items={notes} />
    </>
  );
}

/**
 * From d3-interpolate, src/zoom.js (https://github.com/d3/d3-interpolate), Copyright 2010-2026 Mike Bostock, ISC licence
 * (text in public/licences.txt). « Smooth and efficient zooming and panning », van Wijk and Nuij, 2003.
 * Changes for Forge: TypeScript, views as { cx, cy, vw }, the curve's strength given at each call, its length `S` returned.
 */
interface View { cx: number; cy: number; vw: number }
const { exp, log, sqrt, cosh, sinh, tanh } = Math;

/** the way from a view to another that feels even; `S` is how long it is for the eye, whatever the size of the page */
export function zoomBetween(a: View, b: View, rho = Math.SQRT2): { S: number; at: (t: number) => View } {
  const w0 = a.vw, w1 = b.vw, dx = b.cx - a.cx, dy = b.cy - a.cy, d2 = dx * dx + dy * dy, rho2 = rho * rho, rho4 = rho2 * rho2;
  // same centre (less than a hundredth of a view apart): only the zoom changes
  if (d2 < (w0 * 0.01) ** 2) {
    const S = log(w1 / w0) / rho;
    return { S: Math.abs(S), at: (t) => ({ cx: a.cx + t * dx, cy: a.cy + t * dy, vw: w0 * exp(rho * t * S) }) };
  }
  const d1 = sqrt(d2), b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1), b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
  const r0 = log(sqrt(b0 * b0 + 1) - b0), r1 = log(sqrt(b1 * b1 + 1) - b1), S = (r1 - r0) / rho;
  return {
    S: Math.abs(S),
    at: (t) => {
      const s = t * S, c = cosh(r0), u = (w0 / (rho2 * d1)) * (c * tanh(rho * s + r0) - sinh(r0));
      return { cx: a.cx + u * dx, cy: a.cy + u * dy, vw: (w0 * c) / cosh(rho * s + r0) };
    },
  };
}

/**
 * From rough (https://github.com/rough-stuff/rough), src/renderer.ts, Copyright (c) 2019 Preet Shihn, MIT licence
 * (text in public/licences.txt): how a circle goes when a hand draws it, never quite round, its end past its start.
 * Changes for Forge: only the ellipse, its chance given by the caller (the same drawing on every machine), the points
 * returned along the curve instead of drawing commands.
 */
type Point = [number, number];
interface Options { roughness: number; curveFitting: number; curveStepCount: number; random: () => number }

const offset = (min: number, max: number, o: Options) => o.roughness * (o.random() * (max - min) + min);
const offsetOpt = (x: number, o: Options) => offset(-x, x, o);

/** the points of an ellipse drawn by hand; `amount`: how far they may stray, in its own units */
export function roughEllipse(cx: number, cy: number, width: number, height: number, amount: number, random: () => number, roughness = 1): Point[] {
  const o: Options = { roughness, curveFitting: 0.95, curveStepCount: 9, random };
  const psq = Math.sqrt(Math.PI * 2 * Math.sqrt(((width / 2) ** 2 + (height / 2) ** 2) / 2)), stepCount = Math.ceil(Math.max(o.curveStepCount, Math.min(14, (o.curveStepCount / Math.sqrt(200)) * psq))), increment = (Math.PI * 2) / stepCount;
  let rx = Math.abs(width / 2), ry = Math.abs(height / 2);
  rx += offsetOpt(rx * (1 - o.curveFitting), o); ry += offsetOpt(ry * (1 - o.curveFitting), o);
  const overlap = increment * offset(0.4, 1, o), radOffset = offsetOpt(0.5, o) - Math.PI / 2, all: Point[] = [];
  const at = (angle: number, k = 1): Point => [offsetOpt(amount, o) + cx + k * rx * Math.cos(angle), offsetOpt(amount, o) + cy + k * ry * Math.sin(angle)];
  all.push(at(radOffset - increment, 0.9));
  for (let angle = radOffset; angle < Math.PI * 2 + radOffset - 0.01; angle += increment) all.push(at(angle));
  all.push(at(radOffset + Math.PI * 2 + overlap * 0.5), at(radOffset + overlap, 0.98), at(radOffset + overlap * 0.5, 0.9));
  return along(all);
}

/** the curve through these points (Catmull-Rom, as rough's `_curve`), close enough together to be drawn little by little */
export function along(points: Point[], steps = 8): Point[] {
  const out: Point[] = [];
  for (let i = 1; i + 2 < points.length; i++) {
    const [p0, p1, p2, p3] = [points[i - 1], points[i], points[i + 1], points[i + 2]], b1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], b2 = [p2[0] + (p1[0] - p3[0]) / 6, p2[1] + (p1[1] - p3[1]) / 6];
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out.push([a * p1[0] + b * b1[0] + c * b2[0] + d * p2[0], a * p1[1] + b * b1[1] + c * b2[1] + d * p2[1]]);
    }
  }
  return out;
}

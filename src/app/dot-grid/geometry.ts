import { CELL_SIZE, ISO_DY } from "./constants";
import type {
  Bounds,
  CanvasElement,
  GridType,
  Point,
  SymmetryMode,
} from "./types";

/**
 * Finds the exact nearest dot in world coordinates for the active grid.
 * Snaps to 2.5mm half-step dots as well when 2.5mm sub-dots are enabled.
 */
export function getNearestDot(
  wx: number,
  wy: number,
  gridType: GridType,
  showSubDots: boolean
): Point {
  const step = showSubDots ? CELL_SIZE / 2 : CELL_SIZE;

  if (gridType === "square") {
    return {
      x: Math.round(wx / step) * step,
      y: Math.round(wy / step) * step,
    };
  }

  // Isometric triangular lattice snapping (5mm or 2.5mm half-step)
  const dy = showSubDots ? ISO_DY / 2 : ISO_DY;
  const rowFloat = wy / dy;
  const rowFloor = Math.floor(rowFloat);
  const candidateRows = [rowFloor, rowFloor + 1];
  let best: Point = { x: 0, y: 0 };
  let bestDistSq = Infinity;

  for (let i = 0; i < candidateRows.length; i++) {
    const r = candidateRows[i];
    const offset = Math.abs(r) % 2 === 1 ? 0.5 : 0;
    const col = Math.round(wx / step - offset);
    const px = (col + offset) * step;
    const py = r * dy;
    const dx = wx - px;
    const dyDist = wy - py;
    const d2 = dx * dx + dyDist * dyDist;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = { x: px, y: py };
    }
  }
  return best;
}

export function pointsEqual(a: Point | null, b: Point | null): boolean {
  if (!a || !b) return false;
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
}

/**
 * Returns an array of transform functions for the current symmetry mode.
 */
export function getSymmetryTransforms(
  mode: SymmetryMode
): Array<(p: Point) => Point> {
  switch (mode) {
    case "mirror-x":
      return [(p) => ({ x: p.x, y: p.y }), (p) => ({ x: -p.x, y: p.y })];
    case "mirror-y":
      return [(p) => ({ x: p.x, y: p.y }), (p) => ({ x: p.x, y: -p.y })];
    case "quad":
      return [
        (p) => ({ x: p.x, y: p.y }),
        (p) => ({ x: -p.x, y: p.y }),
        (p) => ({ x: p.x, y: -p.y }),
        (p) => ({ x: -p.x, y: -p.y }),
      ];
    case "rot-4":
      return [
        (p) => ({ x: p.x, y: p.y }),
        (p) => ({ x: -p.y, y: p.x }),
        (p) => ({ x: -p.x, y: -p.y }),
        (p) => ({ x: p.y, y: -p.x }),
      ];
    case "kaleido-8":
      return [
        (p) => ({ x: p.x, y: p.y }),
        (p) => ({ x: -p.x, y: p.y }),
        (p) => ({ x: p.x, y: -p.y }),
        (p) => ({ x: -p.x, y: -p.y }),
        (p) => ({ x: p.y, y: p.x }),
        (p) => ({ x: -p.y, y: p.x }),
        (p) => ({ x: p.y, y: -p.x }),
        (p) => ({ x: -p.y, y: -p.x }),
      ];
    default:
      return [(p) => ({ x: p.x, y: p.y })];
  }
}

// Point-to-segment distance for hit testing lines
export function distToSegment(p: Point, v: Point, w: Point): number {
  const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
  if (l2 === 0) return Math.hypot(p.x - v.x, p.y - v.y);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  const projX = v.x + t * (w.x - v.x);
  const projY = v.y + t * (w.y - v.y);
  return Math.hypot(p.x - projX, p.y - projY);
}

// Ray-casting point-in-polygon for hit testing filled shapes
export function pointInPoly(pt: Point, vs: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const xi = vs[i].x;
    const yi = vs[i].y;
    const xj = vs[j].x;
    const yj = vs[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function findElementAt(
  elements: CanvasElement[],
  wx: number,
  wy: number,
  zoom: number
): CanvasElement | null {
  const hitRadius = Math.max(10 / zoom, 6);
  // Search top-most first: placed dots -> lines -> polygons
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.type === "dot") {
      if (Math.hypot(wx - el.p.x, wy - el.p.y) <= hitRadius + el.radius) {
        return el;
      }
    }
  }
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.type === "line") {
      if (distToSegment({ x: wx, y: wy }, el.p1, el.p2) <= hitRadius + el.width / 2) {
        return el;
      }
    }
  }
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.type === "poly") {
      if (pointInPoly({ x: wx, y: wy }, el.points)) {
        return el;
      }
    }
  }
  return null;
}

/**
 * Deterministic PRNG (Mulberry32) so hand-drawn strokes stay stable across renders.
 */
export function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes organic control points for a hand-drawn pen stroke between p1 and p2.
 */
export function getHandDrawnPoints(
  p1: Point,
  p2: Point,
  seed: number,
  amplitudeScale = 1
): Point[] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return [p1, p2];

  const rand = createSeededRandom(seed);
  const nx = -dy / len;
  const ny = dx / len;
  const tx = dx / len;
  const ty = dy / len;

  // Subtle human bow + fine pen tremor scaled to segment length
  const steps = Math.max(3, Math.min(14, Math.round(len / 16)));
  const maxBow = Math.min(2.1, len * 0.032) * amplitudeScale;
  const maxTremor = Math.min(1.05, len * 0.02) * amplitudeScale;
  const bow = (rand() - 0.5) * 2 * maxBow;
  const pts: Point[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const baseX = p1.x + dx * t;
    const baseY = p1.y + dy * t;

    if (i === 0 || i === steps) {
      const endDriftN = (rand() - 0.5) * 0.55 * amplitudeScale;
      const endDriftT = (rand() - 0.5) * 0.55 * amplitudeScale;
      pts.push({
        x: baseX + nx * endDriftN + tx * endDriftT,
        y: baseY + ny * endDriftN + ty * endDriftT,
      });
    } else {
      const bowOffset = Math.sin(t * Math.PI) * bow;
      const tremor = (rand() - 0.5) * 2 * maxTremor;
      const offset = bowOffset + tremor;
      pts.push({
        x: baseX + nx * offset,
        y: baseY + ny * offset,
      });
    }
  }
  return pts;
}

/**
 * Traces a smooth quadratic spline through perturbed points on a Canvas context.
 */
export function traceSmoothCurve(
  targetCtx: CanvasRenderingContext2D,
  pts: Point[]
): void {
  if (pts.length < 2) return;
  targetCtx.beginPath();
  targetCtx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    targetCtx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    targetCtx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  targetCtx.lineTo(last.x, last.y);
}

/**
 * Builds an SVG path `d` string matching traceSmoothCurve.
 */
export function buildSmoothSvgPath(pts: Point[]): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  if (pts.length === 2) {
    return `${d} L ${pts[1].x.toFixed(2)} ${pts[1].y.toFixed(2)}`;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    d += ` Q ${pts[i].x.toFixed(2)} ${pts[i].y.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  return d;
}

export function getDrawingBounds(elements: CanvasElement[]): Bounds {
  if (elements.length === 0) {
    return { minX: -240, maxX: 240, minY: -240, maxY: 240 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const expand = (p: Point) => {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  };
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.type === "line") {
      expand(el.p1);
      expand(el.p2);
    } else if (el.type === "poly") {
      el.points.forEach(expand);
    } else if (el.type === "dot") {
      expand(el.p);
    }
  }
  const pad = CELL_SIZE * 2;
  return {
    minX: Math.floor((minX - pad) / CELL_SIZE) * CELL_SIZE,
    maxX: Math.ceil((maxX + pad) / CELL_SIZE) * CELL_SIZE,
    minY: Math.floor((minY - pad) / CELL_SIZE) * CELL_SIZE,
    maxY: Math.ceil((maxY + pad) / CELL_SIZE) * CELL_SIZE,
  };
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

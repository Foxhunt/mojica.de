import { CELL_SIZE, ISO_DY, PAPER_THEMES } from "./constants";
import {
  buildSmoothSvgPath,
  getDrawingBounds,
  getHandDrawnPoints,
  getSymmetryTransforms,
  pointsEqual,
  traceSmoothCurve,
} from "./geometry";
import type {
  DotElement,
  EngineState,
  GridType,
  LineElement,
  PaperTheme,
  Point,
  PolyElement,
} from "./types";

interface GridRenderOptions {
  gridType: GridType;
  showDots: boolean;
  showSubDots: boolean;
  showMajor: boolean;
  showLines: boolean;
}

export function drawGrid(
  targetCtx: CanvasRenderingContext2D,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  theme: PaperTheme,
  zoom: number,
  options: GridRenderOptions
): void {
  if (options.gridType === "square") {
    const startX = Math.floor(minX / CELL_SIZE) * CELL_SIZE;
    const startY = Math.floor(minY / CELL_SIZE) * CELL_SIZE;

    // Optional faint graph lines
    if (options.showLines && zoom >= 0.4) {
      targetCtx.beginPath();
      targetCtx.strokeStyle = theme.gridLine;
      targetCtx.lineWidth = 1 / zoom;
      for (let x = startX; x <= maxX; x += CELL_SIZE) {
        targetCtx.moveTo(x, minY);
        targetCtx.lineTo(x, maxY);
      }
      for (let y = startY; y <= maxY; y += CELL_SIZE) {
        targetCtx.moveTo(minX, y);
        targetCtx.lineTo(maxX, y);
      }
      targetCtx.stroke();
    }

    // 5mm Dots (and optional smaller, subtle 2.5mm half-step dots)
    if (options.showDots && zoom >= 0.3) {
      const dotR = Math.max(1.15, 1.35 / Math.sqrt(zoom));
      const majorR = Math.max(1.75, 2.0 / Math.sqrt(zoom));

      // Subtle 2.5mm half-step dots
      if (options.showSubDots && zoom >= 0.5) {
        const subR = Math.max(0.65, dotR * 0.56);
        const half = CELL_SIZE / 2;
        targetCtx.fillStyle = theme.subDot;
        targetCtx.beginPath();
        for (let x = startX; x <= maxX; x += half) {
          const isMainX =
            Math.abs(Math.round(x / CELL_SIZE) * CELL_SIZE - x) < 0.01;
          for (let y = startY; y <= maxY; y += half) {
            const isMainY =
              Math.abs(Math.round(y / CELL_SIZE) * CELL_SIZE - y) < 0.01;
            // Skip primary 5mm positions (drawn below)
            if (isMainX && isMainY) continue;
            targetCtx.moveTo(x + subR, y);
            targetCtx.arc(x, y, subR, 0, Math.PI * 2);
          }
        }
        targetCtx.fill();
      }

      // Regular 5mm dots
      targetCtx.fillStyle = theme.dot;
      targetCtx.beginPath();
      for (let x = startX; x <= maxX; x += CELL_SIZE) {
        const gx = Math.round(x / CELL_SIZE);
        for (let y = startY; y <= maxY; y += CELL_SIZE) {
          const gy = Math.round(y / CELL_SIZE);
          if (options.showMajor && gx % 5 === 0 && gy % 5 === 0) continue;
          targetCtx.moveTo(x + dotR, y);
          targetCtx.arc(x, y, dotR, 0, Math.PI * 2);
        }
      }
      targetCtx.fill();

      // 25mm (every 5th dot) subtle accent dots
      if (options.showMajor) {
        targetCtx.fillStyle = theme.majorDot;
        targetCtx.beginPath();
        for (let x = startX; x <= maxX; x += CELL_SIZE) {
          const gx = Math.round(x / CELL_SIZE);
          if (gx % 5 !== 0) continue;
          for (let y = startY; y <= maxY; y += CELL_SIZE) {
            const gy = Math.round(y / CELL_SIZE);
            if (gy % 5 !== 0) continue;
            targetCtx.moveTo(x + majorR, y);
            targetCtx.arc(x, y, majorR, 0, Math.PI * 2);
          }
        }
        targetCtx.fill();
      }
    }
  } else {
    // Isometric Grid
    const startRow = Math.floor(minY / ISO_DY) - 1;
    const endRow = Math.ceil(maxY / ISO_DY) + 1;
    const startCol = Math.floor(minX / CELL_SIZE) - 1;
    const endCol = Math.ceil(maxX / CELL_SIZE) + 1;

    if (options.showLines && zoom >= 0.4) {
      targetCtx.beginPath();
      targetCtx.strokeStyle = theme.gridLine;
      targetCtx.lineWidth = 1 / zoom;
      // Horizontal lines
      for (let r = startRow; r <= endRow; r++) {
        const y = r * ISO_DY;
        targetCtx.moveTo(minX, y);
        targetCtx.lineTo(maxX, y);
      }
      targetCtx.stroke();
    }

    if (options.showDots && zoom >= 0.3) {
      const dotR = Math.max(1.15, 1.35 / Math.sqrt(zoom));

      // Subtle 2.5mm half-step isometric dots
      if (options.showSubDots && zoom >= 0.5) {
        const subR = Math.max(0.65, dotR * 0.56);
        const halfStep = CELL_SIZE / 2;
        const halfDy = ISO_DY / 2;
        const sRow = Math.floor(minY / halfDy) - 1;
        const eRow = Math.ceil(maxY / halfDy) + 1;
        const sCol = Math.floor(minX / halfStep) - 1;
        const eCol = Math.ceil(maxX / halfStep) + 1;

        targetCtx.fillStyle = theme.subDot;
        targetCtx.beginPath();
        for (let r = sRow; r <= eRow; r++) {
          const offset = Math.abs(r) % 2 === 1 ? 0.5 : 0;
          const y = r * halfDy;
          const isMainRow = Math.abs(r) % 2 === 0;
          for (let c = sCol; c <= eCol; c++) {
            // Skip primary 5mm isometric dots
            if (
              isMainRow &&
              (Math.abs(r / 2) % 2 === 0
                ? Math.abs(c) % 2 === 0
                : Math.abs(c) % 2 === 1)
            ) {
              continue;
            }
            const x = (c + offset) * halfStep;
            targetCtx.moveTo(x + subR, y);
            targetCtx.arc(x, y, subR, 0, Math.PI * 2);
          }
        }
        targetCtx.fill();
      }

      targetCtx.fillStyle = theme.dot;
      targetCtx.beginPath();
      for (let r = startRow; r <= endRow; r++) {
        const offset = Math.abs(r) % 2 === 1 ? 0.5 : 0;
        const y = r * ISO_DY;
        for (let c = startCol; c <= endCol; c++) {
          const x = (c + offset) * CELL_SIZE;
          targetCtx.moveTo(x + dotR, y);
          targetCtx.arc(x, y, dotR, 0, Math.PI * 2);
        }
      }
      targetCtx.fill();
    }
  }
}

export function drawSymmetryAxes(
  targetCtx: CanvasRenderingContext2D,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  theme: PaperTheme,
  symmetry: EngineState["symmetry"],
  zoom: number
): void {
  targetCtx.save();
  targetCtx.strokeStyle = theme.axis;
  targetCtx.lineWidth = 1.25 / zoom;
  targetCtx.setLineDash([6 / zoom, 6 / zoom]);
  targetCtx.beginPath();

  if (
    symmetry === "mirror-x" ||
    symmetry === "quad" ||
    symmetry === "rot-4" ||
    symmetry === "kaleido-8"
  ) {
    targetCtx.moveTo(0, minY);
    targetCtx.lineTo(0, maxY);
  }
  if (
    symmetry === "mirror-y" ||
    symmetry === "quad" ||
    symmetry === "rot-4" ||
    symmetry === "kaleido-8"
  ) {
    targetCtx.moveTo(minX, 0);
    targetCtx.lineTo(maxX, 0);
  }
  if (symmetry === "kaleido-8") {
    const span = Math.max(
      Math.abs(minX),
      Math.abs(maxX),
      Math.abs(minY),
      Math.abs(maxY)
    );
    targetCtx.moveTo(-span, -span);
    targetCtx.lineTo(span, span);
    targetCtx.moveTo(-span, span);
    targetCtx.lineTo(span, -span);
  }
  targetCtx.stroke();

  // Center origin marker
  targetCtx.setLineDash([]);
  targetCtx.fillStyle = theme.axis;
  targetCtx.beginPath();
  targetCtx.arc(0, 0, 3.5 / zoom, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.restore();
}

export function drawLineElement(
  targetCtx: CanvasRenderingContext2D,
  el: LineElement,
  isErasing: boolean
): void {
  targetCtx.save();
  targetCtx.strokeStyle = isErasing ? "#EF4444" : el.color;
  targetCtx.lineCap = "round";
  targetCtx.lineJoin = "round";

  if (el.handDrawn) {
    const seed =
      el.seed ??
      Math.abs(
        Math.round(el.p1.x * 31 + el.p1.y * 17 + el.p2.x * 13 + el.p2.y * 7)
      );
    const primaryPts = getHandDrawnPoints(el.p1, el.p2, seed, 1);
    const baseWidth = isErasing ? el.width + 2 : el.width;

    // Main organic pen stroke
    targetCtx.lineWidth = baseWidth;
    targetCtx.globalAlpha = isErasing ? 0.6 : 0.94;
    traceSmoothCurve(targetCtx, primaryPts);
    targetCtx.stroke();

    // Subtle secondary ink-bleed pass for authentic fineliner texture
    if (!isErasing) {
      const accentPts = getHandDrawnPoints(el.p1, el.p2, seed + 1337, 0.72);
      targetCtx.lineWidth = Math.max(0.7, baseWidth * 0.62);
      targetCtx.globalAlpha = 0.28;
      traceSmoothCurve(targetCtx, accentPts);
      targetCtx.stroke();
    }
  } else {
    targetCtx.beginPath();
    targetCtx.lineWidth = isErasing ? el.width + 2 : el.width;
    if (isErasing) targetCtx.globalAlpha = 0.6;
    targetCtx.moveTo(el.p1.x, el.p1.y);
    targetCtx.lineTo(el.p2.x, el.p2.y);
    targetCtx.stroke();
  }

  targetCtx.restore();
}

export function drawPolygonElement(
  targetCtx: CanvasRenderingContext2D,
  el: PolyElement,
  isErasing: boolean
): void {
  if (!el.points || el.points.length < 3) return;
  targetCtx.save();
  targetCtx.beginPath();
  targetCtx.moveTo(el.points[0].x, el.points[0].y);
  for (let i = 1; i < el.points.length; i++) {
    targetCtx.lineTo(el.points[i].x, el.points[i].y);
  }
  targetCtx.closePath();
  targetCtx.fillStyle = isErasing ? "#EF4444" : el.color;
  targetCtx.globalAlpha = isErasing ? 0.45 : (el.opacity ?? 0.35);
  targetCtx.fill();
  targetCtx.restore();
}

export function drawDotElement(
  targetCtx: CanvasRenderingContext2D,
  el: DotElement,
  isErasing: boolean
): void {
  targetCtx.save();
  targetCtx.beginPath();
  targetCtx.fillStyle = isErasing ? "#EF4444" : el.color;
  if (isErasing) targetCtx.globalAlpha = 0.6;
  const r = isErasing ? el.radius + 1.5 : el.radius;
  targetCtx.arc(el.p.x, el.p.y, r, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.restore();
}

function drawLivePreview(
  targetCtx: CanvasRenderingContext2D,
  state: EngineState,
  theme: PaperTheme
): void {
  const transforms = getSymmetryTransforms(state.symmetry);

  // Preview for Set Dot tool (shows live dot + symmetry reflections)
  if (
    state.tool === "dot" &&
    state.hoverDot &&
    !state.isPanning &&
    !state.spacePressed
  ) {
    const radius = Math.max(2.6, state.strokeWidth * 1.35);
    targetCtx.save();
    targetCtx.fillStyle = state.color;
    targetCtx.globalAlpha = 0.5;
    for (let i = 0; i < transforms.length; i++) {
      const tp = transforms[i](state.hoverDot);
      targetCtx.beginPath();
      targetCtx.arc(tp.x, tp.y, radius, 0, Math.PI * 2);
      targetCtx.fill();
    }
    targetCtx.restore();
  }

  // Preview for Connect (Line / Chain) tool
  if (state.tool === "line" && state.hoverDot) {
    const startPt = state.isDragging ? state.dragStartDot : state.chainAnchor;
    if (startPt && !pointsEqual(startPt, state.hoverDot)) {
      targetCtx.save();
      targetCtx.strokeStyle = state.color;
      targetCtx.lineWidth = state.strokeWidth;
      targetCtx.lineCap = "round";
      targetCtx.lineJoin = "round";
      targetCtx.globalAlpha = 0.55;
      for (let i = 0; i < transforms.length; i++) {
        const tf = transforms[i];
        const a = tf(startPt);
        const b = tf(state.hoverDot);
        if (state.handDrawn) {
          const previewSeed =
            Math.abs(Math.round(a.x * 37 + a.y * 19 + b.x * 11 + b.y * 23)) + 1;
          const pts = getHandDrawnPoints(a, b, previewSeed, 1);
          traceSmoothCurve(targetCtx, pts);
        } else {
          targetCtx.beginPath();
          targetCtx.moveTo(a.x, a.y);
          targetCtx.lineTo(b.x, b.y);
        }
        targetCtx.stroke();
      }
      targetCtx.restore();
    }

    // Highlight chain anchor dot
    if (state.chainAnchor) {
      targetCtx.save();
      targetCtx.fillStyle = theme.snap;
      targetCtx.beginPath();
      targetCtx.arc(
        state.chainAnchor.x,
        state.chainAnchor.y,
        4 / state.zoom,
        0,
        Math.PI * 2
      );
      targetCtx.fill();
      targetCtx.restore();
    }
  }

  // Preview for Fill Polygon tool
  if (state.tool === "poly" && state.polyPoints.length > 0) {
    const previewPts = state.hoverDot
      ? [...state.polyPoints, state.hoverDot]
      : [...state.polyPoints];

    targetCtx.save();
    for (let i = 0; i < transforms.length; i++) {
      const tPts = previewPts.map(transforms[i]);
      targetCtx.beginPath();
      targetCtx.moveTo(tPts[0].x, tPts[0].y);
      for (let j = 1; j < tPts.length; j++) {
        targetCtx.lineTo(tPts[j].x, tPts[j].y);
      }
      if (tPts.length >= 3) {
        targetCtx.closePath();
        targetCtx.fillStyle = state.color;
        targetCtx.globalAlpha = state.fillOpacity * 0.65;
        targetCtx.fill();
      }
      targetCtx.globalAlpha = 0.7;
      targetCtx.strokeStyle = state.color;
      targetCtx.lineWidth = 1.5 / state.zoom;
      targetCtx.setLineDash([4 / state.zoom, 4 / state.zoom]);
      targetCtx.stroke();
    }
    targetCtx.restore();

    // Highlight vertices (first vertex larger to signal click-to-close)
    state.polyPoints.forEach((pt, idx) => {
      targetCtx.save();
      targetCtx.fillStyle = idx === 0 ? theme.snap : state.color;
      targetCtx.beginPath();
      targetCtx.arc(
        pt.x,
        pt.y,
        (idx === 0 ? 5 : 3) / state.zoom,
        0,
        Math.PI * 2
      );
      targetCtx.fill();
      targetCtx.restore();
    });
  }
}

function drawSnapIndicator(
  targetCtx: CanvasRenderingContext2D,
  dot: Point,
  theme: PaperTheme,
  zoom: number
): void {
  targetCtx.save();
  targetCtx.strokeStyle = theme.snap;
  targetCtx.lineWidth = 1.8 / zoom;
  targetCtx.beginPath();
  targetCtx.arc(dot.x, dot.y, 6 / zoom, 0, Math.PI * 2);
  targetCtx.stroke();

  targetCtx.fillStyle = theme.snap;
  targetCtx.beginPath();
  targetCtx.arc(dot.x, dot.y, 2.2 / zoom, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.restore();
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: EngineState
): void {
  const theme = PAPER_THEMES[state.paper];

  // 1. Fill paper background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  // Apply camera transform
  ctx.translate(width / 2, height / 2);
  ctx.scale(state.zoom, state.zoom);
  ctx.translate(-state.camX, -state.camY);

  // Compute visible world bounds
  const halfW = width / 2 / state.zoom;
  const halfH = height / 2 / state.zoom;
  const minX = state.camX - halfW - CELL_SIZE * 2;
  const maxX = state.camX + halfW + CELL_SIZE * 2;
  const minY = state.camY - halfH - CELL_SIZE * 2;
  const maxY = state.camY + halfH + CELL_SIZE * 2;

  // 2. Draw Grid (lines and/or 5mm dots)
  drawGrid(ctx, minX, maxX, minY, maxY, theme, state.zoom, {
    gridType: state.gridType,
    showDots: state.showDots,
    showSubDots: state.showSubDots,
    showMajor: state.showMajor,
    showLines: state.showLines,
  });

  // 3. Draw Symmetry Guides if active
  if (state.symmetry !== "none") {
    drawSymmetryAxes(ctx, minX, maxX, minY, maxY, theme, state.symmetry, state.zoom);
  }

  // 4. Draw Filled Polygons (underneath lines for crisp ink look)
  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "poly") {
      const isErasing = state.tool === "erase" && state.hoverEraseId === el.id;
      drawPolygonElement(ctx, el, isErasing);
    }
  }

  // 5. Draw Lines
  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "line") {
      const isErasing = state.tool === "erase" && state.hoverEraseId === el.id;
      drawLineElement(ctx, el, isErasing);
    }
  }

  // 5b. Draw Placed Ink Dots (on top of lines so marked dots stay crisp)
  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "dot") {
      const isErasing = state.tool === "erase" && state.hoverEraseId === el.id;
      drawDotElement(ctx, el, isErasing);
    }
  }

  // 6. Draw Live Preview
  drawLivePreview(ctx, state, theme);

  // 7. Draw Magnetic Snap Dot Indicator
  if (
    (state.tool === "line" || state.tool === "poly" || state.tool === "dot") &&
    state.hoverDot &&
    !state.isPanning &&
    !state.spacePressed
  ) {
    drawSnapIndicator(ctx, state.hoverDot, theme, state.zoom);
  }

  ctx.restore();
}

/**
 * Renders the current pattern to a 2x high-DPI PNG data URL.
 */
export function renderExportPngDataUrl(
  state: EngineState,
  includeDots: boolean,
  includeBg: boolean
): string {
  const bounds = getDrawingBounds(state.elements);
  const theme = PAPER_THEMES[state.paper];
  const scale = 2; // High-res 2x export

  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;

  const offCanvas = document.createElement("canvas");
  offCanvas.width = w * scale;
  offCanvas.height = h * scale;
  const octx = offCanvas.getContext("2d");
  if (!octx) return "";

  octx.scale(scale, scale);
  if (includeBg) {
    octx.fillStyle = theme.bg;
    octx.fillRect(0, 0, w, h);
  }
  octx.translate(-bounds.minX, -bounds.minY);

  if (includeDots) {
    drawGrid(octx, bounds.minX, bounds.maxX, bounds.minY, bounds.maxY, theme, 1, {
      gridType: state.gridType,
      showDots: true,
      showSubDots: state.showSubDots,
      showMajor: state.showMajor,
      showLines: state.showLines,
    });
  }

  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "poly") drawPolygonElement(octx, el, false);
  }
  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "line") drawLineElement(octx, el, false);
  }
  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "dot") drawDotElement(octx, el, false);
  }

  return offCanvas.toDataURL("image/png");
}

/**
 * Builds the vector SVG markup for the current pattern.
 */
export function buildExportSvgString(
  state: EngineState,
  includeDots: boolean,
  includeBg: boolean
): string {
  const bounds = getDrawingBounds(state.elements);
  const theme = PAPER_THEMES[state.paper];
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds.minX} ${bounds.minY} ${w} ${h}" width="${w}" height="${h}">`
  );

  if (includeBg) {
    parts.push(
      `  <rect x="${bounds.minX}" y="${bounds.minY}" width="${w}" height="${h}" fill="${theme.bg}" />`
    );
  }

  if (includeDots) {
    if (state.showSubDots) {
      parts.push(`  <g fill="${theme.subDot}">`);
      if (state.gridType === "square") {
        const half = CELL_SIZE / 2;
        for (let x = bounds.minX; x <= bounds.maxX; x += half) {
          const isMainX =
            Math.abs(Math.round(x / CELL_SIZE) * CELL_SIZE - x) < 0.01;
          for (let y = bounds.minY; y <= bounds.maxY; y += half) {
            const isMainY =
              Math.abs(Math.round(y / CELL_SIZE) * CELL_SIZE - y) < 0.01;
            if (isMainX && isMainY) continue;
            parts.push(`    <circle cx="${x}" cy="${y}" r="0.7" />`);
          }
        }
      } else {
        const halfStep = CELL_SIZE / 2;
        const halfDy = ISO_DY / 2;
        const sRow = Math.floor(bounds.minY / halfDy);
        const eRow = Math.ceil(bounds.maxY / halfDy);
        const sCol = Math.floor(bounds.minX / halfStep);
        const eCol = Math.ceil(bounds.maxX / halfStep);
        for (let r = sRow; r <= eRow; r++) {
          const offset = Math.abs(r) % 2 === 1 ? 0.5 : 0;
          const y = (r * halfDy).toFixed(2);
          const isMainRow = Math.abs(r) % 2 === 0;
          for (let c = sCol; c <= eCol; c++) {
            if (
              isMainRow &&
              (Math.abs(r / 2) % 2 === 0
                ? Math.abs(c) % 2 === 0
                : Math.abs(c) % 2 === 1)
            ) {
              continue;
            }
            const x = ((c + offset) * halfStep).toFixed(2);
            parts.push(`    <circle cx="${x}" cy="${y}" r="0.7" />`);
          }
        }
      }
      parts.push(`  </g>`);
    }

    parts.push(`  <g fill="${theme.dot}">`);
    if (state.gridType === "square") {
      for (let x = bounds.minX; x <= bounds.maxX; x += CELL_SIZE) {
        for (let y = bounds.minY; y <= bounds.maxY; y += CELL_SIZE) {
          parts.push(`    <circle cx="${x}" cy="${y}" r="1.25" />`);
        }
      }
    } else {
      const startRow = Math.floor(bounds.minY / ISO_DY);
      const endRow = Math.ceil(bounds.maxY / ISO_DY);
      const startCol = Math.floor(bounds.minX / CELL_SIZE);
      const endCol = Math.ceil(bounds.maxX / CELL_SIZE);
      for (let r = startRow; r <= endRow; r++) {
        const offset = Math.abs(r) % 2 === 1 ? 0.5 : 0;
        const y = (r * ISO_DY).toFixed(2);
        for (let c = startCol; c <= endCol; c++) {
          const x = ((c + offset) * CELL_SIZE).toFixed(2);
          parts.push(`    <circle cx="${x}" cy="${y}" r="1.25" />`);
        }
      }
    }
    parts.push(`  </g>`);
  }

  // Polygons
  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "poly") {
      const ptsStr = el.points
        .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
        .join(" ");
      parts.push(
        `  <polygon points="${ptsStr}" fill="${el.color}" fill-opacity="${el.opacity ?? 0.35}" />`
      );
    }
  }

  // Lines
  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "line") {
      if (el.handDrawn) {
        const seed =
          el.seed ??
          Math.abs(
            Math.round(el.p1.x * 31 + el.p1.y * 17 + el.p2.x * 13 + el.p2.y * 7)
          );
        const d1 = buildSmoothSvgPath(getHandDrawnPoints(el.p1, el.p2, seed, 1));
        const d2 = buildSmoothSvgPath(
          getHandDrawnPoints(el.p1, el.p2, seed + 1337, 0.72)
        );
        const accentW = Math.max(0.7, el.width * 0.62).toFixed(2);
        parts.push(
          `  <path d="${d1}" fill="none" stroke="${el.color}" stroke-width="${el.width}" stroke-opacity="0.94" stroke-linecap="round" stroke-linejoin="round" />`
        );
        parts.push(
          `  <path d="${d2}" fill="none" stroke="${el.color}" stroke-width="${accentW}" stroke-opacity="0.28" stroke-linecap="round" stroke-linejoin="round" />`
        );
      } else {
        parts.push(
          `  <line x1="${el.p1.x.toFixed(2)}" y1="${el.p1.y.toFixed(2)}" x2="${el.p2.x.toFixed(2)}" y2="${el.p2.y.toFixed(2)}" stroke="${el.color}" stroke-width="${el.width}" stroke-linecap="round" />`
        );
      }
    }
  }

  // Placed Ink Dots
  for (let i = 0; i < state.elements.length; i++) {
    const el = state.elements[i];
    if (el.type === "dot") {
      parts.push(
        `  <circle cx="${el.p.x.toFixed(2)}" cy="${el.p.y.toFixed(2)}" r="${el.radius.toFixed(2)}" fill="${el.color}" />`
      );
    }
  }

  parts.push(`</svg>`);
  return parts.join("\n");
}

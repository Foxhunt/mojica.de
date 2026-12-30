"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  INK_COLORS,
  MAX_HISTORY,
  PAPER_THEMES,
  STORAGE_KEY,
  STROKE_WIDTHS,
  SYMMETRY_MODES,
} from "./constants";
import {
  findElementAt,
  getNearestDot,
  getSymmetryTransforms,
  pointsEqual,
  uid,
} from "./geometry";
import {
  buildExportSvgString,
  renderExportPngDataUrl,
  renderScene,
} from "./renderer";
import type {
  CanvasElement,
  EngineState,
  GridType,
  PaperKey,
  Point,
  PopoverType,
  StoredStudioState,
  SymmetryMode,
  ToolType,
} from "./types";

function createInitialEngineState(): EngineState {
  return {
    camX: 0,
    camY: 0,
    zoom: 1,

    tool: "line",
    symmetry: "none",
    color: "#1E293B",
    strokeWidth: 2.2,
    strokeLabel: "0.5mm",
    handDrawn: false,
    fillOpacity: 0.35,

    paper: "cream",
    gridType: "square",
    showDots: true,
    showSubDots: true,
    showMajor: true,
    showLines: false,

    elements: [],
    history: [[]],
    historyIndex: 0,

    hoverDot: null,
    hoverEraseId: null,
    isDragging: false,
    isPanning: false,
    spacePressed: false,
    dragStartDot: null,
    dragMovedBeyondStart: false,

    chainAnchor: null,
    polyPoints: [],

    pointers: new Map<number, Point>(),
    lastPinchDist: null,
    lastPinchCenter: null,
    panStartScreen: null,
    panStartCam: null,
  };
}

function cloneElements(elements: CanvasElement[]): CanvasElement[] {
  return JSON.parse(JSON.stringify(elements)) as CanvasElement[];
}

function legacyCopyText(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.top = "0";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    document.body.removeChild(field);
    if (previousFocus && typeof previousFocus.focus === "function") {
      previousFocus.focus({ preventScroll: true });
    }
  }
}

export default function DotGridStudio() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<EngineState>(createInitialEngineState());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastToastMsgRef = useRef<string>("");

  // Mirrored UI state
  const [tool, setToolState] = useState<ToolType>("line");
  const [symmetry, setSymmetryState] = useState<SymmetryMode>("none");
  const [color, setColorState] = useState<string>("#1E293B");
  const [strokeLabel, setStrokeLabelState] = useState<string>("0.5mm");
  const [handDrawn, setHandDrawnState] = useState<boolean>(false);

  const [paper, setPaperState] = useState<PaperKey>("cream");
  const [gridType, setGridTypeState] = useState<GridType>("square");
  const [showDots, setShowDotsState] = useState<boolean>(true);
  const [showSubDots, setShowSubDotsState] = useState<boolean>(true);
  const [showMajor, setShowMajorState] = useState<boolean>(true);
  const [showLines, setShowLinesState] = useState<boolean>(false);

  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [activePathText, setActivePathText] = useState<string | null>(null);

  const [openPopover, setOpenPopover] = useState<PopoverType>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [clearOpen, setClearOpen] = useState<boolean>(false);

  const [exportIncludeDots, setExportIncludeDots] = useState<boolean>(true);
  const [exportIncludeBg, setExportIncludeBg] = useState<boolean>(true);
  const [exportPreviewUrl, setExportPreviewUrl] = useState<string>("");

  const [toastMsg, setToastMsg] = useState<string>("");
  const [toastVisible, setToastVisible] = useState<boolean>(false);

  const [hintHidden, setHintHidden] = useState<boolean>(false);
  const [hintRemoved, setHintRemoved] = useState<boolean>(false);

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderScene(ctx, window.innerWidth, window.innerHeight, engineRef.current);
  }, []);

  const saveToStorage = useCallback(() => {
    try {
      const s = engineRef.current;
      const payload: StoredStudioState = {
        elements: s.elements,
        paper: s.paper,
        gridType: s.gridType,
        showDots: s.showDots,
        showSubDots: s.showSubDots,
        showMajor: s.showMajor,
        showLines: s.showLines,
        color: s.color,
        strokeWidth: s.strokeWidth,
        strokeLabel: s.strokeLabel,
        handDrawn: s.handDrawn,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors safely
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    let nextMsg = msg;
    if (nextMsg === lastToastMsgRef.current) {
      nextMsg += "\u00A0";
    }
    lastToastMsgRef.current = nextMsg;
    setToastMsg(nextMsg);
    setToastVisible(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastVisible(false);
    }, 2200);
  }, []);

  const hideWelcomeHint = useCallback(() => {
    setHintHidden((prev) => {
      if (prev) return prev;
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      hintTimerRef.current = setTimeout(() => {
        setHintRemoved(true);
      }, 500);
      return true;
    });
  }, []);

  const updateUndoRedoState = useCallback(() => {
    const s = engineRef.current;
    setCanUndo(s.historyIndex > 0);
    setCanRedo(s.historyIndex < s.history.length - 1);
  }, []);

  const updateActivePathPill = useCallback(() => {
    const s = engineRef.current;
    if (s.tool === "line" && s.chainAnchor) {
      setActivePathText("Chaining dots — tap next dot or Done");
    } else if (s.tool === "poly" && s.polyPoints.length > 0) {
      const remaining = Math.max(0, 3 - s.polyPoints.length);
      setActivePathText(
        remaining > 0
          ? `Tap ${remaining} more dot${remaining > 1 ? "s" : ""} to form shape`
          : "Tap start dot or Done to fill"
      );
    } else {
      setActivePathText(null);
    }
  }, []);

  const pushHistory = useCallback(() => {
    const s = engineRef.current;
    const snapshot = cloneElements(s.elements);
    s.history = s.history.slice(0, s.historyIndex + 1);
    s.history.push(snapshot);
    if (s.history.length > MAX_HISTORY) {
      s.history.shift();
    } else {
      s.historyIndex++;
    }
    updateUndoRedoState();
    saveToStorage();
  }, [saveToStorage, updateUndoRedoState]);

  const cancelActivePath = useCallback(() => {
    const s = engineRef.current;
    s.chainAnchor = null;
    s.polyPoints = [];
    s.isDragging = false;
    s.dragStartDot = null;
    updateActivePathPill();
    render();
  }, [render, updateActivePathPill]);

  const addPolygonWithSymmetry = useCallback(
    (points: Point[]) => {
      if (points.length < 3) return;
      const s = engineRef.current;
      hideWelcomeHint();
      const transforms = getSymmetryTransforms(s.symmetry);
      for (let i = 0; i < transforms.length; i++) {
        const tPts = points.map(transforms[i]);
        s.elements.push({
          id: uid(),
          type: "poly",
          points: tPts,
          color: s.color,
          opacity: s.fillOpacity,
        });
      }
      pushHistory();
      render();
    },
    [hideWelcomeHint, pushHistory, render]
  );

  const finishActivePath = useCallback(() => {
    const s = engineRef.current;
    if (s.tool === "poly" && s.polyPoints.length >= 3) {
      addPolygonWithSymmetry(s.polyPoints);
    }
    s.chainAnchor = null;
    s.polyPoints = [];
    updateActivePathPill();
    render();
  }, [addPolygonWithSymmetry, render, updateActivePathPill]);

  const addLineWithSymmetry = useCallback(
    (p1: Point, p2: Point) => {
      if (pointsEqual(p1, p2)) return;
      const s = engineRef.current;
      hideWelcomeHint();
      const transforms = getSymmetryTransforms(s.symmetry);
      const addedKeys = new Set<string>();

      for (let i = 0; i < transforms.length; i++) {
        const tf = transforms[i];
        const tp1 = tf(p1);
        const tp2 = tf(p2);
        const k1 = `${tp1.x.toFixed(1)},${tp1.y.toFixed(1)}|${tp2.x.toFixed(1)},${tp2.y.toFixed(1)}`;
        const k2 = `${tp2.x.toFixed(1)},${tp2.y.toFixed(1)}|${tp1.x.toFixed(1)},${tp1.y.toFixed(1)}`;
        if (addedKeys.has(k1) || addedKeys.has(k2)) continue;
        addedKeys.add(k1);

        s.elements.push({
          id: uid(),
          type: "line",
          p1: tp1,
          p2: tp2,
          color: s.color,
          width: s.strokeWidth,
          handDrawn: s.handDrawn,
          seed: Math.floor(Math.random() * 1000000),
        });
      }
      pushHistory();
      render();
    },
    [hideWelcomeHint, pushHistory, render]
  );

  const addDotWithSymmetry = useCallback(
    (pt: Point) => {
      const s = engineRef.current;
      hideWelcomeHint();
      const transforms = getSymmetryTransforms(s.symmetry);
      const radius = Math.max(2.6, s.strokeWidth * 1.35);
      const addedKeys = new Set<string>();
      let changed = false;

      for (let i = 0; i < transforms.length; i++) {
        const tp = transforms[i](pt);
        const key = `${tp.x.toFixed(1)},${tp.y.toFixed(1)}`;
        if (addedKeys.has(key)) continue;
        addedKeys.add(key);

        const exists = s.elements.some(
          (el) =>
            el.type === "dot" &&
            pointsEqual(el.p, tp) &&
            el.color === s.color &&
            Math.abs(el.radius - radius) < 0.05
        );
        if (exists) continue;

        s.elements.push({
          id: uid(),
          type: "dot",
          p: tp,
          color: s.color,
          radius,
        });
        changed = true;
      }

      if (changed) {
        pushHistory();
        render();
      }
    },
    [hideWelcomeHint, pushHistory, render]
  );

  const eraseElementById = useCallback(
    (id: string) => {
      const s = engineRef.current;
      const idx = s.elements.findIndex((e) => e.id === id);
      if (idx !== -1) {
        s.elements.splice(idx, 1);
        pushHistory();
        render();
      }
    },
    [pushHistory, render]
  );

  const undo = useCallback(() => {
    const s = engineRef.current;
    if (s.historyIndex > 0) {
      s.historyIndex--;
      s.elements = cloneElements(s.history[s.historyIndex]);
      cancelActivePath();
      updateUndoRedoState();
      saveToStorage();
      render();
    }
  }, [cancelActivePath, render, saveToStorage, updateUndoRedoState]);

  const redo = useCallback(() => {
    const s = engineRef.current;
    if (s.historyIndex < s.history.length - 1) {
      s.historyIndex++;
      s.elements = cloneElements(s.history[s.historyIndex]);
      cancelActivePath();
      updateUndoRedoState();
      saveToStorage();
      render();
    }
  }, [cancelActivePath, render, saveToStorage, updateUndoRedoState]);

  const closeAllPopovers = useCallback(() => {
    setOpenPopover(null);
    setSettingsOpen(false);
  }, []);

  const setTool = useCallback(
    (nextTool: ToolType) => {
      const s = engineRef.current;
      if (s.tool !== nextTool) {
        finishActivePath();
        s.tool = nextTool;
        s.hoverEraseId = null;
        setToolState(nextTool);
        canvasRef.current?.classList.toggle("cursor-grab", nextTool === "pan");
        render();
      }
    },
    [finishActivePath, render]
  );

  const toggleStylePopover = useCallback((type: Exclude<PopoverType, null>) => {
    setSettingsOpen(false);
    setOpenPopover((prev) => (prev === type ? null : type));
  }, []);

  const applyPaperTheme = useCallback(
    (paperKey: PaperKey, autoSwitchInk: boolean) => {
      const s = engineRef.current;
      s.paper = paperKey;
      setPaperState(paperKey);
      const theme = PAPER_THEMES[paperKey];

      if (autoSwitchInk) {
        if (
          theme.isDark &&
          (s.color === "#1E293B" || s.color === "#0F172A")
        ) {
          s.color = theme.defaultInk;
          setColorState(theme.defaultInk);
        } else if (
          !theme.isDark &&
          (s.color === "#F8FAFC" || s.color === "#F1F5F9")
        ) {
          s.color = theme.defaultInk;
          setColorState(theme.defaultInk);
        }
      }

      saveToStorage();
      render();
    },
    [render, saveToStorage]
  );

  const applyGridType = useCallback(
    (nextGrid: GridType) => {
      engineRef.current.gridType = nextGrid;
      setGridTypeState(nextGrid);
      saveToStorage();
      render();
    },
    [render, saveToStorage]
  );

  const handleZoomIn = useCallback(() => {
    const s = engineRef.current;
    s.zoom = Math.min(4, s.zoom * 1.25);
    setZoomPct(Math.round(s.zoom * 100));
    render();
  }, [render]);

  const handleZoomOut = useCallback(() => {
    const s = engineRef.current;
    s.zoom = Math.max(0.25, s.zoom / 1.25);
    setZoomPct(Math.round(s.zoom * 100));
    render();
  }, [render]);

  const handleZoomReset = useCallback(() => {
    const s = engineRef.current;
    s.zoom = 1;
    s.camX = 0;
    s.camY = 0;
    setZoomPct(100);
    render();
  }, [render]);

  const handleSelectColor = useCallback(
    (hex: string) => {
      engineRef.current.color = hex;
      setColorState(hex);
      saveToStorage();
      render();
    },
    [render, saveToStorage]
  );

  const handleSelectWidth = useCallback(
    (px: number, label: string) => {
      engineRef.current.strokeWidth = px;
      engineRef.current.strokeLabel = label;
      setStrokeLabelState(label);
      saveToStorage();
      render();
    },
    [render, saveToStorage]
  );

  const handleSelectHandDrawn = useCallback(
    (nextHandDrawn: boolean) => {
      engineRef.current.handDrawn = nextHandDrawn;
      setHandDrawnState(nextHandDrawn);
      saveToStorage();
      render();
    },
    [render, saveToStorage]
  );

  const handleSelectSymmetry = useCallback(
    (mode: SymmetryMode) => {
      engineRef.current.symmetry = mode;
      setSymmetryState(mode);
      render();
    },
    [render]
  );

  const handleOpenClear = useCallback(() => {
    if (engineRef.current.elements.length === 0) {
      showToast("Sheet is already empty");
      return;
    }
    closeAllPopovers();
    setClearOpen(true);
  }, [closeAllPopovers, showToast]);

  const handleConfirmClear = useCallback(() => {
    engineRef.current.elements = [];
    cancelActivePath();
    pushHistory();
    setClearOpen(false);
    render();
    showToast("Sheet cleared — press Undo to restore");
  }, [cancelActivePath, pushHistory, render, showToast]);

  const refreshExportPreview = useCallback(
    (incDots: boolean, incBg: boolean) => {
      setExportPreviewUrl(
        renderExportPngDataUrl(engineRef.current, incDots, incBg)
      );
    },
    []
  );

  const handleOpenExport = useCallback(() => {
    closeAllPopovers();
    refreshExportPreview(exportIncludeDots, exportIncludeBg);
    setExportOpen(true);
  }, [
    closeAllPopovers,
    exportIncludeBg,
    exportIncludeDots,
    refreshExportPreview,
  ]);

  const handleDownloadPng = useCallback(() => {
    const dataUrl = renderExportPngDataUrl(
      engineRef.current,
      exportIncludeDots,
      exportIncludeBg
    );
    const link = document.createElement("a");
    link.download = `dot-pattern-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
    showToast("PNG downloaded — or tap & hold preview to save");
  }, [exportIncludeBg, exportIncludeDots, showToast]);

  const handleDownloadSvg = useCallback(() => {
    const svgStr = buildExportSvgString(
      engineRef.current,
      exportIncludeDots,
      exportIncludeBg
    );
    const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = `dot-pattern-${Date.now()}.svg`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("SVG downloaded");
  }, [exportIncludeBg, exportIncludeDots, showToast]);

  const handleSharePng = useCallback(async () => {
    try {
      const dataUrl = renderExportPngDataUrl(
        engineRef.current,
        exportIncludeDots,
        exportIncludeBg
      );
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], `dot-pattern-${Date.now()}.png`, {
        type: "image/png",
      });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "5mm Dot Grid Pattern",
        });
      } else {
        showToast("Tap & hold the preview image to save to Photos");
      }
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        showToast("Tap & hold the preview image to save to Photos");
      }
    }
  }, [exportIncludeBg, exportIncludeDots, showToast]);

  const handleCopySvg = useCallback(async () => {
    const svgStr = buildExportSvgString(
      engineRef.current,
      exportIncludeDots,
      exportIncludeBg
    );
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(svgStr);
        showToast("SVG code copied to clipboard");
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      if (legacyCopyText(svgStr)) {
        showToast("SVG code copied to clipboard");
      } else {
        showToast("Could not copy SVG");
      }
    } catch {
      showToast("Could not copy SVG");
    }
  }, [exportIncludeBg, exportIncludeDots, showToast]);

  // Load persisted state (SSR-safe), size canvas, and attach all listeners with proper cleanup
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const s = engineRef.current;

    // 1. Load from localStorage (apply UI state updates asynchronously to avoid cascading renders in effect)
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw) as StoredStudioState;
        const hydrated: {
          hideHint?: boolean;
          paper?: PaperKey;
          gridType?: GridType;
          showDots?: boolean;
          showSubDots?: boolean;
          showMajor?: boolean;
          showLines?: boolean;
          color?: string;
          strokeLabel?: string;
          handDrawn?: boolean;
        } = {};

        if (Array.isArray(data.elements)) {
          s.elements = data.elements;
          s.history = [cloneElements(s.elements)];
          s.historyIndex = 0;
          if (s.elements.length > 0) {
            hydrated.hideHint = true;
          }
        }
        if (data.paper && PAPER_THEMES[data.paper]) {
          s.paper = data.paper;
          hydrated.paper = data.paper;
        }
        if (data.gridType === "square" || data.gridType === "iso") {
          s.gridType = data.gridType;
          hydrated.gridType = data.gridType;
        }
        if (typeof data.showDots === "boolean") {
          s.showDots = data.showDots;
          hydrated.showDots = data.showDots;
        }
        if (typeof data.showSubDots === "boolean") {
          s.showSubDots = data.showSubDots;
          hydrated.showSubDots = data.showSubDots;
        }
        if (typeof data.showMajor === "boolean") {
          s.showMajor = data.showMajor;
          hydrated.showMajor = data.showMajor;
        }
        if (typeof data.showLines === "boolean") {
          s.showLines = data.showLines;
          hydrated.showLines = data.showLines;
        }
        if (typeof data.color === "string" && data.color) {
          s.color = data.color;
          hydrated.color = data.color;
        }
        if (typeof data.strokeWidth === "number" && data.strokeWidth > 0) {
          s.strokeWidth = data.strokeWidth;
        }
        if (typeof data.strokeLabel === "string" && data.strokeLabel) {
          s.strokeLabel = data.strokeLabel;
          hydrated.strokeLabel = data.strokeLabel;
        }
        if (typeof data.handDrawn === "boolean") {
          s.handDrawn = data.handDrawn;
          hydrated.handDrawn = data.handDrawn;
        }

        queueMicrotask(() => {
          if (hydrated.hideHint) {
            setHintHidden(true);
            setHintRemoved(true);
          }
          if (hydrated.paper !== undefined) setPaperState(hydrated.paper);
          if (hydrated.gridType !== undefined) setGridTypeState(hydrated.gridType);
          if (hydrated.showDots !== undefined) setShowDotsState(hydrated.showDots);
          if (hydrated.showSubDots !== undefined)
            setShowSubDotsState(hydrated.showSubDots);
          if (hydrated.showMajor !== undefined) setShowMajorState(hydrated.showMajor);
          if (hydrated.showLines !== undefined) setShowLinesState(hydrated.showLines);
          if (hydrated.color !== undefined) setColorState(hydrated.color);
          if (hydrated.strokeLabel !== undefined)
            setStrokeLabelState(hydrated.strokeLabel);
          if (hydrated.handDrawn !== undefined)
            setHandDrawnState(hydrated.handDrawn);
          updateUndoRedoState();
        });
      }
    } catch {
      // Ignore malformed storage
    }

    // 2. Canvas coordinate helpers
    const getCanvasCoords = (e: PointerEvent | WheelEvent): Point => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const screenToWorld = (sx: number, sy: number): Point => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      return {
        x: (sx - cx) / s.zoom + s.camX,
        y: (sy - cy) / s.zoom + s.camY,
      };
    };

    // 3. Resize handler
    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      render();
    };

    // 4. Pointer & wheel handlers
    const handlePointerDown = (e: PointerEvent) => {
      closeAllPopovers();
      canvas.setPointerCapture(e.pointerId);
      const pt = getCanvasCoords(e);
      s.pointers.set(e.pointerId, pt);

      if (s.pointers.size === 2) {
        s.isDragging = false;
        s.isPanning = false;
        const pts = Array.from(s.pointers.values());
        s.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        s.lastPinchCenter = {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        };
        return;
      }

      if (e.button === 2) {
        finishActivePath();
        return;
      }

      if (e.button === 1 || s.spacePressed || s.tool === "pan") {
        s.isPanning = true;
        s.panStartScreen = pt;
        s.panStartCam = { x: s.camX, y: s.camY };
        canvas.classList.add("cursor-grabbing");
        return;
      }

      const world = screenToWorld(pt.x, pt.y);
      const dot = getNearestDot(world.x, world.y, s.gridType, s.showSubDots);
      s.hoverDot = dot;

      if (s.tool === "line") {
        s.isDragging = true;
        s.dragStartDot = dot;
        s.dragMovedBeyondStart = false;
        render();
      } else if (s.tool === "dot") {
        addDotWithSymmetry(dot);
      } else if (s.tool === "poly") {
        if (s.polyPoints.length >= 3 && pointsEqual(dot, s.polyPoints[0])) {
          finishActivePath();
        } else {
          const last = s.polyPoints[s.polyPoints.length - 1] ?? null;
          if (!pointsEqual(dot, last)) {
            s.polyPoints.push(dot);
            updateActivePathPill();
            render();
          }
        }
      } else if (s.tool === "erase") {
        s.isDragging = true;
        const hit = findElementAt(s.elements, world.x, world.y, s.zoom);
        if (hit) eraseElementById(hit.id);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const pt = getCanvasCoords(e);
      if (s.pointers.has(e.pointerId)) {
        s.pointers.set(e.pointerId, pt);
      }

      if (s.pointers.size === 2) {
        const pts = Array.from(s.pointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const center: Point = {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        };

        if (s.lastPinchDist && s.lastPinchCenter) {
          const scaleFactor = dist / s.lastPinchDist;
          const newZoom = Math.max(0.25, Math.min(4, s.zoom * scaleFactor));
          const worldBefore = screenToWorld(
            s.lastPinchCenter.x,
            s.lastPinchCenter.y
          );
          s.zoom = newZoom;
          const worldAfter = screenToWorld(center.x, center.y);
          s.camX += worldBefore.x - worldAfter.x;
          s.camY += worldBefore.y - worldAfter.y;
          setZoomPct(Math.round(s.zoom * 100));
        }
        s.lastPinchDist = dist;
        s.lastPinchCenter = center;
        render();
        return;
      }

      if (s.isPanning && s.panStartScreen && s.panStartCam) {
        const dx = (pt.x - s.panStartScreen.x) / s.zoom;
        const dy = (pt.y - s.panStartScreen.y) / s.zoom;
        s.camX = s.panStartCam.x - dx;
        s.camY = s.panStartCam.y - dy;
        render();
        return;
      }

      const world = screenToWorld(pt.x, pt.y);

      if (s.tool === "erase") {
        const hit = findElementAt(s.elements, world.x, world.y, s.zoom);
        s.hoverEraseId = hit ? hit.id : null;
        if (s.isDragging && hit) {
          eraseElementById(hit.id);
        } else {
          render();
        }
        return;
      }

      const dot = getNearestDot(world.x, world.y, s.gridType, s.showSubDots);
      const dotChanged = !pointsEqual(dot, s.hoverDot);
      s.hoverDot = dot;

      if (
        s.isDragging &&
        s.tool === "line" &&
        !pointsEqual(dot, s.dragStartDot)
      ) {
        s.dragMovedBeyondStart = true;
      }

      if (dotChanged) {
        render();
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      s.pointers.delete(e.pointerId);
      if (s.pointers.size < 2) {
        s.lastPinchDist = null;
        s.lastPinchCenter = null;
      }

      if (s.isPanning) {
        s.isPanning = false;
        canvas.classList.remove("cursor-grabbing");
        return;
      }

      if (s.tool === "line" && s.isDragging) {
        const pt = getCanvasCoords(e);
        const world = screenToWorld(pt.x, pt.y);
        const endDot = getNearestDot(world.x, world.y, s.gridType, s.showSubDots);

        if (
          s.dragMovedBeyondStart &&
          s.dragStartDot &&
          !pointsEqual(s.dragStartDot, endDot)
        ) {
          addLineWithSymmetry(s.dragStartDot, endDot);
          s.chainAnchor = null;
        } else {
          if (!s.chainAnchor) {
            s.chainAnchor = endDot;
          } else if (pointsEqual(s.chainAnchor, endDot)) {
            s.chainAnchor = null;
          } else {
            addLineWithSymmetry(s.chainAnchor, endDot);
            s.chainAnchor = endDot;
          }
        }

        s.isDragging = false;
        s.dragStartDot = null;
        s.dragMovedBeyondStart = false;
        updateActivePathPill();
        render();
      } else if (s.tool === "erase") {
        s.isDragging = false;
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const pt = getCanvasCoords(e);
      const worldBefore = screenToWorld(pt.x, pt.y);
      const zoomFactor = e.deltaY < 0 ? 1.1 : 0.91;
      s.zoom = Math.max(0.25, Math.min(4, s.zoom * zoomFactor));
      const worldAfter = screenToWorld(pt.x, pt.y);
      s.camX += worldBefore.x - worldAfter.x;
      s.camY += worldBefore.y - worldAfter.y;
      setZoomPct(Math.round(s.zoom * 100));
      render();
    };

    // 5. Keyboard shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === "INPUT") return;

      if (e.code === "Space" && !s.spacePressed) {
        s.spacePressed = true;
        canvas.classList.add("cursor-grab");
      } else if (e.key === "Escape") {
        cancelActivePath();
        closeAllPopovers();
        setExportOpen(false);
        setClearOpen(false);
      } else if (e.key === "Enter") {
        finishActivePath();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (!e.ctrlKey && !e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === "l") setTool("line");
        else if (k === "d") setTool("dot");
        else if (k === "f") setTool("poly");
        else if (k === "e") setTool("erase");
        else if (k === "h") setTool("pan");
        else if (k === "m") toggleStylePopover("symmetry");
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        s.spacePressed = false;
        if (s.tool !== "pan") {
          canvas.classList.remove("cursor-grab");
        }
      }
    };

    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerup", handlePointerEnd);
    canvas.addEventListener("pointercancel", handlePointerEnd);
    canvas.addEventListener("contextmenu", handleContextMenu);
    canvas.addEventListener("wheel", handleWheel, { passive: false });

    resizeCanvas();

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerup", handlePointerEnd);
      canvas.removeEventListener("pointercancel", handlePointerEnd);
      canvas.removeEventListener("contextmenu", handleContextMenu);
      canvas.removeEventListener("wheel", handleWheel);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, [
    addDotWithSymmetry,
    addLineWithSymmetry,
    cancelActivePath,
    closeAllPopovers,
    eraseElementById,
    finishActivePath,
    redo,
    render,
    setTool,
    toggleStylePopover,
    undo,
    updateActivePathPill,
    updateUndoRedoState,
  ]);

  const theme = PAPER_THEMES[paper];
  const activeSymmetry = SYMMETRY_MODES.find((m) => m.id === symmetry);

  return (
    <div
      className={`dot-grid-root fixed inset-0 w-full h-full text-slate-800 ${theme.isDark ? "dark-ui" : ""}`}
      style={{ backgroundColor: theme.bg }}
    >
      {/* Main Interactive Canvas Container */}
      <div className="fixed inset-0 w-full h-full">
        <canvas ref={canvasRef} aria-label="5mm Dot Grid Canvas" />
      </div>

      {/* Top Floating Header Bar */}
      <header className="fixed top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none gap-2">
        {/* Brand (Back to /) & Undo/Redo */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <Link
            href="/"
            title="Back to mojica.de"
            aria-label="Back to mojica.de"
            className="glass-panel tool-btn rounded-2xl px-3.5 py-2 flex items-center gap-2 hover:opacity-90"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="opacity-55 shrink-0"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
            <div className="w-6 h-6 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="3" cy="3" r="1.5" fill="currentColor" />
                <circle cx="8" cy="3" r="1.5" fill="currentColor" opacity="0.5" />
                <circle cx="13" cy="3" r="1.5" fill="currentColor" />
                <circle cx="3" cy="8" r="1.5" fill="currentColor" opacity="0.5" />
                <circle cx="8" cy="8" r="1.5" fill="currentColor" />
                <circle cx="13" cy="8" r="1.5" fill="currentColor" opacity="0.5" />
                <circle cx="3" cy="13" r="1.5" fill="currentColor" />
                <circle cx="8" cy="13" r="1.5" fill="currentColor" opacity="0.5" />
                <circle cx="13" cy="13" r="1.5" fill="currentColor" />
                <path
                  d="M3 3L8 8L13 3M3 13L8 8L13 13"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <span className="font-semibold text-sm tracking-tight hidden sm:inline">
              5mm Dot Studio
            </span>
          </Link>

          {/* Undo / Redo Pill */}
          <div className="glass-panel rounded-2xl p-1 flex items-center gap-0.5">
            <button
              type="button"
              onClick={undo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              disabled={!canUndo}
              className="tool-btn p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-35 disabled:pointer-events-none"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 7v6h6" />
                <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
              </svg>
            </button>
            <button
              type="button"
              onClick={redo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              disabled={!canRedo}
              className="tool-btn p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-35 disabled:pointer-events-none"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 7v6h-6" />
                <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7" />
              </svg>
            </button>
          </div>
        </div>

        {/* Center Status Pill (Active Chain / Polygon prompt) */}
        {activePathText && (
          <div className="pointer-events-auto glass-panel rounded-full px-3.5 py-1.5 flex items-center gap-2.5 text-xs font-medium shadow-md">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            <span>{activePathText}</span>
            <button
              type="button"
              onClick={finishActivePath}
              className="px-2.5 py-1 rounded-full bg-blue-600 text-white hover:bg-blue-700 font-semibold transition-colors"
            >
              Done
            </button>
            <button
              type="button"
              onClick={cancelActivePath}
              className="px-2 py-1 rounded-full hover:bg-slate-200/70 text-slate-500 transition-colors"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Right Controls: Zoom, Paper Settings, Export */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className="glass-panel rounded-2xl p-1 hidden md:flex items-center gap-0.5">
            <button
              type="button"
              onClick={handleZoomOut}
              title="Zoom Out"
              aria-label="Zoom Out"
              className="tool-btn p-2 rounded-xl hover:bg-slate-200/60"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
            <button
              type="button"
              onClick={handleZoomReset}
              title="Reset View"
              className="px-2 py-1 text-xs font-semibold tabular-nums rounded-lg hover:bg-slate-200/60 min-w-[46px] text-center"
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              title="Zoom In"
              aria-label="Zoom In"
              className="tool-btn p-2 rounded-xl hover:bg-slate-200/60"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              setSettingsOpen((prev) => !prev);
            }}
            title="Paper & Grid Settings"
            aria-label="Paper & Grid Settings"
            className="glass-panel tool-btn p-2.5 rounded-2xl hover:opacity-95 flex items-center gap-1.5 text-sm font-medium"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span className="hidden sm:inline text-xs font-semibold">Paper</span>
          </button>

          <button
            type="button"
            onClick={handleOpenExport}
            title="Export Pattern"
            className="tool-btn px-3.5 py-2.5 rounded-2xl bg-slate-900 text-white hover:bg-slate-800 shadow-md flex items-center gap-1.5 text-xs font-semibold"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Bottom Floating Dock (Tools, Symmetry, Ink Style) */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 w-[calc(100%-1.5rem)] max-w-2xl pointer-events-none">
        {/* Expandable Ink / Symmetry Popover */}
        {openPopover === "ink" && (
          <div className="pointer-events-auto glass-panel rounded-2xl p-3.5 w-full max-w-md shadow-xl">
            <div className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
                    Ink Color
                  </span>
                  <label className="text-xs font-medium text-blue-600 cursor-pointer flex items-center gap-1">
                    <span>Custom</span>
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => handleSelectColor(e.target.value)}
                      className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  {INK_COLORS.map((c) => {
                    const active = color.toLowerCase() === c.hex.toLowerCase();
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.name}
                        aria-label={c.name}
                        onClick={() => handleSelectColor(c.hex)}
                        className={`w-7 h-7 rounded-full border border-black/15 transition-transform ${active ? "swatch-active" : "hover:scale-110"}`}
                        style={{ backgroundColor: c.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-200/60">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider opacity-60 block mb-2">
                    Pen Tip
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STROKE_WIDTHS.map((w) => {
                      const active = strokeLabel === w.label;
                      return (
                        <button
                          key={w.label}
                          type="button"
                          onClick={() => handleSelectWidth(w.px, w.label)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors ${active ? "border-blue-500 bg-blue-500/10 text-blue-600" : "border-transparent bg-slate-500/10 hover:bg-slate-500/20"}`}
                        >
                          {w.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider opacity-60 block mb-2">
                    Line Style
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSelectHandDrawn(false)}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold border flex items-center justify-center gap-2 ${!handDrawn ? "border-blue-500 bg-blue-500/10 text-blue-600" : "border-transparent bg-slate-500/10"}`}
                    >
                      <span className="w-6 h-0.5 bg-current rounded-full" />{" "}
                      Straight
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectHandDrawn(true)}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold border flex items-center justify-center gap-2 ${handDrawn ? "border-blue-500 bg-blue-500/10 text-blue-600" : "border-transparent bg-slate-500/10"}`}
                    >
                      <svg
                        width="24"
                        height="10"
                        viewBox="0 0 24 10"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M1 5.6 Q 6.5 2.4, 12 5.3 T 23 4.6" />
                      </svg>{" "}
                      Hand-Drawn
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {openPopover === "symmetry" && (
          <div className="pointer-events-auto glass-panel rounded-2xl p-3.5 w-full max-w-md shadow-xl">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider opacity-60 block mb-2.5">
                Live Symmetry
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {SYMMETRY_MODES.map((m) => {
                  const active = symmetry === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectSymmetry(m.id)}
                      className={`p-2.5 rounded-xl text-left border transition-all ${active ? "border-blue-500 bg-blue-500/10 text-blue-600" : "border-transparent bg-slate-500/10 hover:bg-slate-500/15"}`}
                    >
                      <div className="font-semibold text-xs flex items-center justify-between">
                        <span>{m.name}</span>
                        {m.badge && (
                          <span className="text-[10px] opacity-75">
                            {m.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] opacity-65 mt-0.5 leading-tight">
                        {m.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Main Dock Bar */}
        <div className="pointer-events-auto glass-panel rounded-2xl p-1.5 flex items-center justify-between sm:justify-center gap-1 sm:gap-1.5 overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => {
              setTool("line");
              closeAllPopovers();
            }}
            title="Connect Dots (L) — Drag for single line, or tap dots to chain"
            className={`tool-btn flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold shrink-0 ${tool === "line" ? "bg-blue-600 text-white shadow-sm" : "hover:bg-slate-200/60"}`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="5" cy="19" r="2.5" />
              <circle cx="19" cy="5" r="2.5" />
              <line x1="7" y1="17" x2="17" y2="7" />
            </svg>
            <span className="hidden sm:inline">Connect</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTool("dot");
              closeAllPopovers();
            }}
            title="Set Dot (D) — Tap any grid dot to make it a visible ink dot"
            className={`tool-btn flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold shrink-0 ${tool === "dot" ? "bg-blue-600 text-white shadow-sm" : "hover:bg-slate-200/60"}`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4.5" fill="currentColor" />
              <circle
                cx="12"
                cy="12"
                r="8.5"
                strokeDasharray="2.5 2.5"
                opacity="0.55"
              />
            </svg>
            <span className="hidden sm:inline">Dot</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTool("erase");
              closeAllPopovers();
            }}
            title="Eraser (E) — Click or drag over lines & shapes to erase"
            className={`tool-btn flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold shrink-0 ${tool === "erase" ? "bg-blue-600 text-white shadow-sm" : "hover:bg-slate-200/60"}`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
              <path d="M22 21H7" />
              <path d="m5 11 9 9" />
            </svg>
            <span className="hidden sm:inline">Erase</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTool("pan");
              closeAllPopovers();
            }}
            title="Pan Canvas (Space + Drag)"
            className={`tool-btn flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold shrink-0 ${tool === "pan" ? "bg-blue-600 text-white shadow-sm" : "hover:bg-slate-200/60"}`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 11V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0" />
              <path d="M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2" />
              <path d="M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8" />
              <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
            </svg>
            <span className="hidden sm:inline">Pan</span>
          </button>

          <div className="w-px h-6 bg-slate-300/70 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={() => toggleStylePopover("symmetry")}
            title="Symmetry Mode (M)"
            className="tool-btn flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-slate-200/60 shrink-0"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="12" y1="3" x2="12" y2="21" strokeDasharray="3 3" />
              <polyline points="8 8 4 12 8 16" />
              <polyline points="16 8 20 12 16 16" />
            </svg>
            <span className="hidden sm:inline">Symmetry</span>
            {activeSymmetry && activeSymmetry.badge && (
              <span className="px-1.5 py-0.5 text-[10px] rounded-md bg-blue-100 text-blue-700 font-bold">
                {activeSymmetry.badge}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleStylePopover("ink")}
            title="Ink Color & Pen Width"
            className="tool-btn flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-slate-200/60 shrink-0"
          >
            <span
              className="w-4 h-4 rounded-full border border-black/15 shadow-inner"
              style={{ backgroundColor: color }}
            />
            <span className="hidden sm:inline tabular-nums">{strokeLabel}</span>
          </button>

          <div className="w-px h-6 bg-slate-300/70 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={handleOpenClear}
            title="Clear Sheet"
            aria-label="Clear Sheet"
            className="tool-btn p-2 rounded-xl text-rose-600 hover:bg-rose-50 shrink-0"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          </button>
        </div>
      </div>

      {/* Settings Popover (Top Right) */}
      {settingsOpen && (
        <div className="fixed top-16 right-3 z-30 glass-panel rounded-2xl p-4 w-72 shadow-xl">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm">Paper &amp; Grid</h3>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close settings"
              className="p-1 rounded-lg hover:bg-slate-200/60"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="mb-4">
            <label className="text-xs font-semibold uppercase tracking-wider opacity-60 block mb-2">
              Paper Stock
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  {
                    key: "cream",
                    label: "Cream",
                    btnClass: "bg-[#FAF8F5] text-slate-800",
                    dotClass: "bg-[#FAF8F5] border-slate-300",
                  },
                  {
                    key: "white",
                    label: "White",
                    btnClass: "bg-white text-slate-800",
                    dotClass: "bg-white border-slate-300",
                  },
                  {
                    key: "blueprint",
                    label: "Blue",
                    btnClass: "bg-[#1E3A5F] text-white",
                    dotClass: "bg-[#1E3A5F] border-blue-300/40",
                  },
                  {
                    key: "dark",
                    label: "Dark",
                    btnClass: "bg-[#0F172A] text-white",
                    dotClass: "bg-[#0F172A] border-slate-600",
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => applyPaperTheme(item.key, true)}
                  className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border-2 ${paper === item.key ? "border-blue-500" : "border-transparent"} ${item.btnClass}`}
                >
                  <span
                    className={`w-5 h-5 rounded-full border ${item.dotClass}`}
                  />
                  <span className="text-[10px] font-medium">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4">
            <label className="text-xs font-semibold uppercase tracking-wider opacity-60 block mb-2">
              Grid Geometry
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyGridType("square")}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border-2 ${gridType === "square" ? "border-blue-500 bg-blue-50/60 text-blue-700" : "border-transparent bg-slate-100/80 text-slate-600 hover:bg-slate-200/60"}`}
              >
                5mm Square
              </button>
              <button
                type="button"
                onClick={() => applyGridType("iso")}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border-2 ${gridType === "iso" ? "border-blue-500 bg-blue-50/60 text-blue-700" : "border-transparent bg-slate-100/80 text-slate-600 hover:bg-slate-200/60"}`}
              >
                5mm Isometric
              </button>
            </div>
          </div>

          <div className="space-y-2.5 text-xs font-medium">
            <label className="flex items-center justify-between cursor-pointer">
              <span>Show 5mm Dots</span>
              <input
                type="checkbox"
                checked={showDots}
                onChange={(e) => {
                  const checked = e.target.checked;
                  engineRef.current.showDots = checked;
                  setShowDotsState(checked);
                  saveToStorage();
                  render();
                }}
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>2.5mm Half-Step Dots</span>
              <input
                type="checkbox"
                checked={showSubDots}
                onChange={(e) => {
                  const checked = e.target.checked;
                  engineRef.current.showSubDots = checked;
                  setShowSubDotsState(checked);
                  saveToStorage();
                  render();
                }}
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Subtle 25mm Accent Marks</span>
              <input
                type="checkbox"
                checked={showMajor}
                onChange={(e) => {
                  const checked = e.target.checked;
                  engineRef.current.showMajor = checked;
                  setShowMajorState(checked);
                  saveToStorage();
                  render();
                }}
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Faint Graph Lines</span>
              <input
                type="checkbox"
                checked={showLines}
                onChange={(e) => {
                  const checked = e.target.checked;
                  engineRef.current.showLines = checked;
                  setShowLinesState(checked);
                  saveToStorage();
                  render();
                }}
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>
          </div>

          <details className="mt-4 pt-3 border-t border-slate-300/50 group">
            <summary className="text-xs font-semibold uppercase tracking-wider opacity-65 cursor-pointer list-none flex items-center justify-between select-none">
              <span>More Tools</span>
              <svg
                className="w-3.5 h-3.5 transition-transform duration-150 group-open:rotate-180"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </summary>
            <div className="mt-2.5">
              <button
                type="button"
                onClick={() => {
                  setTool("poly");
                  closeAllPopovers();
                }}
                title="Fill Shape (F) — Tap dots to create a filled polygon"
                className={`tool-btn w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold border border-slate-400/30 ${tool === "poly" ? "bg-blue-600 text-white shadow-sm" : "hover:bg-slate-200/60"}`}
              >
                <span className="flex items-center gap-2">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon
                      points="12 3 21 9 17.5 20 6.5 20 3 9 12 3"
                      fill="currentColor"
                      fillOpacity="0.2"
                    />
                  </svg>
                  <span>Fill Shape</span>
                </span>
                <span className="text-[10px] opacity-60">F</span>
              </button>
            </div>
          </details>
        </div>
      )}

      {/* Export Modal */}
      {exportOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExportOpen(false);
          }}
        >
          <div className="glass-panel rounded-3xl p-5 w-full max-w-sm max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 id="export-modal-title" className="font-bold text-base">
                Export Pattern
              </h3>
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                aria-label="Close export modal"
                className="p-1.5 rounded-xl hover:bg-slate-200/60"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="mb-4">
              <div className="rounded-2xl border border-slate-300/60 bg-slate-500/10 p-2 flex items-center justify-center overflow-hidden min-h-[140px] max-h-56">
                {exportPreviewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={exportPreviewUrl}
                    alt="Pattern preview"
                    className="saveable-img max-h-52 max-w-full rounded-xl shadow-sm object-contain"
                  />
                )}
              </div>
              <p className="text-[11px] text-center opacity-70 mt-2">
                On mobile: <strong>Tap &amp; hold</strong> the image above to
                save directly to Photos
              </p>
            </div>

            <div className="space-y-2.5 mb-4 text-sm">
              <label className="flex items-center justify-between p-2.5 px-3 rounded-xl bg-slate-500/5 cursor-pointer">
                <span className="font-medium text-xs">
                  Include 5mm Dot Grid
                </span>
                <input
                  type="checkbox"
                  checked={exportIncludeDots}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setExportIncludeDots(checked);
                    refreshExportPreview(checked, exportIncludeBg);
                  }}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
              </label>
              <label className="flex items-center justify-between p-2.5 px-3 rounded-xl bg-slate-500/5 cursor-pointer">
                <span className="font-medium text-xs">
                  Include Paper Background
                </span>
                <input
                  type="checkbox"
                  checked={exportIncludeBg}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setExportIncludeBg(checked);
                    refreshExportPreview(exportIncludeDots, checked);
                  }}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="tool-btn py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-sm"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
                Download PNG
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="tool-btn py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-sm"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <polygon points="12 2 2 7 12 12 22 7 12 2" />
                  <polyline points="2 17 12 22 22 17" />
                  <polyline points="2 12 12 17 22 12" />
                </svg>
                Download SVG
              </button>
              <button
                type="button"
                onClick={handleSharePng}
                className="tool-btn py-2.5 px-3 rounded-xl bg-slate-500/15 hover:bg-slate-500/25 font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
                Share Image
              </button>
              <button
                type="button"
                onClick={handleCopySvg}
                className="tool-btn py-2.5 px-3 rounded-xl bg-slate-500/15 hover:bg-slate-500/25 font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                Copy SVG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Confirmation Modal */}
      {clearOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setClearOpen(false);
          }}
        >
          <div className="glass-panel rounded-3xl p-5 w-full max-w-xs shadow-2xl text-center">
            <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </svg>
            </div>
            <h3 id="clear-modal-title" className="font-bold text-base mb-1">
              Clear the sheet?
            </h3>
            <p className="text-xs opacity-70 mb-5">
              This will erase all lines and shapes. You can still Undo right
              after.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setClearOpen(false)}
                className="tool-btn py-2.5 rounded-xl bg-slate-200/70 hover:bg-slate-200 text-slate-700 font-semibold text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="tool-btn py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Toast Notification */}
      <div
        role="status"
        aria-live="polite"
        className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-opacity duration-200 ${toastVisible ? "opacity-100" : "opacity-0"}`}
      >
        {toastMsg && (
          <div className="bg-slate-900 text-white text-xs font-medium px-4 py-2 rounded-full shadow-lg">
            {toastMsg}
          </div>
        )}
      </div>

      {/* Subtle First-Time Hint */}
      {!hintRemoved && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-10 pointer-events-none transition-opacity duration-500 ${hintHidden ? "opacity-0" : "opacity-100"}`}
        >
          <div className="glass-panel rounded-full px-4 py-1.5 text-xs font-medium opacity-85 text-center shadow-sm">
            Drag dot-to-dot for a line, or tap dots to chain a pattern
          </div>
        </div>
      )}
    </div>
  );
}

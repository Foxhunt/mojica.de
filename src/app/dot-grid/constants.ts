import type {
  InkColor,
  PaperKey,
  PaperTheme,
  StrokeWidthOption,
  SymmetryModeOption,
} from "./types";

export const CELL_SIZE = 24; // Logical pixels per 5mm spacing at 100% zoom
export const ISO_DY = (CELL_SIZE * Math.sqrt(3)) / 2;
export const STORAGE_KEY = "dot_grid_studio_v1";
export const MAX_HISTORY = 100;

export const PAPER_THEMES: Record<PaperKey, PaperTheme> = {
  cream: {
    bg: "#FAF8F5",
    dot: "#B8B2A6",
    subDot: "rgba(184, 178, 166, 0.45)",
    majorDot: "#8C857B",
    gridLine: "rgba(184, 178, 166, 0.22)",
    axis: "rgba(59, 130, 246, 0.35)",
    snap: "#2563EB",
    defaultInk: "#1E293B",
    isDark: false,
  },
  white: {
    bg: "#FFFFFF",
    dot: "#CBD5E1",
    subDot: "rgba(148, 163, 184, 0.38)",
    majorDot: "#94A3B8",
    gridLine: "rgba(203, 213, 225, 0.28)",
    axis: "rgba(59, 130, 246, 0.35)",
    snap: "#2563EB",
    defaultInk: "#0F172A",
    isDark: false,
  },
  blueprint: {
    bg: "#1E3A5F",
    dot: "rgba(191, 219, 254, 0.48)",
    subDot: "rgba(191, 219, 254, 0.22)",
    majorDot: "rgba(219, 234, 254, 0.8)",
    gridLine: "rgba(147, 197, 253, 0.14)",
    axis: "rgba(253, 224, 71, 0.45)",
    snap: "#FDE047",
    defaultInk: "#F8FAFC",
    isDark: true,
  },
  dark: {
    bg: "#0F172A",
    dot: "#475569",
    subDot: "rgba(100, 116, 139, 0.38)",
    majorDot: "#64748B",
    gridLine: "rgba(71, 85, 105, 0.22)",
    axis: "rgba(96, 165, 250, 0.4)",
    snap: "#60A5FA",
    defaultInk: "#F1F5F9",
    isDark: true,
  },
};

export const INK_COLORS: InkColor[] = [
  { name: "Charcoal", hex: "#1E293B" },
  { name: "Chalk White", hex: "#F8FAFC" },
  { name: "Fountain Blue", hex: "#2563EB" },
  { name: "Crimson", hex: "#DC2626" },
  { name: "Forest", hex: "#059669" },
  { name: "Ochre", hex: "#D97706" },
  { name: "Plum", hex: "#7C3AED" },
  { name: "Teal", hex: "#0D9488" },
];

export const STROKE_WIDTHS: StrokeWidthOption[] = [
  { label: "0.3mm", px: 1.4 },
  { label: "0.5mm", px: 2.2 },
  { label: "0.8mm", px: 3.4 },
  { label: "1.2mm", px: 5.0 },
];

export const SYMMETRY_MODES: SymmetryModeOption[] = [
  { id: "none", name: "Off", badge: "", desc: "Freehand dot-to-dot" },
  {
    id: "mirror-x",
    name: "Mirror L/R",
    badge: "↔",
    desc: "Horizontal reflection",
  },
  {
    id: "mirror-y",
    name: "Mirror T/B",
    badge: "↕",
    desc: "Vertical reflection",
  },
  {
    id: "quad",
    name: "4-Way Mirror",
    badge: "4x",
    desc: "Mirror across both axes",
  },
  {
    id: "rot-4",
    name: "4-Way Spin",
    badge: "↻4",
    desc: "90° rotational pinwheel",
  },
  {
    id: "kaleido-8",
    name: "8-Way Star",
    badge: "8x",
    desc: "Full kaleidoscope symmetry",
  },
];

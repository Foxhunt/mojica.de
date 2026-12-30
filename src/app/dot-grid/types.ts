export type ToolType = "line" | "dot" | "poly" | "erase" | "pan";

export type SymmetryMode =
  | "none"
  | "mirror-x"
  | "mirror-y"
  | "quad"
  | "rot-4"
  | "kaleido-8";

export type PaperKey = "cream" | "white" | "blueprint" | "dark";

export type GridType = "square" | "iso";

export type PopoverType = "ink" | "symmetry" | null;

export interface Point {
  x: number;
  y: number;
}

export interface LineElement {
  id: string;
  type: "line";
  p1: Point;
  p2: Point;
  color: string;
  width: number;
  handDrawn: boolean;
  seed?: number;
}

export interface PolyElement {
  id: string;
  type: "poly";
  points: Point[];
  color: string;
  opacity?: number;
}

export interface DotElement {
  id: string;
  type: "dot";
  p: Point;
  color: string;
  radius: number;
}

export type CanvasElement = LineElement | PolyElement | DotElement;

export interface PaperTheme {
  bg: string;
  dot: string;
  subDot: string;
  majorDot: string;
  gridLine: string;
  axis: string;
  snap: string;
  defaultInk: string;
  isDark: boolean;
}

export interface InkColor {
  name: string;
  hex: string;
}

export interface StrokeWidthOption {
  label: string;
  px: number;
}

export interface SymmetryModeOption {
  id: SymmetryMode;
  name: string;
  badge: string;
  desc: string;
}

export interface StoredStudioState {
  elements?: CanvasElement[];
  paper?: PaperKey;
  gridType?: GridType;
  showDots?: boolean;
  showSubDots?: boolean;
  showMajor?: boolean;
  showLines?: boolean;
  color?: string;
  strokeWidth?: number;
  strokeLabel?: string;
  handDrawn?: boolean;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface EngineState {
  camX: number;
  camY: number;
  zoom: number;

  tool: ToolType;
  symmetry: SymmetryMode;
  color: string;
  strokeWidth: number;
  strokeLabel: string;
  handDrawn: boolean;
  fillOpacity: number;

  paper: PaperKey;
  gridType: GridType;
  showDots: boolean;
  showSubDots: boolean;
  showMajor: boolean;
  showLines: boolean;

  elements: CanvasElement[];
  history: CanvasElement[][];
  historyIndex: number;

  hoverDot: Point | null;
  hoverEraseId: string | null;
  isDragging: boolean;
  isPanning: boolean;
  spacePressed: boolean;
  dragStartDot: Point | null;
  dragMovedBeyondStart: boolean;

  chainAnchor: Point | null;
  polyPoints: Point[];

  pointers: Map<number, Point>;
  lastPinchDist: number | null;
  lastPinchCenter: Point | null;
  panStartScreen: Point | null;
  panStartCam: Point | null;
}

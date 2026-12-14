// Needverse: interface contracts (SA v1.1, sections 5, 6, 8, 11.5, 15)
// The single source of truth for the shapes passed between core, gift, params/layout and themes.
// Implementation is plain JavaScript; these types document the contract and can drive JSDoc checks.

export type Vec3 = [number, number, number];

// ----------------------------------------------------------------------------- gift config (SA 5.1)
export type Occasion = 'birthday' | 'anniversary' | 'graduation';
export type ThemeId = 'ocean' | 'space';
export type OceanPreset = 'kelp-forest' | 'coral-reef' | 'deep-canyon';
export type SpacePreset = 'nebula-sea' | 'cluster-reef' | 'black-hole-abyss';

export interface GiftConfig {
  occasion: Occasion;
  name: string;               // shown in UI; part of the seed
  date: string;               // YYYY-MM-DD, day 0
  title: string;
  theme: ThemeId;             // decided at build time, written into the page (SA 11.5)
  preset: OceanPreset | SpacePreset;
  card: { message: string; from: string };   // '\n' = line break
  places: string[];           // names for viewpoints 1..N ('' = unnamed)
  collect: { items: string; style: 'letters' };  // one collectible per character
  growth: { days: number; visitors: 'default' };
  plant: { enabled: boolean; max: number; growDays: number };
  controls?: Partial<ControlsConfig>;  // optional, defaults in spec/input/defaults.js (SA 15.9)
  seedSalt: string;           // '' keeps the legacy seed (SA 5.2)
}

// ----------------------------------------------------------------------------- runtime written into the page (SA 11.5)
export interface Runtime {
  theme: ThemeId;
  themes: ThemeId[];          // switch for in-page theme switching: length 1 = closed (v1 default)
  preset: string;
  label: string;              // e.g. '海洋・海帶森林'
  palette: Record<string, string>;
  loading: string[];
  names: { collectible: string; treasure: string; plant: string };
}

// ----------------------------------------------------------------------------- shared parameter skeleton (SA 8.2)
export interface SharedParams {
  medium: { color: Vec3; absorption: Vec3; scatter: Vec3; density: number; glow: number };
  light: { color: Vec3; intensity: number; direction: Vec3; shafts: number; exposure: number };
  field: { roughness: number; warp: number; cells: number; layers: number; boundary: { start: number; end: number; height: number } };
  landmarks: { pillars: Pillar[]; arches: Arch[]; tunnels: Tunnel[]; clearings: Clearing[] };
  columns: { density: number; height: [number, number]; zones: ColumnZone[]; palette: string };
  clusters: { density: number; size: number; palette: string; carpet: number; onRock: number; walls: number };
  floaters: { density: number; size: number };
  visitors: { small: number; large: number };
  setpieces: { primary: SetPiece | null; secondary: SetPiece[] };
  particles: { dust: number; bubbles: number; rubble: number };
  glints: { density: number };
  backdrop: string;
  viewpoints: Viewpoint[];    // 4 to 6, hand-authored per preset
  extra: Record<string, unknown>;  // theme-only parameters, never read by layout
}

// Landmark primitives: same numbers as the current world.js constants (MESAS, ARCHES, HOLES, CLEARS)
export type Pillar = number[];    // see reference/ocean-current/source/src/world.js MESAS for the field order
export type Arch = number[];      // ARCHES
export type Tunnel = number[];    // HOLES
export type Clearing = number[];  // CLEARS
export type ColumnZone = [x: number, z: number, radius: number, density: number];  // KELPZ
export interface SetPiece { kind: string; position: Vec3; rotation: [number, number, number, number]; scale: number }

// Viewpoint: camera position (y relative to the floor under it, as in POSES) and look-at target
export type Viewpoint = [px: number, py: number, pz: number, tx: number, ty: number, tz: number];

// ----------------------------------------------------------------------------- layout (SA 8.5): computed once, shared by all themes
export interface Layout {
  seed: number;
  noiseOffset: Vec3;          // GOFF
  floorAt(x: number, z: number): number;      // lowest floor height (gy)
  density(x: number, y: number, z: number): number;  // > 0 inside structure (Dw)
  columns: Float32Array;      // x, z, bottom, fullTop, kind, birth  (birth in [0,1): growth gate)
  clusters: Float32Array;     // x, y, z, nx, ny, nz, kind, size, birth
  floaters: Float32Array;     // x, y, z, size, birth
  visitors: { small: VisitorPath[]; large: VisitorPath[] };
  viewpoints: Viewpoint[];    // y resolved to world space
  setpieces: SetPiece[];
  treasure: { position: Vec3; yaw: number; viewpoint: number };
  collectibles: { position: Vec3; char: string; facing: Vec3 }[];
}
export interface VisitorPath { params: number[]; arriveDay: number }

// ----------------------------------------------------------------------------- theme contract (SA 6.1)
export interface ThemeMeta {
  id: ThemeId;
  names: { collectible: string; treasure: string; plant: string };
  ui: { label: string; palette: Record<string, string>; loading: string[] };
  scale: { unit: string; collectRadius: number; hintRadius: number; hintResetRadius: number; cardRadius: number };
  presets: Record<string, SharedParams>;
}

export interface BuildContext {
  gpu: { device: GPUDevice; format: GPUTextureFormat };
  rng: Rng; noise: unknown; quality: Quality;
  seed: number; preset: string; growth: number; day: number;
  params: SharedParams;       // preset applied
  layout: Layout;             // SA 8.5
  visitors: { slot: string; day: number; arrived: boolean }[];
}

export interface Theme {
  meta: ThemeMeta;
  build(ctx: BuildContext): Promise<void>;
  update(dt: number, t: number, cam: Camera): void;
  render(enc: GPUCommandEncoder, targets: Targets): void;
  dispose(): void;
  viewpoints(): Viewpoint[];
  placeCollectibles(items: string[]): CollectibleSlot[];  // returns layout.collectibles, draws them
  setCollected(index: number): void;
  treasure(): { position: Vec3; viewpoint: number };
  setTreasureState(s: 'locked' | 'unlocked' | 'opened'): void;
  placeAt(ray: { origin: Vec3; dir: Vec3 }): PlantSpot | null;
  setPlants(list: Plant[]): void;
}

export interface CollectibleSlot { position: Vec3; char: string }
export interface PlantSpot { position: Vec3; normal: Vec3 }
// stored as [x, y, z, type, yaw, variant, size, plantedAtMs] (SA 5.7)
export type Plant = [number, number, number, number, number, number, number, number];

// ----------------------------------------------------------------------------- core (SA 4)
export interface Rng { (): number; range(a: number, b: number): number; fork(stream: number | string): Rng }
// level 3 = mobile tier (SA 15.7), auto-selected on phones
export interface Quality { level: 0 | 1 | 2 | 3; register(step: { name: string; apply(level: number): void }): void }
export interface Camera { position: Vec3; yaw: number; pitch: number; lookAt(p: Vec3, t: Vec3): void; flyTo(v: Viewpoint): void }
export interface Targets { hdr: GPUTexture; depth: GPUTexture; width: number; height: number }

// ----------------------------------------------------------------------------- input (SA 15.3): sources -> intent -> camera / gift
export interface ControlsConfig {
  gyro: boolean;               // allow device-orientation control on phones
  gamepad: boolean;            // allow Gamepad API
  defaultMode: 'window' | 'steer';
  virtualStick: boolean;       // on-screen stick for strafe / back (default off)
}
export type Action = 'viewpointNext' | 'viewpointPrev' | `viewpoint${1 | 2 | 3 | 4 | 5 | 6}` | 'plant' | 'menu' | 'mute' | 'recenter' | 'toggleMode';
export interface Intent {
  move: Vec3;                  // x = strafe right, y = up, z = forward; each -1..1
  fast: boolean;
  lookDelta: [yaw: number, pitch: number];             // radians this frame (mouse, touch drag, steer mode, right stick)
  lookAbs: [yaw: number, pitch: number] | null;        // window-mode gyro; overrides yaw/pitch, touch drag adds on top
  actions: Action[];           // edge-triggered this frame
}
export type SourceId = 'keyboardMouse' | 'touch' | 'gyro' | 'gamepad';
export interface InputSource {
  id: SourceId;
  available(): boolean;        // feature + permission + secure-context checks (SA 15.6)
  start(): Promise<boolean>;   // gyro: call inside the dive-button click (iOS requestPermission)
  stop(): void;
  poll(dt: number, out: Intent): boolean;  // adds into out; returns true if it had fresh input (becomes the active source)
  recenter?(): void;
}
export interface Input {
  sources: InputSource[];
  active: SourceId;            // drives which control hints are shown
  frame(dt: number): Intent;   // merged intent for this frame
  onActiveChange(cb: (id: SourceId) => void): void;
}

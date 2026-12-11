import { U } from './uicons.js';
// أيقونات Lucide (رخصة ISC) تُضمَّن في الحزمة فتعمل بلا إنترنت
import {
  createElement,
  Undo2, Redo2, ImagePlus, Download, Move, Hand, Scissors, Brush, Eraser, Layers, Library, Sparkles,
  Eye, EyeOff, Lock, LockOpen, Trash2, Copy, FolderPlus, Plus, Merge, Settings, Menu, X, Check,
  ZoomIn, ZoomOut, Maximize, SlidersHorizontal, Wand2, MousePointerClick, Sun, Contrast, Droplet,
  Stamp, Bandage, Grid3x3, Pin, Spline, FolderOpen, Save, FilePlus, ChevronDown, ChevronLeft,
  ChevronUp, ArrowUp, ArrowDown, Image as ImageIcon, Palette, Cloud, Search, Star, Info, RotateCcw,
  FlipHorizontal2, Crop, Blend, Moon, Lasso, Paintbrush, Circle, Square, Tag, Upload, Share2, Film,
  CircleHelp, Aperture, Shapes, Group, Ungroup, Layers2, Focus, Waves, ScanLine, BoxSelect, Footprints,
  PersonStanding, SunMedium, Eraser as EraserIcon, LayoutGrid, MoreVertical, Smartphone, Monitor,
  Type, Minus, Sticker, FileType, Package, House, Wrench, ArrowDownToLine, Clipboard, FlipVertical2, BringToFront,
  SendToBack, AlignCenter, Scaling, ChartColumn, Sunrise, History, Map as MapIcon, Keyboard, BookOpen, PanelRight,
  SquareDashed, Expand, PenLine, PictureInPicture2,
  MousePointer2, Play, Images, SunMoon, Move3d, WandSparkles, CopyPlus, Replace, SquareStack, Feather, VenetianMask,
  SunDim, Scale, Thermometer, CloudFog, Rainbow, SwatchBook, Grid2x2, Proportions, AlignCenterHorizontal, Layers3,
  CircleDot, Spotlight, Lightbulb, Gem, Ribbon, PaintBucket, Pipette, Haze, Pill, Ban, Puzzle, Wand, CaseSensitive,
  ALargeSmall, Baseline, TypeOutline, TextAlignCenter, Bold, FileInput, LogOut, SaveAll, TextCursorInput, Crosshair,
  AlignStartVertical, AlignEndVertical, AlignStartHorizontal, AlignEndHorizontal, AlignCenterVertical, ArrowUpToLine,
  Minimize, Sunset, Glasses, ClipboardPaste, Flame, Gauge, CopySlash, ScanFace, Highlighter, Shrink, Frame, Ratio,
  Smile, Heart, Leaf, PartyPopper, Triangle, Magnet
} from 'lucide';

// أيقونات خاصة بـ«لوحة» (بنفس صيغة Lucide)
const P = (d, o = {}) => ['path', { d, ...o }];
const CUSTOM = {
  typeFill: [P('M4 4h16v4.5h-5.5V20h-5V8.5H4z', { fill: 'currentColor', stroke: 'none' })], // حرف T ملوّن بلا حدود
  persp: [P('M8.5 4 3 20'), P('M15.5 4 21 20'), P('M3 20h18', { opacity: 0.45 })], // \ / المنظور
  wArch: [P('M3 19v-7q9-10 18 0v7q-9-8-18 0z')],
  wArc: [P('M3 13q9-11 18 0'), P('M5 19q7-8 14 0')],
  wArcLow: [P('M3 6q9 11 18 0'), P('M5 12q7 8 14 0')],
  wBulge: [P('M3 6q9-5 18 0q2 6 0 12q-9 5-18 0q-2-6 0-12z')],
  wSqueeze: [P('M3 4q9 7 18 0v16q-9-7-18 0z')],
  wWave: [P('M3 8q4.5-5 9 0t9 0'), P('M3 16q4.5-5 9 0t9 0')],
  wFlag: [P('M3 6q4.5 4 9 0t9 0v12q-4.5-4-9 0t-9 0z')],
  wRise: [P('M3 9 21 4v11L3 20z')],
  wFisheye: [P('M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z'), P('M3 12q9-6 18 0'), P('M3 12q9 6 18 0')],
  wEdges: [P('M4 4h16v16H4z', { 'stroke-dasharray': '3 3' }), P('M12 4v-2'), P('M20 12h2'), P('M12 20v2'), P('M4 12H2')],
  selLayer: [P('M12 3 3 8l9 5 9-5z'), P('M3 13l9 5 9-5', { 'stroke-dasharray': '2.5 2.5' })],
  selColor: [P('M12 3c3.5 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-11z', { 'stroke-dasharray': '3 2.5' })],
  selNew: [P('M4 4h16v16H4z', { 'stroke-dasharray': '3 3' })]
};

const MAP = {
  undo: Undo2, redo: Redo2, import: ImagePlus, export: Download, move: Move, hand: Hand, cut: Scissors,
  brush: Brush, eraser: Eraser, layers: Layers, library: Library, ai: Sparkles, eye: Eye, eyeOff: EyeOff,
  lock: Lock, unlock: LockOpen, trash: Trash2, copy: Copy, group: FolderPlus, plus: Plus, merge: Merge,
  settings: Settings, menu: Menu, x: X, check: Check, zoomIn: ZoomIn, zoomOut: ZoomOut, fit: Maximize,
  sliders: SlidersHorizontal, wand: Wand2, click: MousePointerClick, sun: Sun, contrast: Contrast,
  droplet: Droplet, stamp: Stamp, heal: Bandage, grid: Grid3x3, pin: Pin, spline: Spline, open: FolderOpen,
  save: Save, newFile: FilePlus, down: ChevronDown, left: ChevronLeft, up: ChevronUp, arrowUp: ArrowUp,
  arrowDown: ArrowDown, image: ImageIcon, palette: Palette, cloud: Cloud, search: Search, star: Star,
  info: Info, reset: RotateCcw, flip: FlipHorizontal2, crop: Crop, blend: Blend, moon: Moon, lasso: Lasso,
  paint: Paintbrush, circle: Circle, square: Square, tag: Tag, upload: Upload, share: Share2, film: Film,
  help: CircleHelp, aperture: Aperture, shapes: Shapes, groupIcon: Group, ungroup: Ungroup, layers2: Layers2,
  focus: Focus, waves: Waves, scan: ScanLine, boxSelect: BoxSelect, footprints: Footprints,
  person: PersonStanding, sunMedium: SunMedium, erase: EraserIcon, gridLayout: LayoutGrid, more: MoreVertical,
  phone: Smartphone, monitor: Monitor, type: Type, minus: Minus, sticker: Sticker, font: FileType, package: Package,
  home: House, wrench: Wrench, download: ArrowDownToLine, clipboard: Clipboard, flipV: FlipVertical2, bringFront: BringToFront,
  sendBack: SendToBack, align: AlignCenter, scaling: Scaling, sunHalf: Contrast, levels: ChartColumn, fx: Star, sunDir: Sunrise,
  bandage: Bandage, history: History, navigator: MapIcon, keyboard: Keyboard, guide: BookOpen, panel: PanelRight, pen: PenLine, float: PictureInPicture2,
  marquee: SquareDashed, fullscreen: Expand,
  pointer: MousePointer2, play: Play, images: Images, sunMoon: SunMoon, move3d: Move3d, wandSparkles: WandSparkles,
  copyPlus: CopyPlus, replace: Replace, squareStack: SquareStack, feather: Feather, mask: VenetianMask, sunDim: SunDim,
  scale: Scale, thermometer: Thermometer, cloudFog: CloudFog, rainbow: Rainbow, swatchBook: SwatchBook, grid2: Grid2x2,
  proportions: Proportions, alignH: AlignCenterHorizontal, layers3: Layers3, circleDot: CircleDot, spotlight: Spotlight,
  lightbulb: Lightbulb, gem: Gem, ribbon: Ribbon, bucket: PaintBucket, pipette: Pipette, haze: Haze, pill: Pill, ban: Ban,
  puzzle: Puzzle, magic: Wand, caseSensitive: CaseSensitive, textSize: ALargeSmall, baseline: Baseline, typeOutline: TypeOutline,
  textAlign: TextAlignCenter, bold: Bold, fileInput: FileInput, logOut: LogOut, saveAll: SaveAll, textCursor: TextCursorInput,
  crosshair: Crosshair, alR: AlignEndVertical, alL: AlignStartVertical, alT: AlignStartHorizontal, alB: AlignEndHorizontal,
  alCV: AlignCenterVertical, alCH: AlignCenterHorizontal, toTop: ArrowUpToLine, toBottom: ArrowDownToLine, minimize: Minimize,
  sunset: Sunset, glasses: Glasses, paste: ClipboardPaste, flame: Flame, gauge: Gauge, copySlash: CopySlash, scanFace: ScanFace,
  highlighter: Highlighter, shrink: Shrink, frame: Frame, ratio: Ratio, imagePlus: ImagePlus,
  smile: Smile, heart: Heart, leaf: Leaf, party: PartyPopper, triangle: Triangle, magnet: Magnet, ...CUSTOM
};

export function icon(name, size = 26) {
  let el;
  if (U[name]) {
    // الفهرس الموحد: نفس الرمز لنفس الأداة في كل التطبيقات، بخط رفيع
    const w = document.createElement('div');
    w.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${U[name]}</svg>`;
    el = w.firstChild;
  } else el = createElement(MAP[name] || CircleHelp);
  el.setAttribute('width', size);
  el.setAttribute('height', size);
  el.setAttribute('aria-hidden', 'true');
  el.classList.add('ic');
  el.setAttribute('data-k', name);
  return el;
}

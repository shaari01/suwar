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
  Smile, Heart, Leaf, PartyPopper
} from 'lucide';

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
  smile: Smile, heart: Heart, leaf: Leaf, party: PartyPopper
};

export function icon(name, size = 26) {
  const def = MAP[name] || CircleHelp;
  const el = createElement(def);
  el.setAttribute('width', size);
  el.setAttribute('height', size);
  el.setAttribute('aria-hidden', 'true');
  el.classList.add('ic');
  return el;
}

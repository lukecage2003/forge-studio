export type Format = '9:16' | '16:9' | '1:1' | '4:5';

export const FORMATS: Record<Format, { w: number; h: number; label: string; hint: string }> = {
  '9:16': { w: 1080, h: 1920, label: '9:16', hint: 'TikTok · Shorts · Reels' },
  '16:9': { w: 1920, h: 1080, label: '16:9', hint: 'YouTube' },
  '1:1': { w: 1080, h: 1080, label: '1:1', hint: 'Carré' },
  '4:5': { w: 1080, h: 1350, label: '4:5', hint: 'Instagram feed' },
};

export interface Rect { x: number; y: number; w: number; h: number }

export interface Page {
  id: string;
  name: string;
  mediaId: string;
  width: number;
  height: number;
  /** copy enlarged twice, drawn instead of `mediaId` (engine/upscale); every coordinate stays in the page's own pixels */
  fine?: string;
  /** how much closer than on the scan the camera may go on that copy (FINE_CLOSER when absent): more when its small panels were drawn again */
  closer?: number;
  /** the photo this page was before it was made flat (engine/unwarp): `mediaId` is then the flat copy */
  photo?: string;
  /** excluded from the auto edit (ads, credits…) */
  skip?: boolean;
  /** left out once by the auto edit because it is too small to be sharp (engine/alone): never left out again if the user puts it back */
  blurSkip?: boolean;
  /** a stretch of a webtoon, cut from its long strip (engine/strip): the next page goes on right below */
  strip?: true;
  /** what the page is: story page, cover, ad… (auto-classified, editable) */
  kind?: PageKind;
  kindWhy?: string;
  /** file it came from (PDF/CBZ), its position and page count there */
  source?: string;
  srcIndex?: number;
  /** parts of the page never shown, even when the camera films the whole page (a credits block): masks */
  hide?: Rect[];
  /** every panel of the page in reading order (kept by the auto edit: the finish cuts between neighbours) */
  panels?: Rect[];
  /** drawn faces found on the page (engine/pageFaces, local): where the camera aims */
  faces?: (Rect & { s: number; n: number; /** where this one looks, page px (engine/gaze) */ look?: { x: number; y: number } })[];
  /** whole characters found on the page, head to feet, also where no face shows (engine/bodies, local) */
  bodies?: (Rect & { s: number })[];
  /** where the page has lettering (balloons, captions, sound effects), found on this computer: the subtitles stay off it */
  letters?: Rect[];
  /** the part of it lettered outside every balloon: sounds drawn in the panel (engine/moments) */
  noises?: Rect[];
  srcCount?: number;
  /** AI reading of the page (Gemini) */
  summary?: string;
  /** how the page was cut: real panels, a full-page splash, or reading-order zones */
  cut?: 'panels' | 'splash' | 'zones';
  /** who cut it: the local AI detector or the classic gutter algorithm */
  cutBy?: 'ia' | 'algo';
  /** speech balloons and captions found on the page (-1 = unknown) */
  bubbles?: number;
  /** same picture as an earlier page (scan duplicate) */
  dupOf?: string;
  /** the user locked the page: automatic edits never change its shots */
  locked?: boolean;
  /** why its reading order may be wrong (to be checked by the user) */
  orderDoubt?: string;
  /** reading and classification still running (production orchestrator) */
  analysing?: boolean;
  /** picture fingerprint (dHash): duplicates across projects (media library) */
  hash?: string;
  /** colour harmonisation of the scan (engine/color), applied at render time on the user's request */
  tone?: { brightness: number; contrast: number; saturate: number };
}

export type PageKind = 'story' | 'cover' | 'variant' | 'title' | 'splash' | 'spread' | 'text' | 'ad' | 'blank';
export const PAGE_KINDS: Record<PageKind, { label: string; skip: boolean }> = {
  story: { label: 'Planche', skip: false },
  cover: { label: 'Couverture', skip: false },
  variant: { label: 'Couverture variante', skip: true },
  title: { label: 'Titre / crédits', skip: true },
  splash: { label: 'Pleine page', skip: false },
  spread: { label: 'Double page', skip: false },
  text: { label: 'Texte / crédits', skip: true },
  ad: { label: 'Publicité', skip: true },
  blank: { label: 'Page vide', skip: true },
};

export type Motion =
  | 'auto' | 'static' | 'zoom-in' | 'zoom-out'
  | 'pan-left' | 'pan-right' | 'pan-up' | 'pan-down'
  /** the camera reads the balloons of the panel one after the other */
  | 'read'
  /** one image explored in stages: wide, push to a detail, pan to another, back to wide */
  | 'tour'
  /** page-level camera paths (comic camera engine): glide across the page, panel to panel, reveal from a detail */
  | 'page-glide' | 'panel-nav' | 'reveal';

type Framing = 'fit' | 'fill';

export type Transition = 'cut' | 'glide' | 'fade' | 'slide' | 'zoom' | 'whip' | 'flash' | 'slash' | 'iris' | 'glitch' | 'dip' | 'blur' | 'burn'
  // GPU transitions (gl-transitions)
  | 'crosszoom' | 'warp' | 'defocus' | 'halftone' | 'inkbleed' | 'warpspeed' | 'gravitylens' | 'glitchdisplace' | 'wipe'
  // motion-design transitions
  | 'smear' | 'impact' | 'inkframe'
  // the panels themselves: broken, turned like a page, falling (engine/moments)
  | 'eclats' | 'tourne' | 'tombe' | 'oeil' | 'dechire' | 'visage';

/**
 * How a comic shot is composed on screen.
 * - full    : the panel fills the frame (camera moves on it)
 * - split   : face cam + panel, stacked (vertical) or side by side (horizontal)
 * - pip     : panel full frame, face cam in a bubble
 * - grid    : several panels shown together (see Shot.group)
 * - page    : the whole page, spotlight + camera on the panel
 */
export type Layout = 'full' | 'split' | 'pip' | 'grid' | 'page';

export type CaptionPreset = 'tiktok' | 'comic' | 'clean' | 'impact' | 'cinema' | 'neon' | 'editorial';
export type CaptionAnim = 'none' | 'pop' | 'type' | 'words' | 'slide';

export interface Caption {
  text: string;
  preset: CaptionPreset;
  anim: CaptionAnim;
  /** 0 = top, 1 = bottom */
  y: number;
  size: number; // 0.5 – 2 multiplier
}

/** a circle, an arrow or a line drawn by hand on a detail of the page, when `said` is said (its last word) */
export interface Pointed { pageId: string; rect: Rect; form: 'cercle' | 'fleche' | 'trait'; said?: string; /** drawn by the user */ own?: true; /** seconds of the shot, for a video without a voice */ at?: number; /** the side an arrow comes from (radians), chosen by the user */ a?: number }
/** a mark as it is drawn: from `at` seconds of its shot, with this pen (page px); gone at `out` */
export interface Marked { form: Pointed['form']; rect: Rect; at: number; pen: number; a?: number; out?: number }
export interface CutoutPlan { kind: 'seule' | 'pile' | 'page'; rows: number[][][]; /** the row the voice talks about: the camera moves to it */ focus?: number;
  /** the panel or bubbles the voice talks about (x, y, w, h in page fractions): the camera moves to it */ box?: number[];
  /** a stack whose panels arrive one after another: rows past this one are not drawn yet */ upto?: number;
  /** where the subtitle goes (fraction of the height), chosen off the balloons by the Encyclopédie */ capY?: number;
  /** when each new row arrives, as fractions of the shot (in step with the voice) */ beats?: number[];
  /** the opening: each panel lands with a shock (scale, white flash, shake) */ slam?: boolean;
  /** a stack never wider than the frame: every panel whole, thin bands above and below rather than cropped sides */ whole?: boolean;
  /** rows up to this one are already on screen when the shot opens a video (part 2 starting inside a stack) */ from?: number;
  /** another page of the same issue (its name): the scene goes on there */ page?: string }

export interface Shot {
  id: string;
  /** null = title card */
  pageId: string | null;
  rect: Rect; // page pixels
  /** extra panels shown together with this one (grid layout) */
  group?: { pageId: string; rect: Rect }[];
  layout: Layout;
  /** cut from reading-order zones (unreliable panels) or a full-page splash */
  zone?: 'zones' | 'splash';
  /** timeline start, used when the project has a face-cam rush (overlay mode) */
  start?: number;
  duration: number;
  framing: Framing;
  motion: Motion;
  intensity: number; // 0..1
  transition: Transition; // transition INTO this shot
  transitionDur: number;
  /** settings of the transition (see engine/effects), defaults when absent */
  tp?: Record<string, number>;
  shake: number; // 0..1 impact shake at start
  /** steady drift: the camera moves at a constant speed (no ease), slowly, like comics channels */
  linear?: boolean;
  /** the whole panel stays framed (the Encyclopédie asked for it): no automatic travel along a long panel */
  keepFrame?: boolean;
  /** panels cut out of the page (Encyclopédie): one tall panel alone full frame ('seule'), rows of wide panels
   *  stacked edge to edge ('pile'), or the whole page ('page'); rects are fractions of the page [x, y, w, h] */
  cutout?: CutoutPlan;
  caption: Caption;
  nameTag?: string; /** written by « Noms des héros » (engine/heroNames) */ nameAuto?: true; // e.g. character name, shown as a lower third
  /** schema / timeline built from comic panels (title-card shots only) */
  diagram?: Diagram;
  titleBg?: string;
  /** what the panel shows/says: OCR of its balloons, AI description, characters */
  text?: string;
  desc?: string;
  /** what a local model saw in the panel (engine/seePanels): a clue for the matching, not checked, never shown in the video */
  seen?: string;
  chars?: string[];
  /** placed by the story matcher: the sentence it illustrates, confidence, alternatives (shot ids) */
  match?: { sentence: string; conf: number; alts: string[]; source: 'local' | 'google'; /** the AI that looked at the pages and chose (its name), what it saw, and the camera move it asks for */ by?: string; why?: string; move?: 'travel' | 'push' | 'open' | 'page' | 'tilt' | 'card'; /** the voice repeats what the balloon of this panel says */ quote?: true; /** which words of the balloon, and where they stand on the page (engine/readAlong) */ heard?: import('./engine/readAlong').Heard; /** the panel first chosen, to see at the export whether it was kept (engine/trust) */ first?: { pageId: string; rect: Rect }; /** other candidate panels, kept as page + frame (the panel shots themselves may not be in the edit) */ altPanels?: { pageId: string; rect: Rect; why: string }[] };
  /** details of the page a hand draws on when the voice says their words (engine/pointing) */
  point?: Pointed[];
  /** speech balloons inside the panel (page px), for the pop-in animation */
  balloons?: Rect[];
  /** camera path in page pixels (engine/camerapath): when set, it drives the camera */
  path?: { t: number; cx: number; cy: number; vw: number; hold?: number; ease?: 'smooth' | 'linear' | 'in' | 'out' }[];
  /** filmed inside the whole page (overlapping or irregular panels): no cut-out, the neighbours stay */
  shared?: boolean;
  /** the panels of the page sleep until the camera comes to them (engine/wake) */
  wake?: true;
  /** the last shot goes back to the opening picture (engine/loop): how many seconds it was held longer for that */
  back?: number;
  /** a page move chosen by the story: the whole page then the dive, or a slide to the next panel (engine/pageMoves) */
  inPage?: 'reveal' | 'travel';
  /** real outline of the panel (slanted gutters), page px: a non-destructive mask */
  shape?: { x: number; y: number }[];
  /** point of interest inside the panel (0..1 of rect): zooms aim here instead of the centre */
  focus?: { x: number; y: number };
  /** put on stage by engine/staging: the treatment, and the panel the shot is about (kept when the frame shows the whole page) */
  stage?: { /** the real cover, whose printed title comes off the paper (engine/coverShot) */ cover?: true; treat: 'travel' | 'push' | 'open' | 'page' | 'tilt' | 'card' | 'split' | 'stack'; aim: Rect; /** the panel asked for, when this idea goes on to the next one of the page */ asked?: Rect; /** after a panel on the whole screen it cannot glide out of it: how it came in otherwise (engine/alternate) */ came?: { transition: Transition; transitionDur: number }; /** the panel cut out on a plain dark ground: nothing of its page around it, the subtitles under it */ plain?: true; /** the side the panel comes from when it pushes the one before (engine/cases `wayTo`) */ way?: [number, number]; /** a strong moment: on the channel's ground the panel grows to the whole width */ full?: true; /** the face of the one who hears it, for the end of the sentence before (engine/reaction) */ react?: true; /** another style than the panel alone: face to face, stack, band on a look… (engine/mix) */ mix?: import('./engine/mix').Mix; /** what the picture does when the story asks for more (engine/moments) */ moment?: import('./engine/moments').Moment; /** the life bars of a fight on this shot (engine/fight) */ bars?: import('./engine/fight').Bars; /** its framing in the other shapes of video, kept when the format changes */ paths?: Partial<Record<Format, { r: Rect; path: import('./engine/camerapath').CamKey[]; mix?: import('./engine/mix').Mix }>> };
  /** the figure of a panel stands out while the camera travels in the page (engine/relief); null: flat, chosen by hand */
  relief?: import('./engine/relief').Relief | null;
  /** why the auto editor made this shot like this (shown in the live view) */
  why?: string;
  /** set by the auto editor; used by Forge Brain to learn from corrections */
  auto?: { duration: number; layout: Layout; motion: Motion; style: string };
  /** sound of this shot: automatic (transitions, impacts), none, or forced (storyboard / by hand) */
  sfx?: 'auto' | 'none' | 'impact' | 'whoosh';
  /** a sound of the pack the drawing itself makes (engine/cases): its file, where its strongest moment is, when in the shot (s), how loud */
  sound?: { id: string; at: number; t?: number; gain?: number };
  /** where the « lettreur » caption box sits on this shot (chosen by hand or by the optional AI look at the picture) */
  letterSpot?: 'tl' | 'tr' | 'bl' | 'br' | 'ml' | 'mr';
}

export type DiagramKind = 'timeline' | 'network' | 'versus' | 'ranking'
  // manim-style chart, and 3D scenes built from comic panels (three.js)
  | 'scale' | 'orbit' | 'cosmos' | 'tiers'
  // a quotation from the comics, with its source
  | 'quote'
  // an animated map: the camera travels from place to place, pins drop, the route draws
  | 'map'
  // drawn by the visual systems (engine/viz): real world map and globe, family tree, steps, curve, star system
  | 'world' | 'tree' | 'process' | 'chart' | 'stars';
/** kinds that only exist in the visual systems (no « encre » or « néon » version) */
export const DIAGRAM_VIZ: DiagramKind[] = ['world', 'tree', 'process', 'chart', 'stars'];
/** the four visual systems of the design system (engine/viz/tokens) */
export type VisualId = 'cinema' | 'documentaire' | 'science' | 'editorial';
/** how the elements of a scene arrive: one after the other, all together, or on the words of the voice (item.at) */
export type Reveal = 'cascade' | 'ensemble' | 'voix';
/** a later state of a scene: from `at` seconds the values change and one element takes the light */
export interface DiagramState { at: number; focus?: number; values?: number[] }
export interface VisualStyle { accent?: string; bg?: string; /** text size, 1 = the system's */ size?: number; texture?: boolean; /** set by the renderer: the whole system in the shades of this colour */ tones?: string }
export const DIAGRAM_3D: DiagramKind[] = ['orbit', 'cosmos', 'tiers'];
export interface DiagramItem { id: string; label: string; sub?: string; pageId?: string; rect?: Rect; /** position on the map (0..1 of the map image), for map diagrams */ x?: number; y?: number; /** place on Earth, for world maps */ lat?: number; lon?: number; /** when it appears (s from the start of the scene), with the « voix » reveal */ at?: number; /** word stamped on the picture (investigation wall) and when it lands, with the « voix » reveal */ stamp?: string; stampAt?: number }
/** how sure a relation is: shown differently so viewers can tell facts from opinions */
export type Certainty = 'source' | 'interpretation' | 'hypothese';
export type LinkKind = 'allie' | 'ennemi' | 'famille' | 'autre';
export interface DiagramLink { a: number; b: number; label?: string; status?: Certainty; kind?: LinkKind }
export interface Diagram { kind: DiagramKind; title: string; items: DiagramItem[]; links: DiagramLink[]; /** the map image (a page or a part of one), for map diagrams */ map?: { pageId: string; rect: Rect };
  /** drawn by this visual system; absent = the « encre » or « néon » drawing of before */
  visual?: VisualId; /** composition of the kind (engine/viz/compositions); absent = chosen from the content */ comp?: string; reveal?: Reveal; states?: DiagramState[]; style?: VisualStyle; /** where the information comes from, printed under the scene */ source?: string; /** unit of the figures */ unit?: string }

/** Effects on the face cam (need the person cut-out for the "behind me" ones). */
export type FxKind = 'textBehind' | 'panelBehind' | 'callout' | 'bgBlur' | 'bgHalftone' | 'chapter' | 'hook' | 'punch' | 'duo' | 'spot'
  // light, matter and impact over the whole picture (engine/cine)
  | 'cine';
export interface FxItem {
  id: string; kind: FxKind; start: number; duration: number;
  text?: string; color?: string; y?: number; size?: number;
  /** cinema effect and where it starts from (0..1 of the frame) */
  effect?: import('./engine/cine').CineId; x?: number;
  pageId?: string; rect?: Rect;
  /** shot the item belongs to (chapter cards): it starts with that shot wherever the shot moves */
  anchor?: string;
}

/**
 * OVERLAY TRACKS — pictures placed freely above the main track (B-roll):
 * a panel, an image or a video, at any time, on track 1..3 (higher on top).
 * Video overlays are silent (the voice and music lanes carry the sound).
 */
export type OverlayPlace = 'full' | 'pip' | 'top' | 'bottom' | 'left' | 'right' | 'free' | 'slider';
/** how an overlay comes in and goes out */
export type OverlayEnter = 'fade' | 'slide' | 'pop' | 'wipe';
/** a box in the frame, as shares of its width and height (0..1) */
export interface NBox { x: number; y: number; w: number; h: number }
export type OverlaySource =
  | { kind: 'panel'; pageId: string; rect: Rect }
  | { kind: 'image'; mediaId: string; name?: string }
  | { kind: 'video'; mediaId: string; name?: string; offset: number; sourceDuration: number; width: number; height: number };
export interface Overlay {
  id: string; track: number; start: number; duration: number;
  source: OverlaySource;
  place: OverlayPlace;
  /** slow push-in (1) or none (0): views only, the picture is never altered */
  zoom: number;
  fade: number;
  /** entrance and exit (fade when absent) */
  enter?: OverlayEnter;
  /** place 'free': where it sits, and where it ends (moves from box to boxEnd over its life) */
  box?: NBox;
  boxEnd?: NBox;
  /** id of the audio clip that carries the video's own sound (kept in step with the overlay) */
  soundClip?: string;
  /** picture-in-picture corner (top-right when absent), chosen where it hides the least drawing */
  corner?: 'tl' | 'tr' | 'ml' | 'mr' | 'bl' | 'br';
  /** picture-in-picture size (1 = readable default for its shape) */
  size?: number;
  /** a half: the main track moves into the other half (true when absent) instead of being covered */
  split?: boolean;
  /** placed by the auto edit (replaced by the next one), and why; any manual change makes it the user's */
  auto?: boolean;
  why?: string;
}

export type Grade = 'natural' | 'cinema' | 'warm' | 'punch' | 'noir';
export interface Look { grade: Grade; /** exposure, temperature, contrast, saturation, LUT of the whole picture (engine/grading) */ color?: import('./engine/grading').Grading; vignette: number; grain: number; cutout: boolean; handheld?: number; speedLines?: boolean; motionBlur?: boolean; chroma?: boolean; paper?: number; parallax?: boolean; /** the scenery behind a lifted character: redrawn by LaMa with a graphics card (auto), always, or a blur */ parallaxFill?: 'auto' | 'lama' | 'blur'; /** what lifts the character for the 2.5D: 'cutout' (BiRefNet silhouette, default with a graphics card) or 'depth' */ parallaxCut?: 'cutout' | 'depth'; balloonPop?: boolean; /** 'accent' (default): balloons always visible, a pop on their turn; 'reveal': hidden until their turn */ balloonMode?: 'accent' | 'reveal'; /** contrast-adaptive sharpening of comic frames, 0..1 (default 0.45) */ sharpen?: number }

export type AudioKind = 'music' | 'voice' | 'sfx';

export interface AudioClip {
  id: string;
  kind: AudioKind;
  name: string;
  mediaId: string;
  start: number; // timeline seconds
  offset: number; // seconds into source
  duration: number; // seconds used
  sourceDuration: number;
  volume: number; // 0..1.5
  fadeIn: number;
  fadeOut: number;
  /** transcript of a voice-over clip, times relative to the source file */
  words?: Word[];
  /** voice-over studio: the recording session and the script sentence this piece belongs to */
  rec?: string;
  sentence?: number;
  /** the original take, when this clip plays a repaired copy of it (plosives, rubbing) */
  repairedFrom?: string;
  /** speed of the voice (1.1 = 10 % faster, same pitch): the clip plays a copy of `spedFrom`, its times are the copy's */
  speed?: number;
  /** the take before the speed change, and what it was repaired from */
  spedFrom?: string;
  spedRepaired?: string;
}

/* ------------------------------------------------------- face-cam rush */

export interface Word { w: string; s: number; e: number; filler?: boolean; conf?: number }

type CutReason = 'silence' | 'hesitation' | 'filler' | 'retake' | 'manual';

export interface Cut { s: number; e: number; reason: CutReason; on: boolean; label?: string }

/** face position in the rush at a source time: centre (eyes) and width, normalised */
export interface FaceKey { t: number; x: number; y: number; s: number; /** a change of shot happens at this key: the framing jumps */ cut?: boolean }

export interface ARoll {
  mediaId: string;
  name: string;
  duration: number;
  width: number;
  height: number;
  /** focus point of the face, normalised 0..1, used for framing and zooms */
  focus: { x: number; y: number };
  /** detected face track (automatic framing); manual focus is used when absent */
  faceTrack?: FaceKey[];
  /** proposed cuts on the source (toggle `on` to apply) */
  cuts: Cut[];
  words: Word[];
  /** breaths in the voice (source seconds, length): where script sentences end when there is no transcript */
  pauses?: { t: number; d: number }[];
  transcriptSource?: 'whisper' | 'gemini' | 'manual' | 'ai';
  /** result of the reliability check (engine/transcriptCheck): an unreliable transcript is never used to cut */
  transcriptCheck?: { ok: boolean; reason?: string };
  /** jump-cut punch-in zooms */
  punchIn: number; // 0..1 strength (0 = off)
  /** slow push-in on long takes */
  drift: number; // 0..1
  volume: number;
  settings: RoughCutSettings;
}

export interface RoughCutSettings {
  threshold: number; // dB above noise floor treated as voice
  minSilence: number; // seconds
  padding: number; // seconds kept before/after speech
  hesitations: boolean;
  fillers: boolean;
  retakes: boolean;
}

export interface Subtitle { s: number; e: number; text: string; words: { w: string; s: number; e: number }[]; /** a new panel comes on screen with its first word: never read in one group with the words before */ cut?: boolean }

/** 'chaine' = the set drawn from the account's name (engine/ground) */
export type Background = 'blur' | 'color' | 'page' | 'halftone' | 'paper' | 'chaine';

export interface Project {
  id: string;
  /** rendering engine version the project was made with (reproducibility) */
  engine?: number;
  /** data layout version (lib/schema): migrations run from it on opening */
  schemaVersion?: number;
  name: string;
  format: Format;
  fps: number;
  background: Background;
  /** the panel being told alone in the frame (engine/alone): true = alternated with moves over the page where the
   *  story asks for one (engine/pageMoves), 'always' = never the page */
  alone?: boolean | 'always';
  bgColor: string;
  readingOrder: 'ltr' | 'rtl';
  ducking: boolean;
  duckLevel: number; // 0..1 gain for music under voice
  pages: Page[];
  shots: Shot[];
  audio: AudioClip[];
  aroll: ARoll | null;
  subtitles: Subtitle[];
  subtitleStyle: Omit<Caption, 'text'> & { on: boolean; maxWords: number; /** TikTok subtitles: no punctuation on screen (« » . , : ? …) */ noPunct?: boolean; /** names, concepts and figures in the accent colour */ keywords?: boolean; /** two sizes: the key word big, the rest small (engine/render drawTierCaption) */ tier?: boolean; /** « simple » (engine/simpleSubs): short chunks, white outlined type, the spoken word in the accent colour; « lettreur »: the voice lettered in a comic caption box, phrase by phrase (engine/lettering) */ mode?: 'classic' | 'lettreur' | 'simple' | 'vivant'; /** « vivant » (engine/livingSubs): the type family of the strong words */ type?: import('./engine/livingSubs').TypeVoice; /** always at the same height: Forge no longer moves the words off balloons and faces (engine/capPlace) */ fixed?: boolean; /** stressed words chosen by hand or by the optional AI pass, per phrase start (ms) */ stress?: Record<string, string[]> };
  defaultCaption: Omit<Caption, 'text'>;
  watermark: string;
  progressBar: boolean;
  /** moments noted while watching, to come back to (engine/marks) */
  marks?: { id: string; shot: string; at: number; from: 'tel' | 'forge' }[];
  accent: string;
  /** art direction (engine/styles): base direction, components borrowed from others, overrides */
  art?: { base: string; from?: Record<string, string>; accent?: string };
  /** look of title cards (engine/styles TitleStyle) */
  titleStyle?: string;
  /** look of diagrams and maps: 'encre' = printed comic (ink, halftone, captions), 'neon' = the earlier dark cards */
  diagramStyle?: 'encre' | 'neon';
  fx: FxItem[];
  /** the comic each panel comes from shown on screen (« Watchmen #3 »), engine/channelPro */
  sourceTag?: boolean;
  /** characters the user named once on a panel; Forge finds them on the other panels (engine/cast) */
  cast?: { name: string; pageId: string; rect: Rect }[];
  /** language of what the video says and shows (engine/lang); absent = French (projects made before) */
  lang?: 'fr' | 'en';
  /** the last 0.45 s melt into the first frame: the video loops on itself (engine/pro) */
  loopEnd?: boolean;
  /** music gain over time [seconds, gain] following the story (engine/pro musicCurve) */
  musicCurve?: [number, number][];
  /** « Case par case »: how often the picture itself reacts to the story (engine/moments): 0 never, 1 now and then (default), 2 more */
  moments?: 0 | 1 | 2;
  /** « Case par case »: only panels in their frame and on the whole screen (engine/alternate), or every effect; absent: simple for a story */
  effects?: 'simple' | 'riches';
  /** « Case par case »: true, Forge lays great moments (engine/grand) and, in a simple edit, panels that come alive between them; false, the user does not want them; absent: an edit made before they existed */
  grands?: boolean;
  /** those moments with a light laid over the drawing (flash, rays, sparks); absent: only the drawing moves (engine/grand `litUp`) */
  grandLight?: boolean;
  /** episode number in a series (series mode): numbered titles and publication text */
  episode?: number;
  /** the comment this video answers, shown while the first sentence is said (engine/notices) */
  reply?: { text: string; who?: string };
  /** where the end of the story is told: from a shot to another (absent: to the end), with a warning on screen (engine/notices) */
  spoiler?: { from: string; to?: string };
  /** the same words in the other language, under the subtitles (engine/twoLangs) */
  twoLangs?: import('./engine/twoLangs').TwoLangs;
  /** taken from a longer video: its name */
  short?: { of: string; title?: string };
  /** the project of the episode before this one */
  previous?: string;
  /** the last episode told again in front of this one (engine/recap): its seconds, where it comes from, the pages it brought */
  recap?: { d: number; from: string; name: string; pages: string[] };
  /** overlay tracks above the main track (absent in projects before schema 3) */
  overlays?: Overlay[];
  look: Look;
  /** background research on the comics (Google search grounding) */
  research?: { title: string; summary: string; characters: { name: string; aliases?: string[]; role?: string }[]; facts: string[]; sources?: string[] };
  /** optional script pasted by the user (narration text) */
  script?: string;
  /** the comics imported, from the card inside their archive (engine/comicInfo), by page source */
  comics?: Record<string, import('./engine/comicInfo').ComicCard>;
  /** comics the script comes from (Encyclopédie Comics: issue, pages, credits), listed in the publication text */
  comicSources?: { label: string; pages: number[]; writers?: string[]; artists?: string[] }[];
  /** Encyclopédie Comics: the page that proves each passage of the script (engine/sourceHints) */
  scriptCues?: import('./engine/sourceHints').ScriptCue[];
  /** the look the Encyclopédie chose for the series, applied over the creative profile's */
  scriptLook?: Partial<Look>;
  /** channel identity (colours, logo, intro/outro) */
  brand?: { bg?: string; ink?: string; logo?: string; /** the account's name on the networks */ name?: string; /** the set behind the panels (engine/ground) and its colour */ ground?: import('./engine/ground').GroundId; tint?: string; /** the video plays on several shades of its colour (engine/shades) */ shades?: boolean; /** the light behind the panels takes the colour of the panel */ follow?: boolean; /** the ground beats with the low end of the music */ pulse?: boolean; intro?: boolean; outro?: boolean; /** title cards before named covers (off by default: no chapters in the channel's videos) */ chapters?: boolean; /** character name banners at first mention (off by default) */ nameTags?: boolean };
  /** stressed moments of the voice (timeline seconds): slight punch-ins */
  emphasis?: number[];
  /** one of the two parts of a long video (engine/parts): the number goes in the publication text, never on screen */
  part?: { n: 1 | 2; of: 2 };
  /** the same video in the other language (engine/twin): the picture chosen for each sentence of the original */
  twin?: { from: string; fromName: string; picks: ({ pageId: string; rect: Rect } | null)[]; sentences: number };
  /** how the ideas are put on screen (engine/staging); absent: the classic finish */
  staging?: 'cases' | 'cinema' | 'percutant' | 'pose';
  /** the staging written in plain French, as last played on this edit (engine/sceneScript) */
  scene?: { v: number; text: string };
  /** how the first seconds are shown (engine/identity) */
  opening?: 'direct' | 'couverture' | 'page' | 'splash' | 'image' | 'detail' | 'fin' | 'question';
  /** a first shot too short to share its time: kept here while the opening stands in its place */
  openingUnder?: Shot;
  /** the opening Forge chose by itself; another `opening` was set by hand */
  autoOpening?: Project['opening'];
  /** the accent colour Forge took from the comic; another `accent` was set by hand */
  autoAccent?: string;
  /** what the staging leans towards for the whole video (engine/angle); absent: the staging alone */
  angle?: 'voyage' | 'intime' | 'revelation' | 'duel' | 'chronique' | 'tempete';
  /** the kind of video, set by hand; absent: read in the voice (engine/subject) */
  subject?: 'recit' | 'explication' | 'theorie' | 'portrait';
  /** « Trois versions » (engine/cuts): which version each part of the story comes from */
  takes?: { pick: ('calme' | 'nerveuse' | 'spectaculaire')[] };
  /** the characters' own voices when their balloon is read (engine/castVoice); absent: the narrator's */
  castVoices?: { on: boolean; /** by name; null = the narrator's */ by: Record<string, import('./engine/castVoice').CastVoice | null> };
  /** place sounds under the voice (engine/ambience); absent (older edits): none */
  ambience?: { on: boolean; volume?: number };
  /** automatic sound design: whooshes on transitions, impacts on splashes */
  autoSfx?: { on: boolean; volume: number; /** whooshes allowed per minute (creative profile) */ perMin?: number; /** 'real' recorded CC0 sounds (default) or the synthesised ones */ pack?: 'real' | 'synth'; /** tonic of the music (0 = C): the heavy hits are played in tune with it */ key?: number };
  /** sound engine: voice clean-up and loudness target of the export (LUFS, null = untouched) */
  mix?: { voiceClean: boolean; target: number | null; /** adaptive noise reduction of the voice (engine/denoise) */ denoise?: 'off' | 'auto' | 'light' | 'strong'; /** radio = broadcast chain computed on the take; natural = light live chain */ voice?: 'radio' | 'natural' | 'off'; /** lav = lavalier on the chest (DJI Mic…): the radio chain's EQ puts back presence and body (engine/voicepro toneEq) */ mic?: 'studio' | 'lav'; /** the radio voice taken further (engine/radio): tone tuned on this voice, silence between phrases, warmth and density */ rich?: boolean; /** with it, a very quiet and constant air where no music fills the silence between the phrases (engine/roomTone) */ air?: boolean; /** another voice, to stay anonymous (engine/disguise); the take itself is never changed */ disguise?: 'naturelle' | 'masquee' | 'grave'; /** the speaker's own correction (engine/voiceMatch), measured on a take: gain per band, dB */ voiceEq?: { f: number; g: number }[]; /** the bands the music lowers while the voice speaks (engine/voiceRoom), measured on this voice and this music */ room?: import('./engine/voiceRoom').Room[] };
  /** creative direction profile used by the last auto edit */
  /** display time ranges by kind of image (seconds), used by the review: simple, panel, page, reveal */
  holds?: { simple: readonly [number, number]; panel: readonly [number, number]; page: readonly [number, number]; reveal: readonly [number, number] };
  /** rhythm taken from a video the user analysed (engine/watch): shot lengths in seconds, followed by the auto edit */
  rhythm?: { name: string; mid: number; short: number; long: number; open: number };
  /** panels the user picked by hand for a sentence: kept by every later auto edit (engine/corrections) */
  fixes?: import('./engine/corrections').Fix[];
  /** what the user's own Claude decided for each sentence (engine/directed) */
  directed?: import('./engine/directed').Directed[];
  /** storyboard: the plan of the video sentence by sentence, edited before the auto edit (engine/storyboard) */
  storyboard?: import('./engine/storyboard').Board;
  /** production management (studio): where the video stands, its checklist, notes */
  production?: {
    status: 'idee' | 'script' | 'tournage' | 'montage' | 'finition' | 'publie';
    tasks: { id: string; text: string; done: boolean; phase?: 'idee' | 'script' | 'tournage' | 'montage' | 'finition' | 'publie' }[];
    notes?: string;
    createdAt: string;
    /** template the project was created from */
    template?: string;
  };
  direction?: { profile: string; /** editorial sequences chosen by the creative director (engine/director) */ sequences?: { type: string; treatment: string; label: string; from: number; to: number; start: number }[] };
}

export type Selection =
  | { kind: 'shot'; id: string }
  | { kind: 'audio'; id: string }
  | { kind: 'page'; id: string }
  | { kind: 'aroll' }
  | { kind: 'fx'; id: string }
  | { kind: 'overlay'; id: string }
  | null;

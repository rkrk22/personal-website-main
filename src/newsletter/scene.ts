import { z } from "zod";
import defaultEnvelope from "./default-envelope.json";

/*
 * Envelope content lives in JSON (default-envelope.json, editor drafts, exports).
 * This file only describes and validates that data; interaction code lives in
 * Experience.tsx and the editor in Editor.tsx.
 */

export const KINDS = [
  "letter",
  "note",
  "card",
  "image",
  "drawing",
  "sticker",
  "ticket",
  "video",
] as const;
export const INTERACTIONS = ["read", "unfold", "flip", "scratch", "none"] as const;
export const TEXTURES = ["plain", "laid", "lined", "grid", "kraft", "none"] as const;
export const EDGES = ["straight", "deckle", "torn", "stamp", "ticket", "diecut", "round"] as const;
export const FONTS = ["serif", "hand", "mono", "sans"] as const;
export const ARTS = ["none", "sketch", "mushroom", "savepoint", "leaf"] as const;
export const SURFACES = ["white", "linen", "wood", "kraft", "felt"] as const;
export const SEALS = ["sticker", "wax"] as const;
export const LINERS = ["stripes", "dots", "botanical", "plain"] as const;

export type Kind = (typeof KINDS)[number];
export type Interaction = (typeof INTERACTIONS)[number];

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const text = (max: number) => z.string().max(max);
const num = (min: number, max: number) => z.number().finite().min(min).max(max);

/** Uploaded images: local editor asset, a published file, or an embedded data URL (exports). */
export const IMAGE_SRC =
  /^(asset:[a-z0-9-]{1,64}|\/envelope-assets\/[a-z0-9-]{1,64}\.(png|jpe?g|webp|gif)|data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+)$/;

/** A picture placed on a sheet: centre and width in % of the sheet. */
const picSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  image: z.string().max(20_000_000).regex(IMAGE_SRC),
  x: num(-20, 120),
  y: num(-20, 120),
  w: num(4, 160),
  /** height / width of the picture itself */
  ratio: num(0.05, 20),
  r: num(-180, 180),
});

const itemSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  kind: z.enum(KINDS),
  interaction: z.enum(INTERACTIONS),
  /** Small line above a letter's title; empty hides it, missing means the default. */
  kicker: text(80).optional(),
  title: text(200),
  body: text(6000),
  back: text(2000),
  signature: text(120),
  caption: text(200),
  image: z.string().max(20_000_000).regex(IMAGE_SRC).optional(),
  /** Video cards: where "watch" leads (YouTube, Vimeo or any page). */
  link: text(500).optional(),
  /** How many parts a folding sheet folds into; missing means "by its height". */
  folds: z.number().int().min(2).max(10).optional(),
  /** Drawing paper: how strong its grain is (0–1) and how coarse (1 = normal). */
  grain: num(0, 1).optional(),
  grainSize: num(0.3, 3).optional(),
  /** Text size multiplier. */
  textScale: num(0.5, 2).optional(),
  /** Extra pictures placed freely on a card, letter or note. */
  pics: z.array(picSchema).max(16).optional(),
  art: z.enum(ARTS),
  paper: color,
  ink: color,
  texture: z.enum(TEXTURES),
  edge: z.enum(EDGES),
  font: z.enum(FONTS),
  tape: z.boolean(),
  /** Size in envelope units (the envelope is 440 × 290 units). */
  w: num(30, 700),
  h: num(30, 8000),
  /** Height follows the text (letters, notes, cards); false = fixed height. */
  autoH: z.boolean().optional(),
  /** Resting place on the table: centre in % of the table, rotation in degrees. */
  x: num(0, 100),
  y: num(0, 100),
  r: num(-180, 180),
  scale: num(0.3, 2.5),
  /** Place inside the envelope, in units from the envelope centre. */
  inX: num(-260, 260),
  inY: num(-220, 220),
  inR: num(-45, 45),
  /** Reveal order: lower comes out first. */
  order: z.number().int().min(0).max(999),
  /** Stacking on the table: higher sits on top. */
  layer: z.number().int().min(0).max(999),
});

const sceneSchema = z
  .object({
    version: z.literal(2),
    title: text(120),
    issue: text(120),
    surface: z.enum(SURFACES),
    surfaceColor: color,
    envelope: z.object({
      color,
      ink: color,
      liner: z.enum(LINERS),
      linerColor: color,
      seal: z.enum(SEALS).default("sticker"),
      sealColor: color,
      sealMark: text(3),
      sealImage: z.string().max(20_000_000).regex(IMAGE_SRC).optional(),
      to: text(160),
      from: text(160),
      /** Red rubber stamp on the back; empty hides it. */
      rubber: text(60).optional(),
      /** Round postmark: text around the ring and in the middle. */
      postmark: text(40).optional(),
      postmarkNo: text(6).optional(),
      /** Small line under the postage stamp picture. */
      stampText: text(20).optional(),
    }),
    items: z.array(itemSchema).max(60),
  })
  .superRefine((s, ctx) => {
    const ids = new Set<string>();
    for (const item of s.items) {
      if (ids.has(item.id)) ctx.addIssue({ code: "custom", message: `Повтор id: ${item.id}` });
      ids.add(item.id);
    }
  });

export type Item = z.infer<typeof itemSchema>;
export type Pic = z.infer<typeof picSchema>;
/** Kinds whose height can follow their text. */
export const AUTO_H_KINDS: readonly string[] = ["card", "letter", "note", "video"];
export const isAutoH = (item: Item) => AUTO_H_KINDS.includes(item.kind) && item.autoH !== false;
/** Kinds that can carry freely placed pictures. */
export const PIC_KINDS: readonly string[] = ["card", "letter", "note"];
export type Scene = z.infer<typeof sceneSchema>;

export function parseScene(value: unknown): Scene {
  const result = sceneSchema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(
      `Этот файл не похож на конверт (${issue.path.join(".") || "файл"}: ${issue.message}).`,
    );
  }
  return structuredClone(result.data);
}

export const initialScene: Scene = parseScene(defaultEnvelope);

/** Envelope size in units. Everything else is measured against it. */
export const ENV_W = 440;
export const ENV_H = 290;

/** Pixels per unit for a stage of the given size. Shared by the page and the editor. */
export function unitFor(width: number, height: number) {
  const fit = Math.min((width * 0.8) / ENV_W, (height * 0.44) / ENV_H);
  return Math.max(0.5, Math.min(1.3, fit));
}

export const isFolding = (item: Item) => item.interaction === "unfold";

/** Parts a folding sheet folds into: set by hand, or more for a tall sheet. */
export function foldCount(item: Item) {
  if (item.folds) return item.folds;
  return Math.min(10, Math.max(2, Math.ceil(item.h / (item.w * 0.8))));
}

/** Footprint of an item in units for its current state (a folded sheet is one part tall). */
export function footprint(item: Item, state: { folded?: boolean } = {}) {
  const folded = isFolding(item) && state.folded !== false;
  return {
    w: item.w * item.scale,
    h: (folded ? item.h / foldCount(item) : item.h) * item.scale,
  };
}

const TEMPLATES: Record<Kind, Partial<Item>> = {
  letter: {
    interaction: "unfold",
    title: "Привет!",
    body: "Напиши здесь письмо.",
    signature: "Руслан",
    paper: "#fbf5e8",
    ink: "#3b2f2a",
    texture: "laid",
    edge: "deckle",
    font: "serif",
    w: 320,
    h: 420,
  },
  note: {
    interaction: "read",
    title: "",
    body: "Маленькая мысль…",
    paper: "#f6e7b4",
    ink: "#2d3a5c",
    texture: "lined",
    edge: "torn",
    font: "hand",
    w: 200,
    h: 220,
  },
  card: {
    interaction: "flip",
    title: "Карточка",
    body: "Текст на лицевой стороне.",
    back: "А это обратная сторона.",
    paper: "#e8dcc4",
    ink: "#2f2a24",
    texture: "grid",
    edge: "straight",
    font: "mono",
    w: 260,
    h: 180,
  },
  image: {
    interaction: "read",
    title: "Рисунок",
    caption: "подпись карандашом",
    art: "sketch",
    paper: "#f4f0e6",
    ink: "#4a4038",
    texture: "plain",
    edge: "straight",
    font: "hand",
    tape: true,
    w: 240,
    h: 280,
  },
  sticker: {
    interaction: "read",
    title: "Стикер",
    art: "mushroom",
    paper: "#ffffff",
    ink: "#3a2f28",
    texture: "none",
    edge: "diecut",
    font: "hand",
    w: 110,
    h: 120,
  },
  ticket: {
    interaction: "scratch",
    title: "Студийная лотерея",
    body: "Сотри серебро монеткой",
    back: "Секрет!",
    paper: "#f3d9c6",
    ink: "#6b2b26",
    texture: "plain",
    edge: "ticket",
    font: "serif",
    w: 250,
    h: 120,
  },
  drawing: {
    interaction: "read",
    title: "Рисунок",
    caption: "",
    paper: "#f3efe6",
    ink: "#55524c",
    texture: "plain",
    edge: "deckle",
    font: "hand",
    w: 300,
    h: 230,
  },
  video: {
    interaction: "read",
    title: "Название видео",
    body: "Пара слов о том, почему стоит посмотреть.",
    caption: "",
    link: "",
    paper: "#1d1b1a",
    ink: "#f4ead8",
    texture: "plain",
    edge: "straight",
    font: "sans",
    w: 240,
    h: 330,
  },
};

export const DEFAULT_VIDEO_KICKER = "что посмотреть";

/** Height of a drawing sheet for a scan of this height/width ratio (margins + caption). */
export const drawingHeight = (w: number, ratio: number) => Math.round(w * 0.84 * ratio + w * 0.24);

/** Where a video link leads, and a YouTube cover for it when there is one. */
export function videoInfo(link: string | undefined) {
  const raw = (link ?? "").trim();
  if (!raw) return { href: "" };
  const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const yt =
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i.exec(
      href,
    )?.[1];
  return {
    href,
    cover: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : undefined,
  };
}

export const DEFAULT_KICKER = "письмо из студии";
export const ENVELOPE_TEXT_DEFAULTS = {
  rubber: "хрупко · внутри идеи",
  postmark: "СТУДИЯ · ДЕКАБРЬ · 2026",
  postmarkNo: "№1",
  stampText: "ПОЧТА · 1",
};

export function makeItem(kind: Kind, scene: Scene, extra: Partial<Item> = {}): Item {
  const id = `${kind}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    kind,
    interaction: "read",
    title: "",
    body: "",
    back: "",
    signature: "",
    caption: "",
    art: "none",
    paper: "#fbf5e8",
    ink: "#3b2f2a",
    texture: "plain",
    edge: "straight",
    font: "serif",
    tape: false,
    w: 240,
    h: 200,
    x: 50,
    y: 50,
    r: Math.round((Math.random() - 0.5) * 16),
    scale: 1,
    inX: Math.round((Math.random() - 0.5) * 80),
    inY: 20,
    inR: Math.round((Math.random() - 0.5) * 8),
    order: Math.max(-1, ...scene.items.map((i) => i.order)) + 1,
    layer: Math.max(0, ...scene.items.map((i) => i.layer)) + 1,
    ...TEMPLATES[kind],
    ...extra,
  };
}

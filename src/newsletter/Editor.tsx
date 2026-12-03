import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import "./editor.css";
import {
  blobToDataUrl,
  clearDraft,
  dataUrlToBlob,
  getAsset,
  importImageFile,
  loadDraft,
  aliasImage,
  newAssetId,
  putAsset,
  saveDraft,
  useImage,
} from "./assets";
import { Envelope } from "./Envelope";
import { Experience } from "./Experience";
import { ItemView } from "./ItemView";
import { EditTextCtx } from "./editText";
import type { TextField } from "./editText";
import type { Item, Kind, Pic, Scene } from "./scene";
import {
  AUTO_H_KINDS,
  isAutoH,
  DEFAULT_KICKER,
  DEFAULT_VIDEO_KICKER,
  ENVELOPE_TEXT_DEFAULTS,
  drawingHeight,
  foldCount,
  PIC_KINDS,
  footprint,
  ARTS,
  EDGES,
  FONTS,
  INTERACTIONS,
  KINDS,
  LINERS,
  SEALS,
  SURFACES,
  TEXTURES,
  initialScene,
  makeItem,
  parseScene,
  unitFor,
} from "./scene";

/* A small scene editor for envelopes. Local only: it is never part of the production build. */

const KIND_NAMES: Record<Kind, string> = {
  letter: "Письмо",
  note: "Записка",
  card: "Карточка",
  image: "Картинка / скан",
  sticker: "Стикер",
  ticket: "Лотерейный билет",
  video: "Видео",
  drawing: "Рисунок",
};
const INTERACTION_NAMES: Record<string, string> = {
  read: "Рассмотреть поближе",
  unfold: "Сложено пополам — развернуть",
  flip: "Перевернуть (есть оборот)",
  scratch: "Стереть защитный слой",
  none: "Просто лежит на столе",
};
const TEXTURE_NAMES: Record<string, string> = {
  plain: "Гладкая",
  laid: "Верже",
  lined: "В линейку",
  grid: "В клетку",
  kraft: "Крафт",
  none: "Без бумаги (прозрачно)",
};
const EDGE_NAMES: Record<string, string> = {
  straight: "Ровный",
  deckle: "Рваный край (деколь)",
  torn: "Вырван из блокнота",
  stamp: "Перфорация (марка)",
  ticket: "Билет с вырезами",
  diecut: "Вырубка (стикер)",
  round: "Круглый",
};
const FONT_NAMES: Record<string, string> = {
  serif: "Антиква",
  hand: "От руки",
  mono: "Печатная машинка",
  sans: "Гротеск",
};
const ART_NAMES: Record<string, string> = {
  none: "—",
  sketch: "Набросок домика",
  mushroom: "Мухомор",
  savepoint: "Точка сохранения",
  leaf: "Листок",
};
const SURFACE_NAMES: Record<string, string> = {
  white: "Белый, как сайт",
  linen: "Лён",
  wood: "Дерево",
  kraft: "Крафт",
  felt: "Сукно",
};
const LINER_NAMES: Record<string, string> = {
  stripes: "Полоски",
  dots: "Горошек",
  botanical: "Веточки",
  plain: "Однотонная",
};

const DEVICES = {
  desktop: { W: 1440, H: 860, name: "Компьютер" },
  phone: { W: 390, H: 780, name: "Телефон" },
};

type Mode = "table" | "inside";
type Gesture =
  | { type: "move"; id: string; sx: number; sy: number; a: number; b: number }
  | { type: "rotate"; id: string; cx: number; cy: number }
  | {
      type: "scale";
      id: string;
      cx: number;
      cy: number;
      d0: number;
      s0: number;
    };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const round = (v: number, step = 0.1) => Math.round(v / step) * step;

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function inlineImages(scene: Scene): Promise<Scene> {
  const copy = structuredClone(scene);
  const seal = { image: copy.envelope.sealImage };
  for (const item of [...copy.items, ...copy.items.flatMap((i) => i.pics ?? []), seal]) {
    if (!item.image || item.image.startsWith("data:")) continue;
    if (item.image.startsWith("asset:")) {
      const blob = await getAsset(item.image.slice(6));
      (item as { image?: string }).image = blob ? await blobToDataUrl(blob) : undefined;
    } else {
      const res = await fetch(item.image);
      (item as { image?: string }).image = res.ok
        ? await blobToDataUrl(await res.blob())
        : undefined;
    }
  }
  for (const i of copy.items) if (i.pics) i.pics = i.pics.filter((p) => p.image);
  copy.envelope.sealImage = seal.image;
  return copy;
}

async function storeInlineImages(raw: unknown): Promise<unknown> {
  const s = raw as {
    items?: { image?: unknown; pics?: { image?: unknown }[] }[];
    envelope?: { sealImage?: unknown };
  };
  const seal = { image: s?.envelope?.sealImage };
  const items = s?.items ?? [];
  for (const item of [...items, ...items.flatMap((i) => i.pics ?? []), seal]) {
    if (
      typeof item.image === "string" &&
      /^data:image\/(png|jpeg|webp|gif);base64,/.test(item.image)
    ) {
      const id = newAssetId();
      await putAsset(id, await dataUrlToBlob(item.image));
      item.image = `asset:${id}`;
    }
  }
  if (s?.envelope) s.envelope.sealImage = seal.image;
  return s;
}

/** A sheet with its placed pictures: drag a picture to move it, its corner to resize. */
function PicPlacer({
  item,
  selected,
  onSelect,
  onMove,
  onText,
  onDropFiles,
  width,
}: {
  item: Item;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, p: Partial<Pic>) => void;
  onText: (field: TextField, value: string) => void;
  /** Image files dropped onto the sheet, with the drop point in % of the sheet. */
  onDropFiles?: (files: File[], at: { x: number; y: number }) => void;
  /** Fixed on-screen width (the large view); otherwise it fits a small box. */
  width?: number;
}) {
  const W = width ?? Math.min(300, Math.max(220, (400 * item.w) / item.h));
  const k = W / item.w;
  const H = item.h * k;
  const [dropping, setDropping] = useState(false);
  const isFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");
  function start(e: React.PointerEvent, pic: Pic, mode: "move" | "size") {
    e.preventDefault();
    e.stopPropagation();
    onSelect(pic.id);
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX;
    const sy = e.clientY;
    const from = { ...pic };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (mode === "move")
        onMove(pic.id, {
          x: Math.round(clamp(from.x + (dx / W) * 100, -20, 120) * 10) / 10,
          y: Math.round(clamp(from.y + (dy / H) * 100, -20, 120) * 10) / 10,
        });
      else
        onMove(pic.id, {
          w: Math.round(clamp(from.w + ((dx + dy) / W) * 100, 4, 160) * 10) / 10,
        });
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }
  return (
    <div
      className={`ed-placer wide ${dropping ? "is-drop" : ""}`}
      style={{ width: W, height: H }}
      onPointerDown={() => onSelect(null)}
      onDragOver={(e) => {
        if (!onDropFiles || !isFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!onDropFiles || !isFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
        if (!files.length) return;
        const b = e.currentTarget.getBoundingClientRect();
        onDropFiles(files, {
          x: clamp(((e.clientX - b.left) / b.width) * 100, 0, 100),
          y: clamp(((e.clientY - b.top) / b.height) * 100, 0, 100),
        });
      }}
    >
      <EditTextCtx.Provider value={onText}>
        <ItemView item={item} u={k} state={{ folded: false }} />
      </EditTextCtx.Provider>
      <div className="ed-placer-over">
        {(item.pics ?? []).map((p) => (
          <div
            key={p.id}
            className={`ed-pic-box ${p.id === selected ? "is-sel" : ""}`}
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              width: `${p.w}%`,
              height: `${(p.w * p.ratio * W) / H}%`,
              transform: `translate(-50%, -50%) rotate(${p.r}deg)`,
            }}
            onPointerDown={(e) => start(e, p, "move")}
          >
            {p.id === selected && (
              <span className="ed-pic-size" onPointerDown={(e) => start(e, p, "size")} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Renders text sheets off-screen at 1 px per unit with almost no height, so
 * their content overflows and scrollHeight tells how tall the text really is.
 */
function useTextHeights(items: Item[], onMeasured: (heights: Record<string, number>) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onMeasured);
  useEffect(() => {
    cb.current = onMeasured;
  });
  const auto = items.filter(isAutoH);
  const key = JSON.stringify(
    auto.map((i) => [
      i.id,
      i.w,
      i.kind,
      i.title,
      i.body,
      i.signature,
      i.caption,
      i.kicker,
      i.font,
      i.textScale,
      i.image,
    ]),
  );
  useLayoutEffect(() => {
    let live = true;
    const measure = () => {
      if (!live || !ref.current) return;
      const out: Record<string, number> = {};
      ref.current.querySelectorAll<HTMLElement>("[data-measure]").forEach((n) => {
        const inner = n.querySelector<HTMLElement>(".face-inner");
        if (inner) out[n.dataset.measure!] = inner.scrollHeight;
      });
      cb.current(out);
    };
    measure();
    void document.fonts?.ready.then(measure);
    return () => {
      live = false;
    };
  }, [key]);
  const node = (
    <div className="ed-measure" ref={ref} aria-hidden="true">
      {auto.map((i) => (
        <div key={i.id} data-measure={i.id}>
          <ItemView item={{ ...i, h: 40, interaction: "read", pics: [] }} u={1} />
        </div>
      ))}
    </div>
  );
  return node;
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`ed-field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="ed-field ed-slider">
      <span>
        {label} <output>{Math.round(value * 100) / 100}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}

function Select<T extends string>({
  label,
  value,
  options,
  names,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  names: Record<string, string>;
  onChange: (v: T) => void;
}) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {names[o] ?? o}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** The sheet at a comfortable size, to write on and arrange pictures. */
function BigSheet({
  item,
  picSel,
  onSelect,
  onMove,
  onText,
  onTextScale,
  onAddPic,
  onDropFiles,
  onClose,
  children,
}: {
  item: Item;
  picSel: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, p: Partial<Pic>) => void;
  onText: (field: TextField, value: string) => void;
  onTextScale: (v: number) => void;
  onAddPic: () => void;
  onDropFiles: (files: File[], at: { x: number; y: number }) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => {
    const r = () => setVw(window.innerWidth);
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("resize", r);
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("resize", r);
      window.removeEventListener("keydown", k);
    };
  }, [onClose]);
  const width = Math.round(Math.min(760, vw - 64, Math.max(item.w * 1.6, 520)));
  return (
    <div
      className="ed-big"
      role="dialog"
      aria-label="Лист крупно"
      onPointerDown={() => onSelect(null)}
      // a file dropped beside the sheet must not open in the browser tab
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <div className="ed-big-bar" onPointerDown={(e) => e.stopPropagation()}>
        <span className="ed-big-title">{item.title || "Лист"}</span>
        <label className="ed-big-scale">
          Размер текста
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            value={item.textScale ?? 1}
            onChange={(e) => onTextScale(Number(e.target.value))}
          />
        </label>
        <span className="ed-big-tip">или перетащи картинки из папки на лист</span>
        <button type="button" onClick={onAddPic}>
          + Картинка
        </button>
        <button type="button" className="ed-big-done" onClick={onClose}>
          Готово
        </button>
      </div>
      <div className="ed-big-scroll">
        <PicPlacer
          item={item}
          selected={picSel}
          onSelect={onSelect}
          onMove={onMove}
          onText={onText}
          onDropFiles={onDropFiles}
          width={width}
        />
      </div>
      {children && (
        <div className="ed-big-tools" onPointerDown={(e) => e.stopPropagation()}>
          <h3>Картинка</h3>
          {children}
        </div>
      )}
    </div>
  );
}

/** 754 → "12:34", 3725 → "1:02:05" */
function formatDuration(total: number) {
  const t = Math.round(total);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** "0" while the browser's draft has changes not yet written to the project. */
const IN_PROJECT = "envelope-draft-in-project";

function Thumb({ src }: { src?: string }) {
  const url = useImage(src);
  return url ? <img className="ed-thumb" src={url} alt="" /> : null;
}

export default function Editor({ onExit }: { onExit: () => void }) {
  const [scene, setScene] = useState<Scene | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [picSel, setPicSel] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const [mode, setMode] = useState<Mode>("table");
  const [device, setDevice] = useState<keyof typeof DEVICES>("desktop");
  const [unfolded, setUnfolded] = useState(false);
  const [preview, setPreview] = useState(0);
  const [status, setStatus] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saveTimer = useRef(0);
  function markSaved(ok: boolean) {
    setSaveState(ok ? "saved" : "error");
    clearTimeout(saveTimer.current);
    if (ok) saveTimer.current = window.setTimeout(() => setSaveState("idle"), 2200);
  }
  const [listTab, setListTab] = useState<"layers" | "order">("layers");
  const [fit, setFit] = useState(0.5);
  const canvasRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const uploadKind = useRef<Kind | "replace" | "seal" | "pic" | "pic-replace">("image");

  const dev = DEVICES[device];
  const u = unitFor(dev.W, dev.H);

  // load the draft (or the published envelope)
  useEffect(() => {
    loadDraft()
      .then((d) => {
        // the project file wins when this draft already went into it — the file
        // may have been changed since (for example, pictures recompressed)
        if (!d || localStorage.getItem(IN_PROJECT) !== "0")
          return setScene(structuredClone(initialScene));
        try {
          setScene(parseScene(d));
          setStatus("Открыт черновик из этого браузера");
        } catch {
          setScene(structuredClone(initialScene));
          setStatus("Черновик был повреждён — открыт опубликованный конверт");
        }
      })
      .catch(() => setScene(structuredClone(initialScene)));
  }, []);

  // autosave: every change goes to this browser's draft and straight into the
  // project file (src/newsletter/default-envelope.json + public/envelope-assets)
  const savedJson = useRef(JSON.stringify(initialScene));
  const saving = useRef(false);
  const latest = useRef<Scene | null>(null);
  useEffect(() => {
    latest.current = scene;
    if (!scene) return;
    const json = JSON.stringify(scene);
    if (json === savedJson.current) return;
    const t = setTimeout(async () => {
      if (saving.current) return;
      saving.current = true;
      setSaveState("saving");
      try {
        localStorage.setItem(IN_PROJECT, "0");
        await saveDraft(scene);
        const saved = await saveToProject(scene);
        localStorage.setItem(IN_PROJECT, "1");
        savedJson.current = JSON.stringify(saved);
        // uploads come back as /envelope-assets/… paths
        if (savedJson.current !== json && latest.current === scene) setScene(saved);
        markSaved(true);
        setStatus(
          `Сохранено в проект · ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`,
        );
      } catch (e) {
        markSaved(false);
        setStatus(`Не удалось сохранить: ${e instanceof Error ? e.message : e}`);
      } finally {
        saving.current = false;
        // edits made while saving: run once more
        const now = latest.current;
        if (now && now !== scene && JSON.stringify(now) !== savedJson.current)
          setScene((x) => (x ? { ...x } : x));
      }
    }, 600);
    return () => clearTimeout(t);
  }, [scene]);

  // sheets whose height follows their text
  const measurer = useTextHeights(scene?.items ?? [], (heights) => {
    const fix: Record<string, number> = {};
    for (const it of scene?.items ?? []) {
      if (!isAutoH(it) || heights[it.id] == null) continue;
      const need = Math.round(Math.max(heights[it.id] + 6, it.w * 0.45, 60));
      if (Math.abs(need - it.h) > 1) fix[it.id] = need;
    }
    if (Object.keys(fix).length)
      update((s) => ({
        ...s,
        items: s.items.map((i) => (fix[i.id] ? { ...i, h: fix[i.id] } : i)),
      }));
  });

  const ready = scene !== null;
  // fit the virtual screen into the canvas
  useEffect(() => {
    const node = canvasRef.current;
    if (!node) return;
    const measure = () =>
      setFit(Math.min((node.clientWidth - 32) / dev.W, (node.clientHeight - 32) / dev.H));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [dev.W, dev.H, ready]);

  const item = scene?.items.find((i) => i.id === selected) ?? null;
  const byLayer = useMemo(
    () => [...(scene?.items ?? [])].sort((a, b) => b.layer - a.layer),
    [scene],
  );
  const byOrder = useMemo(
    () => [...(scene?.items ?? [])].sort((a, b) => a.order - b.order),
    [scene],
  );

  function update(fn: (s: Scene) => Scene) {
    setScene((s) => (s ? fn(structuredClone(s)) : s));
  }
  function patchPic(itemId: string, picId: string, p: Partial<Pic>) {
    update((s) => ({
      ...s,
      items: s.items.map((i) =>
        i.id === itemId
          ? { ...i, pics: (i.pics ?? []).map((q) => (q.id === picId ? { ...q, ...p } : q)) }
          : i,
      ),
    }));
  }
  function movePic(itemId: string, picId: string, dir: 1 | -1) {
    update((s) => ({
      ...s,
      items: s.items.map((i) => {
        if (i.id !== itemId || !i.pics) return i;
        const pics = [...i.pics];
        const at = pics.findIndex((q) => q.id === picId);
        const to = at + dir;
        if (at < 0 || to < 0 || to >= pics.length) return i;
        [pics[at], pics[to]] = [pics[to], pics[at]];
        return { ...i, pics };
      }),
    }));
  }
  // a pasted YouTube / Vimeo link fills in the length (and the title, if it's still the default)
  const metaTimers = useRef<Record<string, number>>({});
  function fetchVideoMeta(id: string, link: string) {
    clearTimeout(metaTimers.current[id]);
    if (!/youtu\.?be|vimeo\.com/i.test(link)) return;
    metaTimers.current[id] = window.setTimeout(async () => {
      try {
        setStatus("Узнаю длительность видео…");
        const r = await fetch(`/__video-meta?url=${encodeURIComponent(link)}`);
        const m = (await r.json()) as { ok: boolean; duration?: number; title?: string };
        const fill: Partial<Item> = {};
        if (m.duration) fill.caption = formatDuration(m.duration);
        const cur = latest.current?.items.find((i) => i.id === id);
        if (m.title && cur && (!cur.title.trim() || cur.title === "Название видео"))
          fill.title = m.title.slice(0, 200);
        if (Object.keys(fill).length) patch(id, fill);
        setStatus(
          m.duration
            ? `Длительность видео: ${formatDuration(m.duration)}`
            : "Не получилось узнать длительность — впиши её сам",
        );
      } catch {
        setStatus("Не получилось узнать длительность — впиши её сам");
      }
    }, 500);
  }

  // videos added before this existed: look their length up once the editor opens
  const metaChecked = useRef(false);
  useEffect(() => {
    if (!scene || metaChecked.current) return;
    metaChecked.current = true;
    for (const it of scene.items)
      if (it.kind === "video" && it.link && (!it.caption || it.caption === "12:34"))
        fetchVideoMeta(it.id, it.link);
  });

  function patch(id: string, p: Partial<Item>) {
    update((s) => ({
      ...s,
      items: s.items.map((i) => (i.id === id ? { ...i, ...p } : i)),
    }));
  }
  function add(kind: Kind, extra: Partial<Item> = {}) {
    if (!scene) return;
    const it = makeItem(kind, scene, {
      x: 40 + Math.random() * 20,
      y: 40 + Math.random() * 20,
      ...extra,
    });
    update((s) => ({ ...s, items: [...s.items, it] }));
    setSelected(it.id);
  }
  function remove(id: string) {
    update((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }));
    setSelected(null);
  }
  function duplicate(id: string) {
    if (!scene) return;
    const src = scene.items.find((i) => i.id === id);
    if (!src) return;
    const copy = makeItem(src.kind, scene, {
      ...src,
      id: undefined as unknown as string,
      x: clamp(src.x + 3, 0, 100),
      y: clamp(src.y + 3, 0, 100),
      inX: clamp(src.inX + 12, -260, 260),
    });
    copy.id = `${src.kind}-${Math.random().toString(36).slice(2, 8)}`;
    update((s) => ({ ...s, items: [...s.items, copy] }));
    setSelected(copy.id);
  }
  function shift(id: string, key: "layer" | "order", dir: 1 | -1) {
    if (!scene) return;
    const list = [...scene.items].sort((a, b) => a[key] - b[key]);
    const i = list.findIndex((x) => x.id === id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const rank = new Map(list.map((x, n) => [x.id, n]));
    update((s) => ({
      ...s,
      items: s.items.map((x) => ({ ...x, [key]: rank.get(x.id)! })),
    }));
  }

  async function upload(files: FileList | File[] | null, at?: { x: number; y: number }) {
    if (!files?.length) return;
    const kind = uploadKind.current;
    let n = 0;
    for (const file of [...files]) {
      try {
        setStatus(`Загружаю ${file.name}…`);
        const src = await importImageFile(file);
        const bitmap = await createImageBitmap(file).catch(() => null);
        const ratio = bitmap ? bitmap.height / bitmap.width : 1;
        bitmap?.close();
        if (kind === "pic" && selected) {
          const id = `pic-${Math.random().toString(36).slice(2, 8)}`;
          const pos = at
            ? { x: Math.round(at.x + n * 4), y: Math.round(at.y + n * 4) }
            : { x: 50, y: 50 };
          n++;
          const pic: Pic = { id, image: src, ...pos, w: 40, ratio, r: 0 };
          update((sc) => ({
            ...sc,
            items: sc.items.map((i) =>
              i.id === selected ? { ...i, pics: [...(i.pics ?? []), pic] } : i,
            ),
          }));
          setPicSel(id);
        } else if (kind === "pic-replace" && selected && picSel) {
          patchPic(selected, picSel, { image: src, ratio });
        } else if (kind === "seal") {
          update((sc) => ({ ...sc, envelope: { ...sc.envelope, sealImage: src } }));
        } else if (kind === "replace") {
          const cur = scene?.items.find((i) => i.id === selected);
          if (selected)
            patch(
              selected,
              cur?.kind === "drawing"
                ? { image: src, h: drawingHeight(cur.w, ratio) }
                : { image: src },
            );
        } else if (kind === "drawing") {
          const w = 300;
          add("drawing", {
            image: src,
            w,
            h: drawingHeight(w, ratio),
            title: file.name.replace(/\.\w+$/, ""),
          });
        } else if (kind === "sticker") {
          const w = 140;
          add("sticker", {
            image: src,
            art: "none",
            w,
            h: Math.round(w * ratio),
            title: file.name.replace(/\.\w+$/, ""),
          });
        } else {
          const w = 240;
          add("image", {
            image: src,
            art: "none",
            w,
            h: Math.round(w * ratio + 50),
            title: file.name.replace(/\.\w+$/, ""),
            caption: "",
          });
        }
        setStatus(`Добавлено: ${file.name}`);
      } catch (e) {
        setStatus(e instanceof Error ? e.message : String(e));
      }
    }
  }

  async function exportJson() {
    if (!scene) return;
    setStatus("Собираю файл…");
    const full = await inlineImages(scene);
    download(
      `envelope-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(full, null, 2),
    );
    setStatus("Файл конверта скачан (картинки внутри).");
  }

  async function importJson(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const raw = await storeInlineImages(JSON.parse(await file.text()));
      setScene(parseScene(raw));
      setSelected(null);
      setStatus(`Загружен ${file.name}`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Не удалось прочитать файл");
    }
  }

  /** Writes the envelope (and any new pictures) into the project files. */
  async function saveToProject(current: Scene): Promise<Scene> {
    const sc = structuredClone(current);
    const assets: Record<string, string> = {};
    const seal = { image: sc.envelope.sealImage };
    const pics = sc.items.flatMap((i) => i.pics ?? []);
    for (const it of [...sc.items, ...pics, seal]) {
      if (it.image?.startsWith("asset:")) {
        const blob = await getAsset(it.image.slice(6));
        if (blob) assets[it.image.slice(6)] = await blobToDataUrl(blob);
      } else if (it.image?.startsWith("data:")) {
        const id = newAssetId();
        assets[id] = it.image;
        it.image = `asset:${id}`;
      }
    }
    const res = await fetch("/__save-envelope", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scene: { ...sc, envelope: { ...sc.envelope, sealImage: seal.image } },
        assets,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || res.statusText);
    const saved = parseScene(data.scene);
    // keep showing the uploads from this browser under their new file paths
    const before = new Map<string, string | undefined>([
      ...sc.items.map((i) => [i.id, i.image] as const),
      ...pics.map((p) => [`pic:${p.id}`, p.image] as const),
    ]);
    for (const it of saved.items) {
      if (it.image) aliasImage(it.image, before.get(it.id) ?? "");
      for (const p of it.pics ?? []) aliasImage(p.image, before.get(`pic:${p.id}`) ?? "");
    }
    if (saved.envelope.sealImage) aliasImage(saved.envelope.sealImage, seal.image ?? "");
    return saved;
  }

  async function publish() {
    if (!scene || saveState === "saving") return;
    setSaveState("saving");
    setStatus("Сохраняю в проект…");
    try {
      // a short beat so the click always reads as "saving…", even when it's instant
      const [saved] = await Promise.all([
        (localStorage.setItem(IN_PROJECT, "0"), saveDraft(scene))
          .then(() => saveToProject(scene))
          .then((x) => (localStorage.setItem(IN_PROJECT, "1"), x)),
        new Promise((r) => setTimeout(r, 450)),
      ]);
      savedJson.current = JSON.stringify(saved);
      setScene(saved);
      markSaved(true);
      setStatus(
        `Сохранено в src/newsletter/default-envelope.json · ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`,
      );
    } catch (e) {
      markSaved(false);
      setStatus(`Не получилось сохранить: ${e instanceof Error ? e.message : e}`);
    }
  }

  // ⌘S / Ctrl+S saves too
  const publishRef = useRef(publish);
  useEffect(() => {
    publishRef.current = publish;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void publishRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function resetDraft() {
    if (!confirm("Забыть черновик и вернуться к опубликованному конверту?")) return;
    await clearDraft();
    setScene(structuredClone(initialScene));
    setSelected(null);
    setStatus("Вернул опубликованный конверт");
  }

  /* —— direct manipulation on the canvas —— */
  const toStage = (e: { clientX: number; clientY: number }) => {
    const b = stageRef.current!.getBoundingClientRect();
    return { x: (e.clientX - b.left) / fit, y: (e.clientY - b.top) / fit };
  };
  const centerOf = (it: Item) =>
    mode === "table"
      ? { x: (it.x / 100) * dev.W, y: (it.y / 100) * dev.H }
      : { x: dev.W / 2 + it.inX * u, y: dev.H / 2 + it.inY * u };

  function begin(e: React.PointerEvent, it: Item, type: Gesture["type"]) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setSelected(it.id);
    const c = centerOf(it);
    const p = toStage(e);
    if (type === "move")
      gesture.current = {
        type,
        id: it.id,
        sx: p.x,
        sy: p.y,
        a: mode === "table" ? it.x : it.inX,
        b: mode === "table" ? it.y : it.inY,
      };
    else if (type === "rotate") gesture.current = { type, id: it.id, cx: c.x, cy: c.y };
    else
      gesture.current = {
        type,
        id: it.id,
        cx: c.x,
        cy: c.y,
        d0: Math.hypot(p.x - c.x, p.y - c.y),
        s0: it.scale,
      };
  }

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const g = gesture.current;
      if (!g || !stageRef.current) return;
      const p = toStage(e);
      if (g.type === "move") {
        const dx = p.x - g.sx;
        const dy = p.y - g.sy;
        if (mode === "table")
          patch(g.id, {
            x: round(clamp(g.a + (dx / dev.W) * 100, 0, 100)),
            y: round(clamp(g.b + (dy / dev.H) * 100, 0, 100)),
          });
        else
          patch(g.id, {
            inX: Math.round(clamp(g.a + dx / u, -260, 260)),
            inY: Math.round(clamp(g.b + dy / u, -220, 220)),
          });
      } else if (g.type === "rotate") {
        let r = (Math.atan2(p.y - g.cy, p.x - g.cx) * 180) / Math.PI + 90;
        if (r > 180) r -= 360;
        if (e.shiftKey) r = Math.round(r / 15) * 15;
        if (mode === "table") patch(g.id, { r: Math.round(r) });
        else patch(g.id, { inR: Math.round(clamp(r, -45, 45)) });
      } else {
        const d = Math.hypot(p.x - g.cx, p.y - g.cy);
        patch(g.id, {
          scale: round(clamp((g.s0 * d) / Math.max(10, g.d0), 0.3, 2.5), 0.01),
        });
      }
    };
    const up = () => (gesture.current = null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  });

  // keyboard shortcuts
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!selected || preview || t.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(t.tagName))
        return;
      const it = scene?.items.find((i) => i.id === selected);
      if (!it) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        remove(selected);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicate(selected);
      } else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        if (mode === "table")
          patch(selected, {
            x: clamp(it.x + dx, 0, 100),
            y: clamp(it.y + dy, 0, 100),
          });
        else
          patch(selected, {
            inX: clamp(it.inX + dx * 8, -260, 260),
            inY: clamp(it.inY + dy * 8, -220, 220),
          });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!scene) return <div className="ed-loading">Открываю редактор…</div>;

  const handles = (it: Item) =>
    it.id === selected && (
      <>
        <span
          className="ed-rot"
          onPointerDown={(e) => begin(e, it, "rotate")}
          title="Повернуть (Shift — шагами по 15°)"
        />
        <span className="ed-scale" onPointerDown={(e) => begin(e, it, "scale")} title="Масштаб" />
      </>
    );
  const badge = (it: Item) => (
    <span className="ed-badge" title="Порядок извлечения">
      {byOrder.findIndex((x) => x.id === it.id) + 1}
    </span>
  );

  const ordered = byOrder;

  return (
    <div className="ed">
      {measurer}
      {big && item && PIC_KINDS.includes(item.kind) && (
        <BigSheet
          item={item}
          picSel={picSel}
          onSelect={setPicSel}
          onMove={(id, p) => patchPic(item.id, id, p)}
          onText={(f, v) => patch(item.id, { [f]: v })}
          onTextScale={(v) => patch(item.id, { textScale: v })}
          onAddPic={() => {
            uploadKind.current = "pic";
            uploadRef.current?.click();
          }}
          onDropFiles={(files, at) => {
            uploadKind.current = "pic";
            void upload(files, at);
          }}
          onClose={() => setBig(false)}
        >
          {(() => {
            const pic = item.pics?.find((q) => q.id === picSel);
            if (!pic) return null;
            return (
              <>
                <Slider
                  label="Размер, % ширины"
                  value={pic.w}
                  min={4}
                  max={160}
                  onChange={(v) => patchPic(item.id, pic.id, { w: v })}
                />
                <Slider
                  label="Поворот"
                  value={pic.r}
                  min={-180}
                  max={180}
                  onChange={(v) => patchPic(item.id, pic.id, { r: v })}
                />
                <div className="ed-img wide">
                  <button type="button" onClick={() => movePic(item.id, pic.id, 1)}>
                    Выше
                  </button>
                  <button type="button" onClick={() => movePic(item.id, pic.id, -1)}>
                    Ниже
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      uploadKind.current = "pic-replace";
                      uploadRef.current?.click();
                    }}
                  >
                    Заменить
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      patch(item.id, {
                        pics: (item.pics ?? []).filter((q) => q.id !== pic.id),
                      });
                      setPicSel(null);
                    }}
                  >
                    Удалить
                  </button>
                </div>
              </>
            );
          })()}
        </BigSheet>
      )}
      <header className="ed-bar">
        <button type="button" onClick={onExit}>
          ← К странице
        </button>
        <strong>Редактор конверта</strong>
        <div className="ed-seg" role="group" aria-label="Что редактируем">
          <button type="button" aria-pressed={mode === "table"} onClick={() => setMode("table")}>
            Стол
          </button>
          <button type="button" aria-pressed={mode === "inside"} onClick={() => setMode("inside")}>
            Внутри конверта
          </button>
        </div>
        <div className="ed-seg" role="group" aria-label="Экран">
          {(Object.keys(DEVICES) as (keyof typeof DEVICES)[]).map((d) => (
            <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)}>
              {DEVICES[d].name}
            </button>
          ))}
        </div>
        {mode === "table" && (
          <label className="ed-check">
            <input
              type="checkbox"
              checked={unfolded}
              onChange={(e) => setUnfolded(e.target.checked)}
            />{" "}
            письма развёрнуты
          </label>
        )}
        <span className="ed-spacer" />
        <button type="button" className="ed-primary" onClick={() => setPreview((n) => n + 1)}>
          ▶ Просмотр
        </button>
        <button type="button" onClick={exportJson}>
          Экспорт JSON
        </button>
        <button type="button" onClick={() => importRef.current?.click()}>
          Импорт JSON
        </button>
        <button
          type="button"
          className={`ed-save is-${saveState}`}
          onClick={publish}
          aria-live="polite"
          title="Записать конверт и картинки в файлы проекта (⌘S)"
        >
          {saveState === "saving" ? (
            <>
              <span className="ed-spin" aria-hidden="true" /> Сохраняю…
            </>
          ) : saveState === "saved" ? (
            "✓ Сохранено"
          ) : saveState === "error" ? (
            "Не сохранилось · ещё раз"
          ) : (
            "Сохранить"
          )}
        </button>
        <button type="button" onClick={resetDraft}>
          Сбросить черновик
        </button>
        <input
          ref={importRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => importJson(e.target.files)}
        />
        <input
          ref={uploadRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(e) => {
            void upload(e.target.files);
            e.target.value = "";
          }}
        />
      </header>

      <aside className="ed-left">
        <h2>Добавить</h2>
        <div className="ed-grid">
          {KINDS.map((k) => (
            <button key={k} type="button" onClick={() => add(k)}>
              + {KIND_NAMES[k]}
            </button>
          ))}
        </div>
        <div className="ed-grid">
          <button
            type="button"
            onClick={() => {
              uploadKind.current = "image";
              uploadRef.current?.click();
            }}
          >
            ⇪ Картинка / скан
          </button>
          <button
            type="button"
            onClick={() => {
              uploadKind.current = "sticker";
              uploadRef.current?.click();
            }}
          >
            ⇪ Стикер (PNG/WebP)
          </button>
          <button
            type="button"
            onClick={() => {
              uploadKind.current = "drawing";
              uploadRef.current?.click();
            }}
          >
            ⇪ Рисунок (скан)
          </button>
        </div>

        <div className="ed-tabs">
          <button
            type="button"
            aria-pressed={listTab === "layers"}
            onClick={() => setListTab("layers")}
          >
            Слои
          </button>
          <button
            type="button"
            aria-pressed={listTab === "order"}
            onClick={() => setListTab("order")}
          >
            Порядок извлечения
          </button>
        </div>
        <ol className="ed-list">
          {(listTab === "layers" ? byLayer : ordered).map((it) => (
            <li key={it.id} className={it.id === selected ? "is-sel" : ""}>
              <button type="button" className="ed-name" onClick={() => setSelected(it.id)}>
                <Thumb src={it.image} />
                {it.title || KIND_NAMES[it.kind]}
                <small>{KIND_NAMES[it.kind]}</small>
              </button>
              <span className="ed-row-tools">
                <button
                  type="button"
                  title={listTab === "layers" ? "Выше" : "Раньше"}
                  onClick={() =>
                    shift(
                      it.id,
                      listTab === "layers" ? "layer" : "order",
                      listTab === "layers" ? 1 : -1,
                    )
                  }
                >
                  ↑
                </button>
                <button
                  type="button"
                  title={listTab === "layers" ? "Ниже" : "Позже"}
                  onClick={() =>
                    shift(
                      it.id,
                      listTab === "layers" ? "layer" : "order",
                      listTab === "layers" ? -1 : 1,
                    )
                  }
                >
                  ↓
                </button>
                <button type="button" title="Дублировать" onClick={() => duplicate(it.id)}>
                  ⧉
                </button>
                <button type="button" title="Удалить" onClick={() => remove(it.id)}>
                  ✕
                </button>
              </span>
            </li>
          ))}
        </ol>
        <p className="ed-note">
          {listTab === "layers"
            ? "Слои: что лежит сверху на столе."
            : "Порядок: что достают из конверта первым. Первый лежит спереди."}
        </p>
      </aside>

      <main className="ed-canvas" ref={canvasRef} onPointerDown={() => setSelected(null)}>
        <div className="ed-screen" style={{ width: dev.W * fit, height: dev.H * fit }}>
          <div
            ref={stageRef}
            className={`studio embedded surface-${scene.surface}`}
            style={
              {
                width: dev.W,
                height: dev.H,
                transform: `scale(${fit})`,
                "--surface": scene.surfaceColor,
              } as CSSProperties
            }
          >
            <div className="table">
              <div className="table-texture" />
              <div className="table-light" />
              <div
                className="env-anchor ed-env"
                style={{
                  left: dev.W / 2,
                  top: dev.H / 2,
                  opacity: mode === "table" ? 0.5 : 1,
                  pointerEvents: mode === "table" ? "none" : undefined,
                }}
              >
                <div className="env-float">
                  <Envelope
                    scene={scene}
                    u={u}
                    phase={mode === "inside" ? "open" : "sealed"}
                    sealOn={mode === "table"}
                    interactive={false}
                  >
                    {[...ordered].reverse().map((it, idx) => (
                      <div
                        key={it.id}
                        className={`inside-item ed-obj ${it.id === selected ? "is-sel" : ""}`}
                        style={
                          {
                            left: `calc(50% + ${it.inX * u}px)`,
                            top: `calc(50% + ${it.inY * u}px)`,
                            "--r": `${it.inR}deg`,
                            zIndex: idx + 1,
                          } as CSSProperties
                        }
                        onPointerDown={(e) => begin(e, it, "move")}
                      >
                        <ItemView item={it} u={u * it.scale} />
                        {badge(it)}
                        {handles(it)}
                      </div>
                    ))}
                  </Envelope>
                </div>
              </div>
              {mode === "table" &&
                [...scene.items]
                  .sort((a, b) => a.layer - b.layer)
                  .map((it) => {
                    const f = footprint(it, { folded: !unfolded });
                    return (
                      <div
                        key={it.id}
                        className={`ed-obj ed-table-obj ${it.id === selected ? "is-sel" : ""}`}
                        style={{
                          left: `${it.x}%`,
                          top: `${it.y}%`,
                          width: f.w * u,
                          height: f.h * u,
                          transform: `translate(-50%, -50%) rotate(${it.r}deg)`,
                        }}
                        onPointerDown={(e) => begin(e, it, "move")}
                      >
                        <div className="lift">
                          <ItemView item={it} u={u * it.scale} state={{ folded: !unfolded }} />
                        </div>
                        {badge(it)}
                        {handles(it)}
                      </div>
                    );
                  })}
            </div>
          </div>
        </div>
        <p className="ed-status" aria-live="polite">
          {status || "Тяни предметы, крути за кружок сверху, меняй размер за уголок."}
        </p>
      </main>

      <aside className="ed-right">
        {item ? (
          <>
            <h2>{item.title || KIND_NAMES[item.kind]}</h2>
            <div className="ed-form">
              <Select
                label="Тип"
                value={item.kind}
                options={KINDS}
                names={KIND_NAMES}
                onChange={(v) => patch(item.id, { kind: v })}
              />
              <Select
                label="Взаимодействие"
                value={item.interaction}
                options={INTERACTIONS}
                names={INTERACTION_NAMES}
                onChange={(v) => patch(item.id, { interaction: v })}
              />
              {item.interaction === "unfold" && (
                <Field label={`Сложено на части (сейчас ${foldCount(item)})`} wide>
                  <select
                    value={item.folds ?? 0}
                    onChange={(e) =>
                      patch(item.id, { folds: +e.target.value ? +e.target.value : undefined })
                    }
                  >
                    <option value={0}>Авто — по высоте листа</option>
                    {[2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n === 2 ? "Пополам" : `Гармошкой на ${n}`}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {item.kind === "video" && (
                <Field label="Ссылка на видео (YouTube, Vimeo или любая страница)" wide>
                  <input
                    value={item.link ?? ""}
                    placeholder="https://youtu.be/…"
                    onChange={(e) => {
                      patch(item.id, { link: e.target.value });
                      fetchVideoMeta(item.id, e.target.value);
                    }}
                  />
                </Field>
              )}
              {(item.kind === "letter" || item.kind === "video") && (
                <Field label="Надпись над заголовком (пусто — убрать)" wide>
                  <input
                    value={
                      item.kicker ?? (item.kind === "video" ? DEFAULT_VIDEO_KICKER : DEFAULT_KICKER)
                    }
                    placeholder="например: письмо из студии"
                    onChange={(e) => patch(item.id, { kicker: e.target.value })}
                  />
                </Field>
              )}
              <Field label="Заголовок" wide>
                <input
                  value={item.title}
                  onChange={(e) => patch(item.id, { title: e.target.value })}
                />
              </Field>
              {item.kind !== "sticker" &&
                item.kind !== "image" &&
                item.kind !== "card" &&
                item.kind !== "letter" && (
                  <Field label="Текст" wide>
                    <textarea
                      rows={6}
                      value={item.body}
                      onChange={(e) => patch(item.id, { body: e.target.value })}
                    />
                  </Field>
                )}
              {(item.interaction === "flip" || item.interaction === "scratch") && (
                <Field label={item.interaction === "scratch" ? "Что под серебром" : "Оборот"} wide>
                  <textarea
                    rows={3}
                    value={item.back}
                    onChange={(e) => patch(item.id, { back: e.target.value })}
                  />
                </Field>
              )}
              {(item.kind === "letter" || item.kind === "note") && (
                <Field label="Подпись">
                  <input
                    value={item.signature}
                    onChange={(e) => patch(item.id, { signature: e.target.value })}
                  />
                </Field>
              )}
              <Field
                label={
                  item.kind === "video"
                    ? "Длительность (подтянется сама со ссылки)"
                    : item.kind === "drawing"
                      ? "Подпись карандашом под рисунком"
                      : item.interaction === "unfold"
                        ? "Надпись снаружи"
                        : "Подпись внизу"
                }
              >
                <input
                  value={item.caption}
                  onChange={(e) => patch(item.id, { caption: e.target.value })}
                />
              </Field>
              {item.kind === "sticker" && (
                <Field label="Описание (в увеличении)" wide>
                  <textarea
                    rows={2}
                    value={item.body}
                    onChange={(e) => patch(item.id, { body: e.target.value })}
                  />
                </Field>
              )}

              {PIC_KINDS.includes(item.kind) && (
                <Slider
                  label="Размер текста"
                  value={item.textScale ?? 1}
                  min={0.5}
                  max={2}
                  step={0.05}
                  onChange={(v) => patch(item.id, { textScale: v })}
                />
              )}
              {PIC_KINDS.includes(item.kind) && (
                <>
                  <h3>Текст и картинки</h3>
                  <button type="button" className="ed-big-open wide" onClick={() => setBig(true)}>
                    ✎ Редактировать лист
                  </button>
                  <p className="ed-hint wide">
                    Откроется большое окно: печатай прямо на листе, добавляй и двигай картинки.
                  </p>
                </>
              )}

              {item.kind !== "card" && (
                <>
                  <h3>
                    {item.kind === "video"
                      ? "Обложка"
                      : item.kind === "drawing"
                        ? "Скан рисунка"
                        : "Картинка"}
                  </h3>
                  {item.kind === "drawing" && (
                    <p className="ed-hint wide">
                      Лучше всего — скан на белом фоне: белое станет бумагой, а графит будет
                      блестеть при наклоне.
                    </p>
                  )}
                  {item.kind === "video" && (
                    <p className="ed-hint wide">
                      Для YouTube обложка подтянется сама. Загрузи свою, если хочешь другую.
                    </p>
                  )}
                  <div className="ed-img wide">
                    <Thumb src={item.image} />
                    <button
                      type="button"
                      onClick={() => {
                        uploadKind.current = "replace";
                        uploadRef.current?.click();
                      }}
                    >
                      {item.image ? "Заменить" : "Загрузить"}
                    </button>
                    {item.image && (
                      <button type="button" onClick={() => patch(item.id, { image: undefined })}>
                        Убрать
                      </button>
                    )}
                  </div>
                  {item.kind !== "video" && item.kind !== "drawing" && (
                    <Select
                      label="Встроенный рисунок"
                      value={item.art}
                      options={ARTS}
                      names={ART_NAMES}
                      onChange={(v) => patch(item.id, { art: v })}
                    />
                  )}
                </>
              )}

              <h3>Бумага</h3>
              {item.kind === "drawing" && (
                <>
                  <div className="ed-swatches wide">
                    <button
                      type="button"
                      className={`ed-swatch ${item.paper === "#f7f5f0" ? "is-on" : ""}`}
                      style={{ background: "#f7f5f0" }}
                      title="Белая"
                      aria-label="Белая"
                      onClick={() => patch(item.id, { paper: "#f7f5f0" })}
                    />
                    <button
                      type="button"
                      className={`ed-swatch ${item.paper === "#f3efe6" ? "is-on" : ""}`}
                      style={{ background: "#f3efe6" }}
                      title="Слоновая кость"
                      aria-label="Слоновая кость"
                      onClick={() => patch(item.id, { paper: "#f3efe6" })}
                    />
                    <button
                      type="button"
                      className={`ed-swatch ${item.paper === "#efe4cf" ? "is-on" : ""}`}
                      style={{ background: "#efe4cf" }}
                      title="Тёплая"
                      aria-label="Тёплая"
                      onClick={() => patch(item.id, { paper: "#efe4cf" })}
                    />
                    <button
                      type="button"
                      className={`ed-swatch ${item.paper === "#d8c4a2" ? "is-on" : ""}`}
                      style={{ background: "#d8c4a2" }}
                      title="Крафт"
                      aria-label="Крафт"
                      onClick={() => patch(item.id, { paper: "#d8c4a2" })}
                    />
                    <button
                      type="button"
                      className={`ed-swatch ${item.paper === "#e2e1dc" ? "is-on" : ""}`}
                      style={{ background: "#e2e1dc" }}
                      title="Серая"
                      aria-label="Серая"
                      onClick={() => patch(item.id, { paper: "#e2e1dc" })}
                    />
                    <button
                      type="button"
                      className={`ed-swatch ${item.paper === "#e4ebee" ? "is-on" : ""}`}
                      style={{ background: "#e4ebee" }}
                      title="Голубоватая"
                      aria-label="Голубоватая"
                      onClick={() => patch(item.id, { paper: "#e4ebee" })}
                    />
                    <button
                      type="button"
                      className={`ed-swatch ${item.paper === "#d9d2c5" ? "is-on" : ""}`}
                      style={{ background: "#d9d2c5" }}
                      title="Тонированная"
                      aria-label="Тонированная"
                      onClick={() => patch(item.id, { paper: "#d9d2c5" })}
                    />
                  </div>
                  <Slider
                    label="Зернистость бумаги"
                    value={Math.round((item.grain ?? 0.32) * 100)}
                    min={0}
                    max={100}
                    onChange={(v) => patch(item.id, { grain: v / 100 })}
                  />
                  <Slider
                    label="Крупность зерна"
                    value={item.grainSize ?? 1}
                    min={0.3}
                    max={3}
                    step={0.05}
                    onChange={(v) => patch(item.id, { grainSize: v })}
                  />
                </>
              )}
              <Field label="Цвет бумаги">
                <input
                  type="color"
                  value={item.paper}
                  onChange={(e) => patch(item.id, { paper: e.target.value })}
                />
              </Field>
              <Field label="Цвет чернил">
                <input
                  type="color"
                  value={item.ink}
                  onChange={(e) => patch(item.id, { ink: e.target.value })}
                />
              </Field>
              <Select
                label="Фактура"
                value={item.texture}
                options={TEXTURES}
                names={TEXTURE_NAMES}
                onChange={(v) => patch(item.id, { texture: v })}
              />
              <Select
                label="Край"
                value={item.edge}
                options={EDGES}
                names={EDGE_NAMES}
                onChange={(v) => patch(item.id, { edge: v })}
              />
              <Select
                label="Шрифт"
                value={item.font}
                options={FONTS}
                names={FONT_NAMES}
                onChange={(v) => patch(item.id, { font: v })}
              />
              <label className="ed-check">
                <input
                  type="checkbox"
                  checked={item.tape}
                  onChange={(e) => patch(item.id, { tape: e.target.checked })}
                />{" "}
                скотч по углам
              </label>

              <h3>Размер и место</h3>
              <Slider
                label="Ширина"
                value={item.w}
                min={30}
                max={700}
                onChange={(v) => patch(item.id, { w: v })}
              />
              {AUTO_H_KINDS.includes(item.kind) && (
                <label className="ed-check wide">
                  <input
                    type="checkbox"
                    checked={isAutoH(item)}
                    onChange={(e) =>
                      patch(item.id, { autoH: e.target.checked ? undefined : false })
                    }
                  />{" "}
                  высота по тексту — лист растёт вместе с текстом
                </label>
              )}
              {!isAutoH(item) && (
                <Slider
                  label="Высота"
                  value={item.h}
                  min={30}
                  max={Math.max(900, Math.round(item.h))}
                  onChange={(v) => patch(item.id, { h: v })}
                />
              )}
              <Slider
                label="Масштаб"
                value={item.scale}
                min={0.3}
                max={2.5}
                step={0.01}
                onChange={(v) => patch(item.id, { scale: v })}
              />
              <Slider
                label="На столе: X %"
                value={item.x}
                min={0}
                max={100}
                step={0.1}
                onChange={(v) => patch(item.id, { x: v })}
              />
              <Slider
                label="На столе: Y %"
                value={item.y}
                min={0}
                max={100}
                step={0.1}
                onChange={(v) => patch(item.id, { y: v })}
              />
              <Slider
                label="На столе: поворот"
                value={item.r}
                min={-180}
                max={180}
                onChange={(v) => patch(item.id, { r: v })}
              />
              <Slider
                label="В конверте: X"
                value={item.inX}
                min={-260}
                max={260}
                onChange={(v) => patch(item.id, { inX: v })}
              />
              <Slider
                label="В конверте: Y"
                value={item.inY}
                min={-220}
                max={220}
                onChange={(v) => patch(item.id, { inY: v })}
              />
              <Slider
                label="В конверте: поворот"
                value={item.inR}
                min={-45}
                max={45}
                onChange={(v) => patch(item.id, { inR: v })}
              />
              <div className="ed-img wide">
                <button type="button" onClick={() => shift(item.id, "order", -1)}>
                  Доставать раньше
                </button>
                <button type="button" onClick={() => shift(item.id, "order", 1)}>
                  Позже
                </button>
                <button type="button" onClick={() => shift(item.id, "layer", 1)}>
                  Слой выше
                </button>
                <button type="button" onClick={() => shift(item.id, "layer", -1)}>
                  Ниже
                </button>
              </div>
              <div className="ed-img wide">
                <button type="button" onClick={() => duplicate(item.id)}>
                  Дублировать
                </button>
                <button type="button" className="ed-danger" onClick={() => remove(item.id)}>
                  Удалить
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <h2>Конверт и стол</h2>
            <div className="ed-form">
              <Field label="Название" wide>
                <input
                  value={scene.title}
                  onChange={(e) => update((s) => ({ ...s, title: e.target.value }))}
                />
              </Field>
              <Field label="Выпуск" wide>
                <input
                  value={scene.issue}
                  onChange={(e) => update((s) => ({ ...s, issue: e.target.value }))}
                />
              </Field>
              <Select
                label="Стол"
                value={scene.surface}
                options={SURFACES}
                names={SURFACE_NAMES}
                onChange={(v) => update((s) => ({ ...s, surface: v }))}
              />
              <Field label="Цвет стола">
                <input
                  type="color"
                  value={scene.surfaceColor}
                  onChange={(e) => update((s) => ({ ...s, surfaceColor: e.target.value }))}
                />
              </Field>
              <h3>Конверт</h3>
              {(
                [
                  ["color", "Бумага"],
                  ["ink", "Чернила"],
                  ["linerColor", "Подкладка"],
                  ["sealColor", "Цвет печати"],
                ] as const
              ).map(([k, label]) => (
                <Field key={k} label={label}>
                  <input
                    type="color"
                    value={scene.envelope[k]}
                    onChange={(e) =>
                      update((s) => ({
                        ...s,
                        envelope: { ...s.envelope, [k]: e.target.value },
                      }))
                    }
                  />
                </Field>
              ))}
              <Select
                label="Узор подкладки"
                value={scene.envelope.liner}
                options={LINERS}
                names={LINER_NAMES}
                onChange={(v) =>
                  update((s) => ({
                    ...s,
                    envelope: { ...s.envelope, liner: v },
                  }))
                }
              />
              <Select
                label="Печать"
                value={scene.envelope.seal}
                options={SEALS}
                names={{ sticker: "Наклейка", wax: "Сургуч" }}
                onChange={(v) => update((s) => ({ ...s, envelope: { ...s.envelope, seal: v } }))}
              />
              <div className="ed-img wide">
                <span className="ed-field-label">Картинка на наклейке</span>
                <Thumb src={scene.envelope.sealImage} />
                <button
                  type="button"
                  onClick={() => {
                    uploadKind.current = "seal";
                    uploadRef.current?.click();
                  }}
                >
                  {scene.envelope.sealImage ? "Заменить" : "Загрузить"}
                </button>
                {scene.envelope.sealImage && (
                  <button
                    type="button"
                    onClick={() =>
                      update((sc) => ({
                        ...sc,
                        envelope: { ...sc.envelope, sealImage: undefined },
                      }))
                    }
                  >
                    Убрать
                  </button>
                )}
              </div>
              <Field label="Буква на печати">
                <input
                  maxLength={3}
                  value={scene.envelope.sealMark}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      envelope: { ...s.envelope, sealMark: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="Кому" wide>
                <input
                  value={scene.envelope.to}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      envelope: { ...s.envelope, to: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="От кого" wide>
                <input
                  value={scene.envelope.from}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      envelope: { ...s.envelope, from: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="Красный штамп (пусто — убрать)" wide>
                <input
                  maxLength={60}
                  value={scene.envelope.rubber ?? ENVELOPE_TEXT_DEFAULTS.rubber}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      envelope: { ...s.envelope, rubber: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="Почтовый штемпель — текст по кругу" wide>
                <input
                  maxLength={40}
                  value={scene.envelope.postmark ?? ENVELOPE_TEXT_DEFAULTS.postmark}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      envelope: { ...s.envelope, postmark: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="Штемпель — в центре">
                <input
                  maxLength={6}
                  value={scene.envelope.postmarkNo ?? ENVELOPE_TEXT_DEFAULTS.postmarkNo}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      envelope: { ...s.envelope, postmarkNo: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label="Подпись на марке">
                <input
                  maxLength={20}
                  value={scene.envelope.stampText ?? ENVELOPE_TEXT_DEFAULTS.stampText}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      envelope: { ...s.envelope, stampText: e.target.value },
                    }))
                  }
                />
              </Field>
            </div>
            <p className="ed-note">
              Выбери предмет на холсте, чтобы его настроить. Delete — удалить, Ctrl/⌘+D —
              дублировать, стрелки — сдвинуть.
            </p>
          </>
        )}
      </aside>

      {preview > 0 && (
        <div className="ed-preview">
          <div className="ed-preview-bar">
            <strong>Просмотр — так увидит читатель</strong>
            <button type="button" onClick={() => setPreview((n) => n + 1)}>
              ↺ Запечатать заново
            </button>
            <button type="button" className="ed-primary" onClick={() => setPreview(0)}>
              Закрыть просмотр
            </button>
          </div>
          <div className="ed-preview-stage">
            <Experience key={preview} scene={scene} embedded />
          </div>
        </div>
      )}
    </div>
  );
}

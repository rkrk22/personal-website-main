import { useContext, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ART } from "./art";
import { useImage } from "./assets";
import type { Item, Pic } from "./scene";
import { DEFAULT_KICKER, DEFAULT_VIDEO_KICKER, foldCount, isFolding, videoInfo } from "./scene";
import { sfx } from "./sfx";
import { track } from "./analytics";
import { EditTextCtx } from "./editText";
import type { TextField } from "./editText";

/* One paper object. Renders the same way on the table, inside the envelope,
 * in the close-up view and in the editor; only the pixels-per-unit `u` changes. */

function seeded(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const shapes = new Map<string, string>();
/** Slightly irregular outlines so paper never looks like a UI rectangle. */
function edgeClip(item: Item) {
  const key = `${item.id}:${item.edge}`;
  const cached = shapes.get(key);
  if (cached) return cached;
  const rnd = seeded(key);
  const pts: string[] = [];
  const j = (amp: number) => (rnd() * amp).toFixed(2);
  if (item.edge === "deckle") {
    for (let x = 0; x <= 100; x += 2.5) pts.push(`${x}% ${j(0.7)}%`);
    for (let y = 0; y <= 100; y += 2) pts.push(`${100 - +j(0.9)}% ${y}%`);
    for (let x = 100; x >= 0; x -= 2.5) pts.push(`${x}% ${100 - +j(0.7)}%`);
    for (let y = 100; y >= 0; y -= 2) pts.push(`${j(0.9)}% ${y}%`);
  } else if (item.edge === "torn") {
    for (let x = 0; x <= 100; x += 1.6)
      pts.push(`${x}% ${(rnd() * 3.4 + (x % 6.4 < 3 ? 0.6 : 0)).toFixed(2)}%`);
    pts.push("100% 100%", "0% 100%");
  } else return "";
  const clip = `polygon(${pts.join(",")})`;
  shapes.set(key, clip);
  return clip;
}

function Picture({ item }: { item: Item }) {
  const url = useImage(item.image);
  if (item.image)
    return url ? (
      <SafeImg key={url} src={url} alt={item.title || "Картинка"} />
    ) : (
      <span className="img-wait" />
    );
  const Art = item.art !== "none" ? ART[item.art] : null;
  return Art ? <Art /> : <span className="img-placeholder">сюда — картинку</span>;
}

/** An <img> that retries a few times: a just-saved file can take a moment to be served. */
function SafeImg({ src, alt }: { src: string; alt: string }) {
  const [tries, setTries] = useState(0);
  const url =
    tries && !src.startsWith("blob:") && !src.startsWith("data:") ? `${src}?r=${tries}` : src;
  return (
    <img
      key={url}
      src={url}
      alt={alt}
      draggable={false}
      onError={() => tries < 6 && setTimeout(() => setTries((t) => t + 1), 400 * (tries + 1))}
    />
  );
}

function PicView({ pic }: { pic: Pic }) {
  const url = useImage(pic.image);
  return (
    <span
      className="face-pic"
      style={{
        left: `${pic.x}%`,
        top: `${pic.y}%`,
        width: `${pic.w}%`,
        aspectRatio: `1 / ${pic.ratio}`,
        transform: `translate(-50%, -50%) rotate(${pic.r}deg)`,
      }}
    >
      {url && <SafeImg key={url} src={url} alt="" />}
    </span>
  );
}

/** A piece of sheet text: plain on the page, typed into directly in the editor. */
function Txt({
  field,
  value,
  as: Tag = "span",
  className,
  ph,
  children,
}: {
  field: TextField;
  value: string;
  as?: "span" | "h3" | "div";
  className?: string;
  ph: string;
  children?: ReactNode;
}) {
  const edit = useContext(EditTextCtx);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerText !== value) el.innerText = value;
  });
  if (!edit)
    return value ? (
      <>
        {children ?? (
          <Tag className={className}>
            <Linkify text={value} />
          </Tag>
        )}
      </>
    ) : null;
  return (
    <Tag
      ref={ref as never}
      className={`${className ?? ""} ed-live ed-live-${field}`}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      data-ph={ph}
      onPointerDown={(e) => e.stopPropagation()}
      onInput={(e) => edit(field, (e.currentTarget as HTMLElement).innerText.replace(/\n$/, ""))}
    />
  );
}

const URL_RE =
  /(https?:\/\/[^\s<]+[^\s<.,;:!?)»"']|www\.[^\s<]+[^\s<.,;:!?)»"']|\b[\w-]+(?:\.[\w-]+)*\.(?:com|ru|kz|art|io|org|net|me|app|dev|co|gg|tv|link|site|xyz|shop|store)(?:\/[^\s<]*[^\s<.,;:!?)»"'])?)/gi;

/** Text with any web addresses turned into links that open in a new tab. */
export function Linkify({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    const href = /^https?:\/\//i.test(m[0]) ? m[0] : `https://${m[0]}`;
    out.push(
      <a
        key={i}
        className="sheet-link"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          track("link_click", { url: href.slice(0, 120) });
        }}
      >
        {m[0].replace(/^https?:\/\//i, "")}
      </a>,
    );
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/*
 * Graphite shines where paper doesn't: from the scan we build a mask that is
 * opaque only on the pencil strokes, and a moving highlight shows through it.
 */
const maskCache = new Map<string, Promise<string>>();
function graphiteMask(url: string): Promise<string> {
  let p = maskCache.get(url);
  if (!p) {
    p = (async () => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height);
      const a = d.data;
      for (let i = 0; i < a.length; i += 4) {
        const l = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
        // darker pencil → more graphite → more shine; paper and light hatching stay matte
        const v = Math.min(1, Math.max(0, (225 - l) / 150)) * (a[i + 3] / 255);
        a[i] = a[i + 1] = a[i + 2] = 255;
        a[i + 3] = Math.round(v * v * 255);
      }
      g.putImageData(d, 0, 0);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
      return blob ? URL.createObjectURL(blob) : "";
    })().catch(() => "");
    maskCache.set(url, p);
  }
  return p;
}

/** A pencil drawing on textured drawing paper; the graphite catches the light as it tilts. */
function DrawingFace({ item }: { item: Item }) {
  const url = useImage(item.image);
  const [mask, setMask] = useState<{ url: string; mask: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    void graphiteMask(url).then((m) => live && setMask({ url, mask: m }));
    return () => {
      live = false;
    };
  }, [url]);
  const m = mask && mask.url === url ? mask.mask : "";
  return (
    <>
      <span
        className="drawing-tooth"
        aria-hidden="true"
        style={
          {
            opacity: item.grain ?? 0.32,
            "--gs": item.grainSize ?? 1,
          } as CSSProperties
        }
      />
      <span className="drawing-art">
        {url ? (
          <>
            <img src={url} alt={item.title || "Рисунок"} draggable={false} />
            {m && (
              <span
                className="drawing-sheen"
                style={{ "--mask": `url("${m}")` } as CSSProperties}
                aria-hidden="true"
              />
            )}
          </>
        ) : item.image ? (
          <span className="img-wait" />
        ) : (
          <span className="img-placeholder">сюда — скан рисунка</span>
        )}
      </span>
      {item.caption && (
        <span className="drawing-caption">
          <Linkify text={item.caption} />
        </span>
      )}
    </>
  );
}

/** A video card: a little screen with a cover and a big play button. */
function VideoFace({ item }: { item: Item }) {
  const [broken, setBroken] = useState("");
  const info = videoInfo(item.link);
  const own = useImage(item.image);
  const cover = item.image ? own : info.cover;
  const showCover = cover && cover !== broken;
  // "посмотреть видео" first asks for a promise; only "да" opens the video
  const [ask, setAsk] = useState(false);
  const name = (item.title || "видео").slice(0, 60);
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <>
      <Txt
        field="kicker"
        value={item.kicker ?? DEFAULT_VIDEO_KICKER}
        className="video-head"
        ph="надпись сверху"
      />
      <span className="video-screen">
        {showCover ? (
          <img src={cover} alt="" draggable={false} onError={() => setBroken(cover)} />
        ) : (
          <span className="video-static" />
        )}
        <span className="video-scan" />
        {item.caption && <span className="video-time">{item.caption}</span>}
      </span>
      <Txt field="title" value={item.title} as="h3" ph="название видео" />
      <Txt field="body" value={item.body} as="div" className="video-body" ph="пара слов о видео" />
      <span className="video-gap" />
      {/* opens the video's own site in a new tab */}
      <a
        className="video-cta video-link"
        href={info.href || undefined}
        target="_blank"
        rel="noopener noreferrer"
        onPointerDown={stop}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (!info.href) return;
          setAsk(true);
          track("video_ask", { item: name });
        }}
      >
        <span className="video-cta-dot" />
        посмотреть видео
        <span className="video-cta-arrow">→</span>
      </a>
      {ask && (
        <span className="video-ask" onPointerDown={stop} onClick={stop}>
          <span className="video-ask-q">
            обещаете досмотреть видео полностью и поставить лайк и коммент?😃
          </span>
          <span className="video-ask-btns">
            <a
              className="video-cta video-ask-yes"
              href={info.href || undefined}
              target="_blank"
              rel="noopener noreferrer"
              onPointerDown={stop}
              onClick={(e) => {
                e.stopPropagation();
                setAsk(false);
                track("video_click", { item: name, url: info.href.slice(0, 120) });
              }}
            >
              да
            </a>
            <button
              type="button"
              className="video-ask-no"
              onPointerDown={stop}
              onClick={(e) => {
                e.stopPropagation();
                setAsk(false);
                track("video_promise_no", { item: name });
              }}
            >
              нет
            </button>
          </span>
        </span>
      )}
    </>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((p, i) => (
        <p key={i}>
          <Linkify text={p} />
        </p>
      ))}
    </>
  );
}

function Scratch({ item, onReveal }: { item: Item; onReveal: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const c = canvas.current!;
    const box = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(1, box.width * dpr);
    c.height = Math.max(1, box.height * dpr);
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, "#b9b6ad");
    grad.addColorStop(0.45, "#e9e6dd");
    grad.addColorStop(0.55, "#c9c5ba");
    grad.addColorStop(1, "#a9a59b");
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "80,76,70"},${Math.random() * 0.18})`;
      g.fillRect(Math.random() * c.width, Math.random() * c.height, 1.4 * dpr, 1.4 * dpr);
    }
    g.fillStyle = "rgba(80,76,70,.55)";
    g.font = `${13 * dpr}px 'PT Mono', monospace`;
    g.textAlign = "center";
    g.fillText("✦  сотри меня  ✦", c.width / 2, c.height / 2 + 4 * dpr);
    g.globalCompositeOperation = "destination-out";
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = 26 * dpr;
  }, []);
  function scratch(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!(e.buttons & 1) && e.pointerType === "mouse") return;
    const c = canvas.current!;
    const box = c.getBoundingClientRect();
    const g = c.getContext("2d")!;
    const x = ((e.clientX - box.left) / box.width) * c.width;
    const y = ((e.clientY - box.top) / box.height) * c.height;
    const last = (c as unknown as { last?: [number, number] }).last;
    g.beginPath();
    g.moveTo(...(last ?? [x, y]));
    g.lineTo(x, y);
    g.stroke();
    (c as unknown as { last?: [number, number] }).last = [x, y];
    if (Math.random() < 0.3) sfx.scratch();
    if (!done.current && Math.random() < 0.2) {
      const data = g.getImageData(0, 0, c.width, c.height).data;
      let clear = 0;
      for (let i = 3; i < data.length; i += 64) if (data[i] === 0) clear++;
      if (clear / (data.length / 64) > 0.55) {
        done.current = true;
        onReveal();
      }
    }
  }
  return (
    <canvas
      ref={canvas}
      className="scratch-canvas"
      aria-hidden="true"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        (e.currentTarget as unknown as { last?: unknown }).last = undefined;
        scratch(e);
      }}
      onPointerMove={scratch}
      onPointerUp={(e) => ((e.currentTarget as unknown as { last?: unknown }).last = undefined)}
      data-item={item.id}
    />
  );
}

function Face({
  item,
  revealed,
  live,
  onReveal,
}: {
  item: Item;
  revealed: boolean;
  live: boolean;
  onReveal: () => void;
}) {
  const clip = edgeClip(item);
  const style: CSSProperties = clip ? { clipPath: clip } : {};
  let content: ReactNode;
  switch (item.kind) {
    case "letter":
      content = (
        <>
          <Txt
            field="kicker"
            value={item.kicker ?? DEFAULT_KICKER}
            className="letter-head"
            ph="надпись сверху"
          />
          <Txt field="title" value={item.title} as="h3" ph="заголовок" />
          <Txt field="body" value={item.body} as="div" className="ed-body" ph="текст письма">
            <Paragraphs text={item.body} />
          </Txt>
          <Txt field="signature" value={item.signature} className="signature" ph="подпись" />
          {item.image && (
            <span className="letter-pic">
              <Picture item={item} />
            </span>
          )}
        </>
      );
      break;
    case "note":
      content = (
        <>
          <Txt field="title" value={item.title} as="h3" ph="заголовок" />
          <Txt field="body" value={item.body} as="div" className="ed-body" ph="текст записки">
            <Paragraphs text={item.body} />
          </Txt>
          <Txt field="signature" value={item.signature} className="signature" ph="подпись" />
        </>
      );
      break;
    case "card":
      content = (
        <>
          <Txt field="title" value={item.title} as="h3" ph="заголовок" />
          <Txt field="body" value={item.body} as="div" className="card-body" ph="текст карточки">
            <div className="card-body">
              <Linkify text={item.body} />
            </div>
          </Txt>
          <Txt field="caption" value={item.caption} className="card-foot" ph="приписка внизу" />
        </>
      );
      break;
    case "video":
      content = <VideoFace item={item} />;
      break;
    case "drawing":
      content = <DrawingFace item={item} />;
      break;
    case "image":
      content = (
        <>
          <span className="photo">
            <Picture item={item} />
            <span className="photo-grain" />
          </span>
          {item.caption && (
            <span className="caption">
              <Linkify text={item.caption} />
            </span>
          )}
        </>
      );
      break;
    case "sticker":
      content = (
        <span className={item.image ? "sticker-img" : "sticker-art"}>
          <Picture item={item} />
        </span>
      );
      break;
    case "ticket":
      content = (
        <>
          <span className="ticket-stub" aria-hidden="true">
            <span>№</span>
            <b>{item.id.length > 4 ? "0001" : item.id}</b>
          </span>
          <span className="ticket-main">
            <h3>{item.title}</h3>
            <span className="ticket-hint">
              <Linkify text={item.body} />
            </span>
            <span className="ticket-prize">
              <span className="prize-text">
                <Linkify text={item.back} />
              </span>
              {!revealed &&
                (live ? <Scratch item={item} onReveal={onReveal} /> : <span className="foil" />)}
            </span>
            {item.caption && <span className="ticket-foot">{item.caption}</span>}
          </span>
        </>
      );
      break;
  }
  return (
    <>
      <div className="face-paper" style={style}>
        <div className="face-inner">{content}</div>
        {!!item.pics?.length && (
          <div className="face-pics">
            {item.pics.map((p) => (
              <PicView key={p.id} pic={p} />
            ))}
          </div>
        )}
      </div>
      {item.tape && (
        <>
          <span className="tape tape-a" />
          <span className="tape tape-b" />
        </>
      )}
    </>
  );
}

function Back({ item }: { item: Item }) {
  const clip = edgeClip(item);
  return (
    <div className="face-paper back-paper" style={clip ? { clipPath: clip } : {}}>
      <div className="face-inner">
        <Paragraphs text={item.back || "…"} />
      </div>
    </div>
  );
}

export type ItemState = {
  folded?: boolean;
  flipped?: boolean;
  revealed?: boolean;
};

const FOLD_MS = 950;

/**
 * A folding sheet is drawn as two halves only while it is folded or moving;
 * once it has opened it becomes one flat sheet. Returns [split, foldedClass].
 */
function useFoldStage(folded: boolean): [boolean, boolean] {
  const [split, setSplit] = useState(folded);
  const [shown, setShown] = useState(folded);
  useEffect(() => {
    if (folded) {
      setSplit(true);
      // let the halves mount open first, then fold them so the move animates
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setShown(false);
    const t = setTimeout(() => setSplit(false), FOLD_MS);
    return () => clearTimeout(t);
  }, [folded]);
  return [split, shown];
}

export function ItemView({
  item,
  u,
  state = {},
  live = false,
  onReveal = () => {},
}: {
  item: Item;
  /** Pixels per unit, already including the item's own scale. */
  u: number;
  state?: ItemState;
  live?: boolean;
  onReveal?: () => void;
}) {
  const w = item.w * u;
  const h = item.h * u;
  const folding = isFolding(item);
  const folded = folding && state.folded !== false;
  const [split, shown] = useFoldStage(folded);
  const vars = {
    "--w": `${w}px`,
    "--h": `${h}px`,
    "--fs": `${13 * u * (item.textScale ?? 1)}px`,
    "--paper": item.paper,
    "--ink": item.ink,
  } as CSSProperties;
  const cls = `paper kind-${item.kind} edge-${item.edge} tex-${item.texture} font-${item.font}`;
  const face = <Face item={item} revealed={!!state.revealed} live={live} onReveal={onReveal} />;

  const parts = folding ? foldCount(item) : 1;
  if (folding && !split) {
    // fully open and settled: one flat sheet, so both halves render identically
    return (
      <div className={`${cls} folding is-open is-flat`} style={{ ...vars, width: w, height: h }}>
        {face}
        {Array.from({ length: parts - 1 }, (_, i) => (
          <span key={i} className="crease-line" style={{ top: `${((i + 1) / parts) * 100}%` }} />
        ))}
      </div>
    );
  }
  if (folding && parts > 2) {
    // accordion: the last part stays put, the others fold up in a zig-zag above it
    const ph = h / parts;
    const panel = (k: number): ReactNode => {
      const hinge = parts - 2 - k; // 0 for the part right above the last one
      return (
        <div
          className="fold-panel"
          style={{
            height: ph,
            transform: shown
              ? `translateZ(${hinge % 2 ? -0.6 : 0.6}px) rotateX(${hinge % 2 ? 180 : -180}deg)`
              : "none",
          }}
        >
          <div className="half-face">
            <div className="half-sheet" style={{ top: -k * ph }}>
              {face}
            </div>
            {!(k === 0 && parts % 2) && <span className="fold-light" />}
          </div>
          <div className="half-face half-outside">
            <div
              className="face-paper outside-paper"
              style={edgeClip(item) ? { clipPath: edgeClip(item) } : {}}
            >
              {k === 0 && parts % 2 === 0 && item.caption && (
                <span className="outside-note">{item.caption}</span>
              )}
            </div>
          </div>
          {k > 0 && panel(k - 1)}
        </div>
      );
    };
    return (
      <div
        className={`${cls} folding folding-multi ${shown ? "is-folded" : "is-open"}`}
        style={{ ...vars, width: w, height: shown ? ph : h }}
      >
        <div className="half half-bottom" style={{ height: ph }}>
          <div className="fold-slice">
            <div className="half-sheet" style={{ top: -(parts - 1) * ph }}>
              {face}
            </div>
          </div>
          <span className="crease-shade" />
          {panel(parts - 2)}
        </div>
      </div>
    );
  }
  if (folding) {
    return (
      <div
        className={`${cls} folding ${shown ? "is-folded" : "is-open"}`}
        style={{ ...vars, width: w, height: shown ? h / 2 : h }}
      >
        <div className="half half-bottom">
          <div className="half-sheet" style={{ top: -h / 2 }}>
            {face}
          </div>
          <span className="crease-shade" />
        </div>
        <div className="half half-top">
          <div className="half-face">
            <div className="half-sheet" style={{ top: 0 }}>
              {face}
            </div>
            <span className="fold-light" />
          </div>
          <div className="half-face half-outside">
            <div
              className="face-paper outside-paper"
              style={edgeClip(item) ? { clipPath: edgeClip(item) } : {}}
            >
              {item.caption && <span className="outside-note">{item.caption}</span>}
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (item.interaction === "flip") {
    return (
      <div
        className={`${cls} flipping ${state.flipped ? "is-flipped" : ""}`}
        style={{ ...vars, width: w, height: h }}
      >
        <div className="flipper">
          <div className="flip-face">{face}</div>
          <div className="flip-face flip-back">
            <Back item={item} />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={cls} style={{ ...vars, width: w, height: h }}>
      {face}
    </div>
  );
}

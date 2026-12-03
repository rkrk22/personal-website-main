import { hasUnreadIssue, markIssueRead } from "@/lib/mail-badge";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { Pencil, SealArt, Sprig } from "./art";
import { Envelope } from "./Envelope";
import { ItemView } from "./ItemView";
import type { ItemState } from "./ItemView";
import type { Item, Scene } from "./scene";
import { ENV_H, ENV_W, footprint, isFolding, unitFor } from "./scene";
import { animatePeel, getPeel, peelLimit, setPeel, stopPeel } from "./peel";
import { preloadSounds, setSound, sfx, soundOn } from "./sfx";
import { track, trackOnce } from "./analytics";

/* The visitor's experience: a table, an envelope, and paper you can play with. */

type Phase = "sealed" | "opening" | "open";
type Placed = { x: number; y: number; r: number; z: number };
type Point = { x: number; y: number };
type Flight = { x: number; y: number; r: number; s?: number };

const SEAL = "__seal";
const SEAL_UNITS = 78;

type Drag =
  | {
      kind: "env";
      pid: number;
      sx: number;
      sy: number;
      moved: boolean;
      turn0: number;
    }
  | {
      kind: "seal";
      pid: number;
      sx: number;
      sy: number;
      moved: boolean;
      tick: number;
      base: { x: number; y: number };
    }
  | {
      kind: "pull";
      pid: number;
      sx: number;
      sy: number;
      moved: boolean;
      id: string;
      t0: number;
    }
  | {
      kind: "table";
      pid: number;
      sx: number;
      sy: number;
      moved: boolean;
      id: string;
      t0: number;
      cx: number;
      cy: number;
      r: number;
      g: Point;
      last: Point;
      hist: { x: number; y: number; t: number }[];
    };

const rot = (p: Point, deg: number): Point => {
  const a = (deg * Math.PI) / 180;
  return {
    x: p.x * Math.cos(a) - p.y * Math.sin(a),
    y: p.x * Math.sin(a) + p.y * Math.cos(a),
  };
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () =>
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

const tableTransform = (x: number, y: number, r: number, s = 1) =>
  `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(${r}deg) scale(${s})`;

function TableItem({
  id,
  px,
  r,
  z,
  label,
  lifted,
  hidden,
  takeFlight,
  reduced,
  register,
  onPointerDown,
  onKeyDown,
  onWheel,
  children,
}: {
  id: string;
  px: Point;
  r: number;
  z: number;
  label: string;
  lifted: boolean;
  hidden: boolean;
  takeFlight: (id: string) => Flight | undefined;
  reduced: boolean;
  register: (id: string, el: HTMLDivElement | null) => void;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>, id: string) => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLDivElement>, id: string) => void;
  onWheel: (e: React.WheelEvent<HTMLDivElement>, id: string) => void;
  children: ReactNode;
}) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = el.current;
    const flight = takeFlight(id);
    if (!node || !flight) return;
    const lift = node.firstElementChild as HTMLElement;
    const spin = (Math.random() - 0.5) * 14;
    const mid = { x: (flight.x + px.x) / 2, y: Math.min(flight.y, px.y) - 40 };
    lift.dataset.air = "1";
    // it was shrunk to fit the envelope: grow back to full size on the way out
    if (flight.s && flight.s < 0.999)
      node.animate([{ scale: `${flight.s}` }, { scale: "1" }], {
        duration: reduced ? 1 : Math.hypot(flight.x - px.x, flight.y - px.y) < 2 ? 320 : 700,
        easing: "cubic-bezier(.3,.7,.3,1)",
      });
    if (Math.hypot(flight.x - px.x, flight.y - px.y) < 2) {
      delete lift.dataset.air;
      return;
    }
    const anim = node.animate(
      [
        { transform: tableTransform(flight.x, flight.y, flight.r) },
        {
          transform: tableTransform(mid.x, mid.y, (flight.r + r) / 2 + spin, 1.08),
          offset: 0.45,
        },
        { transform: tableTransform(px.x, px.y, r) },
      ],
      { duration: reduced ? 1 : 860, easing: "cubic-bezier(.32,.72,.28,1)" },
    );
    anim.onfinish = () => {
      delete lift.dataset.air;
      if (reduced) return;
      lift.dataset.settle = "1";
      sfx.drop();
      setTimeout(() => delete lift.dataset.settle, 420);
    };
    // Only on the first appearance of this item on the table.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={(node) => {
        el.current = node;
        register(id, node);
      }}
      className="table-item"
      style={{
        transform: tableTransform(px.x, px.y, r),
        zIndex: z,
        visibility: hidden ? "hidden" : undefined,
      }}
      role="button"
      tabIndex={hidden ? -1 : 0}
      aria-label={label}
      onPointerDown={(e) => onPointerDown(e, id)}
      onKeyDown={(e) => onKeyDown(e, id)}
      onWheel={(e) => onWheel(e, id)}
    >
      <div className={`lift ${lifted ? "is-lifted" : ""}`}>{children}</div>
    </div>
  );
}

function Inspector({
  item,
  state,
  from,
  stage,
  tableU,
  reduced,
  getTarget,
  onClosed,
  onState,
}: {
  item: Item;
  state: ItemState;
  from: { x: number; y: number; r: number };
  stage: { W: number; H: number };
  tableU: number;
  reduced: boolean;
  getTarget: () => { x: number; y: number; r: number } | null;
  onClosed: () => void;
  onState: (patch: ItemState) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tilt = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const controlsH = 76;
  const folding = isFolding(item);
  const folded = folding && state.folded !== false;
  const viewH = stage.H - controlsH;
  const w = item.w * item.scale;
  const h = item.h * item.scale;
  // the whole sheet on screen…
  const fitAll = Math.min((stage.W * 0.9) / w, (viewH * 0.84) / h, 3.2);
  // …or, for a long one, a readable width with scrolling down
  const readable = Math.min(
    Math.min(stage.W * 0.92, 620) / w,
    (viewH * 0.84) / footprint(item, { folded: true }).h,
    3.2,
  );
  const scroll = readable > fitAll * 1.25;
  const ui = scroll ? readable : fitAll;

  const offset = (p: { x: number; y: number }) => ({
    x: p.x - stage.W / 2,
    y: p.y - (stage.H - controlsH) / 2,
  });

  useLayoutEffect(() => {
    const o = offset(from);
    box.current?.animate(
      [
        {
          transform: `translate(${o.x}px, ${o.y}px) rotate(${from.r}deg) scale(${tableU / ui})`,
        },
        {
          transform: "translate(0, -14px) rotate(0deg) scale(1.02)",
          offset: 0.7,
        },
        { transform: "none" },
      ],
      { duration: reduced ? 1 : 620, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
    panel.current?.querySelector("button")?.focus({ preventScroll: true });
    if (folded) {
      const t = setTimeout(
        () => {
          onState({ folded: false });
          sfx.unfold();
        },
        reduced ? 0 : 520,
      );
      return () => clearTimeout(t);
    }
    // Runs once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function close() {
    if (closing.current) return;
    closing.current = true;
    const to = getTarget();
    if (!to || !box.current) return onClosed();
    // a long sheet folds itself back up before going back to the table
    if (scroll && folding && !folded) {
      box.current.closest(".inspect-stage")?.scrollTo({ top: 0, behavior: "smooth" });
      onState({ folded: true });
      sfx.unfold();
      setTimeout(() => flyBack(to), reduced ? 0 : 900);
      return;
    }
    flyBack(to);
  }

  function flyBack(to: { x: number; y: number; r: number }) {
    if (!box.current) return onClosed();
    // fly back from wherever the sheet is now (it may be scrolled)
    const root = box.current.closest(".inspect")!.getBoundingClientRect();
    const b = box.current.getBoundingClientRect();
    const o = {
      x: to.x - (b.left + b.width / 2 - root.left),
      y: to.y - (b.top + b.height / 2 - root.top),
    };
    const anim = box.current.animate(
      [
        { transform: "none" },
        {
          transform: `translate(${o.x}px, ${o.y}px) rotate(${to.r}deg) scale(${tableU / ui})`,
        },
      ],
      {
        duration: reduced ? 1 : 460,
        easing: "cubic-bezier(.5,0,.3,1)",
        fill: "forwards",
      },
    );
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onClosed();
    };
    anim.onfinish = finish;
    anim.oncancel = finish;
    setTimeout(finish, reduced ? 50 : 1000);
  }

  function key(e: ReactKeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
    if (e.key === "Tab") {
      const nodes = [...(panel.current?.querySelectorAll("button") ?? [])];
      if (!nodes.length) return;
      const i = nodes.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      nodes[(i + (e.shiftKey ? -1 : 1) + nodes.length) % nodes.length].focus();
    }
  }

  // The tilt eases toward where the pointer says, frame by frame, so uneven
  // touch events never make it jump.
  const aim = useRef({ x: 0, y: 0 });
  const cur = useRef({ x: 0, y: 0 });
  const raf = useRef(0);
  const touchFrom = useRef<{ x: number; y: number; ax: number; ay: number } | null>(null);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function render() {
    const el = tilt.current;
    if (!el) return;
    const drawing = item.kind === "drawing";
    const c = cur.current;
    const t = aim.current;
    c.x += (t.x - c.x) * (drawing ? 0.2 : 0.12);
    c.y += (t.y - c.y) * (drawing ? 0.2 : 0.12);
    const k = drawing ? 4 : 1;
    const g = drawing ? 50 : 40;
    el.style.setProperty("--rx", `${-c.y * 6 * k}deg`);
    el.style.setProperty("--ry", `${c.x * 7 * k}deg`);
    el.style.setProperty("--gx", `${50 + c.x * g}%`);
    el.style.setProperty("--gy", `${50 + c.y * g}%`);
    raf.current =
      Math.abs(t.x - c.x) + Math.abs(t.y - c.y) > 0.002 ? requestAnimationFrame(render) : 0;
  }

  function canTilt(e: ReactPointerEvent) {
    return !(
      reduced ||
      scroll ||
      (e.buttons && item.kind !== "drawing" && e.pointerType !== "touch") ||
      item.interaction === "scratch" ||
      !tilt.current
    );
  }

  function down(e: ReactPointerEvent) {
    // with a finger, tilt by dragging: from wherever the tilt is now
    if (e.pointerType === "touch" && canTilt(e))
      touchFrom.current = { x: e.clientX, y: e.clientY, ax: aim.current.x, ay: aim.current.y };
  }

  function move(e: ReactPointerEvent) {
    if (!canTilt(e)) return;
    const b = tilt.current!.getBoundingClientRect();
    const drawing = item.kind === "drawing";
    if (e.pointerType === "touch") {
      const f = touchFrom.current;
      if (!f) return;
      const span = drawing ? 220 : 320;
      aim.current = {
        x: clamp(f.ax + (e.clientX - f.x) / span, -1, 1),
        y: clamp(f.ay + (e.clientY - f.y) / span, -1, 1),
      };
    } else {
      // a drawing reacts sooner and tilts much further, so the graphite really catches the light
      const reach = drawing ? 20 : 120;
      aim.current = {
        x: clamp((e.clientX - (b.left + b.width / 2)) / (b.width / 2 + reach), -1, 1),
        y: clamp((e.clientY - (b.top + b.height / 2)) / (b.height / 2 + reach), -1, 1),
      };
    }
    if (!raf.current) raf.current = requestAnimationFrame(render);
  }

  return (
    <div
      className="inspect"
      role="dialog"
      aria-modal="true"
      aria-label={item.title || "Предмет из конверта"}
      onKeyDown={key}
      onPointerMove={move}
      onPointerDownCapture={down}
      onPointerUp={() => (touchFrom.current = null)}
      onPointerCancel={() => (touchFrom.current = null)}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
      style={!scroll && item.interaction !== "scratch" ? { touchAction: "none" } : undefined}
    >
      <div
        className={`inspect-stage ${scroll ? "is-scroll" : ""}`}
        style={{ height: stage.H - controlsH }}
        onPointerDown={(e) => e.target === e.currentTarget && close()}
      >
        <div className="inspect-box" ref={box}>
          <div className={`inspect-tilt k-${item.kind}`} ref={tilt}>
            <ItemView
              item={item}
              u={ui * item.scale}
              state={state}
              live
              onReveal={() => {
                onState({ revealed: true });
                sfx.chime();
              }}
            />
            <span className="inspect-glare" />
          </div>
        </div>
      </div>
      <div className="inspect-panel" ref={panel}>
        {folding && (
          <button
            type="button"
            onClick={() => {
              onState({ folded: !folded });
              sfx.unfold();
            }}
          >
            {folded ? "развернуть" : "сложить"}
          </button>
        )}
        {item.interaction === "flip" && (
          <button
            type="button"
            onClick={() => {
              onState({ flipped: !state.flipped });
              sfx.slide();
            }}
          >
            перевернуть
          </button>
        )}
        {item.interaction === "scratch" && !state.revealed && (
          <button
            type="button"
            onClick={() => {
              onState({ revealed: true });
              sfx.chime();
            }}
          >
            стереть всё
          </button>
        )}
        <button type="button" className="inspect-close" onClick={close}>
          положить на стол
        </button>
      </div>
    </div>
  );
}

const HOVER_LIFT = { x: -13, y: -12 };

/**
 * Where an item sits inside the envelope, kept between the side walls: its
 * turned outline must fit the pocket's width, so nothing pokes out sideways.
 */
/** How much an item is shrunk while it sits in the envelope, so it fits inside it. */
function insideFit(item: Item, state: ItemState | undefined) {
  const f = footprint(item, state);
  return Math.min(1, (ENV_W - 12) / f.w, (ENV_H - 14) / f.h);
}

function insidePose(item: Item, state: ItemState | undefined) {
  const k = insideFit(item, state);
  const full = footprint(item, state);
  const f = { w: full.w * k, h: full.h * k };
  const half = ENV_W / 2 - 4;
  const hw = (r: number) => {
    const a = (r * Math.PI) / 180;
    return (Math.abs(f.w * Math.cos(a)) + Math.abs(f.h * Math.sin(a))) / 2;
  };
  let r = item.inR;
  // too wide when turned: straighten it until it fits (or as far as it goes)
  for (let i = 0; i < 20 && hw(r) > half && Math.abs(r) > 0.5; i++) r *= 0.8;
  const room = Math.max(0, half - hw(r));
  return { x: clamp(item.inX, -room, room), r, room };
}

const HINTS: Record<string, string> = {
  sealed: "потяни за наклейку, чтобы отклеить",
  sealedWax: "потяни печать — или просто нажми на неё",
  turned: "наклейка на другой стороне — переверни конверт",
  open: "вытяни то, что лежит спереди",
  done: "всё на столе · нажми на листок, чтобы рассмотреть",
};

/** How an item shows up in the stats: its title (or kind) and kind. */
const label = (it: Item) => ({ item: (it.title || it.kind).slice(0, 60), kind: it.kind });

export function Experience({
  scene,
  onEdit,
  embedded = false,
}: {
  scene: Scene;
  onEdit?: () => void;
  embedded?: boolean;
}) {
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const envRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const sealRef = useRef<HTMLButtonElement>(null);
  const flapRef = useRef<HTMLDivElement>(null);
  const tableEls = useRef<Record<string, HTMLDivElement | null>>({});
  const insideEls = useRef<Record<string, HTMLDivElement | null>>({});
  const flights = useRef<Record<string, Flight>>({});
  const drag = useRef<Drag | null>(null);
  const topZ = useRef(100);
  const busy = useRef(false);
  const env = useRef({ turn: 0, tx: 0, ty: 0 });

  const [size, setSize] = useState({ W: 1200, H: 800 });
  const [phase, setPhase] = useState<Phase>("sealed");
  const [sealOn, setSealOn] = useState(true);
  const [turned, setTurned] = useState(false);
  const [out, setOut] = useState<Record<string, Placed>>({});
  const [states, setStates] = useState<Record<string, ItemState>>({});
  const [lifted, setLifted] = useState<string | null>(null);
  /** The "pull out what's in front" hint goes away once the visitor starts pulling. */
  const [pulledOnce, setPulledOnce] = useState(false);
  const [unread, setUnread] = useState(hasUnreadIssue);
  // recorded sounds load on the first touch or key press, not with the page
  useEffect(() => {
    const off = () => {
      window.removeEventListener("pointerdown", go);
      window.removeEventListener("keydown", go);
    };
    const go = () => {
      preloadSounds();
      off();
    };
    window.addEventListener("pointerdown", go);
    window.addEventListener("keydown", go);
    return off;
  }, []);
  const [inspect, setInspect] = useState<{
    id: string;
    from: { x: number; y: number; r: number };
  } | null>(null);
  const [crumbs, setCrumbs] = useState<{ key: number; x: number; y: number }[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [sound, setSoundState] = useState(soundOn);
  const [said, say] = useState("");
  const [showDoneHint, setShowDoneHint] = useState(true);

  const { W, H } = size;
  // Room for the site header above and the links below; the open flap needs 188 extra units.
  const headerH = scene.surface === "white" ? (W < 640 ? 130 : 110) : 70;
  const footerH = 56;
  const u = Math.max(0.5, Math.min(unitFor(W, H), (H - headerH - footerH) / (ENV_H + 188)));
  const envC = {
    x: W / 2,
    y:
      phase === "sealed"
        ? Math.max(H * 0.5, headerH + (ENV_H / 2) * u + 24)
        : Math.min(
            Math.max(H * 0.5, headerH + (ENV_H / 2 + 188) * u),
            H - footerH - (ENV_H / 2) * u,
          ),
  };
  const items = useMemo(() => [...scene.items].sort((a, b) => a.order - b.order), [scene.items]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const inside = items.filter((i) => !out[i.id]);

  // analytics: a visit, each thing taken out, and everything out
  useEffect(() => {
    if (!embedded) trackOnce("envelope_view");
  }, [embedded]);
  useEffect(() => {
    if (embedded) return;
    for (const it of items) if (out[it.id]) trackOnce("item_out", label(it));
    if (items.length && items.every((i) => out[i.id])) trackOnce("all_out");
  }, [out, items, embedded]);
  const next = inside[0];

  useLayoutEffect(() => {
    const node = stageRef.current!;
    const measure = () => setSize({ W: node.clientWidth, H: node.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (inside.length || phase !== "open") return;
    const t = setTimeout(() => setShowDoneHint(false), 9000);
    return () => clearTimeout(t);
  }, [inside.length, phase]);

  const applyEnv = useCallback((smooth: boolean) => {
    const node = envRef.current;
    if (!node) return;
    const { turn, tx, ty } = env.current;
    node.style.transition = smooth ? "" : "none";
    node.style.transform = `rotateX(${tx}deg) rotateY(${turn + ty}deg)`;
    const shadow = shadowRef.current;
    if (shadow) {
      // the shadow narrows and fades as the envelope turns edge-on: a sheet of
      // paper seen side-on hardly shadows anything
      const k = Math.abs(Math.cos(((turn + ty) * Math.PI) / 180));
      const ease = "0.9s cubic-bezier(0.2, 1.25, 0.35, 1)";
      shadow.style.transition = smooth ? `transform ${ease}, --shadow-o 0.6s ease` : "none";
      shadow.style.transform = `translate(-50%, -46%) scale(${0.96 * Math.max(0.03, k)}, 0.96)`;
      shadow.style.setProperty("--shadow-o", String(Math.min(1, Math.max(0, (k - 0.08) * 1.8))));
    }
  }, []);

  const toStage = (e: { clientX: number; clientY: number }) => {
    const b = stageRef.current!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const pct = (p: Point) => ({ x: (p.x / W) * 100, y: (p.y / H) * 100 });
  const pxOf = (pl: { x: number; y: number }) => ({
    x: (pl.x * W) / 100,
    y: (pl.y * H) / 100,
  });

  const takeFlight = useCallback((id: string) => {
    const f = flights.current[id];
    delete flights.current[id];
    return f;
  }, []);

  const place = useCallback((id: string, at: Placed, from?: Flight) => {
    if (from) flights.current[id] = from;
    setOut((o) => ({ ...o, [id]: at }));
  }, []);

  function landingFor(item: Item) {
    const f = footprint(item, states[item.id]);
    const mx = Math.min(45, ((f.w * u) / 2 / W) * 100 + 1);
    const my = Math.min(45, ((f.h * u) / 2 / H) * 100 + 1);
    // keep landing spots clear of the site header and the links at the bottom
    const top = scene.surface === "white" ? ((W < 640 ? 140 : 120) / H) * 100 : 4;
    const bottom = scene.surface === "white" ? (64 / H) * 100 : 0;
    return {
      x: clamp(item.x, mx, 100 - mx),
      y: clamp(item.y, Math.min(my + top, 50), Math.max(100 - my - bottom, 50)),
      r: item.r,
      z: ++topZ.current,
    };
  }

  /* ——— seal ——— */
  /** Tap or keyboard: the sticker peels itself off. */
  function autoPeel() {
    const s = sealRef.current;
    if (!s || phase !== "sealed") return;
    if (scene.envelope.seal === "wax") return popSeal();
    s.classList.add("is-peeling");
    const limit = peelLimit(s) * 1.02;
    let tick = 0;
    void animatePeel(s, { x: -0.74 * limit, y: -0.67 * limit }, reduced ? 1 : 640, "inout", (p) => {
      const t = Math.floor(Math.hypot(p.x, p.y) / 14);
      if (t > tick) {
        tick = t;
        sfx.peelTick();
      }
    }).then(popSeal);
  }

  function onSealHover(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = sealRef.current;
    if (!s || drag.current || reduced || e.pointerType !== "mouse" || phase !== "sealed") return;
    if (scene.envelope.seal === "wax" || s.classList.contains("is-peeling")) return;
    if (e.type === "pointerenter") void animatePeel(s, HOVER_LIFT, 300, "back");
    else void animatePeel(s, { x: 0, y: 0 }, 220, "out");
  }

  function popSeal() {
    if (phase !== "sealed" || !sealRef.current) return;
    const b = sealRef.current.getBoundingClientRect();
    const c = toStage({
      clientX: b.left + b.width / 2,
      clientY: b.top + b.height / 2,
    });
    const wax = scene.envelope.seal === "wax";
    if (wax) sfx.crack();
    else sfx.peel();
    if (wax && !reduced) {
      const key = Date.now();
      setCrumbs((list) => [...list, { key, x: c.x, y: c.y }]);
      setTimeout(() => setCrumbs((list) => list.filter((k) => k.key !== key)), 1100);
    }
    const target = pct({
      x: clamp(envC.x + 255 * u, 50, W - 50),
      y: clamp(envC.y + 175 * u, 60, H - 50),
    });
    place(SEAL, { x: target.x, y: target.y, r: 18, z: ++topZ.current }, { x: c.x, y: c.y, r: 0 });
    setSealOn(false);
    setPhase("opening");
    trackOnce("seal_open");
    if (!location.hash.includes("editor")) markIssueRead();
    setUnread(false);
    say(wax ? "Печать снята. Конверт открывается." : "Наклейка отклеена. Конверт открывается.");
    setTimeout(() => sfx.flap(), reduced ? 0 : 140);
    setTimeout(() => setPhase("open"), reduced ? 0 : 1150);
  }

  /* ——— taking things out ——— */
  function extractAuto(id: string) {
    const item = byId.get(id);
    const el = insideEls.current[id];
    if (!item || !el || busy.current || phase === "sealed") return;
    busy.current = true;
    setPulledOnce(true);
    sfx.pullOut();
    const rise = footprint(item, states[id]).h * insideFit(item, states[id]) * u * 0.8 + 40 * u;
    const anim = el.animate(
      [{ transform: "translateY(0)" }, { transform: `translateY(${-rise}px)` }],
      {
        duration: reduced ? 1 : 460,
        easing: "cubic-bezier(.5,0,.4,1)",
        fill: "forwards",
      },
    );
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      const b = el.getBoundingClientRect();
      const c = toStage({
        clientX: b.left + b.width / 2,
        clientY: b.top + b.height / 2,
      });
      place(id, landingFor(item), {
        x: c.x,
        y: c.y,
        r: item.inR,
        s: insideFit(item, states[id]),
      });
      say(`${item.title || "Предмет"} теперь на столе.`);
      busy.current = false;
    };
    anim.onfinish = land;
    // if the animation is ever cancelled, still land it: never stay "busy"
    anim.oncancel = land;
    setTimeout(land, reduced ? 50 : 1200);
  }

  function nudgeNext() {
    const el = next && insideEls.current[next.id];
    el?.animate(
      [
        { transform: "translateY(0)" },
        { transform: `translateY(${-14 * u}px) rotate(-1deg)` },
        { transform: "translateY(0)" },
      ],
      { duration: 420, easing: "ease-out" },
    );
  }

  /* ——— pointer handling (one shared controller) ——— */
  function startTable(
    e: { clientX: number; clientY: number; pointerId: number },
    id: string,
    moved: boolean,
  ) {
    const pl = out[id] ?? flightsPending(id);
    if (!pl) return;
    const c = pxOf(pl);
    const p = toStage(e);
    const g = rot({ x: p.x - c.x, y: p.y - c.y }, -pl.r);
    drag.current = {
      kind: "table",
      pid: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      moved,
      id,
      t0: performance.now(),
      cx: c.x,
      cy: c.y,
      r: pl.r,
      g,
      last: p,
      hist: [{ ...p, t: performance.now() }],
    };
  }
  const pendingRef = useRef<Record<string, Placed>>({});
  const flightsPending = (id: string) => pendingRef.current[id];

  // Keep the whole gesture on the table itself. A finger is otherwise bound to
  // the element it first touched, and when that element leaves the page (a
  // sheet sliding out of the envelope, the seal coming off) some mobile
  // browsers stop reporting the finger at all, leaving the drag hanging.
  function hold(e: ReactPointerEvent) {
    try {
      stageRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
  }

  function onItemDown(e: ReactPointerEvent<HTMLDivElement>, id: string) {
    if (e.button !== 0 || drag.current) return;
    e.preventDefault();
    e.stopPropagation();
    const node = tableEls.current[id];
    node?.getAnimations().forEach((a) => a.finish());
    startTable(e, id, false);
    hold(e);
    setOut((o) => (o[id] ? { ...o, [id]: { ...o[id], z: ++topZ.current } } : o));
  }

  function onSealDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || drag.current) return;
    e.preventDefault();
    e.stopPropagation();
    drag.current = {
      kind: "seal",
      pid: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
      tick: 0,
      base: { x: 0, y: 0 },
    };
    hold(e);
    const s = sealRef.current;
    if (s && scene.envelope.seal !== "wax" && drag.current.kind === "seal") {
      // pick up from wherever the hover lift left the edge, so nothing jumps
      stopPeel(s);
      drag.current.base = getPeel(s);
    }
  }

  function onInsideDown(e: ReactPointerEvent<HTMLDivElement>, id: string) {
    if (e.button !== 0 || drag.current || phase === "sealed") return;
    e.preventDefault();
    e.stopPropagation();
    if (id !== next?.id) {
      nudgeNext();
      say(`Сначала то, что спереди: ${next?.title || "предмет"}.`);
      return;
    }
    if (busy.current) return;
    setPulledOnce(true);
    drag.current = {
      kind: "pull",
      pid: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
      id,
      t0: performance.now(),
    };
    hold(e);
  }

  function onEnvDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || drag.current || phase !== "sealed") return;
    e.preventDefault();
    drag.current = {
      kind: "env",
      pid: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
      turn0: env.current.turn,
    };
  }

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pid) return;
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < 5) return;
        d.moved = true;
        if (d.kind === "table") {
          setLifted(d.id);
          sfx.pick();
        }
        if (d.kind === "pull") sfx.pullOut();
      }
      if (d.kind === "env") {
        env.current.turn = d.turn0 + dx * 0.55;
        env.current.tx = clamp(-dy * 0.18, -22, 22);
        env.current.ty = 0;
        applyEnv(false);
      } else if (d.kind === "seal" && scene.envelope.seal !== "wax") {
        // peel the sticker: its trailing edge follows the finger
        const s = sealRef.current;
        if (!s) return;
        s.classList.add("is-peeling");
        const len = Math.hypot(dx, dy);
        const k = Math.max(0, 1 - len / 40);
        setPeel(s, { x: dx + d.base.x * k, y: dy + d.base.y * k });
        const tick = Math.floor(len / 14);
        if (tick > d.tick) {
          d.tick = tick;
          sfx.peelTick();
          navigator.vibrate?.(3);
        }
        if (len > peelLimit(s)) {
          drag.current = null;
          popSeal();
        }
      } else if (d.kind === "seal") {
        const len = Math.hypot(dx, dy);
        const s = sealRef.current;
        if (s) {
          s.style.transition = "none";
          s.style.setProperty("--pull-x", `${dx * 0.38}px`);
          s.style.setProperty("--pull-y", `${dy * 0.38}px`);
          s.style.setProperty("--pull-r", `${dx * 0.12}deg`);
          s.style.setProperty("--pull-rx", `${clamp(-dy * 0.45, -40, 40)}deg`);
          s.style.setProperty("--pull-ry", `${clamp(dx * 0.45, -40, 40)}deg`);
          s.style.setProperty("--pull-s", `${1 + Math.min(len, 90) / 600}`);
        }
        flapRef.current?.style.setProperty("--lift", `${Math.min(len, 90) * 0.11}deg`);
        if (len > 92) {
          drag.current = null;
          resetSealStyles(false);
          popSeal();
        }
      } else if (d.kind === "pull") {
        const item = byId.get(d.id);
        const el = insideEls.current[d.id];
        if (!item || !el) return;
        const pull = Math.max(0, -dy);
        const resist = pull > 0 ? pull : -Math.sqrt(-Math.min(0, -dy)) * 2;
        // while it is still in the pocket it can only shift as far as the side walls
        const pose = insidePose(item, states[d.id]);
        const side = clamp(dx * 0.25, (-pose.room - pose.x) * u, (pose.room - pose.x) * u);
        el.style.transform = `translate(${side}px, ${-resist}px)`;
        const need =
          footprint(item, states[d.id]).h * insideFit(item, states[d.id]) * u * 0.6 + 30 * u;
        if (pull > need) {
          const b = el.getBoundingClientRect();
          const c = toStage({
            clientX: b.left + b.width / 2,
            clientY: b.top + b.height / 2,
          });
          const at: Placed = { ...pct(c), r: item.inR, z: ++topZ.current };
          pendingRef.current[d.id] = at;
          startTable(e, d.id, true);
          setLifted(d.id);
          place(d.id, at, { x: c.x, y: c.y, r: item.inR, s: insideFit(item, states[d.id]) });
          say(`${item.title || "Предмет"} теперь на столе.`);
        }
      } else if (d.kind === "table") {
        const p = toStage(e);
        const mx = p.x - d.last.x;
        const my = p.y - d.last.y;
        const arm = rot(d.g, d.r);
        const len2 = arm.x * arm.x + arm.y * arm.y;
        if (!reduced && len2 > 400) {
          const swing = ((arm.x * my - arm.y * mx) / (len2 + 1600)) * 57.3 * 0.55;
          d.r += clamp(swing, -6, 6);
        }
        const g = rot(d.g, d.r);
        d.cx = clamp(p.x - g.x, 10, W - 10);
        d.cy = clamp(p.y - g.y, headerH, H - 10);
        d.last = p;
        d.hist.push({ ...p, t: performance.now() });
        if (d.hist.length > 6) d.hist.shift();
        const el = tableEls.current[d.id];
        if (el) el.style.transform = tableTransform(d.cx, d.cy, d.r);
      }
    };

    const up = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pid) return;
      drag.current = null;
      if (d.kind === "env") {
        if (!d.moved) {
          if (turned) {
            env.current.turn += 180;
            setTurned(false);
            sfx.slide();
          } else if (scene.envelope.seal === "wax") {
            // nudge the wax seal's art (animating the button itself would drop
            // its positioning transform and make the seal vanish for a moment)
            sealRef.current?.firstElementChild?.animate(
              [
                { transform: "scale(1)" },
                { transform: "scale(1.12) rotate(-6deg)" },
                { transform: "scale(1)" },
              ],
              { duration: 420, easing: "ease-out" },
            );
          }
        }
        const snapped = Math.round(env.current.turn / 180) * 180;
        const flipped = Math.abs(snapped / 180) % 2 === 1;
        if (d.moved && flipped !== turned) sfx.slide();
        env.current = { turn: snapped, tx: 0, ty: 0 };
        setTurned(flipped);
        if (flipped) trackOnce("envelope_turned");
        applyEnv(true);
      } else if (d.kind === "seal" && scene.envelope.seal !== "wax") {
        const s = sealRef.current;
        if (s && d.moved) {
          // let go too early: the sticker settles back down, smoothly
          s.classList.remove("is-peeling");
          const rest = s.matches(":hover") && !reduced ? HOVER_LIFT : { x: 0, y: 0 };
          void animatePeel(s, rest, reduced ? 1 : 380, "out");
          setTimeout(() => sfx.settle(), 200);
        }
      } else if (d.kind === "seal") {
        resetSealStyles(true);
        if (!d.moved) {
          sealRef.current?.firstElementChild
            ?.animate(
              [
                { transform: "none" },
                { transform: "translate(4px,-6px) rotate(8deg) scale(1.06)" },
                { transform: "none" },
              ],
              { duration: reduced ? 1 : 300, easing: "ease-out" },
            )
            .finished.then(popSeal, popSeal);
        }
      } else if (d.kind === "pull") {
        const el = insideEls.current[d.id];
        if (!d.moved) extractAuto(d.id);
        else if (el) {
          const from = el.style.transform;
          el.style.transform = "";
          el.animate([{ transform: from }, { transform: "none" }], {
            duration: reduced ? 1 : 380,
            easing: "cubic-bezier(.2,1.4,.4,1)",
          });
        }
      } else if (d.kind === "table") {
        delete pendingRef.current[d.id];
        if (!d.moved) {
          if (d.id !== SEAL && performance.now() - d.t0 < 600) openInspect(d.id, false);
          return;
        }
        glide(d);
      }
    };

    // A release the page never heard about (let go outside the window, a
    // context menu, a gesture the OS swallowed) must not leave a drag hanging:
    // that would block every later click.
    const release = () => {
      const d = drag.current;
      if (d) up({ pointerId: d.pid } as PointerEvent);
    };
    const moveGuard = (e: PointerEvent) => {
      const d = drag.current;
      if (d && e.pointerId === d.pid && e.pointerType === "mouse" && e.buttons === 0) {
        release();
        return;
      }
      move(e);
    };
    // a fresh press means the previous one is over, whatever we missed
    const downGuard = (e: PointerEvent) => {
      if (drag.current && e.isPrimary) release();
    };

    window.addEventListener("pointermove", moveGuard);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("pointerdown", downGuard, true);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("pointermove", moveGuard);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("pointerdown", downGuard, true);
      window.removeEventListener("blur", release);
    };
  });

  function resetSealStyles(smooth: boolean) {
    const s = sealRef.current;
    if (s) {
      s.style.transition = smooth ? "" : "none";
      ["--pull-x", "--pull-y", "--pull-r", "--pull-s", "--pull-rx", "--pull-ry"].forEach((k) =>
        s.style.removeProperty(k),
      );
    }
    flapRef.current?.style.removeProperty("--lift");
  }

  function glide(d: Extract<Drag, { kind: "table" }>) {
    const el = tableEls.current[d.id];
    const first = d.hist[0];
    const last = d.hist[d.hist.length - 1];
    const dt = Math.max(16, last.t - first.t);
    let vx = performance.now() - last.t > 80 ? 0 : (last.x - first.x) / dt;
    let vy = performance.now() - last.t > 80 ? 0 : (last.y - first.y) / dt;
    const speed = Math.hypot(vx, vy);
    if (speed > 2.4) {
      vx *= 2.4 / speed;
      vy *= 2.4 / speed;
    }
    let { cx, cy, r } = d;
    const spin = clamp(vx * 3, -4, 4);
    const finish = () => {
      setOut((o) => ({
        ...o,
        [d.id]: { ...o[d.id], ...pct({ x: cx, y: cy }), r },
      }));
      setLifted(null);
      const lift = el?.firstElementChild as HTMLElement | undefined;
      if (lift && !reduced) {
        lift.dataset.settle = "1";
        setTimeout(() => delete lift.dataset.settle, 420);
      }
      sfx.drop();
    };
    if (reduced || Math.hypot(vx, vy) < 0.05) return finish();
    let prev = performance.now();
    let rSpeed = spin;
    const step = (now: number) => {
      const t = Math.min(40, now - prev);
      prev = now;
      cx = clamp(cx + vx * t, 10, W - 10);
      cy = clamp(cy + vy * t, headerH, H - 10);
      r += rSpeed * (t / 16);
      const k = Math.pow(0.9, t / 16);
      vx *= k;
      vy *= k;
      rSpeed *= k;
      if (el) el.style.transform = tableTransform(cx, cy, r);
      if (Math.hypot(vx, vy) > 0.03 && drag.current === null) requestAnimationFrame(step);
      else finish();
    };
    requestAnimationFrame(step);
  }

  /* ——— close-up ——— */
  // Focus goes back to the paper only for keyboard users, so mouse users never see a focus frame.
  const keyboardOpen = useRef(false);
  function openInspect(id: string, byKeyboard = true) {
    keyboardOpen.current = byKeyboard;
    const pl = out[id];
    if (!pl) return;
    setInspect({ id, from: { ...pxOf(pl), r: pl.r } });
    sfx.pick();
    const it = byId.get(id);
    if (it) trackOnce("item_open", label(it));
  }

  function inspectTarget() {
    const pl = inspect && out[inspect.id];
    return pl ? { ...pxOf(pl), r: pl.r } : null;
  }

  const returnFocus = useRef<string | null>(null);
  function closedInspect() {
    returnFocus.current = keyboardOpen.current ? (inspect?.id ?? null) : null;
    setInspect(null);
    sfx.drop();
  }
  useEffect(() => {
    if (inspect || !returnFocus.current) return;
    tableEls.current[returnFocus.current]?.focus({ preventScroll: true });
    returnFocus.current = null;
  }, [inspect]);

  function patchState(id: string, patch: ItemState) {
    const it = byId.get(id);
    if (it) {
      if (patch.folded === false) trackOnce("item_unfold", label(it));
      if (patch.flipped) trackOnce("item_flip", label(it));
      if (patch.revealed) trackOnce("ticket_scratched", label(it));
    }
    setStates((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  }

  /* ——— keyboard ——— */
  function onItemKey(e: ReactKeyboardEvent<HTMLDivElement>, id: string) {
    const pl = out[id];
    if (!pl) return;
    const step = e.shiftKey ? 5 : 1;
    const move: Record<string, [number, number, number]> = {
      ArrowLeft: [-step, 0, 0],
      ArrowRight: [step, 0, 0],
      ArrowUp: [0, -step, 0],
      ArrowDown: [0, step, 0],
      "[": [0, 0, -5],
      "]": [0, 0, 5],
    };
    if (move[e.key]) {
      e.preventDefault();
      const [mx, my, mr] = move[e.key];
      setOut((o) => ({
        ...o,
        [id]: {
          ...pl,
          x: clamp(pl.x + mx, 2, 98),
          y: clamp(pl.y + my, 2, 98),
          r: pl.r + mr,
          z: ++topZ.current,
        },
      }));
    } else if ((e.key === "Enter" || e.key === " ") && id !== SEAL) {
      e.preventDefault();
      openInspect(id);
    }
  }
  function onItemWheel(e: React.WheelEvent<HTMLDivElement>, id: string) {
    if (drag.current) return;
    const pl = out[id];
    if (!pl) return;
    setOut((o) => ({
      ...o,
      [id]: { ...pl, r: pl.r + clamp(e.deltaY * 0.08, -6, 6) },
    }));
  }

  function onStageMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current || reduced || e.pointerType !== "mouse") return;
    const p = toStage(e);
    const k = phase === "sealed" ? 1 : 0.4;
    env.current.tx = clamp(-((p.y - envC.y) / H) * 10 * k, -6, 6);
    env.current.ty = clamp(((p.x - envC.x) / W) * 14 * k, -7, 7);
    applyEnv(true);
  }

  function resetAll() {
    track("reseal");
    stageRef.current?.classList.add("is-resetting");
    setTimeout(
      () => {
        setOut({});
        setStates({});
        setPulledOnce(false);
        setPhase("sealed");
        setSealOn(true);
        setTurned(false);
        setInspect(null);
        setShowDoneHint(true);
        flights.current = {};
        env.current = { turn: 0, tx: 0, ty: 0 };
        applyEnv(true);
        stageRef.current?.classList.remove("is-resetting");
        say("Конверт снова запечатан.");
      },
      reduced ? 0 : 380,
    );
  }

  const hint =
    phase === "sealed"
      ? turned
        ? HINTS.turned
        : scene.envelope.seal === "wax"
          ? HINTS.sealedWax
          : HINTS.sealed
      : phase === "open" && inside.length
        ? pulledOnce
          ? ""
          : HINTS.open
        : phase === "open" && showDoneHint
          ? HINTS.done
          : "";

  const inspected = inspect && byId.get(inspect.id);

  return (
    <div
      className={`studio surface-${scene.surface} ${embedded ? "embedded" : ""} ${reduced ? "reduced" : ""}`}
      style={{ "--surface": scene.surfaceColor } as CSSProperties}
    >
      <div className="table" ref={stageRef} onPointerMove={onStageMove}>
        <div className="table-texture" aria-hidden="true" />
        <div className="table-light" aria-hidden="true" />
        <div className="dust" aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => (
            <span
              key={i}
              style={{
                left: `${((i * 53) % 46) + 4}%`,
                top: `${((i * 37) % 50) + 4}%`,
                animationDelay: `${-i * 1.9}s`,
              }}
            />
          ))}
        </div>
        <div className="prop prop-pencil" aria-hidden="true">
          <Pencil />
        </div>
        <div className="prop prop-sprig" aria-hidden="true">
          <Sprig />
        </div>
        <div className="prop prop-ring" aria-hidden="true" />

        {scene.surface === "white" ? (
          <header className="site-nav">
            <nav>
              <a href="/" className="site-logo">
                kimruslan.art
              </a>
              <div className="site-links">
                <a href="/">Home</a>
                <a href="/notes/">Notes</a>
                <a href="/mail/" aria-current="page" className="site-mail">
                  {unread ? "You've got mail" : "No new mail"}
                  {unread && (
                    <span className="mail-badge" aria-label="1 new letter">
                      1
                    </span>
                  )}
                </a>
                <a href="/shop/" className="site-shop">
                  Shop
                </a>
              </div>
            </nav>
            {scene.issue && <p className="site-issue">{scene.issue}</p>}
          </header>
        ) : (
          <header className="studio-head">
            <a href="/" className="studio-home">
              ← kimruslan.art
            </a>
            <h1>
              {scene.title}
              <span>{scene.issue}</span>
            </h1>
          </header>
        )}

        <div className="studio-tools">
          <button
            type="button"
            className="tool-tag"
            aria-pressed={sound}
            onClick={() => {
              setSound(!sound);
              setSoundState(!sound);
            }}
          >
            {sound ? "звук: вкл" : "звук: выкл"}
          </button>
          <button
            type="button"
            className="tool-tag"
            aria-expanded={listOpen}
            onClick={() => setListOpen((v) => !v)}
          >
            что в конверте
          </button>
          {phase !== "sealed" && (
            <button type="button" className="tool-tag" onClick={resetAll}>
              запечатать заново
            </button>
          )}
          {onEdit && (
            <button type="button" className="tool-tag tool-edit" onClick={onEdit}>
              редактор
            </button>
          )}
        </div>

        {listOpen && (
          <nav className="contents-list" aria-label="Содержимое конверта">
            <h2>В конверте</h2>
            <ol>
              {items.map((i) => (
                <li key={i.id}>
                  {out[i.id] ? (
                    <button type="button" onClick={() => openInspect(i.id)}>
                      {i.title || i.kind}
                    </button>
                  ) : (
                    <span>
                      {i.title || i.kind}{" "}
                      <em>{phase === "sealed" ? "· запечатано" : "· ещё внутри"}</em>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}

        {/* the envelope */}
        <div
          className={`env-anchor ${phase === "sealed" ? "can-turn" : ""} ${turned ? "is-turned" : ""}`}
          style={{ left: envC.x, top: envC.y }}
        >
          <div className="env-shadow" ref={shadowRef} style={{ width: 440 * u, height: 290 * u }} />
          <div className="env-float" onPointerDown={onEnvDown}>
            <Envelope
              ref={envRef}
              scene={scene}
              u={u}
              phase={phase}
              sealOn={sealOn}
              sealRef={sealRef}
              flapRef={flapRef}
              onSealPointerDown={onSealDown}
              onSealHover={onSealHover}
              onSealKey={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  autoPeel();
                }
              }}
            >
              {inside
                .slice()
                .reverse()
                .map((item, idx, arr) => {
                  const isNext = item.id === next?.id;
                  return (
                    <div
                      key={item.id}
                      className={`inside-item ${isNext ? "is-next" : ""}`}
                      style={
                        {
                          left: `calc(50% + ${insidePose(item, states[item.id]).x * u}px)`,
                          top: `calc(50% + ${item.inY * u}px)`,
                          "--r": `${insidePose(item, states[item.id]).r}deg`,
                          "--d": `${(arr.length - idx) * 90}ms`,
                          zIndex: idx + 1,
                        } as CSSProperties
                      }
                    >
                      <div
                        className="inside-pull"
                        ref={(n) => {
                          insideEls.current[item.id] = n;
                        }}
                        onPointerDown={(e) => onInsideDown(e, item.id)}
                        role={isNext ? "button" : undefined}
                        tabIndex={isNext && phase === "open" ? 0 : -1}
                        aria-label={
                          isNext ? `Достать из конверта: ${item.title || "предмет"}` : undefined
                        }
                        onKeyDown={(e) => {
                          if (isNext && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            extractAuto(item.id);
                          }
                        }}
                      >
                        <div className="inside-tug">
                          <div className="inside-peek">
                            <ItemView
                              item={item}
                              u={u * item.scale * insideFit(item, states[item.id])}
                              state={states[item.id]}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </Envelope>
          </div>
          {phase === "sealed" && (
            <button
              type="button"
              className="sr-only-focusable env-turn"
              onClick={() => {
                env.current.turn += 180;
                setTurned(!turned);
                applyEnv(true);
                sfx.slide();
              }}
            >
              перевернуть конверт
            </button>
          )}
        </div>

        {hint && (
          <p
            className="pencil-hint"
            key={hint}
            style={{ top: Math.min(envC.y + (phase === "open" ? 215 : 175) * u, H - 84) }}
            aria-hidden="true"
          >
            <svg viewBox="0 0 60 40" className="hint-arrow">
              <path
                d="M8 34Q14 10 48 8M40 2l9 6-8 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            {hint}
          </p>
        )}

        {/* objects on the table */}
        {Object.entries(out).map(([id, pl]) => {
          if (id === SEAL) {
            return (
              <TableItem
                key={id}
                id={id}
                px={pxOf(pl)}
                r={pl.r}
                z={pl.z}
                label={
                  scene.envelope.seal === "wax"
                    ? "Сломанная печать. Её можно двигать."
                    : "Отклеенная наклейка. Её можно двигать."
                }
                lifted={lifted === id}
                hidden={false}
                takeFlight={takeFlight}
                reduced={reduced}
                register={(k, n) => (tableEls.current[k] = n)}
                onPointerDown={onItemDown}
                onKeyDown={onItemKey}
                onWheel={onItemWheel}
              >
                <div
                  className="table-seal"
                  style={{ width: SEAL_UNITS * u, height: SEAL_UNITS * u }}
                >
                  <SealArt
                    kind={scene.envelope.seal}
                    color={scene.envelope.sealColor}
                    mark={scene.envelope.sealMark}
                    image={scene.envelope.sealImage}
                  />
                  {scene.envelope.seal === "wax" && <span className="seal-crack" />}
                </div>
              </TableItem>
            );
          }
          const item = byId.get(id);
          if (!item) return null;
          return (
            <TableItem
              key={id}
              id={id}
              px={pxOf(pl)}
              r={pl.r}
              z={pl.z}
              label={`${item.title || "Предмет"}. Enter — рассмотреть, стрелки — подвинуть, [ и ] — повернуть.`}
              lifted={lifted === id}
              hidden={inspect?.id === id}
              takeFlight={takeFlight}
              reduced={reduced}
              register={(k, n) => (tableEls.current[k] = n)}
              onPointerDown={onItemDown}
              onKeyDown={onItemKey}
              onWheel={onItemWheel}
            >
              <ItemView item={item} u={u * item.scale} state={states[id]} />
            </TableItem>
          );
        })}

        {crumbs.map((c) => (
          <div key={c.key} className="crumbs" style={{ left: c.x, top: c.y }} aria-hidden="true">
            {Array.from({ length: 9 }, (_, i) => (
              <span
                key={i}
                style={
                  {
                    "--a": `${i * 40 + Math.random() * 20}deg`,
                    background: scene.envelope.sealColor,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        ))}

        {inspected && inspect && (
          <Inspector
            key={inspect.id}
            item={inspected}
            state={states[inspect.id] ?? {}}
            from={inspect.from}
            stage={size}
            tableU={u}
            reduced={reduced}
            getTarget={inspectTarget}
            onClosed={closedInspect}
            onState={(p) => patchState(inspect.id, p)}
          />
        )}

        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </div>
  );
}

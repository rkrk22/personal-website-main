/*
 * Sticker peel: a real paper fold. The sticker's trailing edge is lifted and
 * follows the finger; everything past the fold line is mirrored across it and
 * shows the sticker's white back. Pure geometry, applied straight to the DOM.
 */

type Vec = { x: number; y: number };

const state = new WeakMap<HTMLElement, { d: Vec; raf?: number }>();

function clipHalf(S: number, M: Vec, n: Vec, keepPositive: boolean): Vec[] {
  const pts: Vec[] = [
    { x: 0, y: 0 },
    { x: S, y: 0 },
    { x: S, y: S },
    { x: 0, y: S },
  ];
  const side = (p: Vec) => ((p.x - M.x) * n.x + (p.y - M.y) * n.y) * (keepPositive ? 1 : -1);
  const out: Vec[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

const poly = (p: Vec[]) =>
  p.length < 3
    ? "polygon(0 0, 0 0, 0 0)"
    : `polygon(${p.map((v) => `${v.x.toFixed(2)}px ${v.y.toFixed(2)}px`).join(",")})`;
const angle = (v: Vec) => (Math.atan2(v.x, -v.y) * 180) / Math.PI;

/** How far the sticker can be peeled before it comes off, in px of finger travel. */
export const peelLimit = (root: HTMLElement) => root.offsetWidth * 0.48 * 2.5;

export function getPeel(root: HTMLElement): Vec {
  return state.get(root)?.d ?? { x: 0, y: 0 };
}

export function setPeel(root: HTMLElement, d: Vec) {
  const stuck = root.querySelector<HTMLElement>(".peel-stuck");
  const shade = root.querySelector<HTMLElement>(".peel-shade");
  const flap = root.querySelector<HTMLElement>(".peel-flap");
  const inner = root.querySelector<HTMLElement>(".peel-flap-inner");
  const back = root.querySelector<HTMLElement>(".peel-back");
  if (!stuck || !flap || !inner || !back || !shade) return;
  const st = state.get(root) ?? { d };
  st.d = d;
  state.set(root, st);
  const len = Math.hypot(d.x, d.y);
  if (len < 0.4) {
    stuck.style.clipPath = "";
    flap.style.opacity = "0";
    shade.style.opacity = "0";
    return;
  }
  const S = root.offsetWidth;
  const R = S * 0.48;
  const C = S / 2;
  const n = { x: d.x / len, y: d.y / len };
  const E = { x: C - n.x * R, y: C - n.y * R }; // the edge that lifts
  const M = { x: E.x + d.x / 2, y: E.y + d.y / 2 }; // a point on the fold line
  stuck.style.clipPath = poly(clipHalf(S, M, n, true));
  inner.style.clipPath = poly(clipHalf(S, M, n, false));
  // mirror across the fold line: x' = x - 2((x - M)·n)n
  const a = 1 - 2 * n.x * n.x;
  const b = -2 * n.x * n.y;
  const dd = 1 - 2 * n.y * n.y;
  const k = 2 * (M.x * n.x + M.y * n.y);
  flap.style.transform = `matrix(${a}, ${b}, ${b}, ${dd}, ${k * n.x}, ${k * n.y})`;
  flap.style.opacity = "1";
  // light on the lifted back, a soft shadow on the sticker just past the fold
  const L = S * (Math.abs(n.x) + Math.abs(n.y));
  const s = (M.x - C) * n.x + (M.y - C) * n.y;
  const fold = s + L / 2;
  shade.style.opacity = "1";
  shade.style.background = `linear-gradient(${angle(n)}deg, transparent ${fold - 1}px, rgba(0,0,0,0.26) ${fold}px, rgba(0,0,0,0.08) ${fold + S * 0.08}px, transparent ${fold + S * 0.22}px)`;
  const foldBack = -s + L / 2;
  back.style.background = `linear-gradient(${angle({ x: -n.x, y: -n.y })}deg, #ffffff ${foldBack}px, #f1ede4 ${foldBack + R * 0.7}px, #e2ddd1 ${foldBack + R * 1.6}px)`;
}

function easeOutBack(t: number) {
  const c = 1.6;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function animatePeel(
  root: HTMLElement,
  to: Vec,
  duration: number,
  ease: "back" | "inout" | "out" = "inout",
  onStep?: (d: Vec) => void,
): Promise<void> {
  const st = state.get(root) ?? { d: { x: 0, y: 0 } };
  state.set(root, st);
  if (st.raf) cancelAnimationFrame(st.raf);
  const from = { ...st.d };
  const fn = ease === "back" ? easeOutBack : ease === "out" ? easeOut : easeInOut;
  const t0 = performance.now();
  return new Promise((resolve) => {
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / Math.max(1, duration));
      const k = fn(t);
      const d = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      setPeel(root, d);
      onStep?.(d);
      if (t < 1) st.raf = requestAnimationFrame(step);
      else {
        st.raf = undefined;
        resolve();
      }
    };
    st.raf = requestAnimationFrame(step);
  });
}

export function stopPeel(root: HTMLElement) {
  const st = state.get(root);
  if (st?.raf) cancelAnimationFrame(st.raf);
  if (st) st.raf = undefined;
}

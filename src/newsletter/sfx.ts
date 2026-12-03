/*
 * Tiny paper sounds synthesised with Web Audio: no audio files to download.
 * Every sound is a short burst of filtered noise shaped by an envelope.
 */

let ctx: AudioContext | null = null;
let enabled = (() => {
  try {
    return localStorage.getItem("envelope-sound") !== "off";
  } catch {
    return true;
  }
})();

export const soundOn = () => enabled;
export function setSound(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem("envelope-sound", on ? "on" : "off");
  } catch {
    /* private mode */
  }
}

function audio() {
  if (!enabled) return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  return ctx;
}

function noise(
  duration: number,
  {
    gain = 0.2,
    freq = 2500,
    q = 0.8,
    type = "bandpass" as BiquadFilterType,
    attack = 0.01,
    grain = 0,
  } = {},
) {
  const a = audio();
  if (!a) return;
  const len = Math.max(1, Math.floor(a.sampleRate * duration));
  const buffer = a.createBuffer(1, len, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    // "grain" adds crackle: sparse spikes over the hiss, like fibres of paper.
    const crackle = grain && Math.random() < grain ? (Math.random() - 0.5) * 6 : 0;
    data[i] = (Math.random() * 2 - 1) * 0.6 + crackle;
  }
  const src = a.createBufferSource();
  src.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const env = a.createGain();
  const t = a.currentTime;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  src.connect(filter).connect(env).connect(a.destination);
  src.start(t);
  src.stop(t + duration + 0.02);
}

// Recorded sounds in public/sounds/: fetched once on first use, then played
// from memory. Until one is loaded (or if it fails) the synth version plays.
const samples = new Map<string, AudioBuffer | Promise<AudioBuffer | null> | "failed">();
const lastPlayed = new Map<string, number>();

function playBuffer(a: AudioContext, buf: AudioBuffer, gain: number) {
  const src = a.createBufferSource();
  src.buffer = buf;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(g).connect(a.destination);
  src.start();
}

function sample(url: string, fallback: () => void, gain = 1) {
  return () => {
    const a = audio();
    if (!a) return;
    // two triggers of one sound at once (say, a sheet landing while it is let
    // go) would stack into one louder sound: play it once
    const now = performance.now();
    if (now - (lastPlayed.get(url) ?? -1e9) < 150) return;
    lastPlayed.set(url, now);
    const buf = samples.get(url) ?? preload(url);
    if (buf instanceof AudioBuffer) return playBuffer(a, buf, gain);
    if (buf === "failed" || !buf) return fallback();
    // still loading: play it as soon as it arrives, unless that is too late
    void buf.then((b) => {
      if (b && performance.now() - now < 350) playBuffer(a, b, gain);
    });
  };
}

function decode(a: AudioContext, data: ArrayBuffer) {
  // the callback form also works in older Safari
  return new Promise<AudioBuffer>((res, rej) => a.decodeAudioData(data, res, rej));
}

function preload(url: string) {
  const a = audio();
  if (!a) return undefined;
  const have = samples.get(url);
  if (have) return have;
  const p = fetch(url)
    .then((r) => r.arrayBuffer())
    .then((b) => decode(a, b))
    .then((buf) => {
      samples.set(url, buf);
      return buf;
    })
    .catch(() => {
      samples.set(url, "failed");
      return null;
    });
  samples.set(url, p);
  return p;
}

// Phones only let a page make sound after a tap has finished, and pause the
// sound again when the page goes to the background: wake it up every time.
let unlocked = false;
function unlock() {
  const a = audio();
  if (!a) return;
  if (a.state !== "running") a.resume().catch(() => {});
  if (unlocked) return;
  unlocked = true;
  const b = a.createBuffer(1, 1, a.sampleRate);
  const src = a.createBufferSource();
  src.buffer = b;
  src.connect(a.destination);
  src.start();
}
if (typeof window !== "undefined") {
  ["pointerdown", "touchend", "click", "keydown"].forEach((t) =>
    window.addEventListener(t, unlock, { capture: true, passive: true }),
  );
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && ctx && ctx.state !== "running") ctx.resume().catch(() => {});
  });
}

const SAMPLE_URLS = [
  "/sounds/grab.mp3",
  "/sounds/drop.mp3",
  "/sounds/unfold.mp3",
  "/sounds/pull-out.mp3",
];
/** Start fetching the recorded sounds (call on the first user gesture). */
export function preloadSounds() {
  SAMPLE_URLS.forEach(preload);
}

export const sfx = {
  /** Paper sliding against paper. */
  slide: () => noise(0.45, { gain: 0.11, freq: 3200, q: 0.6, attack: 0.12, grain: 0.002 }),
  /** Lifting a sheet off the table. */
  pick: sample("/sounds/grab.mp3", () =>
    noise(0.12, { gain: 0.07, freq: 4200, q: 1.2, attack: 0.01 }),
  ),
  /** Setting a sheet down on the table. */
  drop: sample("/sounds/drop.mp3", () =>
    noise(0.16, {
      gain: 0.09,
      freq: 900,
      q: 0.7,
      attack: 0.005,
      type: "lowpass",
    }),
  ),
  /** A sticker settling back (synth only). */
  settle: () =>
    noise(0.16, {
      gain: 0.09,
      freq: 900,
      q: 0.7,
      attack: 0.005,
      type: "lowpass",
    }),
  /** Pulling something out of the envelope. */
  pullOut: sample("/sounds/pull-out.mp3", () =>
    noise(0.45, { gain: 0.11, freq: 3200, q: 0.6, attack: 0.12, grain: 0.002 }),
  ),
  /** Wax seal giving way. */
  crack: () => {
    noise(0.07, { gain: 0.35, freq: 1800, q: 2, attack: 0.002, grain: 0.05 });
    setTimeout(
      () =>
        noise(0.05, {
          gain: 0.22,
          freq: 2600,
          q: 3,
          attack: 0.002,
          grain: 0.04,
        }),
      60,
    );
  },
  /** A sticker peeling off paper. */
  peel: () => {
    noise(0.22, { gain: 0.12, freq: 4800, q: 0.9, attack: 0.04, grain: 0.03 });
    setTimeout(() => noise(0.05, { gain: 0.08, freq: 2200, q: 1.5, attack: 0.003 }), 200);
  },
  /** Adhesive letting go, a little at a time. */
  peelTick: () => noise(0.035, { gain: 0.06, freq: 5600, q: 2.2, attack: 0.002, grain: 0.06 }),
  /** Flap swinging open. */
  flap: () => noise(0.55, { gain: 0.09, freq: 1400, q: 0.5, attack: 0.2, grain: 0.001 }),
  /** Unfolding a creased letter. */
  unfold: sample("/sounds/unfold.mp3", () => {
    noise(0.35, { gain: 0.13, freq: 3000, q: 0.7, attack: 0.05, grain: 0.004 });
    setTimeout(() => noise(0.08, { gain: 0.1, freq: 1200, q: 1, attack: 0.005 }), 300);
  }),
  scratch: () => noise(0.06, { gain: 0.05, freq: 5200, q: 1.5, attack: 0.005, grain: 0.02 }),
  chime: () => {
    const a = audio();
    if (!a) return;
    [880, 1318.5, 1760].forEach((f, i) => {
      const o = a.createOscillator();
      const g = a.createGain();
      const t = a.currentTime + i * 0.09;
      o.frequency.value = f;
      o.type = "triangle";
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + 0.75);
    });
  },
};

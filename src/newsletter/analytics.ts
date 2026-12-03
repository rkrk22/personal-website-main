/*
 * Tiny, privacy-friendly event tracking for the envelope page.
 * Sent to Umami Cloud (script added by vite.config.ts); in dev it only logs.
 * Events: envelope_view, seal_open, envelope_turned, item_out, all_out,
 * item_open, item_unfold, item_flip, ticket_scratched, video_click, link_click, reseal.
 */

type Data = Record<string, string | number>;
type Umami = { track: (name: string, data?: Data) => void };

const queue: [string, Data | undefined][] = [];
const seen = new Set<string>();
let started = false;

function umami(): Umami | undefined {
  return (window as unknown as { umami?: Umami }).umami;
}

/**
 * The tracker script itself is added to every page by the build (vite.config.ts).
 * This only waits for it, so events fired before it loads are not lost.
 */
export function initAnalytics() {
  if (started || import.meta.env.DEV) return;
  started = true;
  const flush = () => {
    if (!umami()) return false;
    for (const [n, d] of queue.splice(0)) umami()?.track(n, d);
    return true;
  };
  let tries = 0;
  const wait = () => !flush() && ++tries < 40 && setTimeout(wait, 250);
  wait();
}

export function track(name: string, data?: Data) {
  try {
    if (import.meta.env.DEV) {
      console.debug("[track]", name, data ?? "");
      return;
    }
    if (location.hash.includes("editor")) return;
    const u = umami();
    if (u) u.track(name, data);
    else if (started) queue.push([name, data]);
  } catch {
    /* analytics must never break the page */
  }
}

/** Same, but at most once per page visit for this name + data (so counts mean "people"). */
export function trackOnce(name: string, data?: Data) {
  const key = name + JSON.stringify(data ?? {});
  if (seen.has(key)) return;
  seen.add(key);
  track(name, data);
}

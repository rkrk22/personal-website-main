import { useEffect, useState } from "react";

// YouTube channel the /live/ page shows (@RuslanKim2d).
export const YOUTUBE_CHANNEL_ID = "UCNy1JoWsFB-iAVwjx8-bRzg";
export const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/@RuslanKim2d";

// A small endpoint that answers {"live": true|false}. Until it is set
// (VITE_LIVE_STATUS_URL in .env or on Render), the nav dot simply stays off.
const STATUS_URL: string | undefined = import.meta.env.VITE_LIVE_STATUS_URL;

const CACHE_KEY = "live-status";
const CACHE_MS = 60_000;

async function fetchLive(): Promise<boolean> {
  if (!STATUS_URL) return false;
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? "null") as
      | { live: boolean; at: number }
      | null;
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.live;
  } catch {
    /* ignore */
  }
  try {
    const res = await fetch(STATUS_URL, { cache: "no-store" });
    const body = (await res.json()) as { live?: boolean };
    const live = body.live === true;
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ live, at: Date.now() }));
    } catch {
      /* private mode */
    }
    return live;
  } catch {
    return false;
  }
}

/** True while a stream is on air; re-checks every minute. */
export function useLiveStatus(): boolean {
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!STATUS_URL) return;
    let alive = true;
    const check = () => fetchLive().then((v) => alive && setLive(v));
    check();
    const id = window.setInterval(check, CACHE_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  return live;
}

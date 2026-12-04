import { YOUTUBE_CHANNEL_ID } from "@/lib/live-status";

export type LiveEmbed =
  | { kind: "iframe"; src: string; platform: string }
  | { kind: "link"; href: string; platform: string };

/** Pulls the player address out of pasted embed code (`<iframe src="…">`), if any. */
export function extractIframeSrc(text: string): string | null {
  const m = /<iframe\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/i.exec(text);
  if (!m) return null;
  const src = m[1].replace(/&amp;/g, "&").trim();
  return /^https:\/\//i.test(src) ? src : null;
}

/**
 * Turns a stream link (YouTube, Twitch, VK Video, Kick, Rutube, Gumlet) or pasted
 * embed code from any service into a player.
 */
export function toLiveEmbed(rawUrl: string, hostname: string): LiveEmbed {
  const fallback: LiveEmbed = {
    kind: "iframe",
    platform: "YouTube",
    src: `https://www.youtube.com/embed/live_stream?channel=${YOUTUBE_CHANNEL_ID}`,
  };
  const value = rawUrl.trim();
  if (!value) return fallback;

  const iframeSrc = extractIframeSrc(value);
  if (iframeSrc) return { kind: "iframe", src: iframeSrc, platform: platformName(iframeSrc) };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return fallback;
  }
  // rtmp:// and other non-web links (e.g. the OBS ingest address) can't be watched.
  if (url.protocol !== "https:" && url.protocol !== "http:") return fallback;
  const host = url.hostname.replace(/^(www\.|m\.)/, "");
  const parts = url.pathname.split("/").filter(Boolean);

  // Already a player address (Gumlet and other "…/embed/…" links): show it as is.
  if (
    host === "play.gumlet.io" ||
    (!host.includes("youtube") && /\/embed\b/.test(url.pathname))
  ) {
    return { kind: "iframe", src: url.href, platform: platformName(url.href) };
  }

  if (host === "youtube.com" || host === "youtu.be") {
    const id =
      host === "youtu.be"
        ? parts[0]
        : url.searchParams.get("v") ??
          (["live", "embed", "shorts"].includes(parts[0]) ? parts[1] : undefined);
    if (id) return { kind: "iframe", platform: "YouTube", src: `https://www.youtube.com/embed/${id}?autoplay=1` };
    const channel =
      parts[0] === "channel" && parts[1]
        ? parts[1]
        : parts[0]?.toLowerCase() === "@ruslankim2d"
          ? YOUTUBE_CHANNEL_ID
          : undefined;
    if (channel) return { kind: "iframe", platform: "YouTube", src: `https://www.youtube.com/embed/live_stream?channel=${channel}` };
    return { kind: "link", platform: "YouTube", href: url.href };
  }

  if (host === "twitch.tv" && parts[0]) {
    const parent = `&parent=${encodeURIComponent(hostname || "localhost")}`;
    if (parts[0] === "videos" && parts[1])
      return { kind: "iframe", platform: "Twitch", src: `https://player.twitch.tv/?video=${parts[1]}${parent}` };
    return { kind: "iframe", platform: "Twitch", src: `https://player.twitch.tv/?channel=${parts[0]}${parent}` };
  }

  if (host === "kick.com" && parts[0]) {
    return { kind: "iframe", platform: "Kick", src: `https://player.kick.com/${parts[0]}` };
  }

  if (host === "vk.com" || host === "vkvideo.ru" || host === "vk.ru") {
    const m = /video(-?\d+)_(\d+)/.exec(url.pathname + url.search);
    if (m) return { kind: "iframe", platform: "VK Видео", src: `https://vkvideo.ru/video_ext.php?oid=${m[1]}&id=${m[2]}&hd=2&autoplay=1` };
    return { kind: "link", platform: "VK Видео", href: url.href };
  }

  if (host === "rutube.ru") {
    const i = parts.indexOf("video");
    const id = i >= 0 ? parts[i + 1] : undefined;
    if (id && parts[0] !== "live")
      return { kind: "iframe", platform: "Rutube", src: `https://rutube.ru/play/embed/${id}` };
    if (parts[0] === "live" && parts[2])
      return { kind: "iframe", platform: "Rutube", src: `https://rutube.ru/play/embed/${parts[2]}` };
    return { kind: "link", platform: "Rutube", href: url.href };
  }

  return { kind: "link", platform: url.hostname, href: url.href };
}

function platformName(src: string): string {
  try {
    const host = new URL(src).hostname.replace(/^(www\.|play\.|player\.)/, "");
    if (host.endsWith("gumlet.io")) return "Gumlet";
    return host;
  } catch {
    return "трансляция";
  }
}

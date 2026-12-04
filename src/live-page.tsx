import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNav } from "@/components/SiteNav";
import { LIVE_GIST_URL } from "@/data/live-settings";
import { toLiveEmbed } from "@/lib/live-embed";
import { YOUTUBE_CHANNEL_URL, useLiveStatus } from "@/lib/live-status";
import "./styles.css";

type LiveSource = { url: string; title: string };

const gistId = LIVE_GIST_URL.trim().split(/[/#?]/).filter(Boolean).pop() ?? "";

async function loadLiveSource(): Promise<LiveSource> {
  if (!gistId) return { url: "", title: "" };
  const res = await fetch(`https://api.github.com/gists/${gistId}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`gist ${res.status}`);
  const gist = (await res.json()) as { files: Record<string, { content?: string }> };
  const content = Object.values(gist.files)[0]?.content ?? "";
  // Pasted embed code (e.g. from Gumlet): keep it whole, the player address is inside.
  if (/<iframe\b/i.test(content)) return { url: content, title: "" };
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return { url: lines[0] ?? "", title: lines.slice(1).join(" ") };
}

function useLiveSource(): LiveSource | null {
  const [source, setSource] = useState<LiveSource | null>(gistId ? null : { url: "", title: "" });
  useEffect(() => {
    if (!gistId) return;
    loadLiveSource()
      .then(setSource)
      .catch(() => setSource({ url: "", title: "" }));
  }, []);
  return source;
}

function LivePage() {
  const live = useLiveStatus();
  const source = useLiveSource();
  const embed = toLiveEmbed(source?.url ?? "", window.location.hostname);
  return (
    <>
      <SiteNav />
      <main className="mx-auto max-w-3xl px-6 pb-24 pt-6 sm:pt-8">
        <div className="flex items-center gap-3">
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Live</h1>
          {live && (
            <span className="inline-flex items-center gap-2 rounded-full bg-red-500/10 px-3 py-1 text-sm font-medium text-red-600">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />В эфире
            </span>
          )}
        </div>
        <p className="mt-3 text-base text-muted-foreground sm:text-lg">
          {source?.title ||
            "Стримы: рисую, разбираю работы и отвечаю на вопросы. Если эфира сейчас нет, плеер покажет запись или ближайший анонс."}
        </p>

        {!source ? (
          <div className="mt-8 aspect-video w-full animate-pulse rounded-[1.75rem] border border-border bg-muted" />
        ) : embed.kind === "iframe" ? (
          <div className="mt-8 aspect-video w-full overflow-hidden rounded-[1.75rem] border border-border bg-black">
            <iframe
              className="h-full w-full"
              src={embed.src}
              title="Ruslan Kim — live"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
            />
          </div>
        ) : (
          <a
            href={embed.href}
            target="_blank"
            rel="noreferrer"
            className="mt-8 flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-[1.75rem] border border-border bg-stone-900 text-white transition-colors hover:bg-stone-800"
          >
            <span className="text-2xl font-semibold">Смотреть трансляцию →</span>
            <span className="text-sm text-white/60">{embed.platform}</span>
          </a>
        )}

        {source?.url.includes("<iframe") ? null : (
          <a
            href={embed.kind === "link" ? embed.href : source?.url.trim() || YOUTUBE_CHANNEL_URL}
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-foreground hover:underline"
          >
            Открыть на {embed.platform} →
          </a>
        )}

        <SiteFooter />
      </main>
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <LivePage />
    </BrowserRouter>
  </React.StrictMode>,
);

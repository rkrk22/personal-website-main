import { useEffect, useState } from "react";

/*
 * Local persistence for the editor: uploaded images (as Blobs) and the draft
 * envelope live in IndexedDB, which survives reloads and has far more room
 * than localStorage. Scenes refer to uploads as "asset:<id>".
 */

const DB = "studio-envelope";
const ASSETS = "assets";
const DRAFTS = "drafts";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(ASSETS);
      req.result.createObjectStore(DRAFTS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest,
) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result as T);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const putAsset = (id: string, blob: Blob) =>
  run<IDBValidKey>(ASSETS, "readwrite", (s) => s.put(blob, id));
export const getAsset = (id: string) => run<Blob | undefined>(ASSETS, "readonly", (s) => s.get(id));
export const saveDraft = (value: unknown) =>
  run<IDBValidKey>(DRAFTS, "readwrite", (s) => s.put(value, "current"));
export const loadDraft = () => run<unknown>(DRAFTS, "readonly", (s) => s.get("current"));
export const clearDraft = () => run<undefined>(DRAFTS, "readwrite", (s) => s.delete("current"));

const urls = new Map<string, Promise<string>>();

/** Turns any scene image reference into something an <img> can show. */
export function resolveImage(src: string): Promise<string> {
  if (!src.startsWith("asset:")) return Promise.resolve(src);
  let url = urls.get(src);
  if (!url) {
    url = getAsset(src.slice(6)).then(async (blob) => {
      if (!blob) return "";
      const u = URL.createObjectURL(blob);
      // decode before handing it out, so the picture appears in one paint
      // (Safari can leave a 3D-transformed sheet blank if it decodes later)
      const im = new Image();
      im.src = u;
      await im.decode().catch(() => {});
      return u;
    });
    urls.set(src, url);
  }
  return url;
}

/**
 * After the editor saves an upload into public/envelope-assets, its file path
 * keeps showing the in-browser copy: the dev server can take a moment to start
 * serving a brand-new file, and the picture shouldn't blink out meanwhile.
 */
const aliases = new Map<string, string>();
export function aliasImage(path: string, assetSrc: string) {
  if (assetSrc.startsWith("asset:")) aliases.set(path, assetSrc);
}

export function useImage(source?: string) {
  const src = (source && aliases.get(source)) || source;
  const [state, setState] = useState<{ src?: string; url: string }>({
    url: "",
  });
  useEffect(() => {
    if (!src) return;
    if (!src.startsWith("asset:")) return;
    let live = true;
    resolveImage(src)
      .then((url) => live && setState({ src, url }))
      .catch(() => live && setState({ src, url: "" }));
    return () => {
      live = false;
    };
  }, [src]);
  if (!src) return "";
  if (!src.startsWith("asset:")) return src;
  return state.src === src ? state.url : "";
}

export const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export async function dataUrlToBlob(url: string) {
  return (await fetch(url)).blob();
}

export const newAssetId = () =>
  `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const MAX_SIDE = 1600;

/** Reads an uploaded file, shrinking very large images while keeping transparency. */
export async function importImageFile(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type))
    throw new Error("Подойдут PNG, JPEG, WebP или GIF.");
  if (file.size > 25 * 1024 * 1024) throw new Error("Файл больше 25 МБ — уменьши его, пожалуйста.");
  let blob: Blob = file;
  if (file.type !== "image/gif") {
    const bitmap = await createImageBitmap(file);
    // every upload is shrunk to at most MAX_SIDE and stored as WebP (transparency
    // survives), unless the original is already smaller
    const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * k);
    canvas.height = Math.round(bitmap.height * k);
    const g = canvas.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const webp = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.86),
    );
    if (webp && webp.type === "image/webp" && (k < 1 || webp.size < file.size)) blob = webp;
  }
  const id = newAssetId();
  await putAsset(id, blob);
  return `asset:${id}`;
}

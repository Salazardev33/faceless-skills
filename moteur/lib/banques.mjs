import { createWriteStream } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { existe, hash, Oups } from "./outils.mjs";

const UA = "FacelessSkills/1.0 (montage video local)";

async function getJson(url, headers = {}, retries = 3) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: { "user-agent": UA, ...headers }, signal: AbortSignal.timeout(20_000) }).catch((e) => ({ ok: false, status: 0, e }));
    if (r.ok) return r.json();
    if (r.status === 400 || r.status === 401 || r.status === 403) throw new Oups(`Banque refusée (${r.status}) : vérifie ta clé avec « cle ».`);
    if ((r.status && r.status !== 429 && r.status < 500) || i >= retries) throw new Error(`Banque d'images : erreur ${r.status || r.e?.message}`);
    await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i));
  }
}

/* Chaque résultat : { source, id, type: video|photo, url, apercu, duree, largeur, hauteur, auteur, lien, credit? } */

async function pixabayVideos(q, n, key) {
  if (!key) return [];
  const r = await getJson(`https://pixabay.com/api/videos/?key=${key}&safesearch=true&per_page=${Math.max(3, n * 2)}&q=${encodeURIComponent(q.slice(0, 100))}`);
  return r.hits.flatMap((v) => {
    const f = v.videos.large?.url && v.videos.large.width <= 2600 ? v.videos.large : v.videos.medium;
    if (!f?.url || f.width < 1200 || f.width < f.height) return [];
    return [{ source: "pixabay", id: `v${v.id}`, type: "video", url: f.url, apercu: v.videos.medium.thumbnail || f.thumbnail, duree: v.duration, largeur: f.width, hauteur: f.height, auteur: v.user, lien: v.pageURL }];
  });
}
async function pixabayPhotos(q, n, key) {
  if (!key) return [];
  const r = await getJson(`https://pixabay.com/api/?key=${key}&image_type=photo&orientation=horizontal&safesearch=true&min_width=1600&per_page=${Math.max(3, n)}&q=${encodeURIComponent(q.slice(0, 100))}`);
  return r.hits.map((p) => ({ source: "pixabay", id: `p${p.id}`, type: "photo", url: p.largeImageURL, apercu: p.webformatURL, duree: 0, largeur: p.imageWidth, hauteur: p.imageHeight, auteur: p.user, lien: p.pageURL }));
}
async function pexelsVideos(q, n, key) {
  if (!key) return [];
  const r = await getJson(`https://api.pexels.com/videos/search?orientation=landscape&size=medium&per_page=${n * 2}&query=${encodeURIComponent(q)}`, { Authorization: key });
  return r.videos.flatMap((v) => {
    const files = v.video_files.filter((f) => f.file_type === "video/mp4" && f.width >= f.height).sort((a, b) => a.width - b.width);
    const best = files.find((f) => f.width >= 1900) ?? files.at(-1);
    if (!best || best.width < 1200) return [];
    return [{ source: "pexels", id: `v${v.id}`, type: "video", url: best.link, apercu: v.image, duree: v.duration, largeur: best.width, hauteur: best.height, auteur: v.user.name, lien: v.url }];
  });
}
async function pexelsPhotos(q, n, key) {
  if (!key) return [];
  const r = await getJson(`https://api.pexels.com/v1/search?orientation=landscape&size=large&per_page=${n}&query=${encodeURIComponent(q)}`, { Authorization: key });
  return r.photos.map((p) => ({ source: "pexels", id: `p${p.id}`, type: "photo", url: `${p.src.original}?auto=compress&cs=tinysrgb&w=2400`, apercu: p.src.medium, duree: 0, largeur: p.width, hauteur: p.height, auteur: p.photographer, lien: p.url }));
}

const plain = (h = "") => h.replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
const FREE = /^(CC0|Public domain|PDM|CC BY \d)/i;
/** Photos libres de l'article Wikipédia qui porte ce titre (anglais). Pour montrer une chose précise et réelle. */
async function wikipedia(title, n) {
  const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", generator: "images", gimlimit: "50", titles: title, prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "500", iiextmetadatafilter: "LicenseShortName|Artist" });
  const r = await getJson(`https://en.wikipedia.org/w/api.php?${params}`, {}, 1);
  return (r.query?.pages ?? []).flatMap((p) => {
    const v = p.imageinfo?.[0], lic = v?.extmetadata?.LicenseShortName?.value ?? "";
    if (!v?.thumburl || !FREE.test(lic) || !/jpeg|png/.test(v.mime) || v.width < 1100 || v.width < v.height * 1.2) return [];
    const auteur = plain(v.extmetadata?.Artist?.value).slice(0, 80) || "auteur inconnu";
    return [{ source: "wikipedia", id: plain(p.title), type: "photo", url: v.url, apercu: v.thumburl, duree: 0, largeur: v.width, hauteur: v.height, auteur, lien: v.descriptionurl, credit: /^CC BY/i.test(lic) ? `${auteur}, ${lic}, ${v.descriptionurl}` : undefined }];
  }).slice(0, n);
}

const zip = (...lists) => Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.map((l) => l[i])).flat().filter(Boolean);
async function toutes(jobs) {
  const r = await Promise.allSettled(jobs);
  const out = zip(...r.map((x) => (x.status === "fulfilled" ? x.value : [])));
  const bad = r.find((x) => x.status === "rejected");
  if (!out.length && bad) throw bad.reason;
  return out;
}

export const aUneBanque = (c) => Boolean(c.pixabay || c.pexels);
export function videos(q, n, c) { return toutes([pixabayVideos(q, n, c.pixabay), pexelsVideos(q, n, c.pexels)]); }
export function photos(q, n, c) { return toutes([pixabayPhotos(q, n, c.pixabay), pexelsPhotos(q, n, c.pexels)]); }
export function reelles(q, n, c) { return toutes([wikipedia(q, n), pixabayPhotos(q, n, c.pixabay)]); }

/** Télécharge une seule fois chaque fichier dans le cache du dossier vidéo. */
export async function telecharger(m, dir) {
  const file = path.join(dir, `${hash(m.url)}.${m.type === "photo" ? "jpg" : "mp4"}`);
  if (await existe(file)) return file;
  await mkdir(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.part`;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(m.url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(180_000) });
      if (!r.ok || !r.body) throw new Error(`téléchargement ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(tmp));
      break;
    } catch (e) { if (i >= 2) throw new Oups(`Impossible de télécharger ${m.lien ?? m.url} (${e.message}). Choisis un autre plan.`); await new Promise((ok) => setTimeout(ok, 1500 * (i + 1))); }
  }
  await rename(tmp, file);
  return file;
}

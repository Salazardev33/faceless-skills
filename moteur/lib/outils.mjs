import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegStatic from "ffmpeg-static";

export const MOTEUR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** Tout ce qui est propre à l'ordinateur de l'élève (clés, modèles) vit ici, hors du moteur : une mise à jour ne l'efface pas. */
export const MAISON = process.env.FACELESS_HOME || path.join(os.homedir(), ".faceless");
export const FFMPEG = process.env.FFMPEG_BIN || ffmpegStatic;
export const FPS = 30, W = 1920, H = 1080;

/** Erreur à afficher telle quelle : l'élève (et Claude) doivent comprendre quoi faire. */
export class Oups extends Error {}

export function run(bin, args, { timeoutMs = 60 * 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stdout.on("data", (d) => (out = (out + d).slice(-400_000)));
    p.stderr.on("data", (d) => (err = (err + d).slice(-400_000)));
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ out, err });
      else reject(new Error(`${path.basename(bin)} a échoué (${code}) : ${err.trim().split("\n").slice(-4).join(" | ")}`));
    });
  });
}
export const ffmpeg = (args) => run(FFMPEG, ["-hide_banner", "-nostdin", "-y", ...args]);

/** Durée en secondes, lue avec ffmpeg seul (pas besoin de ffprobe). */
export async function duree(file) {
  const { err } = await ffmpeg(["-i", file, "-map", "0:a:0?", "-map", "0:v:0?", "-c", "copy", "-f", "null", "-"]).catch(() => {
    throw new Oups(`Fichier illisible : ${file}. Exporte-le en MP3, WAV, M4A ou MP4.`);
  });
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
  if (d) return +d[1] * 3600 + +d[2] * 60 + +d[3];
  const t = [...err.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
  if (!t) throw new Oups(`Impossible de lire la durée de ${file}.`);
  return +t[1] * 3600 + +t[2] * 60 + +t[3];
}

export async function pool(items, n, fn) {
  const res = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; res[i] = await fn(items[i], i); }
  }));
  return res;
}

export const hash = (v) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 20);
export const existe = (f) => stat(f).then((s) => s.size > 0, () => false);
export const lireJson = async (f, defaut) => { try { return JSON.parse(await readFile(f, "utf8")); } catch (e) { if (defaut !== undefined && e.code === "ENOENT") return defaut; throw e.code === "ENOENT" ? new Oups(`Fichier manquant : ${f}`) : new Oups(`${path.basename(f)} n'est pas un JSON valide : ${e.message}`); } };
export const ecrireJson = async (f, v) => { await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, JSON.stringify(v, null, 2) + "\n"); };

/** Échappe un chemin dans un filtre ffmpeg (Windows compris : C:\ devient C\:/). */
export const esc = (p) => p.replace(/\\/g, "/").replace(/([:'\\[\],;])/g, "\\\\\\$1");

export const mmss = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
export const hms = (t) => { const s = Math.floor(t); return `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ":" : ""}${String(Math.floor(s / 60) % 60).padStart(Math.floor(s / 3600) ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`; };

/* ---------- Réglages ---------- */

export const config = () => lireJson(path.join(MAISON, "config.json"), {});
export async function setConfig(patch) {
  const c = { ...(await config()), ...patch };
  await ecrireJson(path.join(MAISON, "config.json"), c);
  return c;
}

export const THEMES = {
  clair: { fond: "#ffffff", texte: "#12151c", accent: "#d92638" },
  nuit: { fond: "#0b1730", texte: "#f2f6ff", accent: "#ffc53d" },
  documentaire: { fond: "#191c1a", texte: "#f1f0ea", accent: "#e8803a" },
  finance: { fond: "#06291f", texte: "#f0fff8", accent: "#63e6a5" },
};
export const DEFAUTS = { theme: "clair", couleurs: null, sousTitres: "dynamique", couleurSousTitres: null, accentSousTitres: null, musique: "calme", volumeMusique: 35, bruitages: true, etalonnage: "naturel", logo: null, coinLogo: "haut-droite", rythme: "normal" };

/** Réglages de la chaîne (chaine.json dans le dossier parent) puis ceux de la vidéo (reglages du plan). */
export async function reglages(dossier, plan) {
  const chaine = await lireJson(path.join(path.dirname(path.resolve(dossier)), "chaine.json"), {});
  const r = { ...DEFAUTS, ...(chaine.reglages ?? chaine), ...(plan?.reglages ?? {}) };
  if (!THEMES[r.theme]) throw new Oups(`Thème inconnu « ${r.theme} ». Choix : ${Object.keys(THEMES).join(", ")}.`);
  return r;
}
export const couleurs = (r) => ({ ...THEMES[r.theme], ...(r.couleurs ?? {}) });

/* ---------- Dossier vidéo ---------- */

const AUDIO = /\.(mp3|wav|m4a|aac|flac|ogg|opus|mp4|mov|webm|aiff?)$/i;
/** La voix : voix.* en priorité, sinon le seul fichier audio du dossier. */
export async function trouverVoix(dossier) {
  const files = (await readdir(dossier)).filter((f) => AUDIO.test(f) && !/^(video|short|mix)/i.test(f));
  const v = files.find((f) => /^voix\./i.test(f)) ?? (files.length === 1 ? files[0] : null);
  if (!v) throw new Oups(files.length ? `Plusieurs fichiers audio dans ${dossier} (${files.join(", ")}). Renomme ta voix en voix.mp3 (ou .wav, .m4a).` : `Aucune voix dans ${dossier}. Mets ton enregistrement dedans sous le nom voix.mp3 (ou .wav, .m4a).`);
  return path.join(dossier, v);
}
export const cache = (dossier, ...p) => path.join(dossier, ".cache", ...p);
export const dossierExiste = (d) => existsSync(d);

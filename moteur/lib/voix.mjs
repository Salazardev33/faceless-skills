import { readFile } from "node:fs/promises";
import path from "node:path";
import { ffmpeg, FPS, MAISON } from "./outils.mjs";

/** Met la voix au niveau YouTube (deux passes, gain constant : pas de pompage). Sort un WAV 48 kHz et l'audio 16 kHz pour la transcription. */
export async function nettoyerVoix(src, wav48, raw16) {
  const target = "I=-15:TP=-1.5:LRA=11";
  const { err } = await ffmpeg(["-i", src, "-map", "0:a:0", "-af", `highpass=f=70,loudnorm=${target}:print_format=json`, "-f", "null", "-"]);
  const j = JSON.parse(err.slice(err.lastIndexOf("{"), err.lastIndexOf("}") + 1));
  const m = Number.isFinite(+j.input_i) ? `:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true` : "";
  await ffmpeg(["-i", src, "-map", "0:a:0", "-af", `highpass=f=70,loudnorm=${target}${m}`, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", wav48]);
  await ffmpeg(["-i", wav48, "-ar", "16000", "-ac", "1", "-f", "f32le", raw16]);
}

export async function lirePcm(raw16) {
  const b = await readFile(raw16);
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4));
}

const LANGUES = { fr: "french", en: "english", es: "spanish", de: "german", it: "italian", pt: "portuguese", nl: "dutch", ar: "arabic" };
export const MODELE = "onnx-community/whisper-small_timestamped";

let asr;
export async function chargerModele(log = () => {}) {
  if (asr) return asr;
  const { pipeline, env } = await import("@huggingface/transformers");
  env.cacheDir = path.join(MAISON, "modeles");
  log("Chargement du modèle de transcription (le premier lancement le télécharge, environ 560 Mo)...");
  asr = await pipeline("automatic-speech-recognition", MODELE, { dtype: { encoder_model: "fp32", decoder_model_merged: "q4" } });
  return asr;
}

/** Transcription mot à mot, en local, sans clé. */
export async function transcrire(pcm, langue = "fr", log) {
  const m = await chargerModele(log);
  const r = await m(pcm, { language: LANGUES[langue] ?? langue, task: "transcribe", return_timestamps: "word", chunk_length_s: 30, stride_length_s: 5 });
  const words = [];
  for (const c of r.chunks ?? []) {
    const txt = c.text.trim();
    if (!txt) continue;
    const [s, e] = c.timestamp;
    const prev = words.at(-1);
    // Morceau collé au précédent (« -vous », « 'a ») : il continue le même mot.
    if (prev && !/^\s/.test(c.text)) { prev.w += txt; if (e != null) prev.e = Math.max(prev.e, e); }
    else words.push({ w: txt, s: Math.max(0, s ?? prev?.e ?? 0), e: e ?? (s ?? 0) + 0.3 });
  }
  return ranger(words, pcm.length / 16000);
}

/** Garantit des temps croissants et une fin de mot crédible. */
export function ranger(words, total = Infinity) {
  for (let i = 0; i < words.length; i++) {
    const w = words[i], p = words[i - 1], n = words[i + 1];
    if (p && w.s < p.s + 0.03) w.s = p.s + 0.03;
    const natural = w.s + Math.min(1.1, 0.14 + 0.075 * w.w.length);
    const next = n ? Math.max(n.s, w.s + 0.05) : total;
    w.e = Math.min(next - natural < 0.18 ? next : natural, total);
    if (p && p.e > w.s) p.e = w.s;
  }
  return words;
}

const strip = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9]/g, "");
export function decouperScript(script) {
  return script
    .replace(/^#+ .*$/gm, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/[*_]/g, "")
    .replace(/(\d)[ \u00a0\u202f](?=\d{3}\b)/g, "$1\u202f")
    .replace(/[ \u00a0](?=[:;?!%€»])/g, "\u202f")
    .replace(/«[ \u00a0]/g, "«\u202f")
    .split(/[ \u00a0\n\r\t]+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
}
const similar = (a, b) => {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const min = Math.min(a.length, b.length);
  let p = 0;
  while (p < min && a[p] === b[p]) p++;
  return min >= 3 && (p >= min - 1 || p / Math.max(a.length, b.length) >= 0.6) ? 0.6 : 0;
};

/**
 * Pose les temps entendus sur l'orthographe exacte du script.
 * Mot du script non reconnu : temps interpolé. Passage jamais lu (4 mots ou plus) : retiré. Passage improvisé (4 mots ou plus) : gardé tel qu'entendu.
 * Renvoie null si la voix ne lit visiblement pas ce script.
 */
export function alignerSurScript(script, heard) {
  const S = decouperScript(script);
  if (!S.length || !heard.length) return null;
  const a = S.map(strip), b = heard.map((h) => strip(h.w));
  const n = a.length, m = b.length;
  const band = Math.max(400, Math.abs(n - m) + 250);
  const GAP = -0.45, MIS = -0.6;
  const score = Array.from({ length: n + 1 }, () => new Float32Array(m + 1).fill(-1e9));
  const dir = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  score[0][0] = 0;
  for (let j = 1; j <= m; j++) { score[0][j] = j * GAP; dir[0][j] = 2; }
  for (let i = 1; i <= n; i++) {
    score[i][0] = i * GAP; dir[i][0] = 1;
    const c = Math.round((i * m) / n);
    for (let j = Math.max(1, c - band); j <= Math.min(m, c + band); j++) {
      const sim = similar(a[i - 1], b[j - 1]);
      const d = score[i - 1][j - 1] + (sim > 0 ? sim * 2 - 0.5 : MIS), u = score[i - 1][j] + GAP, l = score[i][j - 1] + GAP;
      if (d >= u && d >= l) { score[i][j] = d; dir[i][j] = 0; } else if (u >= l) { score[i][j] = u; dir[i][j] = 1; } else { score[i][j] = l; dir[i][j] = 2; }
    }
  }
  const match = new Int32Array(n).fill(-1);
  for (let i = n, j = m; i > 0 || j > 0;) {
    const d = i === 0 ? 2 : j === 0 ? 1 : dir[i][j];
    if (d === 0) { i--; j--; if (similar(a[i], b[j]) > 0) match[i] = j; }
    else if (d === 1) i--;
    else j--;
  }
  if (match.filter((x) => x >= 0).length < n * 0.3) return null;

  const out = [];
  let i = 0, lastJ = -1;
  while (i <= n) {
    let k = i;
    while (k < n && match[k] < 0) k++;
    const nextJ = k < n ? match[k] : m;
    const missing = S.slice(i, k), extra = heard.slice(lastJ + 1, nextJ);
    const t0 = lastJ >= 0 ? heard[lastJ].e : 0, t1 = nextJ < m ? heard[nextJ].s : heard[m - 1].e;
    if (missing.length) {
      const skipped = missing.length >= 4 && extra.length < missing.length * 0.4;
      if (!skipped) {
        const from = extra.length ? extra[0].s : t0, to = extra.length ? Math.max(extra.at(-1).e, from + 0.1) : Math.max(t1, t0 + 0.1);
        const len = missing.reduce((x, w) => x + w.length + 1, 0);
        let t = from;
        for (const w of missing) { const d = ((w.length + 1) / len) * (to - from); out.push({ w, s: t, e: t + d }); t += d; }
      }
    } else if (extra.length >= 4) out.push(...extra.map((x) => ({ ...x })));
    if (k >= n) break;
    out.push({ w: S[k], s: heard[nextJ].s, e: heard[nextJ].e });
    lastJ = nextJ;
    i = k + 1;
  }
  return ranger(out);
}

/** Après un silence, recale le début du mot sur la vraie reprise de la voix. */
export function caler(words, pcm, rate = 16000) {
  const hop = Math.round(rate / 100);
  const env = new Float32Array(Math.floor(pcm.length / hop));
  for (let i = 0; i < env.length; i++) { let s = 0; for (let k = 0; k < hop; k++) { const v = pcm[i * hop + k]; s += v * v; } env[i] = Math.sqrt(s / hop); }
  const sorted = Float32Array.from(env).sort();
  const loud = sorted[Math.floor(sorted.length * 0.9)] || 0.1;
  const gate = Math.max(sorted[Math.floor(sorted.length * 0.05)] * 3, loud * 0.08);
  for (let i = 0; i < words.length; i++) {
    const w = words[i], prev = words[i - 1];
    const lo = Math.max(prev ? prev.s + 0.1 : 0, w.s - 0.45), hi = w.s + 0.35;
    let quiet = 0, onset = -1;
    for (let f = Math.floor(lo * 100); f < Math.min(env.length, hi * 100); f++) {
      if (env[f] < gate) quiet++;
      else { if (quiet >= 12) onset = f / 100; quiet = 0; }
    }
    if (onset >= 0) w.s = onset;
  }
  return ranger(words, pcm.length / rate);
}

const frame = (t) => Math.round(t * FPS) / FPS;
/** Durée d'un morceau selon le rythme : minimum, idéale, maximum, et minimum après une fin de phrase. */
const RYTHME = { lent: [3.2, 6, 8.5, 4.2], normal: [2, 4, 6.2, 1.5], rapide: [1.2, 2.4, 3.6, 1.1] };
/** Coupe la voix en morceaux, de préférence sur la ponctuation et les silences. Chaque morceau = un plan possible. */
export function morceaux(words, total, rythme = "normal") {
  const [MIN, IDEAL, MAX, SENTENCE] = RYTHME[rythme] ?? RYTHME.normal;
  const groups = [];
  let cur = [];
  const span = (g) => (g.length ? g.at(-1).e - g[0].s : 0);
  const weight = (w, next) => (/[.!?…]["»\u202f ]*$/.test(w.w) ? 3 : /[,;:]$/.test(w.w) ? 1.6 : 0) + (next && next.s - w.e > 0.3 ? 1 : 0);
  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    const next = words[i + 1], d = span(cur), k = weight(words[i], next);
    if (!next) break;
    if ((k >= 3 && d >= SENTENCE) || (k >= 1.6 && d >= IDEAL)) { groups.push(cur); cur = []; continue; }
    if (next.e - cur[0].s > MAX) {
      let best = -1, score = -1;
      for (let j = 0; j < cur.length; j++) {
        const dj = cur[j].e - cur[0].s;
        if (dj < MIN) continue;
        const sc = weight(cur[j], cur[j + 1] ?? next) * 2 - Math.abs(dj - IDEAL) * 0.5 - (cur[j].w.length <= 3 ? 1 : 0);
        if (best < 0 || sc > score) { best = j; score = sc; }
      }
      if (best < 0) best = cur.length - 1;
      groups.push(cur.slice(0, best + 1));
      cur = cur.slice(best + 1);
    }
  }
  if (cur.length) {
    if (span(cur) < 1.3 && groups.length && cur.at(-1).e - groups.at(-1)[0].s < MAX + 1.8) groups.at(-1).push(...cur);
    else groups.push(cur);
  }
  return groups.map((g, i) => ({
    i,
    debut: i === 0 ? 0 : frame(Math.max(0, g[0].s - 0.06)),
    fin: i === groups.length - 1 ? frame(total) : frame(Math.max(0, groups[i + 1][0].s - 0.06)),
    texte: g.map((w) => w.w).join(" "),
  }));
}

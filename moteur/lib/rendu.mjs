import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { telecharger } from "./banques.mjs";
import { ouvrir } from "./navigateur.mjs";
import { assPour, lignes as faireLignes, LIMITE_VERTICAL, srt } from "./sous-titres.mjs";
import { cache, config, couleurs as couleursDe, ecrireJson, esc, existe, ffmpeg, FPS, H, hash, hms, lireJson, MOTEUR, Oups, pool, reglages, W } from "./outils.mjs";

const REV = "1";
export const MODELES = ["titre", "chiffre", "citation", "liste", "barres", "courbe", "versus", "frise"];
export const TYPES = ["video", "photo", "animation", "html", "fichier"];
const ETALONNAGE = {
  naturel: "", contraste: "eq=contrast=1.12:saturation=1.12", doux: "eq=contrast=0.93:saturation=0.82:brightness=0.02",
  chaud: "colorbalance=rm=0.06:gm=0.01:bm=-0.07", froid: "colorbalance=rm=-0.06:bm=0.07,eq=saturation=0.92", "noir-blanc": "hue=s=0,eq=contrast=1.08",
};
const ENCODE = ["-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-profile:v", "high", "-pix_fmt", "yuv420p", "-g", "60", "-video_track_timescale", "15360", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-map_metadata", "-1"];
const fill = (w, h) => `scale=${w}:${h}:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,crop=${w}:${h},setsar=1`;
const key = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Charge tout ce qu'il faut pour monter un dossier. */
export async function charger(dossier) {
  const mots = await lireJson(path.join(dossier, "mots.json")).catch(() => { throw new Oups("Lance d'abord « preparer » sur ce dossier."); });
  const morceaux = await lireJson(path.join(dossier, "morceaux.json"));
  const plan = await lireJson(path.join(dossier, "plan.json")).catch((e) => { throw e.message.includes("manquant") ? new Oups("Pas encore de plan.json : écris le plan de montage d'abord (voir le skill faceless-montage).") : e; });
  const candidats = await lireJson(path.join(dossier, "candidats.json"), {});
  const r = await reglages(dossier, plan);
  return { dossier, mots, morceaux, plan, candidats, r, couleurs: couleursDe(r), total: morceaux.at(-1).fin };
}

/** Fait apparaître chaque élément d'une animation au moment où il est prononcé. */
function instants(labels, words, start, end) {
  const inside = words.filter((w) => w.s >= start - 0.1 && w.s < end);
  let from = 0;
  const found = labels.map((l) => {
    const ks = String(l).split(/[\s\u00a0\u202f]+/).map(key).filter((k) => k.length >= 4 || /\d/.test(k));
    for (let i = from; i < inside.length; i++) if (ks.some((k) => key(inside[i].w).startsWith(k.slice(0, 6)))) { from = i + 1; return inside[i].s - start; }
    return -1;
  });
  const span = end - start;
  return found.reduce((acc, t, i) => {
    const even = 0.3 + (i * Math.max(0, span - 1.2)) / Math.max(1, labels.length);
    acc.push(Math.min(Math.max(t >= 0 ? t - 0.1 : even, (acc.at(-1) ?? 0) + 0.15), Math.max(0.3, span - 0.6)));
    return acc;
  }, []);
}

/** Transforme plan.json en plans datés, et signale tout ce qui cloche. */
export function plansDates(ctx) {
  const { plan, morceaux: B, mots } = ctx;
  const list = Array.isArray(plan) ? plan : plan.plans;
  if (!Array.isArray(list) || !list.length) throw new Oups("plan.json doit contenir une liste « plans ».");
  const errs = [], warn = [];
  const sorted = [...list].sort((a, b) => a.de - b.de);
  sorted.forEach((p, i) => {
    const where = `plan ${i + 1} (de ${p.de})`;
    if (!Number.isInteger(p.de) || !Number.isInteger(p.a ?? p.de)) errs.push(`${where} : « de » et « a » doivent être des numéros de morceaux.`);
    if ((p.a ?? p.de) < p.de) errs.push(`${where} : « a » est avant « de ».`);
    if (p.de < 0 || (p.a ?? p.de) >= B.length) errs.push(`${where} : morceau hors limites (il y en a ${B.length}, de 0 à ${B.length - 1}).`);
    if (!TYPES.includes(p.type)) errs.push(`${where} : type « ${p.type} » inconnu (${TYPES.join(", ")}).`);
    if (p.type === "animation" && !MODELES.includes(p.modele)) errs.push(`${where} : modèle « ${p.modele} » inconnu (${MODELES.join(", ")}).`);
    if ((p.type === "html" || p.type === "fichier") && !p.fichier) errs.push(`${where} : il manque « fichier ».`);
    if ((p.type === "video" || p.type === "photo") && !p.recherche && !p.wikipedia) errs.push(`${where} : il manque « recherche ».`);
    const prev = sorted[i - 1];
    if (prev && p.de <= (prev.a ?? prev.de)) errs.push(`${where} : chevauche le plan précédent (qui finit au morceau ${prev.a ?? prev.de}).`);
    if (prev && p.de > (prev.a ?? prev.de) + 1) warn.push(`Morceaux ${(prev.a ?? prev.de) + 1} à ${p.de - 1} sans plan : le plan précédent est prolongé.`);
  });
  if (errs.length) throw new Oups("plan.json à corriger :\n- " + errs.join("\n- "));
  if (sorted[0].de > 0) warn.push(`Morceaux 0 à ${sorted[0].de - 1} sans plan : le premier plan commence plus tôt.`);
  if ((sorted.at(-1).a ?? sorted.at(-1).de) < B.length - 1) warn.push(`Morceaux ${(sorted.at(-1).a ?? sorted.at(-1).de) + 1} à ${B.length - 1} sans plan : le dernier plan est prolongé.`);

  const scenes = sorted.map((p, i) => {
    const a = p.a ?? p.de, next = sorted[i + 1];
    const start = i === 0 ? 0 : B[p.de].debut, end = next ? B[next.de].debut : ctx.total;
    const texte = B.slice(p.de, a + 1).map((b) => b.texte).join(" ");
    const s = { ...p, a, id: `s${p.de}`, start, end, texte };
    if (p.type === "animation") {
      const d = { ...(p.donnees ?? {}) };
      if (d.items?.length && !d.at) d.at = instants(d.items.map((x) => x.label), mots, start, end);
      s.motion = { template: p.modele, data: d };
      s.surFond = true;
      if ((p.modele === "titre" || p.modele === "citation") && d.titre && p.sousTitres !== true) s.sansSousTitres = true;
    }
    if (p.sousTitres === false) s.sansSousTitres = true;
    if (end - start < 0.4) warn.push(`${s.id} ne dure que ${(end - start).toFixed(2)} s.`);
    return s;
  });
  return { scenes, warn };
}

/** Le fichier à monter pour un plan vidéo, photo ou fichier perso. */
async function media(s, ctx) {
  if (s.type === "fichier") {
    const f = path.resolve(ctx.dossier, s.fichier);
    if (!(await existe(f))) throw new Oups(`${s.id} : fichier introuvable ${f}`);
    return { file: f, photo: /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f) };
  }
  const c = ctx.candidats[s.id];
  if (!c?.liste?.length) throw new Oups(`${s.id} n'a pas encore d'image : lance « chercher » (ou change sa recherche).`);
  const m = c.liste[Math.min(c.liste.length, Math.max(1, s.choix ?? 1)) - 1];
  return { file: await telecharger(m, cache(ctx.dossier, "medias")), photo: m.type === "photo", m };
}

/** Bruitages discrets à l'arrivée des animations, jamais à moins de 4 secondes l'un de l'autre. */
function bruitages(scenes) {
  const out = [];
  let last = -9;
  for (const s of scenes) {
    if (s.son === "aucun") continue;
    const auto = (s.type === "animation" || s.type === "html") && !s.son;
    if (!auto && !s.son) continue;
    if (auto && s.start - last < 4) continue;
    last = s.start;
    if (s.son === "ding") { out.push({ t: s.start + 0.3, sound: "ding", gain: 0.16 }); continue; }
    out.push({ t: Math.max(0, s.start - 0.15), sound: "whoosh", gain: s.sansSousTitres ? 0.2 : 0.14 });
    if (s.modele === "chiffre" && !s.son) out.push({ t: s.start + 0.9, sound: "ding", gain: 0.16 });
  }
  return out;
}

function wavBytes(l, rate) {
  const b = Buffer.alloc(44 + l.length * 4);
  b.write("RIFF", 0); b.writeUInt32LE(36 + l.length * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(l.length * 4, 40);
  for (let i = 0; i < l.length; i++) { const v = Math.max(-1, Math.min(1, l[i])) * 32767; b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}
async function pistesBruitages(scenes, total, level, file) {
  const R = 48000, n = Math.ceil(total * R), l = new Float32Array(n);
  const load = async (f) => { const b = await readFile(path.join(MOTEUR, "audio", f)); const at = b.indexOf("data", 12, "latin1") + 8; const p = new Int16Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + b.length - ((b.length - at) % 4))); return Float32Array.from({ length: p.length / 2 }, (_, i) => p[i * 2] / 32768); };
  const sounds = { whoosh: await load("whoosh.wav"), ding: await load("ding.wav") };
  for (const c of bruitages(scenes)) { const s = sounds[c.sound], o = Math.round(c.t * R); for (let i = 0; i < s.length && o + i < n; i++) l[o + i] += s[i] * c.gain * level; }
  await writeFile(file, wavBytes(l, R));
}

/** Voix + bruitages + musique (en boucle, fondu en fin), limiteur. */
export async function mixer(ctx, scenes, out) {
  const { r, dossier, total } = ctx;
  const voice = cache(dossier, "voix48.wav");
  if (!(await existe(voice))) throw new Oups("Voix préparée introuvable : relance « preparer ».");
  const inputs = ["-i", voice], chains = [`[0:a]apad=whole_dur=${total.toFixed(3)}[v]`], mix = ["[v]"];
  const vol = Math.max(0, +r.volumeMusique || 0);
  if (r.bruitages && vol > 0) {
    const f = cache(dossier, "bruitages.wav");
    await pistesBruitages(scenes, total, vol / 35, f);
    chains.push(`[${mix.length}:a]anull[fx]`); inputs.push("-i", f); mix.push("[fx]");
  }
  const builtin = ["calme", "tension", "espoir", "mystere"].includes(r.musique);
  const music = r.musique && r.musique !== "aucune" && vol > 0 ? (builtin ? path.join(MOTEUR, "audio", `${r.musique}.flac`) : path.resolve(dossier, r.musique)) : null;
  if (music) {
    if (!(await existe(music))) throw new Oups(`Musique introuvable : ${music}`);
    const gain = 20 * Math.log10(vol / 35) - 10, k = mix.length;
    inputs.push("-stream_loop", "-1", "-i", music);
    chains.push(`[${k}:a]${builtin ? "" : "loudnorm=I=-24:TP=-3:LRA=11,"}aresample=48000,volume=${gain.toFixed(2)}dB,afade=t=in:d=1.5,afade=t=out:st=${Math.max(0, total - 3).toFixed(2)}:d=3[m]`);
    mix.push("[m]");
  }
  await ffmpeg([...inputs, "-filter_complex", `${chains.join(";")};${mix.join("")}amix=inputs=${mix.length}:normalize=0:duration=first,alimiter=limit=0.89:level=0[a]`, "-map", "[a]", "-t", total.toFixed(3), "-c:a", "aac", "-b:a", "192k", "-ar", "48000", out]);
}

const lirePeutEtre = (f) => readFile(f, "utf8").catch(() => { throw new Oups(`Fichier introuvable : ${f}`); });

/** Fabrique un plan (mis en cache : un plan inchangé n'est jamais refait). */
async function plan(s, ctx, browser, { vertical = false, lignes }) {
  const [w, h] = vertical ? [H, W] : [W, H], FILL = fill(w, h), r = ctx.r;
  const n = Math.round(s.end * FPS) - Math.round(s.start * FPS);
  const ass = assPour(s, lignes, r, ctx.couleurs.fond, vertical);
  const grade = ["video", "photo", "fichier"].includes(s.type) && ETALONNAGE[s.etalonnage ?? r.etalonnage] ? `${ETALONNAGE[s.etalonnage ?? r.etalonnage]},` : "";
  const m = ["video", "photo", "fichier"].includes(s.type) ? await media(s, ctx) : null;
  const htmlFile = s.type === "html" ? path.resolve(ctx.dossier, s.fichier) : null, calqueFile = s.calque ? path.resolve(ctx.dossier, s.calque) : null;
  const logo = r.logo ? path.resolve(ctx.dossier, "..", r.logo) : null;
  if (logo && !(await existe(logo))) throw new Oups(`Logo introuvable : ${logo} (chemin relatif au dossier de la chaîne).`);
  const id = hash([REV, vertical, n, ass, logo, r.coinLogo, s.type, s.motion, s.debut, s.mouvement, grade, m?.file, ctx.couleurs, r.theme,
    htmlFile && (await lirePeutEtre(htmlFile)), calqueFile && (await lirePeutEtre(calqueFile))]);
  const out = cache(ctx.dossier, "plans", `${id}.mp4`);
  if (await existe(out)) return out;
  const dir = cache(ctx.dossier, "tmp", id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  const inputs = [], chains = [];
  if (s.type === "animation") {
    await (await browser()).modele(s.motion, { theme: r.theme, colors: ctx.couleurs, vertical }, n / FPS, dir);
    inputs.push("-framerate", `${FPS}`, "-i", path.join(dir, "%05d.jpg"));
    chains.push(`[0:v]${FILL},tpad=stop_mode=clone:stop=-1[b]`);
  } else if (s.type === "html") {
    await (await browser()).html(htmlFile, n / FPS, dir, { vertical, couleurs: ctx.couleurs });
    inputs.push("-framerate", `${FPS}`, "-i", path.join(dir, "%05d.jpg"));
    chains.push(`[0:v]${FILL},tpad=stop_mode=clone:stop=-1[b]`);
  } else if (m.photo) {
    const png = path.join(dir, "p.png");
    await ffmpeg(["-i", m.file, "-frames:v", "1", "-vf", `${grade}scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase,crop=${w * 2}:${h * 2},setsar=1`, png]);
    inputs.push("-i", png);
    const z = s.mouvement === "fixe" ? "1" : s.mouvement === "dezoom" ? `1.08-0.08*on/${n}` : `1+0.08*on/${n}`;
    chains.push(`[0:v]zoompan=z='${z}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${n}:s=${w}x${h}:fps=${FPS},${FILL}[b]`);
  } else {
    inputs.push("-stream_loop", "-1", "-ss", (+s.debut || 0).toFixed(3), "-i", m.file);
    chains.push(`[0:v]fps=${FPS},${grade}${FILL},setpts=N/${FPS}/TB[b]`);
  }
  let cur = "[b]", k = 1;
  if (calqueFile) {
    const cd = path.join(dir, "calque");
    await mkdir(cd, { recursive: true });
    await (await browser()).html(calqueFile, n / FPS, cd, { vertical, transparent: true, couleurs: ctx.couleurs });
    inputs.push("-framerate", `${FPS}`, "-i", path.join(cd, "%05d.png"));
    chains.push(`[${k}:v]format=rgba,scale=${w}:${h}[cq];${cur}[cq]overlay=0:0:eof_action=repeat[c]`);
    cur = "[c]"; k++;
  }
  if (ass) {
    const f = path.join(dir, "s.ass");
    await writeFile(f, ass);
    chains.push(`${cur}ass=${esc(f)}:fontsdir=${esc(path.join(MOTEUR, "fonts"))}[t]`);
    cur = "[t]";
  }
  if (logo) {
    const side = vertical ? [48, 170] : [56, 48];
    const at = `${r.coinLogo.endsWith("gauche") ? side[0] : `W-w-${side[0]}`}:${r.coinLogo.startsWith("haut") ? side[1] : `H-h-${side[1]}`}`;
    inputs.push("-i", logo);
    chains.push(`[${k}:v]scale=-1:${vertical ? 110 : 90}[lg];${cur}[lg]overlay=${at}:eof_action=repeat[l]`);
    cur = "[l]"; k++;
  }
  chains.push(`${cur}format=yuv420p[out]`);
  const tmp = path.join(dir, "out.mp4");
  await ffmpeg([...inputs, "-filter_complex", chains.join(";"), "-map", "[out]", "-frames:v", `${n}`, ...ENCODE, tmp]);
  await mkdir(path.dirname(out), { recursive: true });
  await rename(tmp, out);
  await rm(dir, { recursive: true, force: true });
  return out;
}

async function avecNavigateur(fn) {
  let b;
  const browser = () => (b ??= ouvrir());
  try { return await fn(browser); } finally { if (b) await (await b).close(); }
}
const parallele = async () => Math.max(1, +(process.env.FACELESS_PARALLELE || (await config()).parallele || 2));

/** La vidéo complète : video.mp4, sous-titres.srt, credits.txt. */
export async function rendre(dossier, log) {
  const ctx = await charger(dossier);
  const { scenes, warn } = plansDates(ctx);
  warn.forEach((w) => log(`Attention : ${w}`));
  const lignes = ctx.r.sousTitres === "aucun" ? [] : faireLignes(ctx.mots, ctx.r.sousTitres);
  const t0 = Date.now(), n = await parallele();
  let done = 0;
  const segments = await avecNavigateur((browser) => pool(scenes, n, async (s) => {
    const f = await plan(s, ctx, browser, { lignes });
    if (++done % 5 === 0 || done === scenes.length) log(`Plans fabriqués : ${done}/${scenes.length}`);
    return f;
  }));
  log("Mixage du son");
  const audio = cache(dossier, "mix.m4a");
  await mixer(ctx, scenes, audio);
  log("Assemblage final");
  const list = cache(dossier, "liste.txt");
  await writeFile(list, segments.map((f) => `file '${f.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
  const out = path.join(dossier, "video.mp4");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-i", audio, "-map", "0:v", "-map", "1:a", "-c", "copy", "-movflags", "+faststart", out]);
  await writeFile(path.join(dossier, "sous-titres.srt"), srt(faireLignes(ctx.mots, "classique")));
  // Crédits : obligatoires pour les photos CC BY, utiles pour tout le reste.
  const credits = [];
  for (const s of scenes) { const c = ctx.candidats[s.id]?.liste?.[(s.choix ?? 1) - 1]; if (c && ["video", "photo"].includes(s.type)) credits.push(`${hms(s.start)} ${c.source} : ${c.credit ?? `${c.auteur ?? ""} ${c.lien ?? ""}`.trim()}${c.credit ? "  (MENTION OBLIGATOIRE dans la description)" : ""}`); }
  await writeFile(path.join(dossier, "credits.txt"), credits.join("\n") + "\n");
  await rm(cache(dossier, "tmp"), { recursive: true, force: true });
  log(`Terminé en ${Math.round((Date.now() - t0) / 1000)} s : ${out}`);
  return out;
}

/** Extrait vertical 9:16, calé sur les plans qui couvrent [de, a]. */
export async function rendreShort(dossier, de, a, nom, log) {
  const ctx = await charger(dossier);
  const { scenes: all } = plansDates(ctx);
  const scenes = all.filter((s) => s.end > de + 0.05 && s.start < a - 0.05);
  if (!scenes.length) throw new Oups(`Aucun plan entre ${de} s et ${a} s.`);
  const start = scenes[0].start, end = scenes.at(-1).end, d = end - start;
  if (d > 180) throw new Oups(`Extrait de ${Math.round(d)} s : YouTube limite les Shorts à 3 minutes.`);
  const words = ctx.mots.filter((w) => w.e > start && w.s < end);
  const lignes = ctx.r.sousTitres === "aucun" ? [] : faireLignes(words, ctx.r.sousTitres, LIMITE_VERTICAL);
  const n = await parallele();
  const segments = await avecNavigateur((browser) => pool(scenes, n, (s) => plan(s, ctx, browser, { vertical: true, lignes })));
  const mix = cache(dossier, "mix.m4a");
  if (!(await existe(mix))) { log("Mixage du son"); await mixer(ctx, all, mix); }
  const list = cache(dossier, `short-${hash([start, end])}.txt`);
  await writeFile(list, segments.map((f) => `file '${f.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
  const out = path.join(dossier, "shorts", `${nom}.mp4`);
  await mkdir(path.dirname(out), { recursive: true });
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-ss", start.toFixed(3), "-t", d.toFixed(3), "-i", mix, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", `afade=t=in:d=0.05,afade=t=out:st=${Math.max(0, d - 0.5).toFixed(2)}:d=0.5`, "-c:a", "aac", "-b:a", "192k", "-t", d.toFixed(3), "-movflags", "+faststart", out]);
  log(`Short de ${d.toFixed(1)} s (de ${start.toFixed(1)} à ${end.toFixed(1)} s) : ${out}`);
  return out;
}

/** Image fixe d'un plan, pour vérifier une animation ou un calque sans tout rendre. */
export async function apercu(dossier, id, t, vertical) {
  const ctx = await charger(dossier);
  const { scenes } = plansDates(ctx);
  const s = scenes.find((x) => x.id === id);
  if (!s) throw new Oups(`Plan ${id} introuvable. Plans : ${scenes.map((x) => x.id).join(", ")}`);
  const lignes = ctx.r.sousTitres === "aucun" ? [] : faireLignes(ctx.mots, ctx.r.sousTitres, vertical ? LIMITE_VERTICAL : undefined);
  const seg = await avecNavigateur((browser) => plan(s, ctx, browser, { vertical, lignes }));
  const at = Math.min(Math.max(0, t ?? (s.end - s.start) * 0.85), s.end - s.start - 0.04);
  const out = path.join(dossier, "apercus", `${id}${vertical ? "-vertical" : ""}-${at.toFixed(1)}s.jpg`);
  await mkdir(path.dirname(out), { recursive: true });
  await ffmpeg(["-ss", at.toFixed(3), "-i", seg, "-frames:v", "1", "-vf", "scale=960:-2", "-q:v", "3", out]);
  return out;
}

export { ecrireJson };

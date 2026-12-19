// Le moteur du pack Faceless : Claude décide, ces commandes exécutent.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { aUneBanque, photos, reelles, telecharger, videos } from "./lib/banques.mjs";
import { ouvrir } from "./lib/navigateur.mjs";
import { cache, config, couleurs, ecrireJson, existe, ffmpeg, FFMPEG, hash, lireJson, MAISON, mmss, MOTEUR, Oups, pool, reglages, setConfig, trouverVoix } from "./lib/outils.mjs";
import { apercu, charger, plansDates, rendre, rendreShort } from "./lib/rendu.mjs";
import { alignerSurScript, caler, chargerModele, lirePcm, morceaux as couper, nettoyerVoix, transcrire } from "./lib/voix.mjs";

const log = (m) => console.log(m);
const [cmd, ...rest] = process.argv.slice(2);
const opts = {}, args = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) { const k = rest[i].slice(2); opts[k] = rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : true; }
  else args.push(rest[i]);
}
const dossierArg = () => {
  if (!args[0]) throw new Oups("Indique le dossier de la vidéo.");
  const d = path.resolve(args[0].replace(/^~(?=$|[\\/])/, os.homedir()));
  if (!existsSync(d)) throw new Oups(`Dossier introuvable : ${d}`);
  return d;
};
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const escHtml = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const COMMANDES = {
  async verifier() {
    const c = await config();
    const ok = (b) => (b ? "OK " : "MANQUE");
    log(`Moteur : ${MOTEUR}`);
    log(`[${ok(existsSync(FFMPEG))}] ffmpeg`);
    let chrome = false;
    try { const b = await ouvrir(); await b.close(); chrome = true; } catch (e) { log(`  ${e.message}`); }
    log(`[${ok(chrome)}] navigateur pour les animations`);
    const modele = existsSync(path.join(MAISON, "modeles", "onnx-community", "whisper-small_timestamped"));
    log(`[${modele ? "OK " : "plus tard"}] modèle de transcription${modele ? "" : " (se télécharge au premier « preparer », ou lance « modele »)"}`);
    log(`[${ok(aUneBanque(c))}] banque de vidéos (${["pixabay", "pexels"].filter((k) => c[k]).join(", ") || "aucune clé : lance « cle pixabay TA_CLE »"})`);
    log(`Parallélisme du rendu : ${c.parallele ?? 2} (réglable avec « reglage parallele 3 » si l'ordinateur a 16 Go ou plus)`);
  },

  async modele() { await chargerModele(log); log("Modèle de transcription prêt."); },

  async cle() {
    const [service, valeur] = args;
    if (!["pixabay", "pexels"].includes(service) || !valeur) throw new Oups("Usage : cle pixabay TA_CLE (ou cle pexels TA_CLE)");
    const test = service === "pixabay" ? `https://pixabay.com/api/videos/?key=${valeur}&q=ocean&per_page=3` : "https://api.pexels.com/videos/search?query=ocean&per_page=1";
    const r = await fetch(test, { headers: service === "pexels" ? { Authorization: valeur } : {} });
    if (!r.ok) throw new Oups(`Clé ${service} refusée (${r.status}). Recopie-la sans espace.`);
    await setConfig({ [service]: valeur });
    log(`Clé ${service} enregistrée et testée.`);
  },

  async reglage() {
    const [k, v] = args;
    if (k !== "parallele" || !(+v >= 1)) throw new Oups("Usage : reglage parallele 2");
    await setConfig({ parallele: +v });
    log(`Parallélisme : ${v}`);
  },

  /** Voix -> voix propre, mots datés, morceaux numérotés. */
  async preparer() {
    const d = dossierArg(), voice = await trouverVoix(d);
    await mkdir(cache(d), { recursive: true });
    const st = await stat(voice), sig = hash([voice, st.size, st.mtimeMs, opts.langue ?? "fr"]);
    const prep = await lireJson(cache(d, "prep.json"), {});
    const wav0 = cache(d, "voix48-origine.wav"), raw0 = cache(d, "voix16-origine.f32"), wav = cache(d, "voix48.wav"), raw = cache(d, "voix16.f32");
    let heard;
    if (prep.sig === sig && (await existe(raw0))) { heard = prep.heard; log("Voix déjà transcrite, je réutilise la transcription."); }
    else {
      log(`Nettoyage de la voix : ${path.basename(voice)}`);
      await nettoyerVoix(voice, wav0, raw0);
      log("Transcription mot à mot (environ 1 minute pour 5 minutes de voix)...");
      const t = Date.now();
      heard = await transcrire(await lirePcm(raw0), opts.langue ?? "fr", log);
      log(`Transcrit en ${Math.round((Date.now() - t) / 1000)} s.`);
      await ecrireJson(cache(d, "prep.json"), { sig, heard });
    }
    if (heard.length < 3) throw new Oups("Aucune voix reconnue dans ce fichier. Vérifie l'enregistrement.");
    // Passages coupés (prises ratées, phrases répétées) : appliqués dans l'ordre, sur la voix et sur les mots.
    const coupes = await lireJson(path.join(d, "coupes.json"), []);
    // Chaque coupe est notée dans le temps de la voix telle qu'elle était à ce moment : on la ramène au temps d'origine.
    const orig = [];
    for (const [a, b] of coupes) {
      let oa = a;
      for (const [x, y] of [...orig].sort((p, q) => p[0] - q[0])) if (oa >= x) oa += y - x;
      orig.push([oa, oa + (b - a)]);
    }
    const merged = orig.sort((p, q) => p[0] - q[0]).reduce((acc, c) => { const l = acc.at(-1); if (l && c[0] <= l[1]) l[1] = Math.max(l[1], c[1]); else acc.push([...c]); return acc; }, []);
    const pcm0 = await lirePcm(raw0), keep = [];
    let t = 0;
    for (const [x, y] of merged) { if (x > t) keep.push([t, x]); t = Math.max(t, y); }
    keep.push([t, pcm0.length / 16000]);
    const pcm = new Float32Array(keep.reduce((n, [x, y]) => n + Math.round(y * 16000) - Math.round(x * 16000), 0));
    let at = 0;
    for (const [x, y] of keep) { const part = pcm0.subarray(Math.round(x * 16000), Math.round(y * 16000)); pcm.set(part, at); at += part.length; }
    const shift = (tt) => tt - merged.filter(([x, y]) => y <= tt + 0.05).reduce((n, [x, y]) => n + y - x, 0);
    heard = heard.filter((w) => !merged.some(([x, y]) => (w.s + w.e) / 2 > x && (w.s + w.e) / 2 < y)).map((w) => ({ ...w, s: shift(w.s), e: shift(w.e) }));
    if (merged.length) {
      const parts = keep.map(([x, y], i) => `[0:a]atrim=${x.toFixed(3)}:${y.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.015,afade=t=out:st=${Math.max(0, y - x - 0.015).toFixed(3)}:d=0.015[p${i}]`);
      await ffmpeg(["-i", wav0, "-filter_complex", `${parts.join(";")};${keep.map((_, i) => `[p${i}]`).join("")}concat=n=${keep.length}:v=0:a=1[a]`, "-map", "[a]", "-c:a", "pcm_s16le", wav]);
      await writeFile(raw, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
      log(`${coupes.length} coupe(s) appliquée(s) à la voix.`);
    } else {
      await (await import("node:fs/promises")).copyFile(wav0, wav);
      await (await import("node:fs/promises")).copyFile(raw0, raw);
    }
    const total = pcm.length / 16000 + 0.6;
    let words = heard.map((w) => ({ ...w }));
    const scriptFile = path.join(d, "script.txt");
    if (!opts["sans-script"] && (await existe(scriptFile))) {
      const a = alignerSurScript(await readFile(scriptFile, "utf8"), words);
      if (a) { words = a; log("Mots recalés sur l'orthographe de script.txt."); }
      else log("Attention : la voix ne suit pas script.txt, je garde la transcription telle qu'entendue.");
    }
    words = caler(words, pcm);
    const rythme = opts.rythme ?? (await reglages(d, await lireJson(path.join(d, "plan.json"), {}))).rythme;
    const B = couper(words, total, rythme);
    await ecrireJson(path.join(d, "mots.json"), words);
    await ecrireJson(path.join(d, "morceaux.json"), B);
    await writeFile(path.join(d, "transcription.txt"), words.map((w) => w.w).join(" ") + "\n");
    log(`\nDurée ${mmss(total)}, ${words.length} mots, ${B.length} morceaux (rythme ${rythme}).`);
    log("Relis la transcription : un mot mal entendu se corrige avec « corriger ».\n");
    COMMANDES.afficherMorceaux(B);
  },

  afficherMorceaux(B) { for (const b of B) log(`${b.i}\t${mmss(b.debut)}\t${(b.fin - b.debut).toFixed(1)}s\t${b.texte}`); },
  async morceaux() { COMMANDES.afficherMorceaux(await lireJson(path.join(dossierArg(), "morceaux.json"))); },

  /** Retire un passage de la voix (temps de la voix telle qu'elle est maintenant), puis refait la préparation. */
  async couper() {
    const d = dossierArg(), a = +args[1], b = +args[2];
    if (!(b > a && a >= 0)) throw new Oups("Usage : couper DOSSIER 12.4 15.9  (début et fin en secondes, lus dans morceaux ou mots.json)");
    const f = path.join(d, "coupes.json"), list = await lireJson(f, []);
    list.push([a, b]);
    await ecrireJson(f, list);
    log(`Coupe de ${a} s à ${b} s enregistrée (${(b - a).toFixed(1)} s retirées). Les plans qui suivent sont décalés : relis morceaux et plan.json.`);
    await COMMANDES.preparer();
  },
  async annulerCoupes() {
    const d = dossierArg();
    await ecrireJson(path.join(d, "coupes.json"), []);
    log("Toutes les coupes sont annulées.");
    await COMMANDES.preparer();
  },
  /** Mots datés d'un intervalle, pour trouver le début et la fin exacts d'une coupe. */
  async mots() {
    const d = dossierArg(), a = +(args[1] ?? 0), b = +(args[2] ?? 1e9);
    for (const w of (await lireJson(path.join(d, "mots.json"))).filter((w) => w.e >= a && w.s <= b)) log(`${w.s.toFixed(2)}\t${w.e.toFixed(2)}\t${w.w}`);
  },

  /** Remplace un mot mal entendu partout (ponctuation gardée). */
  async corriger() {
    const d = dossierArg(), [, avant, apres] = args;
    if (!avant || apres == null) throw new Oups('Usage : corriger DOSSIER "mot faux" "mot juste"  (majuscules comprises : « A » ne touche pas « a »)');
    const words = await lireJson(path.join(d, "mots.json")), B = await lireJson(path.join(d, "morceaux.json"));
    const bare = (s) => s.replace(/^[«"“(]+|[.,;:!?…»"”)]+$/g, "");
    const seq = avant.split(/\s+/), rep = apres.split(/\s+/);
    let n = 0;
    for (let i = 0; i + seq.length <= words.length; i++) {
      if (!seq.every((x, k) => bare(words[i + k].w) === x)) continue;
      const lead = words[i].w.match(/^[«"“(]+/)?.[0] ?? "", tail = words[i + seq.length - 1].w.match(/[.,;:!?…»"”)]+$/)?.[0] ?? "";
      const s = words[i].s, e = words[i + seq.length - 1].e, step = (e - s) / rep.length;
      words.splice(i, seq.length, ...rep.map((w, k) => ({ w: (k === 0 ? lead : "") + w + (k === rep.length - 1 ? tail : ""), s: s + k * step, e: s + (k + 1) * step })));
      n++;
    }
    if (!n) throw new Oups(`« ${avant} » introuvable dans la transcription.`);
    for (const b of B) b.texte = words.filter((w) => w.s >= b.debut - 0.07 && w.s < b.fin - 0.01).map((w) => w.w).join(" ");
    await ecrireJson(path.join(d, "mots.json"), words);
    await ecrireJson(path.join(d, "morceaux.json"), B);
    await writeFile(path.join(d, "transcription.txt"), words.map((w) => w.w).join(" ") + "\n");
    log(`${n} remplacement(s).`);
  },

  /** Cherche des candidats pour chaque plan vidéo/photo et fabrique les planches à regarder. */
  async chercher() {
    const d = dossierArg(), c = await config(), ctx = await charger(d);
    if (!aUneBanque(c)) log("Attention : aucune clé de banque (lance « cle pixabay TA_CLE », gratuit). Seules les photos Wikipédia seront trouvées.");
    const { scenes } = plansDates(ctx);
    const only = opts.plans ? new Set(String(opts.plans).split(",")) : null, N = +(opts.nombre ?? 4);
    const cands = ctx.candidats, used = new Set();
    for (const s of scenes) { const l = cands[s.id]?.liste; if (l?.length && (!only || !only.has(s.id))) used.add(l[(s.choix ?? 1) - 1]?.url); }
    const todo = scenes.filter((s) => (s.type === "video" || s.type === "photo") && (!only || only.has(s.id)));
    let fails = 0, done = 0;
    await pool(todo, 3, async (s) => {
      const sig = hash([s.type, s.recherche, s.rechercheAlt, s.wikipedia, N]);
      if (cands[s.id]?.sig === sig && !opts.refaire && !only) return;
      let list = [];
      try {
        if (s.type === "photo") {
          if (s.wikipedia) list.push(...(await reelles(s.wikipedia, N, c)));
          if (list.length < N && s.recherche) list.push(...(await photos(s.recherche, N, c)));
        } else {
          list.push(...(await videos(s.recherche, N, c)));
          if (list.length < N && s.rechercheAlt) list.push(...(await videos(s.rechercheAlt, N, c)));
          if (list.length < 2) list.push(...(await photos(s.recherche, N, c)));
        }
      } catch (e) { if (e instanceof Oups) throw e; log(`${s.id} : ${e.message}`); }
      const seen = new Set();
      list = list.filter((m) => !seen.has(m.url) && seen.add(m.url));
      list = [...list.filter((m) => !used.has(m.url)), ...list.filter((m) => used.has(m.url))].slice(0, N);
      if (list[0]) used.add(list[0].url);
      if (!list.length) fails++;
      cands[s.id] = { sig, recherche: s.recherche ?? s.wikipedia, liste: list };
      // Un nouveau jeu de candidats annule l'ancien choix.
      const p = (Array.isArray(ctx.plan) ? ctx.plan : ctx.plan.plans).find((x) => x.de === s.de);
      if (p && p.choix) delete p.choix;
      if (++done % 10 === 0) log(`Recherches : ${done}/${todo.length}`);
    });
    await ecrireJson(path.join(d, "candidats.json"), cands);
    await ecrireJson(path.join(d, "plan.json"), ctx.plan);
    if (fails) log(`${fails} plan(s) sans résultat : change leur « recherche » (anglais simple, 2 à 4 mots) puis relance.`);
    await COMMANDES.planches(todo.map((s) => s.id));
  },

  /** Planches de contrôle : pour chaque plan, ses candidats numérotés. Claude les regarde et choisit. */
  async planches(ids) {
    const d = dossierArg(), ctx = await charger(d), { scenes } = plansDates(ctx);
    const pick = Array.isArray(ids) ? new Set(ids) : opts.plans ? new Set(String(opts.plans).split(",")) : null;
    const list = scenes.filter((s) => ctx.candidats[s.id]?.liste?.length && ["video", "photo"].includes(s.type) && (!pick || pick.has(s.id)));
    if (!list.length) { log("Aucun plan à montrer."); return; }
    const dir = path.join(d, "planches");
    await mkdir(dir, { recursive: true });
    for (const f of await readdir(dir)) if (/^planche-\d+\.jpg$/.test(f)) await import("node:fs/promises").then((m) => m.rm(path.join(dir, f)));
    const b = await ouvrir(), files = [];
    try {
      for (let i = 0; i < list.length; i += 4) {
        const rows = list.slice(i, i + 4).map((s) => `<div class=row><div class=txt><b>${s.id}</b> <i>${mmss(s.start)} · ${(s.end - s.start).toFixed(1)} s</i><p>${escHtml(cut(s.texte, 150))}</p><small>${escHtml(s.recherche ?? s.wikipedia)}</small></div>${ctx.candidats[s.id].liste.map((m, k) => `<div class="c${(s.choix ?? 1) === k + 1 ? " on" : ""}"><img src="${escHtml(m.apercu)}"><span class=n>${k + 1}</span><span class=t>${m.type === "photo" ? "photo" : `${m.duree}s`} · ${m.source}</span></div>`).join("")}</div>`).join("");
        const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;background:#111;color:#eee;font:20px Inter,sans-serif;width:1720px}.row{display:flex;gap:12px;padding:14px;border-bottom:2px solid #333;align-items:center}.txt{width:360px;flex:none}.txt b{font-size:30px;color:#ffd53d}.txt i{color:#aaa;font-style:normal}.txt p{margin:6px 0;line-height:1.25}.txt small{color:#7fb3ff}.c{position:relative;width:320px;height:180px;flex:none;background:#222}.c img{width:100%;height:100%;object-fit:cover}.c.on{outline:5px solid #ffd53d}.n{position:absolute;left:0;top:0;background:#ffd53d;color:#000;font-weight:700;font-size:34px;padding:2px 14px}.t{position:absolute;right:0;bottom:0;background:#000a;padding:2px 8px;font-size:16px}</style>${rows}`;
        const f = path.join(dir, `planche-${String(i / 4 + 1).padStart(2, "0")}.jpg`);
        await b.capture(html, 1720, 200, f, { html: true });
        files.push(`${f}  (${list.slice(i, i + 4).map((s) => s.id).join(", ")})`);
      }
    } finally { await b.close(); }
    log(`\n${files.length} planche(s) à regarder (le cadre jaune = choix actuel, 1 par défaut) :`);
    files.forEach((f) => log(f));
  },

  /** Liste des plans datés, pour se repérer et écrire les chapitres. */
  async plans() {
    const ctx = await charger(dossierArg()), { scenes, warn } = plansDates(ctx);
    for (const s of scenes) log(`${s.id}\t${mmss(s.start)}-${mmss(s.end)}\t${s.type}${s.modele ? ":" + s.modele : ""}${s.choix ? " choix " + s.choix : ""}${s.calque ? " +calque" : ""}\t${cut(s.texte, 90)}`);
    warn.forEach((w) => log(`Attention : ${w}`));
  },

  async apercu() {
    const d = dossierArg(), id = args[1];
    if (!id) throw new Oups("Usage : apercu DOSSIER s12 [--t 1.5] [--vertical]");
    log(await apercu(d, id, opts.t != null ? +opts.t : undefined, Boolean(opts.vertical)));
  },

  async rendu() { await rendre(dossierArg(), log); },

  async short() {
    const d = dossierArg();
    if (opts.de == null || opts.a == null) throw new Oups("Usage : short DOSSIER --de 63 --a 112 [--nom short-1]");
    await rendreShort(d, +opts.de, +opts.a, opts.nom ?? `short-${Math.round(+opts.de)}`, log);
  },

  /** Page HTML -> image (miniature, carte, visuel). */
  async miniature() {
    const f = path.resolve(args[0] ?? "");
    if (!args[0] || !existsSync(f)) throw new Oups("Usage : miniature chemin/miniature.html [--format paysage|vertical|carre]");
    const [w, h] = { paysage: [1280, 720], vertical: [1080, 1920], carre: [1080, 1080] }[opts.format ?? "paysage"] ?? [1280, 720];
    const out = opts.sortie ? path.resolve(opts.sortie) : f.replace(/\.html?$/i, ".png");
    let c;
    try { const d = path.dirname(f); c = couleurs(await reglages(path.basename(d) === "miniatures" ? path.dirname(d) : d, null)); } catch {}
    const b = await ouvrir();
    try { await b.capture(f, w, h, out, { couleurs: c }); } finally { await b.close(); }
    const kb = Math.round((await stat(out)).size / 1024);
    log(`${out} (${w}x${h}, ${kb} Ko${kb > 2000 ? " : trop lourd pour YouTube, exporte en JPG avec --sortie x.jpg" : ""})`);
  },

  /** Photos pour une miniature ou un plan : téléchargées dans DOSSIER/photos + planche. */
  async photos() {
    const d = dossierArg(), q = args[1], c = await config();
    if (!q) throw new Oups('Usage : photos DOSSIER "recherche en anglais" [--wikipedia "Titre"] [--nombre 8]');
    const N = +(opts.nombre ?? 8);
    const list = [...(opts.wikipedia ? await reelles(opts.wikipedia, N, c).catch(() => []) : []), ...(await photos(q, N, c))].slice(0, N);
    if (!list.length) throw new Oups("Aucune photo trouvée : essaie une recherche plus simple.");
    const dir = path.join(d, "photos");
    const files = await pool(list, 4, async (m, i) => {
      const src = await telecharger(m, cache(d, "medias"));
      const f = path.join(dir, `${hash(q).slice(0, 6)}-${i + 1}.jpg`);
      await mkdir(dir, { recursive: true });
      await ffmpeg(["-i", src, "-frames:v", "1", "-vf", "scale='min(2400,iw)':-2", "-q:v", "2", f]);
      return { f, m };
    });
    const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;background:#111;display:grid;grid-template-columns:repeat(4,400px);gap:8px;padding:8px;width:1640px}div{position:relative;height:225px}img{width:100%;height:100%;object-fit:cover}b{position:absolute;left:0;top:0;background:#ffd53d;font:700 28px sans-serif;padding:2px 12px}</style>${files.map((x, i) => `<div><img src="${escHtml(x.m.apercu)}"><b>${i + 1}</b></div>`).join("")}`;
    const b = await ouvrir();
    const sheet = path.join(dir, `planche-${hash(q).slice(0, 6)}.jpg`);
    try { await b.capture(html, 1640, 300, sheet, { html: true }); } finally { await b.close(); }
    files.forEach((x, i) => log(`${i + 1}\t${x.f}\t${x.m.source} ${x.m.credit ? "(mention : " + x.m.credit + ")" : ""}`));
    log(`Planche : ${sheet}`);
  },

  /** Image tirée de la vidéo montée (pour une miniature). */
  async image() {
    const d = dossierArg(), t = +(args[1] ?? NaN), v = path.join(d, "video.mp4");
    if (!Number.isFinite(t)) throw new Oups("Usage : image DOSSIER 42.5");
    if (!(await existe(v))) throw new Oups("Pas encore de video.mp4 : lance « rendu ».");
    const f = path.join(d, "images", `image-${t.toFixed(1)}s.jpg`);
    await mkdir(path.dirname(f), { recursive: true });
    await ffmpeg(["-ss", `${t}`, "-i", v, "-frames:v", "1", "-q:v", "2", f]);
    log(f);
  },
};

const aide = `Commandes : verifier, modele, cle, reglage, preparer, morceaux, mots, couper, annulerCoupes, corriger, chercher, planches, plans, apercu, rendu, short, miniature, photos, image`;
try {
  const fn = COMMANDES[cmd];
  if (!fn || cmd === "afficherMorceaux") { log(aide); process.exit(cmd ? 1 : 0); }
  await fn();
  process.exit(0);
} catch (e) {
  console.error(e instanceof Oups ? `ERREUR : ${e.message}` : `ERREUR inattendue : ${e.stack ?? e}`);
  process.exit(1);
}

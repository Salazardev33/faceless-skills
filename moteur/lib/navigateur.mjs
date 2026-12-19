import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FPS, H, MOTEUR, Oups, W } from "./outils.mjs";

const ARGS = ["--no-sandbox", "--hide-scrollbars", "--force-color-profile=srgb", "--allow-file-access-from-files", "--autoplay-policy=no-user-gesture-required"];

async function lancer() {
  const { chromium } = await import("playwright-core");
  try { return await chromium.launch({ args: ARGS }); }
  catch (e) {
    // Pas de Chromium téléchargé : on tente le Chrome ou le Edge déjà installés.
    for (const channel of ["chrome", "msedge"]) { try { return await chromium.launch({ channel, args: ARGS }); } catch {} }
    throw new Oups(`Chromium introuvable. Lance « studio installer » (ou réinstalle le skill). Détail : ${e.message.split("\n")[0]}`);
  }
}

/** Polices du pack, utilisables dans n'importe quelle page écrite par Claude. */
let polices;
export async function policesCss() {
  if (polices) return polices;
  const css = await readFile(path.join(MOTEUR, "motion", "motion.css"), "utf8");
  const base = pathToFileURL(path.join(MOTEUR, "fonts")).href + "/";
  polices = (css.match(/@font-face\{[^}]+\}/g) ?? []).join("\n").replaceAll("../fonts/", base)
    + `\n@font-face{font-family:'Studio Sub';src:url(${base}StudioSub.ttf)}`;
  return polices;
}
const varsCss = (c) => `:root{--bg:${c.fond};--ink:${c.texte};--acc:${c.accent}}`;

/** Un navigateur, des pages réutilisées (une par tâche en parallèle). */
export async function ouvrir() {
  const browser = await lancer();
  const idle = [];
  const take = async (w, h, url) => {
    const i = idle.findIndex((x) => x.w === w && x.h === h && x.url === url);
    if (i >= 0) return idle.splice(i, 1)[0];
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    if (url) await page.goto(url);
    return { page, w, h, url, cdp: await page.context().newCDPSession(page) };
  };
  const shot = async (cdp, transparent) => Buffer.from((await cdp.send("Page.captureScreenshot", transparent ? { format: "png" } : { format: "jpeg", quality: 93, optimizeForSpeed: true })).data, "base64");
  const MOTION = pathToFileURL(path.join(MOTEUR, "motion", "index.html")).href;
  const name = (dir, i, png) => path.join(dir, `${String(i).padStart(5, "0")}.${png ? "png" : "jpg"}`);

  return {
    /** Modèle d'animation du pack (titre, chiffre, liste...). Écrit les images jusqu'à l'immobilité, renvoie leur nombre. */
    async modele(motion, look, seconds, dir) {
      const [w, h] = look.vertical ? [H, W] : [W, H];
      const p = await take(w, h, MOTION);
      try {
        const end = await p.page.evaluate((s) => window.mount(s), { ...motion, ...look });
        const n = Math.max(1, Math.min(Math.round(seconds * FPS), Math.ceil(end * FPS) + 1));
        for (let i = 0; i < n; i++) {
          await p.page.evaluate((t) => window.seek(t), i / FPS);
          await writeFile(name(dir, i), await shot(p.cdp));
        }
        return n;
      } finally { idle.push(p); }
    },

    /**
     * Page HTML libre écrite par Claude. Le temps est piloté image par image :
     * toutes les animations CSS / Web Animations sont mises en pause puis placées à l'instant t,
     * et window.seek(t) est appelé si la page le définit (animations en JavaScript).
     */
    async html(file, seconds, dir, { vertical = false, transparent = false, couleurs, still } = {}) {
      const [w, h] = vertical ? [H, W] : [W, H];
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      const cdp = await page.context().newCDPSession(page);
      try {
        if (transparent) await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
        await page.goto(pathToFileURL(file).href, { waitUntil: "load", timeout: 60_000 }).catch((e) => { throw new Oups(`Page ${file} illisible : ${e.message.split("\n")[0]}`); });
        await page.addStyleTag({ content: (await policesCss()) + (couleurs ? varsCss(couleurs) : "") });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(150);
        const info = await page.evaluate(() => {
          const a = document.getAnimations();
          a.forEach((x) => x.pause());
          const end = Math.max(0, ...a.map((x) => { const e = x.effect?.getComputedTiming().endTime; return Number.isFinite(e) ? e / 1000 : 0; }));
          return { end, js: typeof window.seek === "function" };
        });
        const seek = (t) => page.evaluate((t) => {
          for (const a of document.getAnimations()) { a.pause(); a.currentTime = t * 1000; }
          if (typeof window.seek === "function") window.seek(t);
          const vids = [...document.querySelectorAll("video")];
          return Promise.all(vids.map((v) => new Promise((ok) => {
            v.pause();
            const to = Math.min(t, (v.duration || t + 1) - 0.05);
            if (Math.abs(v.currentTime - to) < 0.001) return ok();
            v.addEventListener("seeked", ok, { once: true });
            setTimeout(ok, 3000);
            v.currentTime = to;
          })));
        }, t);
        if (still != null) { await seek(still); await writeFile(dir, await shot(cdp, transparent)); return 1; }
        const total = Math.max(1, Math.round(seconds * FPS));
        const n = info.js || (await page.$("video")) ? total : Math.min(total, Math.ceil(info.end * FPS) + 1);
        for (let i = 0; i < n; i++) { await seek(i / FPS); await writeFile(name(dir, i, transparent), await shot(cdp, transparent)); }
        return n;
      } finally { await page.close(); }
    },

    /** Capture d'une page (miniature, planche de contrôle). */
    async capture(fileOrHtml, w, h, out, { couleurs, html = false } = {}) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      try {
        if (html) await page.setContent(fileOrHtml, { waitUntil: "load", timeout: 90_000 });
        else await page.goto(pathToFileURL(fileOrHtml).href, { waitUntil: "load", timeout: 60_000 });
        await page.addStyleTag({ content: (await policesCss()) + (couleurs ? varsCss(couleurs) : "") });
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => { for (const a of document.getAnimations()) a.finish(); });
        await page.waitForTimeout(200);
        await page.screenshot({ path: out, type: out.endsWith(".png") ? "png" : "jpeg", ...(out.endsWith(".png") ? {} : { quality: 85 }), fullPage: html });
      } finally { await page.close(); }
    },
    close: () => browser.close(),
  };
}

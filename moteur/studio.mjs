#!/usr/bin/env node
// Lanceur : recopie le moteur dans ~/.faceless/moteur (stable d'une version du plugin à l'autre),
// installe ses dépendances au premier lancement, puis exécute la commande.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [major] = process.versions.node.split(".").map(Number);
if (major < 20) { console.error(`ERREUR : Node.js ${process.versions.node} est trop ancien. Installe Node.js 20 ou plus récent (nodejs.org, version LTS).`); process.exit(1); }

const SRC = path.dirname(fileURLToPath(import.meta.url));
const HOME = process.env.FACELESS_HOME || path.join(os.homedir(), ".faceless");
const DEST = path.join(HOME, "moteur");
const SKIP = new Set(["node_modules", ".version", ".deps"]);

function empreinte(dir) {
  const h = createHash("sha1");
  const walk = (d) => { for (const f of readdirSync(d).sort()) { if (SKIP.has(f)) continue; const p = path.join(d, f), s = statSync(p); if (s.isDirectory()) walk(p); else h.update(path.relative(dir, p) + ":" + s.size + ":").update(readFileSync(p)); } };
  walk(dir);
  return h.digest("hex");
}
const lire = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };

// En développement on peut lancer directement depuis le moteur installé.
if (path.resolve(SRC) !== path.resolve(DEST)) {
  const v = empreinte(SRC);
  if (lire(path.join(DEST, ".version")) !== v) {
    mkdirSync(DEST, { recursive: true });
    cpSync(SRC, DEST, { recursive: true, filter: (p) => !SKIP.has(path.basename(p)) });
    writeFileSync(path.join(DEST, ".version"), v);
  }
}

const deps = createHash("sha1").update(lire(path.join(DEST, "package.json"))).digest("hex");
if (lire(path.join(DEST, ".deps")) !== deps || !existsSync(path.join(DEST, "node_modules"))) {
  console.log("Première installation du moteur (ffmpeg, transcription, navigateur). Compte 2 à 5 minutes...");
  const win = process.platform === "win32";
  const npm = spawnSync(win ? "npm.cmd" : "npm", ["install", "--omit=dev", "--no-audit", "--no-fund", "--loglevel=error"], { cwd: DEST, stdio: "inherit", shell: win });
  if (npm.status !== 0) { console.error("ERREUR : l'installation des dépendances a échoué (voir ci-dessus). Vérifie ta connexion internet puis relance."); process.exit(1); }
  console.log("Téléchargement du navigateur qui dessine les animations...");
  const pw = spawnSync(process.execPath, [path.join(DEST, "node_modules", "playwright-core", "cli.js"), "install", "chromium"], { cwd: DEST, stdio: "inherit" });
  if (pw.status !== 0) console.log("Attention : Chromium n'a pas pu être téléchargé. Le moteur essaiera Chrome ou Edge déjà installés.");
  writeFileSync(path.join(DEST, ".deps"), deps);
}

const r = spawnSync(process.execPath, [path.join(DEST, "cli.mjs"), ...process.argv.slice(2)], { stdio: "inherit" });
process.exit(r.status ?? 1);

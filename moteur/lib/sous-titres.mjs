const LIMIT = { dynamique: 26, forts: 26, classique: 44 };
export const LIMITE_VERTICAL = 15;

const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const SUB_ACCENT = { clair: "#ffd53d", nuit: "#ffc53d", documentaire: "#f59b3a", finance: "#63e6a5" };

/** Couleurs des sous-titres : texte, contour, mot fort. Sur une animation claire, le texte passe en sombre. */
function teintes(r, fond, surAnimation) {
  if (r.couleurSousTitres) return { base: r.couleurSousTitres, edge: lum(r.couleurSousTitres) > 0.5 ? "#101010" : "#ffffff", accent: r.accentSousTitres ?? SUB_ACCENT[r.theme] };
  const light = surAnimation && lum(fond) > 0.55;
  return { base: light ? "#101520" : "#ffffff", edge: light ? "#ffffff" : "#101010", accent: light ? (r.couleurs?.accent ?? "#d93826") : (r.accentSousTitres ?? (r.couleurs?.accent && lum(r.couleurs.accent) > 0.35 ? r.couleurs.accent : SUB_ACCENT[r.theme])) };
}

/** Groupes de mots affichés ensemble, coupés à la ponctuation et aux silences. */
export function lignes(words, style, max = LIMIT[style]) {
  const out = [];
  let cur = [], len = 0;
  const flush = () => { if (cur.length) out.push({ start: cur[0].s, end: cur.at(-1).e, words: cur }); cur = []; len = 0; };
  words.forEach((w, i) => {
    if (cur.length && len + w.w.length + 1 > max) flush();
    cur.push(w); len += w.w.length + 1;
    const gap = words[i + 1] ? words[i + 1].s - w.e : 1;
    if (/[.!?…]["»\u202f ]*$/.test(w.w) || gap > 0.45 || (/[,;:]$/.test(w.w) && len > max * 0.5)) flush();
  });
  flush();
  out.forEach((l, i) => { const n = out[i + 1]; l.end = n ? Math.min(n.start, l.end + 0.5) : l.end + 0.3; });
  return out;
}
const dansPlan = (l, s) => l.end > s.start && l.start < s.end && !(l.start < s.start && l.end - s.start < 0.15);

const ts = (t) => { const c = Math.max(0, Math.round(t * 100)); return `${Math.floor(c / 360000)}:${String(Math.floor(c / 6000) % 60).padStart(2, "0")}:${String(Math.floor(c / 100) % 60).padStart(2, "0")}.${String(c % 100).padStart(2, "0")}`; };
const clean = (s) => s.replace(/[\u00a0\u202f]/g, " ").replace(/\\/g, "/").replace(/[{}]/g, "").replace(/\n/g, " ");
const bgr = (hex) => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toUpperCase();
const flat = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^(?:[ldjmtsnc]|qu)['’]/, "").replace(/[^a-z0-9]/g, "");
const fort = (w, s) => { const f = flat(w); return /\d/.test(f) || (f.length > 2 && (s.forts ?? []).some((h) => h.split(/\s+/).map(flat).includes(f))); };

/** Fichier ASS d'un seul plan, temps relatifs au début du plan. Chaîne vide si rien à afficher. */
export function assPour(scene, all, r, fond, vertical = false) {
  const style = r.sousTitres;
  if (style === "aucun" || scene.sansSousTitres) return "";
  const k = teintes(r, fond, scene.surFond), base = bgr(k.base), edge = bgr(k.edge), accent = bgr(k.accent);
  const paint = (w, on) => (on ? `{\\c${accent}&}${clean(w)}{\\c${base}&}` : clean(w));
  const ev = [];
  const push = (a, b, text) => {
    const s = Math.max(0, a - scene.start), e = Math.min(scene.end, b) - scene.start;
    if (e - s > 0.02) ev.push(`Dialogue: 0,${ts(s)},${ts(e)},S,,0,0,0,,${text}`);
  };
  for (const l of all) {
    if (!dansPlan(l, scene)) continue;
    if (style === "classique") push(l.start, l.end, clean(l.words.map((w) => w.w).join(" ")));
    else if (style === "forts") push(l.start, l.end, l.words.map((w) => paint(w.w, fort(w.w, scene))).join(" "));
    else l.words.forEach((w, i) => push(i ? w.s : l.start, l.words[i + 1]?.s ?? l.end, l.words.map((x, j) => paint(x.w, j === i)).join(" ")));
  }
  if (!ev.length) return "";
  const [size, outline, margin] = vertical ? (style === "classique" ? [66, 5, 470] : [100, 7, 470]) : style === "classique" ? [54, 4, 70] : [84, 6, 90];
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${vertical ? 1080 : 1920}
PlayResY: ${vertical ? 1920 : 1080}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: S,Studio Sub,${size},${base},${base},${edge},&H80000000,0,0,0,0,100,100,0,0,1,${outline},0,2,${vertical ? "60,60" : "120,120"},${margin},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${ev.join("\n")}
`;
}

export function srt(all) {
  const t = (x) => { const ms = Math.round(x * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
  return all.map((l, i) => `${i + 1}\n${t(l.start)} --> ${t(l.end)}\n${l.words.map((w) => w.w).join(" ")}\n`).join("\n");
}

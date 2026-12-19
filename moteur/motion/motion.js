/* Moteur commun à l'aperçu (iframe) et au rendu (Chromium piloté image par image).
   Tout le mouvement vient d'animations CSS en pause : seek(t) affiche exactement l'instant t. */
(() => {
  const stage = document.getElementById("stage");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const d = (t) => `animation-delay:${t.toFixed(2)}s`;
  const fmt = (n, dec = 0) => n.toLocaleString("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const decimals = (n) => Math.min(2, (String(n).split(".")[1] || "").length);
  const unit = (s) => (s ? (/^[%€$°]/.test(s.trim()) ? "\u202f" : "\u00a0") + esc(s.trim()) : "");
  const size = (txt, steps) => { const n = String(txt).length; for (const [max, px] of steps) if (n <= max) return px; return steps[steps.length - 1][1]; };
  const head = (o) => (o.titre ? `<div class="h headline in">${esc(o.titre)}</div>` : "");
  let counters = [];
  const own = document.head.appendChild(document.createElement("style"));
  const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  const STEPS = { titre: [[14, 210], [28, 160], [50, 122], [90, 92]], chiffre: [[5, 380], [8, 300], [12, 220], [18, 160], [30, 110]], citation: [[60, 104], [110, 82], [180, 64], [400, 48]] };
  /** Remplit un modèle écrit par l'IA : {{champ}}, {{#champ}}...{{/champ}} et la boucle {{#items}}. */
  const fill = (tpl, o, template) => {
    const max = Math.max(...o.items.map((i) => Math.abs(i.valeur || 0))) || 1;
    const num = (n) => fmt(n, decimals(n));
    const full = template === "chiffre" ? `${o.prefixe || ""}${o.valeur == null ? "" : num(o.valeur)} ${o.suffixe || ""}` : o.titre || "";
    const put = (s, v) => s.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, k, body) => (v[k] ? body : "")).replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? "");
    const loop = tpl.replace(/\{\{#items\}\}([\s\S]*?)\{\{\/items\}\}/g, (_, body) => o.items.map((i, k) => put(body, {
      label: esc(i.label), detail: i.detail ? esc(i.detail) : "", valeur: i.valeur == null ? "" : num(i.valeur) + unit(o.suffixe), n: k + 1, pct: ((Math.abs(i.valeur || 0) / max) * 100).toFixed(1), delai: `${o.at[k].toFixed(2)}s`,
    })).join(""));
    const year = !o.prefixe && !o.suffixe && o.valeur >= 1000 && o.valeur <= 2100;
    if (template === "chiffre" && o.valeur != null && !year && tpl.includes("{{valeur}}")) counters.push({ sel: ".count", to: o.valeur, dec: decimals(o.valeur), from: 0.1, dur: 1.1 });
    return put(loop, { titre: esc(o.titre), sousTitre: esc(o.sousTitre), prefixe: esc(o.prefixe), suffixe: o.suffixe ? esc(o.suffixe) : "", valeur: o.valeur == null ? "" : `<span class="count">${year ? o.valeur : num(o.valeur)}</span>`, taille: `${size(full, STEPS[template] || [[20, 84], [60, 62], [200, 48]])}px`, n: "", pct: "", delai: "0s" });
  };

  const T = {
    titre: (o) => `<div class="safe full t-titre" style="--fs:${size(o.titre, [[14, 210], [28, 160], [50, 122], [90, 92]])}px">
      <div class="bar growx"></div><div class="h wipe" style="${d(0.12)}">${esc(o.titre)}</div>
      ${o.sousTitre ? `<div class="sub in" style="${d(0.5)}">${esc(o.sousTitre)}</div>` : ""}</div>`,
    chiffre: (o) => {
      const lab = o.titre ? `<div class="lab in" style="${d(0.35)}">${esc(o.titre)}</div>` : "";
      // Champ laissé vide par l'élève : on affiche seulement ce qu'il a rempli.
      if (o.valeur == null) { const t = [o.prefixe, o.suffixe].filter(Boolean).join(" "); return `<div class="safe t-chiffre" style="--fs:${size(t, STEPS.chiffre)}px">${t ? `<div class="h num fade">${esc(t)}</div>` : ""}${lab}</div>`; }
      const dec = decimals(o.valeur), full = `${o.prefixe || ""}${fmt(o.valeur, dec)} ${o.suffixe || ""}`;
      // Une année ne se compte pas et ne prend pas d'espace.
      const year = !o.prefixe && !o.suffixe && o.valeur >= 1000 && o.valeur <= 2100 && dec === 0;
      if (!year) counters.push({ sel: ".num b", to: o.valeur, dec, from: 0.1, dur: 1.1 });
      return `<div class="safe t-chiffre" style="--fs:${size(full, [[5, 380], [8, 300], [12, 220], [18, 160], [30, 110]])}px">
        <div class="h num fade">${o.prefixe ? esc(o.prefixe) + " " : ""}<b style="font-weight:inherit">${year ? o.valeur : fmt(o.valeur, dec)}</b>${unit(o.suffixe)}</div>
        ${lab}</div>`;
    },
    citation: (o) => `<div class="safe full t-citation" style="--fs:${size(o.titre, [[60, 104], [110, 82], [180, 64], [400, 48]])}px">
      <div class="h in" style="${d(0.15)}">${esc(o.titre)}</div>${o.sousTitre ? `<div class="sub in" style="${d(0.6)}">${esc(o.sousTitre)}</div>` : ""}</div>`,
    liste: (o) => `<div class="safe t-liste" style="--fs:${o.items.length > 4 ? 52 : 62}px;--pad:${o.items.length > 4 ? 18 : 28}px">${head(o)}<div>
      ${o.items.map((i, k) => `<div class="row in" style="${d(o.at[k])}"><span class="n">${k + 1}</span><span>${esc(i.label)}</span></div>`).join("")}</div></div>`,
    barres: (o) => {
      const max = Math.max(...o.items.map((i) => Math.abs(i.valeur || 0))) || 1;
      return `<div class="safe t-barres" style="--bh:${o.items.length > 3 ? 78 : 112}px">${head(o)}
        ${o.items.map((i, k) => `<div class="row ${Math.abs(i.valeur) === max ? "top" : ""}"><div class="lab fade" style="${d(o.at[k])}">${esc(i.label)}</div>
          <div class="track"><div class="fill growx" style="width:${((Math.abs(i.valeur || 0) / max) * 68).toFixed(1)}%;${d(o.at[k])}"></div><div class="val fade" style="${d(o.at[k] + 0.5)}">${i.valeur == null ? "" : fmt(i.valeur, decimals(i.valeur)) + unit(o.suffixe)}</div></div></div>`).join("")}</div>`;
    },
    courbe: (o) => {
      if (o.items.length < 2) return `<div class="safe t-courbe">${head(o)}</div>`;
      const v = o.items.map((i) => i.valeur), lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1, n = v.length;
      const p = v.map((y, i) => [60 + (i * 1500) / (n - 1), 520 - ((y - lo) / r) * 410]);
      const len = p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
      const end = Math.max(1, o.at[n - 1] || 1.4);
      const show = (i) => i === 0 || i === n - 1 || n <= 5;
      return `<div class="safe t-courbe">${head(o)}<svg viewBox="0 0 1640 600">
        <line x1="0" x2="1640" y1="545" y2="545" stroke="var(--line)" stroke-width="4"/>
        <polyline points="${p.map((q) => q.map((x) => x.toFixed(1)).join()).join(" ")}" fill="none" stroke="var(--acc)" stroke-width="12" stroke-linejoin="round" stroke-linecap="round" style="stroke-dasharray:${len};stroke-dashoffset:${len};animation:draw ${end.toFixed(2)}s cubic-bezier(.4,0,.3,1) .1s both"/>
        ${p.map((q, i) => `<g class="fade" style="${d(0.1 + (end * i) / n)}"><circle cx="${q[0]}" cy="${q[1]}" r="13" fill="var(--bg)" stroke="var(--acc)" stroke-width="8"/>
          <text x="${q[0]}" y="594" text-anchor="middle">${esc(o.items[i].label)}</text>
          ${show(i) ? `<text class="v ${i === n - 1 ? "last" : ""}" x="${q[0]}" y="${q[1] - 34}" text-anchor="middle">${fmt(v[i], decimals(v[i]))}${unit(o.suffixe)}</text>` : ""}</g>`).join("")}</svg></div>`;
    },
    versus: (o) => `<div class="safe t-versus">${head(o)}<div class="cols">${o.items.map((i, k) => `<div class="col in" style="${d(o.at[k])}"><div class="h">${esc(i.label)}</div>${i.detail ? `<div class="d">${esc(i.detail)}</div>` : ""}</div>`).join("")}</div></div>`,
    frise: (o) => `<div class="safe t-frise">${head(o)}<div class="line growx" style="animation-duration:${Math.max(0.8, o.at[o.at.length - 1] || 0).toFixed(2)}s"></div>
      <div class="cols">${o.items.map((i, k) => `<div class="in" style="${d(o.at[k])}"><div class="dot"></div><div class="h">${esc(i.label)}</div>${i.detail ? `<div class="d">${esc(i.detail)}</div>` : ""}</div>`).join("")}</div></div>`,
  };

  /* Les couleurs vives écrites en dur par le style de référence prennent la couleur choisie ; les gris et les blancs restent. */
  const recolor = (css, tint) => css.replace(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi, (m, h) => {
    if (h.length === 3) h = [...h].map((c) => c + c).join("");
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    return hi - lo > 0.18 ? tint : m;
  });
  let live = [];
  const anims = () => live;
  window.seek = (t) => {
    for (const a of anims()) { a.pause(); a.currentTime = t * 1000; }
    for (const c of counters) {
      const el = stage.querySelector(c.sel); if (!el) continue;
      const k = Math.min(1, Math.max(0, (t - c.from) / c.dur));
      el.textContent = fmt(c.to * (1 - Math.pow(1 - k, 4)), c.dec);
    }
  };
  /** Monte une animation et renvoie l'instant où plus rien ne bouge. */
  window.mount = async ({ template, data, theme, colors, style, tint, vertical }) => {
    counters = [];
    const o = { ...data, items: data.items || [] };
    o.at = o.items.map((_, i) => data.at?.[i] ?? 0.3 + i * 0.5);
    stage.className = theme + (vertical ? " v" : "");
    stage.removeAttribute("style");
    if (colors) for (const [k, v] of Object.entries({ bg: colors.fond, ink: colors.texte, acc: colors.accent, acc2: colors.texte, on: lum(colors.accent) > 0.55 ? "#101520" : "#ffffff", soft: `color-mix(in srgb, ${colors.texte} 66%, ${colors.fond})`, line: `color-mix(in srgb, ${colors.texte} 20%, ${colors.fond})` })) stage.style.setProperty(`--${k}`, v);
    const mine = style && style.html[template];
    own.textContent = style ? (tint ? recolor(style.css, tint) : style.css) : "";
    stage.innerHTML = mine ? `<div class="back">${fill(mine.fond, o, template)}</div><div class="safe own">${fill(mine.html, o, template)}</div>` : T[template](o);
    await document.fonts.ready;
    live = document.getAnimations();
    for (const a of anims()) a.finish();
    // Filet de sécurité : un texte trop long est réduit plutôt que coupé.
    const safe = stage.querySelector(".safe");
    if (safe) for (let z = 1; z > 0.45 && (safe.scrollHeight > safe.clientHeight + 2 || safe.scrollWidth > safe.clientWidth + 2); z -= 0.05) safe.style.zoom = z.toFixed(2);
    const end = Math.max(0, ...anims().map((a) => a.effect.getComputedTiming().endTime / 1000), ...counters.map((c) => c.from + c.dur));
    window.seek(0);
    return end;
  };

})();

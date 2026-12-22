/* ===== Расчётное ядро: раскладка ТСП, спецификация, упаковка, загрузка машин ===== */
const DEFAULTS = {
  panel: { maker: "МП ТСП", thickness: 100, width: 1000, lock: "Z-LOCK", core: "МВ", cls: "1", orient: "horizontal",
           maxL: 14000, minL: 2000, gap: 10, gapEach: false, metal: 0.5, outer: "7004", inner: "9003", band: "", bandRows: 0, plinth: "", plinthRows: 0, partWidth: 0, sliver: 150,
           corner: "", partColor: "9003", partThickness: 100, rigelStep: 3000, spanWarn: 6000, sealOuter: false },
  roof: { thickness: 150, width: 1000, outer: "7004", inner: "9003", overlap: 300, eave: 100, maxL: 0, minDeg: 5 },
  weight: { steel: 7.85, glue: 0.45, dens: { "МВ": 105, "ППС": 25, "PIR": 40 }, roofExtra: 1.73 },
  pack: { maxH: 1200, foam: 40, roofFeet: 70, maxKg: 3500, roofRib: 40, extraW: 20 },
  truck: { name: "Еврофура тент 20 т", L: 13600, W: 2450, H: 2400, tiers: 3, payload: 20000, overhang: 500 },
  fiPallet: { pcs: 500, maxKg: 1000, L: 2000, H: 600, W: 1200 },
  fix: { wallPerSup: 3, partPerSup: 2, roofPerPurlin: 3, fiStep: 300, anchorStep: 500, roofStitch: 500, cartridgeM: 10, reserve: 5 },
  screws: {
    "Z-LOCK": { 50: 105, 60: 105, 80: 115, 100: 140, 120: 160, 150: 190, 170: 240, 180: 240, 200: 240, 250: 315, 300: 350 },
    "SECRET FIX": { 50: 85, 60: 85, 80: 105, 100: 130, 120: 150, 150: 190 },
    "roof": { 50: 140, 60: 150, 80: 190, 100: 190, 120: 240, 150: 240, 170: 285, 180: 285, 200: 285, 250: 350 },
  },
};

const clone = (o) => JSON.parse(JSON.stringify(o));
const uniqSort = (a) => [...new Set(a.map(Number))].sort((x, y) => x - y);
const r10 = (v) => Math.floor(v / 10) * 10;
const isWin = (t) => /окн|витраж/i.test(t || "");
const isDoor = (t) => /двер|ворот/i.test(t || "");

function kgm2(P, t, core, roof) {
  const dens = P.weight.dens[core] ?? 105;
  return P.weight.steel * (P.panel.metal / 0.5) + dens * t / 1000 + P.weight.glue + (roof ? P.weight.roofExtra : 0);
}
function screwLen(P, kind, t) {
  const tab = kind === "roof" ? P.screws.roof : (P.screws[P.panel.lock] || P.screws["Z-LOCK"]);
  const ks = Object.keys(tab).map(Number).sort((a, b) => a - b);
  const k = ks.find((x) => x >= t) ?? ks[ks.length - 1];
  return tab[k];
}
// ГОСТ 32603-2021 распространяется только на панели с минватой: для ПИР и ППС документ берут из паспорта завода
function desig(P, kind, t, W, outer, inner) {
  const lk = kind === "roof" ? "K" : (P.panel.lock === "SECRET FIX" ? "S" : "Z");
  const m = String(P.panel.metal).replace(".", ",");
  return `${P.panel.maker}-${lk}-${t}-${W}-Н-Н-${P.panel.core}-(ПЭ-01-${outer}-${m}\\ПЭ-01-${inner}-${m})${P.panel.core === "МВ" ? `-${P.panel.cls} класс-ГОСТ 32603-2021` : ""}`;
}

function subIntervals(a, b, holes) {
  let segs = [[a, b]];
  for (const [h0, h1] of [...holes].sort((x, y) => x[0] - y[0])) {
    const nw = [];
    for (const [s0, s1] of segs) {
      if (h1 <= s0 || h0 >= s1) { nw.push([s0, s1]); continue; }
      if (h0 > s0) nw.push([s0, h0]);
      if (h1 < s1) nw.push([h1, s1]);
    }
    segs = nw;
  }
  return segs.filter((s) => s[1] - s[0] > 0);
}

function globalJoints(a, b, cols, maxL, minL) {
  const len = b - a, res = [];
  if (len <= maxL) return res;
  const k = Math.ceil(len / maxL);
  let start = a;
  for (let i = 1; i < k; i++) {
    const target = a + (len * i) / k;
    let cand = cols.filter((c) => c >= start + minL && c <= start + maxL && c <= b - minL);
    if (!cand.length) cand = cols.filter((c) => c > start && c <= start + maxL);
    if (!cand.length) break;
    const pick = cand.reduce((p, c) => (Math.abs(c - target) < Math.abs(p - target) ? c : p));
    res.push(pick); start = pick;
  }
  while (b - start > maxL) {
    const cand = cols.filter((c) => c > start + minL && c <= start + maxL);
    if (!cand.length) break;
    const pick = Math.max(...cand); res.push(pick); start = pick;
  }
  return res;
}

function supportsOf(w) {
  let s = [...(w.columns || []), ...(w.posts || [])];
  for (const o of w.openings || []) { if (o.x0 > w.x0 && o.x0 < w.x1) s.push(o.x0); if (o.x1 > w.x0 && o.x1 < w.x1) s.push(o.x1); }
  if (w.kind === "part") s.push(w.x0, w.x1);
  return uniqSort(s);
}

/* --- горизонтальная раскладка стены --- */
function layoutHorizontal(w, P, flags) {
  const W = w.kind === "part" ? (P.panel.partWidth || P.panel.width) : P.panel.width;
  const H = w.height, rise = w.gable && w.gable.rise > 0 ? w.gable.rise : 0, Ht = H + rise;
  let n = Math.ceil(Ht / W - 1e-9);
  const lastH = H - Math.floor(H / W - 1e-9) * W;
  if (!rise && n > 1 && lastH > 0 && lastH < (P.panel.sliver || 0)) { n--; flags.push({ lvl: "warn", wall: w.code, t: `полоса ${Math.round(lastH)} мм у верха стены панелью не закрывается — перекрыть крышкой парапета / нащельником (или изменить высоту на ${Math.round(H - lastH)} мм)` }); }
  const rows = [];
  for (let i = 0; i < n; i++) rows.push([i * W, Math.min(Ht, (i + 1) * W)]);
  const nBelow = rows.filter((r) => r[0] < H - (P.panel.sliver || 0)).length;
  if (!rise && lastH >= (P.panel.sliver || 0) && lastH < W && lastH < 400) flags.push({ lvl: "warn", wall: w.code, t: `верхний ряд всего ${Math.round(lastH)} мм (панель ${W} распускается) — выгоднее изменить высоту на ${Math.round(H - lastH)} или ${Math.round(H - lastH + W)} мм либо выбрать другую ширину (вкладка «Спецификация» → «Подбор ширины»)` });
  const gableClip = (y) => {
    if (!rise || y < H - 1e-6) return [w.x0, w.x1];
    const f = Math.max(0, 1 - (y - H) / rise), Lw = w.x1 - w.x0;
    if (w.gable.type === "1") return [w.x1 - Lw * f, w.x1];
    const c = (w.x0 + w.x1) / 2; return [c - (Lw / 2) * f, c + (Lw / 2) * f];
  };
  const sup = supportsOf(w);
  const cols = uniqSort(w.columns && w.columns.length ? w.columns : sup);
  // w.jointAt — стыки по заданной сетке колонн (правило «длина панели = шаг колонн»); иначе самые длинные панели до maxL
  const gj = w.jointAt ? w.jointAt.filter((x) => sup.includes(x)) : globalJoints(w.x0, w.x1, cols, P.panel.maxL, P.panel.minL);
  const pieces = [];
  rows.forEach(([y0, y1], ri) => {
    const color = w.kind === "part" ? P.panel.partColor
      : (P.panel.plinth && P.panel.plinthRows > 0 && y0 < P.panel.plinthRows * W - 1 ? P.panel.plinth
        : P.panel.band && P.panel.bandRows > 0 && ri >= nBelow - P.panel.bandRows && ri < nBelow ? P.panel.band : (w.color || P.panel.outer));
    const inner = w.kind === "part" ? P.panel.partColor : P.panel.inner;
    const ops = w.openings || [];
    const sl = P.panel.sliver || 0;
    const full = ops.filter((o) => o.y0 <= y0 + sl && o.y1 >= y1 - sl && o.y0 < y1 && o.y1 > y0 && (o.y1 - o.y0) > sl);
    const part = ops.filter((o) => o.y0 < y1 && o.y1 > y0 && !full.includes(o));
    const [ga, gb] = gableClip(y0), gTop = gableClip(y1);
    const segsRow = subIntervals(w.x0, w.x1, full.map((o) => [o.x0, o.x1])).map(([a, b]) => [Math.max(a, Math.floor(ga / 10) * 10), Math.min(b, Math.ceil(gb / 10) * 10)]).filter(([a, b]) => b - a >= 100);
    for (const [a, b] of segsRow) {
      let ps = [[a, b]];
      for (const p of gj) {
        const nw = [];
        for (const [c, d] of ps) { if (c + P.panel.minL <= p && p <= d - P.panel.minL) nw.push([c, p], [p, d]); else nw.push([c, d]); }
        ps = nw;
      }
      let changed = true, guard = 0;
      while (changed && guard++ < 50) {
        changed = false; const nw = [];
        for (const [c, d] of ps) {
          if (d - c > P.panel.maxL) {
            let cand = sup.filter((s) => s >= c + P.panel.minL && s <= Math.min(c + P.panel.maxL, d - P.panel.minL));
            if (!cand.length) cand = sup.filter((s) => s > c && s < d);
            if (!cand.length) { nw.push([c, d]); flags.push({ lvl: "err", wall: w.code, t: `ряд ${ri + 1}: участок ${d - c} мм длиннее ${P.panel.maxL} и без опор — нужна стойка` }); continue; }
            const s = cand.reduce((p, q) => (Math.min(q - c, d - q) > Math.min(p - c, d - p) ? q : p));
            nw.push([c, s], [s, d]); changed = true;
          } else nw.push([c, d]);
        }
        ps = nw;
      }
      for (const [c, d] of ps) {
        const cuts = [];
        for (const o of part) {
          if (o.x1 <= c || o.x0 >= d) continue;
          cuts.push({ x0: Math.max(o.x0, c), x1: Math.min(o.x1, d), y0: Math.max(o.y0, y0), y1: Math.min(o.y1, y1) });
        }
        const inside = sup.filter((s) => s >= c - 1 && s <= d + 1);
        const jl = c !== a, jr = d !== b;
        // gapEach — зазор вычитается целиком один раз из каждой панели (правило СКИФ «минус 2 см на пену»)
        let L = P.panel.gapEach ? d - c - P.panel.gap : d - c - (jl ? P.panel.gap / 2 : 0) - (jr ? P.panel.gap / 2 : 0);
        if (jl || jr || P.panel.gapEach) L = r10(L);
        let span = 0; for (let i = 1; i < inside.length; i++) span = Math.max(span, inside[i] - inside[i - 1]);
        const diag = rise && y1 > H + 1e-6 && (c < gTop[0] - 1 || d > gTop[1] + 1);
        pieces.push({ wall: w.code, kind: w.kind, row: ri, x0: c, x1: d, y0, y1, L, b: y1 - y0, color, inner, cuts, diag,
                      nsup: diag ? Math.max(2, inside.length) : inside.length, supports: inside, span, t: w.kind === "part" ? P.panel.partThickness : P.panel.thickness, W });
        if (inside.length < 2 && !diag) flags.push({ lvl: "err", wall: w.code, t: `ряд ${ri + 1}, x ${c}…${d}: панель опирается менее чем на 2 опоры — нужна стойка` });
      }
    }
  });
  return { rows, pieces };
}

/* --- вертикальная раскладка стены (Z-LOCK) --- */
function layoutVertical(w, P, flags) {
  const W = P.panel.width, H = w.height, pieces = [];
  const strips = [];
  for (let sx = w.x0; sx < w.x1 - 1; sx += W) strips.push([sx, Math.min(w.x1, sx + W)]);
  const rig = P.panel.rigelStep;
  const rise = w.gable && w.gable.rise > 0 ? w.gable.rise : 0, Lw = w.x1 - w.x0;
  const riseAt = (x) => !rise ? 0 : w.gable.type === "1" ? rise * (x - w.x0) / Lw : rise * Math.max(0, 1 - Math.abs(x - (w.x0 + w.x1) / 2) / (Lw / 2));
  strips.forEach(([sx, ex], si) => {
    const ops = w.openings || [];
    const sl = P.panel.sliver || 0;
    const full = ops.filter((o) => o.x0 <= sx + sl && o.x1 >= ex - sl && o.x0 < ex && o.x1 > sx && (o.x1 - o.x0) > sl);
    const part = ops.filter((o) => o.x0 < ex && o.x1 > sx && !full.includes(o));
    const c0 = (w.x0 + w.x1) / 2;
    const rTop = rise ? Math.max(riseAt(sx), riseAt(ex), w.gable.type !== "1" && sx < c0 && ex > c0 ? rise : 0) : 0;
    const Hs = H + Math.ceil(rTop / 10) * 10;
    for (const [a, b] of subIntervals(0, Hs, full.map((o) => [o.y0, o.y1]))) {
      let ps = [[a, b]], guard = 0;
      while (ps.some(([c, d]) => d - c > P.panel.maxL) && guard++ < 20) {
        ps = ps.flatMap(([c, d]) => {
          if (d - c <= P.panel.maxL) return [[c, d]];
          const mid = (c + d) / 2; const s = Math.round(mid / rig) * rig;
          return [[c, s], [s, d]];
        });
      }
      for (const [c, d] of ps) {
        const cuts = [];
        for (const o of part) {
          if (o.y1 <= c || o.y0 >= d) continue;
          cuts.push({ x0: Math.max(o.x0, sx), x1: Math.min(o.x1, ex), y0: Math.max(o.y0, c), y1: Math.min(o.y1, d) });
        }
        const nsup = Math.max(2, Math.floor((d - c) / rig) + 1);
        const color = w.kind === "part" ? P.panel.partColor : (w.color || P.panel.outer);
        const diag = rise > 0 && d > H + 1 && Math.abs(riseAt(sx) - riseAt(ex)) > 1;
        pieces.push({ wall: w.code, kind: w.kind, row: si, x0: sx, x1: ex, y0: c, y1: d, L: d - c, b: ex - sx, color, diag,
                      inner: w.kind === "part" ? P.panel.partColor : P.panel.inner, cuts, nsup, supports: [], span: rig,
                      t: w.kind === "part" ? P.panel.partThickness : P.panel.thickness, W, vertical: true });
      }
    }
  });
  return { rows: [[0, H]], pieces };
}

/* --- кровля --- */
const fmtDeg = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
function layoutRoof(R, P, flags) {
  const W = P.roof.width, pieces = [];
  const S = R.slopeLength + (P.roof.eave || 0), ov = P.roof.overlap, maxL = P.roof.maxL || P.panel.maxL;
  const k = S <= maxL ? 1 : Math.ceil((S - ov) / (maxL - ov));
  const Ls = [];
  if (k === 1) Ls.push(S); else { const each = Math.ceil((S + (k - 1) * ov) / k / 10) * 10; for (let i = 0; i < k; i++) Ls.push(i < k - 1 ? each : S + (k - 1) * ov - each * (k - 1)); }
  if (R.slopeDeg != null) {
    const need = k > 1 ? 8 : 5, min = P.roof.minDeg ?? 5, low = R.slopeDeg < need - 0.15; // 8,5 % и 14 % считаем за 5° и 8°
    if (low && R.slopeDeg >= min && min < 5) flags.push({ lvl: "warn", wall: "Кровля", t: `уклон ${fmtDeg(R.slopeDeg)}° меньше ${need}° по СП 362${k > 1 ? " (есть стык по скату)" : ""} — согласовать с проектировщиком` });
    else if (low) flags.push({ lvl: "err", wall: "Кровля", t: `уклон ${fmtDeg(R.slopeDeg)}° меньше допустимого ${need}° (СП 362, минвата${k > 1 ? ", стык по скату" : ""}) — кровлю из ТСП делать нельзя` });
  }
  const nAcross = Math.ceil(R.length / W - 1e-9);
  for (let s = 0; s < (R.slopes || 1); s++) {
    for (let i = 0; i < nAcross; i++) {
      let y = 0;
      Ls.forEach((L, j) => {
        pieces.push({ wall: "К" + (s + 1), kind: "roof", row: j, x0: i * W, x1: Math.min(R.length, (i + 1) * W), y0: y, y1: y + L,
                      L, b: W, color: P.roof.outer, inner: P.roof.inner, cuts: [], nsup: Math.max(2, Math.floor(L / (R.purlinStep || 1500)) + 1),
                      supports: [], span: R.purlinStep || 1500, t: P.roof.thickness, W, slope: s });
        y += L - ov;
      });
    }
  }
  if (R.purlinStep > 3000) flags.push({ lvl: "warn", wall: "Кровля", t: `шаг прогонов ${R.purlinStep} мм больше 3 м — проверить по таблицам несущей способности и цвету` });
  return { pieces, k, Ls, nAcross, S };
}

function npcs(L, std, ov) { if (L <= 0) return 0; if (L <= std) return 1; return Math.ceil((L - ov) / (std - ov)); }

/* ============ главный расчёт ============ */
function compute(project, P) {
  const flags = [];
  const LOCKW = { "Z-LOCK": [1000, 1160, 1190], "SECRET FIX": [1000, 1095] };
  const okW = LOCKW[P.panel.lock] || [];
  if (okW.length && !okW.includes(Number(P.panel.width))) flags.push({ lvl: "warn", wall: "Панель", t: `ширина ${P.panel.width} мм нетипична для замка ${P.panel.lock} (обычно ${okW.join(" / ")} мм) — уточните у производителя` });
  if (P.panel.lock === "SECRET FIX" && P.panel.orient === "vertical") flags.push({ lvl: "err", wall: "Панель", t: "панели SECRET FIX монтируются только горизонтально — выберите Z-LOCK или горизонтальную раскладку" });
  if (P.panel.orient === "vertical" && ((P.panel.band && P.panel.bandRows > 0) || (P.panel.plinth && P.panel.plinthRows > 0))) flags.push({ lvl: "warn", wall: "Цвет", t: "при вертикальной раскладке цветные полосы по высоте не выполняются — цвет задаётся по стенам (поле «Цвет стены» в «Геометрии»)" });
  const walls = (project.walls || []).map((w) => ({ ...w, openings: (w.openings || []).map((o) => ({ ...o })) }));
  const out = { walls: [], roof: null, flags };
  for (const w of walls) {
    if (!(w.x1 > w.x0) || !(w.height > 0)) { flags.push({ lvl: "err", wall: w.code, t: "не заданы длина или высота стены" }); continue; }
    const res = P.panel.orient === "vertical" && w.kind !== "part" ? layoutVertical(w, P, flags) : layoutHorizontal(w, P, flags);
    const sup = supportsOf(w);
    const known = new Set([...(w.columns || []), ...(w.posts || []), ...(w.kind === "part" ? [w.x0, w.x1] : [])].map(Number));
    w.needPosts = sup.filter((s) => !known.has(s));
    if (w.needPosts.length && P.panel.orient !== "vertical")
      flags.push({ lvl: "warn", wall: w.code, t: `нет стоек у проёмов в точках x = ${w.needPosts.join(", ")} мм — выполнить стойки обрамления по расчёту` });
    const longSpan = res.pieces.filter((p) => p.span > P.panel.spanWarn);
    if (longSpan.length && P.panel.orient !== "vertical")
      flags.push({ lvl: "warn", wall: w.code, t: `${longSpan.length} панелей с пролётом между опорами > ${P.panel.spanWarn} мм (макс. ${Math.max(...longSpan.map((p) => p.span))}) — проверить расчётом или добавить стойку` });
    out.walls.push({ ...w, rows: res.rows, pieces: res.pieces, sup });
  }
  if (project.roof && project.roof.length > 0 && project.roof.slopeLength > 0) {
    const r = layoutRoof(project.roof, P, flags);
    out.roof = { ...project.roof, ...r, code: "К", title: "Кровля" };
  }
  const allPieces = [...out.walls.flatMap((w) => w.pieces), ...(out.roof ? out.roof.pieces : [])];

  /* марки */
  const marks = new Map();
  const groupOf = (p) => p.kind === "roof" ? "К" : p.wall;
  const counters = {};
  const sorted = [...allPieces].sort((a, b) => (groupOf(a) > groupOf(b) ? 1 : groupOf(a) < groupOf(b) ? -1 : a.row - b.row || a.x0 - b.x0));
  for (const p of sorted) {
    const rel = p.cuts.map((c) => [c.x0 - p.x0, c.x1 - p.x0, c.y0 - p.y0, c.y1 - p.y0].join(",")).sort().join(";");
    const key = [groupOf(p), p.kind, p.t, p.color, p.inner, p.L, p.b, rel, p.diag ? "d" : ""].join("|");
    if (!marks.has(key)) {
      const g = groupOf(p);
      counters[g] = (counters[g] || 0) + 1;
      const pre = p.kind === "roof" ? "К" : p.kind === "part" ? g : "С-" + g;
      marks.set(key, { mark: `${pre}-${String(counters[g]).padStart(2, "0")}`, kind: p.kind, wall: g, t: p.t, W: p.W, color: p.color, inner: p.inner,
                       L: p.L, b: p.b, cuts: p.cuts.map((c) => ({ x0: c.x0 - p.x0, x1: c.x1 - p.x0, y0: c.y0 - p.y0, y1: c.y1 - p.y0 })), vertical: !!p.vertical, diag: !!p.diag, n: 0, blanks: new Set() });
    }
    const m = marks.get(key); m.n++; p.mark = m.mark;
  }

  /* короткие → заготовки */
  const blanks = [];
  const short = allPieces.filter((p) => p.L < P.panel.minL);
  const gr = {};
  for (const p of short) { const k = [p.kind, p.t, p.color, p.inner].join("|"); (gr[k] = gr[k] || []).push(p); }
  for (const k of Object.keys(gr)) {
    const lst = gr[k].sort((a, b) => b.L - a.L), bins = [];
    for (const p of lst) {
      let placed = false;
      for (const b of bins) if (b.sum + p.L + 10 <= 6000 && b.sum < P.panel.minL) { b.items.push(p); b.sum += p.L + 10; placed = true; break; }
      if (!placed) bins.push({ items: [p], sum: p.L });
    }
    for (const b of bins) {
      const p0 = b.items[0];
      const name = `З-${String(blanks.length + 1).padStart(2, "0")}`;
      const Lb = Math.max(P.panel.minL, Math.ceil(b.sum / 10) * 10);
      b.items.forEach((p) => { p.blank = name; for (const m of marks.values()) if (m.mark === p.mark) m.blanks.add(name); });
      blanks.push({ name, kind: p0.kind, t: p0.t, W: p0.W, color: p0.color, inner: p0.inner, L: Lb,
                    items: b.items.map((p) => ({ mark: p.mark, L: p.L, b: p.b })), waste: Lb - b.sum });
    }
  }

  /* позиции заказа (одинаковые длины сводятся) */
  const order = new Map();
  for (const m of marks.values()) {
    if (m.L < P.panel.minL) continue;
    const kind = m.kind === "roof" ? "roof" : "wall";
    const key = [kind, m.t, m.W, m.color, m.inner, m.L].join("|");
    if (!order.has(key)) order.set(key, { kind, t: m.t, W: m.W, color: m.color, inner: m.inner, L: m.L, n: 0, marks: [], notes: [] });
    const o = order.get(key); o.n += m.n; o.marks.push(`${m.mark}×${m.n}`);
    if (m.b !== m.W) o.notes.push(`${m.mark}: распустить до ${m.b} мм`);
    if (m.cuts.length) o.notes.push(`${m.mark}: вырезы ${m.cuts.map((c) => `${c.x1 - c.x0}×${c.y1 - c.y0}`).join(", ")}`);
    if (m.diag) o.notes.push(`${m.mark}: срез по уклону фронтона по месту`);
  }
  for (const b of blanks) {
    const kind = b.kind === "roof" ? "roof" : "wall";
    const key = [kind, b.t, b.W, b.color, b.inner, b.L, "blank", b.name].join("|");
    order.set(key, { kind, t: b.t, W: b.W, color: b.color, inner: b.inner, L: b.L, n: 1, marks: [b.name], blank: true,
                     notes: [`разрезать: ${b.items.map((i) => `${i.mark} ${i.L}×${i.b}`).join(" + ")}`] });
  }
  const orderList = [...order.values()].sort((a, b) => (a.kind > b.kind ? 1 : a.kind < b.kind ? -1 : 0) || (a.color > b.color ? 1 : a.color < b.color ? -1 : 0) || b.L - a.L);
  orderList.forEach((o, i) => {
    o.pos = i + 1;
    o.desig = desig(P, o.kind, o.t, o.W, o.color, o.inner);
    o.area = (o.L * o.W) / 1e6 * o.n;
    o.kgm2 = kgm2(P, o.t, P.panel.core, o.kind === "roof");
    o.kg = o.area * o.kgm2;
  });

  /* ===== фасонные изделия ===== */
  const FI = new Map();
  const fi = (code, name, color, mat, razv, sketch, L, n = 1, std = 2000, ov = 0) => {
    if (L <= 0) return;
    const key = code + "|" + color;
    if (!FI.has(key)) FI.set(key, { code, name, color, mat, razv, sketch, std, len: 0, pcs: 0 });
    const f = FI.get(key); f.len += (L * n) / 1000; f.pcs += npcs(L, std, ov) * n;
  };
  const ext = out.walls.filter((w) => w.kind !== "part"), parts = out.walls.filter((w) => w.kind === "part");
  const OC = "RAL " + P.panel.outer, IC = "RAL " + P.panel.inner, BC = "RAL " + (P.panel.band || P.panel.outer);
  const CC = "RAL " + (P.panel.corner || P.panel.band || P.panel.outer);
  const ST = `сталь ${String(P.panel.metal).replace(".", ",")} мм ПЭ`, FU = "оцинк. сталь 2,0 мм";
  const jointsOf = (w) => {
    const byRow = {};
    for (const p of w.pieces) (byRow[p.row] = byRow[p.row] || []).push(p);
    const runs = [];
    for (const r of Object.keys(byRow)) {
      const lst = byRow[r].sort((a, b) => a.x0 - b.x0);
      for (let i = 1; i < lst.length; i++) if (lst[i].x0 === lst[i - 1].x1) runs.push({ x: lst[i].x0, y0: lst[i].y0, y1: lst[i].y1, color: lst[i].color });
    }
    return runs;
  };
  for (const w of ext) {
    const WC = "RAL " + (w.color || P.panel.outer), PL = "RAL " + (P.panel.plinth && P.panel.plinthRows > 0 && P.panel.orient !== "vertical" ? P.panel.plinth : (w.color || P.panel.outer));
    const holes = (w.openings || []).filter((o) => o.y0 <= 0).map((o) => [o.x0, o.x1]);
    for (const [a, b] of subIntervals(w.x0, w.x1, holes)) {
      fi("ФИУ-1", "Опорный элемент цоколя (уголок)", "оцинк.", FU, 230, "L 110×120", b - a, 1, 1250, 0);
      fi("ФИ-1", "Отлив цокольный", PL, ST, 200, "полка 130 + капельник 50 + подгиб 20", b - a, 1, 2000, 50);
    }
    if (P.panel.orient !== "vertical") {
      for (const j of jointsOf(w)) {
        fi("ФИ-3", "Нащельник вертикальный наружный (стык панелей)", "RAL " + j.color, ST, 170, "плоский 150 + подгибы 10", j.y1 - j.y0, 1, 2000, 100);
        fi("ФИ-11", "Нащельник вертикальный внутренний (стык панелей)", IC, ST, 120, "плоский 100 + подгибы 10", j.y1 - j.y0, 1, 2000, 100);
      }
    } else {
      const tiers = {};
      for (const p of w.pieces) if (p.y0 > 0 && !(w.openings || []).some((o) => Math.abs(o.y1 - p.y0) < 1)) tiers[p.y0] = (tiers[p.y0] || 0) + (p.x1 - p.x0);
      for (const y of Object.keys(tiers)) fi("ФИ-3Г", "Нащельник горизонтальный (стык ярусов, шов 20 мм)", WC, ST, 200, "Z-профиль 20/150 + подгибы", tiers[y], 1, 2000, 50);
    }
    for (const o of w.openings || []) {
      const ow = o.x1 - o.x0, oh = o.y1 - o.y0;
      fi("ФИ-5", "Откос проёма наружный", WC, ST, 210, "Г 130×60 + подгибы", oh, 2, 2000, 100);
      fi("ФИ-6", "Нащельник (козырёк) над проёмом", WC, ST, 220, "полка 130 + капельник 60", ow, 1, 2000, 50);
      fi("ФИ-12", "Обрамление проёма внутреннее", IC, ST, 160, "Г 100×50 + подгиб", oh, 2, 2000, 100);
      fi("ФИ-12", "Обрамление проёма внутреннее", IC, ST, 160, "Г 100×50 + подгиб", ow, isWin(o.type) ? 2 : 1, 2000, 50);
      if (isWin(o.type)) fi("ФИ-7", "Отлив оконный", WC, ST, 230, "полка 160 + капельник 50", ow, 1, 2000, 50);
      if (isDoor(o.type)) { fi("ФИУ-2", "Обрамление ворот/дверей (П-профиль)", "оцинк.", FU, 200, "П 50×100×50", oh, 2, 1250, 0); fi("ФИУ-2", "Обрамление ворот/дверей (П-профиль)", "оцинк.", FU, 200, "П 50×100×50", ow, 1, 1250, 0); }
    }
    const Lw = w.x1 - w.x0;
    if (out.roof) fi("ФИ-9", "Нащельник примыкания стены к кровле", BC, ST, 300, "Г 150×120 + подгибы", Lw, 1, 2000, 50);
    else fi("ФИ-8", "Крышка парапета", BC, ST, 360, "верх 120 + полки 80/140", Lw, 1, 2000, 50);
  }
  const Hmax = ext.length ? Math.max(...ext.map((w) => w.height)) : 0;
  const corners = project.corners ?? (ext.length >= 4 ? 4 : Math.max(0, ext.length - 1));
  if (corners && Hmax) {
    fi("ФИ-2", "Угол наружный", CC, ST, 420, "полки 200×200 + подгибы", Hmax, corners, 2000, 100);
    fi("ФИ-10", "Угол внутренний", IC, ST, 220, "полки 100×100 + подгибы", Hmax, corners, 2000, 100);
  }
  const PC = "RAL " + P.panel.partColor;
  for (const w of parts) {
    const Lw = w.x1 - w.x0;
    const doors = (w.openings || []).filter((o) => o.y0 <= 0).reduce((s, o) => s + (o.x1 - o.x0), 0);
    fi("ФИ-13", "Уголок перегородки к полу / перекрытию", PC, ST, 120, "Г 50×60 + подгиб", Lw - doors, 2, 2000, 50);
    fi("ФИ-13", "Уголок перегородки к полу / перекрытию", PC, ST, 120, "Г 50×60 + подгиб", Lw, 2, 2000, 50);
    fi("ФИ-14", "Уголок примыкания перегородки к стене", PC, ST, 120, "Г 50×60 + подгиб", w.height, 4, 2000, 100);
    for (const j of jointsOf(w)) fi("ФИ-11П", "Нащельник стыка панелей перегородки", PC, ST, 120, "плоский 100 + подгибы", j.y1 - j.y0, 2, 2000, 100);
    for (const o of w.openings || []) { fi("ФИ-15", "Обрамление проёма в перегородке (П)", PC, ST, 260, "П 50×100×50", o.y1 - o.y0, 2, 2000, 100); fi("ФИ-15", "Обрамление проёма в перегородке (П)", PC, ST, 260, "П 50×100×50", o.x1 - o.x0, 1, 2000, 50); }
  }
  if (out.roof) {
    const R = out.roof, RC = "RAL " + P.roof.outer, RI = "RAL " + P.roof.inner, ns = R.slopes || 1;
    fi("ФИ-К1", "Торцевая планка кровли", RC, ST, 350, "Г 150×150 + подгибы", R.S, 2 * ns, 2000, 100);
    fi("ФИ-К2", "Карнизная планка (капельник)", RC, ST, 200, "Г 80×100 + капельник", R.length, ns, 2000, 50);
    if (ns === 2) { fi("ФИ-К3", "Конёк наружный", RC, ST, 500, "2×200 + подгибы, угол по уклону", R.length, 1, 2000, 100); fi("ФИ-К4", "Конёк внутренний", RI, ST, 300, "2×120 + подгибы", R.length, 1, 2000, 100); }
  }
  const codeCount = {}; for (const f of FI.values()) codeCount[f.code] = (codeCount[f.code] || 0) + 1;
  const codeIdx = {}, LET = "абвгдежзик";
  const fiList = [...FI.values()].map((f) => {
    let code = f.code;
    if (codeCount[f.code] > 1) { codeIdx[f.code] = (codeIdx[f.code] || 0); code = f.code + LET[codeIdx[f.code]++ % LET.length]; }
    return { ...f, code, base: f.code, len: Math.round(f.len * 10) / 10, pcsRes: Math.ceil(f.pcs * (1 + P.fix.reserve / 100)) };
  });

  /* ===== крепёж ===== */
  const FX = new Map();
  const fx = (key, name, size, purpose, norm, qty, pack, unitKg) => {
    if (!FX.has(key)) FX.set(key, { name, size, purpose, norm, qty: 0, pack, unitKg });
    FX.get(key).qty += qty;
  };
  const scrWall = screwLen(P, "wall", P.panel.thickness), scrPart = screwLen(P, "wall", P.panel.partThickness), scrRoof = screwLen(P, "roof", P.roof.thickness);
  for (const w of out.walls) for (const p of w.pieces) {
    if (w.kind === "part") fx("sp", `Саморез для сэндвич-панелей с EPDM, RAL ${P.panel.partColor}`, `5,5/6,3×${scrPart}`, "Панели перегородок к опорам", `${P.fix.partPerSup} шт. на панель в опоре`, p.nsup * P.fix.partPerSup, 100, 0.035);
    else { const per = p.b >= 800 ? P.fix.wallPerSup : 2; fx("sw" + p.color, `Саморез для сэндвич-панелей с EPDM, RAL ${p.color}`, `5,5/6,3×${scrWall}`, "Стеновые панели к колоннам/ригелям", `${P.fix.wallPerSup} шт. на панель в опоре`, p.nsup * per, 100, 0.04); }
  }
  if (out.roof) {
    for (const p of out.roof.pieces) fx("sr", `Саморез кровельный для сэндвич-панелей с EPDM, RAL ${P.roof.outer}`, `5,5/6,3×${scrRoof}`, "Кровельные панели к прогонам (в гребень)", `${P.fix.roofPerPurlin} шт. на прогон`, p.nsup * P.fix.roofPerPurlin, 100, 0.05);
    const R = out.roof, ns = R.slopes || 1;
    fx("s48r", `Саморез с EPDM, RAL ${P.roof.outer}`, "4,8×28", "Продольный нахлёст кровельных панелей", `шаг ${P.fix.roofStitch} мм`, Math.ceil(R.S / P.fix.roofStitch) * Math.max(0, R.nAcross - 1) * ns, 250, 0.004);
    if (R.k > 1) fx("rv", "Заклёпка комбинированная", "4,8×10", "Торцевой нахлёст кровельных панелей", "5 шт. на стык", 5 * R.nAcross * (R.k - 1) * ns, 500, 0.002);
  }
  const lineFix = (Lm, step, lines, members) => Math.ceil((Lm * 1000) / step) * lines + members * lines;
  for (const f of fiList) {
    if (f.base === "ФИУ-1") fx("an", "Шуруп с дюбелем (бетон)", "8×80", "Опорный уголок к цоколю", `шаг ${P.fix.anchorStep} мм`, lineFix(f.len, P.fix.anchorStep, 1, f.pcs), 50, 0.03);
    else if (f.base === "ФИУ-2") fx("s55", "Саморез с EPDM", "5,5×32", "ФИУ / уголки к металлокаркасу", `шаг ${P.fix.fiStep} мм`, lineFix(f.len, P.fix.fiStep, 1, f.pcs), 250, 0.006);
    else if (f.base === "ФИ-13") {
      fx("s42", "Саморез с прессшайбой оцинк.", "4,2×16", "Внутренние ФИ к панелям", `шаг ${P.fix.fiStep} мм`, lineFix(f.len, P.fix.fiStep, 1, f.pcs), 1000, 0.002);
      fx("dw", "Дюбель-гвоздь", "6×40", "Уголок перегородки к полу", "шаг 500 мм", lineFix(f.len / 2, 500, 1, Math.ceil(f.pcs / 2)), 100, 0.006);
      fx("s55", "Саморез с EPDM", "5,5×32", "ФИУ / уголки к металлокаркасу", `шаг ${P.fix.fiStep} мм`, lineFix(f.len / 2, 500, 1, Math.ceil(f.pcs / 2)), 250, 0.006);
    } else if (f.color === IC || f.color === PC) fx("s42", "Саморез с прессшайбой оцинк.", "4,2×16", "Внутренние ФИ к панелям", `шаг ${P.fix.fiStep} мм, 2 линии`, lineFix(f.len, P.fix.fiStep, 2, f.pcs), 1000, 0.002);
    else fx("s48" + f.color, `Саморез с EPDM, головка ${f.color}`, "4,8×28", "Наружные ФИ к панелям", `шаг ${P.fix.fiStep} мм, 2 линии`, lineFix(f.len, P.fix.fiStep, 2, f.pcs), 250, 0.004);
  }
  const fxList = [...FX.values()].filter((x) => x.qty > 0).map((x) => { const q = Math.ceil(x.qty * (1 + P.fix.reserve / 100)); return { ...x, qtyRes: q, packs: Math.ceil(q / x.pack), kg: q * x.unitKg }; });

  /* ===== уплотнители ===== */
  let uptp = 0, lock = 0, outerLock = 0;
  for (const w of out.walls) {
    if (P.panel.orient !== "vertical" || w.kind === "part") {
      for (const s of w.sup) { const rs = new Set(); for (const p of w.pieces) if (p.x0 - 1 <= s && s <= p.x1 + 1) rs.add(p.row); for (const r of rs) uptp += (w.rows[r][1] - w.rows[r][0]) / 1000; }
    } else uptp += ((w.x1 - w.x0) / 1000) * (Math.floor(w.height / P.panel.rigelStep) + 1);
    if (w.kind !== "part") {
      if (P.panel.orient !== "vertical") {
        const byRow = {}; for (const p of w.pieces) (byRow[p.row] = byRow[p.row] || []).push(p);
        for (let r = 1; r < w.rows.length; r++) for (const a of byRow[r] || []) for (const b of byRow[r - 1] || []) lock += Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) / 1000;
      } else lock += w.pieces.reduce((s, p) => s + p.L, 0) / 1000;
    }
  }
  const sealOuter = P.panel.orient === "vertical" || P.panel.sealOuter || ext.some((w) => w.base + w.height > 20000);
  outerLock = sealOuter ? lock : 0;
  const outerFiLen = fiList.filter((f) => f.color !== IC && f.color !== PC && !f.code.startsWith("ФИУ")).reduce((s, f) => s + f.len, 0);
  const seals = [
    { name: "Лента уплотнительная терморазделяющая (УПТП) по опорам", unit: "п.м", qty: Math.round(uptp * 1.1), base: "Σ длин опирания панелей на колонны/ригели/прогоны +10%" },
    { name: "Герметик внутреннего замкового стыка", unit: "п.м", qty: Math.round(lock * 1.05), base: "внутренний стык — всегда" },
    { name: "Герметик наружного замкового стыка", unit: "п.м", qty: Math.round(outerLock * 1.05), base: sealOuter ? "вертикальная раскладка / высота > 20 м / задано" : "не требуется (горизонтальная раскладка, H ≤ 20 м)" },
    { name: "Герметик под наружные фасонные изделия", unit: "п.м", qty: Math.round(outerFiLen * 1.05), base: "одна нитка по примыканию" },
  ];
  const cart = Math.ceil((seals[1].qty + seals[2].qty + seals[3].qty) / P.fix.cartridgeM);
  seals.push({ name: "Герметик — картриджи 280 мл (всего)", unit: "шт.", qty: cart, base: `≈${P.fix.cartridgeM} п.м на картридж` });
  if (out.roof) {
    const R = out.roof, ns = R.slopes || 1;
    const prof = (R.length / 1000) * (ns + (ns === 2 ? 2 : 1));
    seals.push({ name: "Уплотнитель кровельный профильный верхний (МП ТСП-К-А)", unit: "п.м", qty: Math.ceil(prof), base: "конёк ×2 + карниз" });
    seals.push({ name: "Уплотнитель кровельный профильный нижний (МП ТСП-К-В)", unit: "п.м", qty: Math.ceil(prof), base: "конёк ×2 + карниз" });
    seals.push({ name: "Лента бутилкаучуковая для торцевого нахлёста", unit: "п.м", qty: Math.ceil((R.length / 1000) * (R.k - 1) * ns * 2), base: "2 нитки на поперечный стык" });
  }
  const jointsLen = out.walls.reduce((s, w) => s + jointsOf(w).reduce((a, j) => a + (j.y1 - j.y0) / 1000, 0), 0);
  seals.push({ name: "Минвата для уплотнения стыков и примыканий (оценка)", unit: "м³", qty: Math.round((jointsLen * 0.002 + corners * Hmax / 1000 * 0.01 + 0.002 * out.walls.reduce((s, w) => s + (w.openings || []).reduce((a, o) => a + 2 * (o.x1 - o.x0 + o.y1 - o.y0) / 1000, 0), 0)) * 1.2 * 100) / 100, base: "стыки 100×20, углы 100×100, проёмы 100×20" });

  /* ===== упаковка в пачки ===== */
  const groups = new Map();
  for (const o of orderList) {
    const key = [o.kind, o.t, o.W, o.color, o.inner].join("|");
    if (!groups.has(key)) groups.set(key, { kind: o.kind, t: o.t, W: o.W, color: o.color, inner: o.inner, items: [] });
    for (let i = 0; i < o.n; i++) groups.get(key).items.push({ L: o.L, pos: o.pos, mk: o.blank ? o.marks[0] : `поз.${o.pos} L${o.L}`, kg: (o.L * o.W) / 1e6 * o.kgm2 });
  }
  // запасные панели сверх раскладки (P.spare, %) едут вместе с остальными: самая длинная позиция своего вида
  for (const kind of ["wall", "roof"]) {
    const pc = (P.spare && P.spare[kind]) || 0, own = [...groups.values()].filter((g) => g.kind === kind).sort((a, b) => b.items[0].L - a.items[0].L), n = own.reduce((s, g) => s + g.items.length, 0);
    if (pc && n) { const it = own[0].items.reduce((a, b) => (b.L > a.L ? b : a)); for (let i = Math.ceil((n * pc) / 100 - 1e-9); i > 0; i--) own[0].items.push({ ...it, mk: `запас L${it.L}` }); }
  }
  const packs = [];
  for (const g of groups.values()) {
    const roof = g.kind === "roof";
    const teff = roof ? g.t + P.pack.roofRib / 2 : g.t;
    const nByH = Math.max(1, Math.floor((P.pack.maxH - P.pack.foam - (roof ? P.pack.roofFeet : 0)) / teff));
    const items = g.items.sort((a, b) => b.L - a.L);
    let cur = null;
    for (const it of items) {
      if (!cur || cur.items.length >= nByH || cur.kg + it.kg > P.pack.maxKg) {
        cur = { kind: g.kind, t: g.t, W: g.W, color: g.color, inner: g.inner, items: [], kg: 0, teff, nByH, roof };
        packs.push(cur);
      }
      cur.items.push(it); cur.kg += it.kg;
    }
  }
  packs.forEach((p, i) => {
    p.id = `П-${String(i + 1).padStart(2, "0")}`;
    p.n = p.items.length; p.L = Math.max(...p.items.map((x) => x.L)); p.Lmin = Math.min(...p.items.map((x) => x.L));
    p.h = Math.round(p.n * p.teff + P.pack.foam + (p.roof ? P.pack.roofFeet : 0));
    p.w = p.W + P.pack.extraW; p.area = p.items.reduce((s, x) => s + (x.L * p.W) / 1e6, 0);
    const byPos = {}; for (const x of p.items) byPos[x.mk] = (byPos[x.mk] || 0) + 1;
    p.content = Object.entries(byPos).map(([k, v]) => `${k}×${v}`).join(", ");
    p.lengths = `${p.L}${p.Lmin !== p.L ? "…" + p.Lmin : ""}`;
  });
  // доборные + крепёж — на поддонах
  const fiKg = fiList.reduce((s, f) => s + f.len * (f.razv / 1000) * (f.mat.includes("2,0") ? 15.7 : 3.925 * (P.panel.metal / 0.5)), 0);
  const fxKg = fxList.reduce((s, x) => s + x.kg, 0);
  const fiPcs = fiList.reduce((s, f) => s + f.pcsRes, 0);
  const nPal = fiPcs ? Math.max(1, Math.ceil(fiPcs / P.fiPallet.pcs), Math.ceil((fiKg + fxKg) / P.fiPallet.maxKg)) : 0;
  for (let i = 0; i < nPal; i++) packs.push({ id: `ФИ-${i + 1}`, kind: "fi", L: P.fiPallet.L, Lmin: P.fiPallet.L, h: P.fiPallet.H, w: P.fiPallet.W, kg: (fiKg + fxKg) / nPal, n: 0, content: i === 0 ? "фасонные изделия + крепёж, герметики" : "фасонные изделия", lengths: String(P.fiPallet.L), area: 0 });

  /* ===== загрузка машин ===== */
  const T = P.truck, cap = T.L + T.overhang;
  const stacks = [];
  const order2 = [...packs].sort((a, b) => b.L - a.L || b.kg - a.kg);
  for (const p of order2) {
    let best = null;
    for (const s of stacks) {
      const top = s.items[s.items.length - 1];
      if (top.L >= p.L && s.h + p.h <= T.H && s.items.length < T.tiers && s.kg + p.kg <= T.payload) {
        if (!best || top.L - p.L < best.items[best.items.length - 1].L - p.L) best = s;
      }
    }
    if (best) { best.items.push(p); best.h += p.h; best.kg += p.kg; }
    else stacks.push({ items: [p], L: p.L, h: p.h, kg: p.kg, w: p.w });
  }
  const maxW = Math.max(1, ...packs.map((p) => p.w));
  const lanesN = Math.max(1, Math.floor(T.W / maxW));
  const trucks = [];
  for (const s of [...stacks].sort((a, b) => b.L - a.L || b.kg - a.kg)) {
    if (s.L > cap) {
      const free = trucks.find((t) => t.special && t.lanes.length < lanesN && t.kg + s.kg <= T.payload);
      if (free) { free.lanes.push([s]); free.used.push(s.L); free.kg += s.kg; } else trucks.push({ special: true, lanes: [[s]], used: [s.L], kg: s.kg });
      flags.push({ lvl: "err", wall: "Логистика", t: `пачка длиной ${s.L} мм не входит в ${T.name} — нужен длинномер` }); continue; }
    let placed = false;
    for (const tr of trucks) {
      if (tr.special || tr.kg + s.kg > T.payload) continue;
      const li = tr.used.findIndex((u) => u + s.L <= T.L || (u === 0 && s.L <= cap));
      if (li >= 0) { tr.lanes[li].push(s); tr.used[li] += s.L; tr.kg += s.kg; placed = true; break; }
    }
    if (!placed) { const tr = { lanes: Array.from({ length: lanesN }, () => []), used: Array(lanesN).fill(0), kg: 0 }; tr.lanes[0].push(s); tr.used[0] = s.L; tr.kg = s.kg; trucks.push(tr); }
  }
  trucks.forEach((tr, i) => {
    tr.no = i + 1;
    tr.packs = tr.lanes.flat().flatMap((s) => s.items);
    tr.area = tr.packs.reduce((s, p) => s + (p.area || 0), 0);
    tr.fillL = Math.max(...tr.used) / T.L; tr.fillKg = tr.kg / T.payload;
    for (const p of tr.packs) p.truck = tr.no;
  });

  /* сводка */
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const covered = (w, p) => {
    let a = (p.x1 - p.x0) * (p.y1 - p.y0) - sum(p.cuts, (c) => (c.x1 - c.x0) * (c.y1 - c.y0));
    const rise = w.gable && w.gable.rise > 0 ? w.gable.rise : 0;
    if (rise && p.y1 > w.height) {
      const N = 20, Lw = w.x1 - w.x0; let lost = 0;
      for (let i = 0; i < N; i++) {
        const y = p.y0 + (p.y1 - p.y0) * (i + 0.5) / N;
        if (y <= w.height) continue;
        const f = Math.max(0, 1 - (y - w.height) / rise);
        const [ga, gb] = w.gable.type === "1" ? [w.x1 - Lw * f, w.x1] : [(w.x0 + w.x1) / 2 - Lw / 2 * f, (w.x0 + w.x1) / 2 + Lw / 2 * f];
        const inside = Math.max(0, Math.min(p.x1, gb) - Math.max(p.x0, ga));
        lost += ((p.x1 - p.x0) - inside) * (p.y1 - p.y0) / N;
      }
      a -= lost;
    }
    return a;
  };
  const net = sum(out.walls, (w) => sum(w.pieces, (p) => covered(w, p)) / 1e6)
    + (out.roof ? ((out.roof.slopes || 1) * out.roof.S * out.roof.length) / 1e6 : 0);
  const totals = {
    pieces: allPieces.length, marks: marks.size, positions: orderList.length,
    orderPcs: sum(orderList, (o) => o.n), orderArea: sum(orderList, (o) => o.area), orderKg: sum(orderList, (o) => o.kg),
    netArea: net, packs: packs.filter((p) => p.kind !== "fi").length, pallets: nPal, trucks: trucks.length,
    shipKg: sum(packs, (p) => p.kg), fiPcs, fiKg, fxKg,
    byColor: Object.values(orderList.reduce((acc, o) => { const k = o.kind + " " + o.color + "/" + o.inner; acc[k] = acc[k] || { key: k, kind: o.kind, color: o.color, inner: o.inner, area: 0, n: 0 }; acc[k].area += o.area; acc[k].n += o.n; return acc; }, {})),
  };
  totals.waste = totals.orderArea - net;
  return { ...out, marks: [...marks.values()], blanks, order: orderList, fi: fiList, fx: fxList, seals, packs, stacks, trucks, lanesN, totals, P };
}


/* ===== Быстрый ввод: прямоугольное здание по основным размерам ===== */
const QUICK_DEFAULTS = { L: 36, B: 24, H: 7.2, step: 6, fw: 6, off: 300, base: 0,
  gatesN: 2, gateW: 4000, gateH: 4000, gateWall: "А",
  doorsN: 1, doorW: 1000, doorH: 2100, doorWall: "А",
  winN: 4, winW: 2000, winH: 1200, winSill: 2400, winWall: "А+Б",
  roof: "none", roofDeg: 10, purlin: 1500 };
function buildQuick(q0, P) {
  const q = { ...QUICK_DEFAULTS, ...q0 };
  const L = Math.round(q.L * 1000), B = Math.round(q.B * 1000), H = Math.round(q.H * 1000);
  const step = Math.max(1000, Math.round(q.step * 1000)), fw = Math.max(0, Math.round(q.fw * 1000)), off = Math.round(q.off);
  const t = P.panel.thickness, notes = [];
  const nb = Math.max(1, Math.round(L / step)); const st = L / nb;
  const lenCols = Array.from({ length: nb + 1 }, (_, i) => Math.round(i * st));
  const lenAxes = lenCols.map((x, i) => ({ x, name: String(i + 1) }));
  const fwPosts = []; if (fw > 0) { const k = Math.max(1, Math.round(B / fw)); for (let i = 1; i < k; i++) fwPosts.push(Math.round((i * B) / k)); }
  const rad = (q.roofDeg || 0) * Math.PI / 180;
  const roofType = q.roof === "2" || q.roof === "1" ? q.roof : "none";
  const rise = roofType === "2" ? Math.round((B / 2) * Math.tan(rad)) : roofType === "1" ? Math.round(B * Math.tan(rad)) : 0;
  const has = (spec, code) => String(spec || "").split("+").map((x) => x.trim()).includes(code) || (spec === "торцы" && (code === "1" || code === String(nb + 1)));
  const longWall = (code, title) => ({ code, title, kind: "ext", base: q.base, x0: -off, x1: L + off, height: H + (roofType === "1" && code === "Б" ? rise : 0),
    axes: lenAxes.map((a) => ({ ...a })), columns: [...lenCols], posts: [], openings: [] });
  const endWall = (code, title) => ({ code, title, kind: "ext", base: q.base, x0: -(off - t), x1: B + (off - t), height: H,
    axes: [{ x: 0, name: "А" }, { x: B, name: "Б" }], columns: [0, B], posts: [...fwPosts], openings: [],
    gable: rise ? { rise, type: roofType } : undefined });
  const A = longWall("А", "Фасад по оси А"), Bw = longWall("Б", "Фасад по оси Б");
  const E1 = endWall("1", "Торец по оси 1"), E2 = endWall(String(nb + 1), `Торец по оси ${nb + 1}`);
  const used = { "А": new Set(), "Б": new Set() };
  const addOp = (w, type, x0, x1, y0, y1, label, frame = true) => {
    w.openings.push({ type, x0: Math.round(x0), x1: Math.round(x1), y0: Math.round(y0), y1: Math.round(y1), label });
    if (frame) w.posts.push(Math.round(x0), Math.round(x1));
  };
  const spread = (n, bays) => { const r = []; for (let i = 0; i < n; i++) r.push(Math.min(bays - 1, Math.floor(((i + 0.5) * bays) / n))); return [...new Set(r)]; };
  // ворота
  const gW = q.gateW, gH = q.gateH;
  for (const w of [A, Bw]) if (q.gatesN > 0 && has(q.gateWall, w.code)) {
    if (gW > st - 400) notes.push(`Ворота ${gW} мм шире пролёта ${Math.round(st)} мм минус стойки — проверьте размещение`);
    const bays = spread(Math.min(q.gatesN, nb), nb);
    for (const b of bays) { const c = (b + 0.5) * st; addOp(w, "Ворота", c - gW / 2, c + gW / 2, 0, gH, `Ворота ${gW}×${gH}`); used[w.code].add(b); }
  }
  for (const w of [E1, E2]) if (q.gatesN > 0 && has(q.gateWall, w.code)) {
    const n = Math.min(q.gatesN, 2);
    for (let i = 0; i < n; i++) { const c = ((i + 0.5) * B) / n; addOp(w, "Ворота", c - gW / 2, c + gW / 2, 0, gH, `Ворота ${gW}×${gH}`); }
    w.posts = w.posts.filter((p) => !w.openings.some((o) => p > o.x0 + 1 && p < o.x1 - 1));
  }
  // двери
  let dleft = q.doorsN;
  for (const w of [A, Bw, E1, E2]) {
    if (dleft <= 0 || !has(q.doorWall, w.code)) continue;
    if (w === A || w === Bw) {
      for (let b = 0; b < nb && dleft > 0; b++) {
        if (used[w.code].has(b)) continue;
        const x0 = b * st + 700; addOp(w, "Дверь", x0, x0 + q.doorW, 0, q.doorH, `Дверь ${q.doorW}×${q.doorH}`); used[w.code].add(b); dleft--;
      }
    } else {
      const c = B - 700 - q.doorW; addOp(w, "Дверь", c, c + q.doorW, 0, q.doorH, `Дверь ${q.doorW}×${q.doorH}`); dleft--;
    }
  }
  // окна
  for (const w of [A, Bw]) if (q.winN > 0 && has(q.winWall, w.code)) {
    const free = []; for (let b = 0; b < nb; b++) if (!used[w.code].has(b)) free.push(b);
    const pick = spread(Math.min(q.winN, free.length), free.length).map((i) => free[i]);
    for (const b of pick) { const c = (b + 0.5) * st; addOp(w, "Окно", c - q.winW / 2, c + q.winW / 2, q.winSill, q.winSill + q.winH, `Окно ${q.winW}×${q.winH}`); }
    if (q.winN > free.length) notes.push(`Фасад ${w.code}: окон ${q.winN}, свободных пролётов ${free.length} — поставлено ${pick.length}`);
  }
  for (const w of [A, Bw, E1, E2]) { w.posts = uniqSort(w.posts.filter((p) => !w.columns.includes(p))); w.openings.sort((a, b) => a.x0 - b.x0); }
  const roof = roofType === "none" ? null : {
    length: L + 2 * off, slopes: roofType === "2" ? 2 : 1, slopeDeg: q.roofDeg, purlinStep: q.purlin,
    slopeLength: Math.round((roofType === "2" ? B / 2 + off : B + 2 * off) / Math.cos(rad)) };
  notes.push("Быстрый ввод: прямоугольное здание; обрамление ворот, дверей и окон принято предусмотренным в каркасе.");
  if (rise) notes.push(`Фронтоны торцов: подъём ${rise} мм, панели режутся по уклону по месту.`);
  return { walls: [A, Bw, E1, E2], roof, corners: 4, notes };
}

/* ===== Подбор ширины: расчёт по всем типовым ширинам замка ===== */
function compareWidths(project, P0) {
  const LOCKW = { "Z-LOCK": [1000, 1160, 1190], "SECRET FIX": [1000, 1095] };
  const ws = LOCKW[P0.panel.lock] || [1000, 1095, 1160, 1190];
  return ws.map((W) => {
    const P = clone(P0); P.panel.width = W;
    try {
      const r = compute(project, P), t = r.totals;
      return { W, pcs: t.orderPcs, area: t.orderArea, waste: t.waste, wastePct: t.orderArea ? (t.waste / t.orderArea) * 100 : 0, marks: t.marks, packs: t.packs, trucks: t.trucks, kg: t.shipKg, screws: r.fx.filter((x) => /сэндвич/.test(x.name)).reduce((s, x) => s + x.qtyRes, 0) };
    } catch (e) { return { W, err: true }; }
  });
}

if (typeof module !== "undefined") module.exports = { compute, DEFAULTS, clone, buildQuick, QUICK_DEFAULTS, compareWidths };

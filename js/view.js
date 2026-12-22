/* Схемы: объёмный вид здания, забора и крыши (SVG, поворот пальцем или мышью) и развёртки стен. */
(function (root) {
  "use strict";
  const RAL = { "3005": "#5E2129", "5005": "#1E3B8C", "6002": "#2D572C", "6005": "#0F4336", "7004": "#9B9B9B", "7024": "#474A50", "8017": "#45322E", "9003": "#F1F1EF", "1014": "#DDC49A", "3003": "#9B111E", "7016": "#383E42", "7035": "#CBD0CC", "9006": "#A5A5A5", "3020": "#BB1E10", "5002": "#20214F", "2004": "#E25303" };
  const hex = (c) => RAL[c] || (/^\d/.test(c) ? "#B7BCC1" : "#C6CBCF");
  const shade = (h, k) => "#" + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * k))).toString(16).padStart(2, "0")).join("");
  const F = (v) => v.toFixed(1), ru = (x) => Number(x).toLocaleString("ru-RU", { maximumFractionDigits: 2 });

  /* Сцена: грани с точками [x,y,z] в метрах, z вверх. layer задаёт порядок рисования. */
  function scene(st, r) {
    const G = [], poly = (pts, fill, o = {}) => G.push({ pts, fill, ...o });
    const dims = [];
    if (st.kind === "fence") {
      const len = Math.max(4, r.len || 0), a = len / 4, h = st.f.h, col = hex(st.sh.color), gw = st.f.gates ? st.f.gateW : 0, kw = st.f.wickets ? st.f.wicketW : 0;
      const zk = Math.max(1, a / 14); // забор низкий: высоту на схеме показываем крупнее
      const H = h * zk, C = [[0, 0], [a, 0], [a, a], [0, a]];
      for (let s = 0; s < 4; s++) {
        const p = C[s], q = C[(s + 1) % 4], n = Math.max(2, Math.min(16, Math.round(a / st.f.step)));
        const at = (t, z) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, z];
        for (let i = 0; i < n; i++) {
          const gate = s === 0 && gw + kw > 0 && i === Math.floor(n / 2);
          poly([at(i / n, 0.02 * H), at((i + 1) / n, 0.02 * H), at((i + 1) / n, H), at(i / n, H)], gate ? shade(col, 1.45) : col, { two: true, w: gate ? 1.6 : 0.5, stroke: gate ? "#821308" : "#0006" });
        }
      }
      dims.push([[0, 0, 0], [a, 0, 0], `всего ${ru(r.len)} м`], [[0, 0, 0], [0, 0, H], `${ru(h)} м`]);
      return { G, dims, c: [a / 2, a / 2, H / 2] };
    }
    const house = st.kind === "house", b = house ? st.h : st.b;
    let L = b.L, W = b.W; if (house && b.form === "hip" && L < W) [L, W] = [W, L];
    const H = house ? Math.max(2.4, Math.min(b.height, 9)) : b.H, ov = (b.over || 0) + (st.kind === "panel" && r.B ? r.B.out : 0);
    const form = house ? { two: "2", one: "1", hip: "hip" }[b.form] : b.roof;
    const k = form === "0" ? 0 : house ? Math.tan((b.deg * Math.PI) / 180) : b.slope / 100;
    const wallC = house ? "#EDE7E1" : st.kind === "panel" ? hex(st.pan.outer) : st.sh.wallOn ? hex(st.sh.color) : "#E9E4E1";
    const roofC = house ? hex(b.color) : st.kind === "panel" ? (st.pan.roofOn ? hex(st.pan.router || st.pan.outer) : "#DAD4D1") : st.sh.roofOn ? hex(st.sh.color) : "#DAD4D1";
    // стены: u вдоль стены, к миру через map
    const maps = { "А": (u, z) => [u, 0, z], "Б": (u, z) => [L - u, W, z], "1": (u, z) => [0, W - u, z], "2": (u, z) => [L, u, z] };
    if (form === "1") maps["1"] = (u, z) => [0, u, z];
    const len = { "А": L, "Б": L, "1": W, "2": W };
    const hAt = (c, u) => c === "А" ? H : c === "Б" ? H + (form === "1" ? k * W : 0) : form === "2" ? H + k * Math.min(u, W - u) : form === "1" ? H + k * u : H;
    for (const c of ["А", "Б", "1", "2"]) {
      const f = maps[c], l = len[c], mid = (c === "1" || c === "2") && form === "2" ? [f(l / 2, hAt(c, l / 2))] : [];
      poly([f(0, 0), f(l, 0), f(l, hAt(c, l)), ...mid, f(0, hAt(c, 0))], wallC, { wall: c, w: 1.2 });
      const line = (p, q) => G.push({ line: [p, q], wall: c });
      if (st.kind === "panel" && r.core) {
        const w = r.core.walls.find((x) => x.code === c);
        if (w) for (const p of w.pieces) {
          const u0 = Math.max(0, p.x0 / 1000), u1 = Math.min(l, p.x1 / 1000), z1 = p.y1 / 1000;
          const cl = (u, z) => f(u, Math.min(z, hAt(c, u)));
          if (p.y0 / 1000 < Math.max(hAt(c, u0), hAt(c, u1), hAt(c, (u0 + u1) / 2))) {
            if (!p.vertical && z1 <= H + 1e-6) line(f(u0, z1), f(u1, z1));
            else if (!p.vertical && form !== "0") { const e = Math.max(0, (z1 - H) / k); const a = form === "2" ? [e, l - e] : [e, l]; if (a[1] > a[0]) line(f(Math.max(u0, a[0]), z1), f(Math.max(Math.min(u1, a[1]), Math.max(u0, a[0])), z1)); }
            line(cl(u1, p.y0 / 1000), cl(u1, z1));
          }
        }
      } else if (r.walls) {
        const w = r.walls.walls.find((x) => x.code === c);
        for (const s of w.sheets) line(f(s.x1, 0), f(s.x1, hAt(c, s.x1)));
      }
      const ops = (r.core ? r.core.walls : r.walls ? r.walls.walls : r.view || []).find((x) => x.code === c);
      for (const o of (ops && ops.openings) || []) poly([f(o.x0 / 1000, o.y0 / 1000), f(o.x1 / 1000, o.y0 / 1000), f(o.x1 / 1000, o.y1 / 1000), f(o.x0 / 1000, o.y1 / 1000)], o.type === "Окно" ? "#CFE3EE" : "#FFFFFF", { wall: c, stroke: "#821308", w: 1.6 });
    }
    // кровля
    const drop = k * ov, R = [], t = 0.04;
    const zE = H - drop + t;
    if (form === "2") { const zr = H + (k * W) / 2 + t; R.push([[-ov, -ov, zE], [L + ov, -ov, zE], [L + ov, W / 2, zr], [-ov, W / 2, zr]], [[L + ov, W + ov, zE], [-ov, W + ov, zE], [-ov, W / 2, zr], [L + ov, W / 2, zr]]); }
    if (form === "1") R.push([[-ov, -ov, zE], [L + ov, -ov, zE], [L + ov, W + ov, H + k * (W + ov) + t], [-ov, W + ov, H + k * (W + ov) + t]]);
    if (form === "0") R.push([[0, 0, H], [L, 0, H], [L, W, H], [0, W, H]]);
    if (form === "hip") {
      const zr = H + (k * W) / 2 + t, e = W / 2;
      R.push([[-ov, -ov, zE], [L + ov, -ov, zE], [L - e, e, zr], [e, e, zr]], [[L + ov, -ov, zE], [L + ov, W + ov, zE], [L - e, e, zr]], [[L + ov, W + ov, zE], [-ov, W + ov, zE], [e, e, zr], [L - e, e, zr]], [[-ov, W + ov, zE], [-ov, -ov, zE], [e, e, zr]]);
    }
    const work = house ? 1.1 : st.kind === "sheet" && r.roof ? r.B.len / r.roof.n : 1;
    for (const pts of R) {
      poly(pts, form === "0" ? "#EFEAE8" : roofC, { roof: 1, w: 1.2 });
      if (form === "2" || form === "1") { const n = Math.round((L + 2 * ov) / work), [a, c, d, e] = pts; for (let i = 1; i < n; i++) { const q = i / n, m = (p, s) => p.map((v, j) => v + (s[j] - v) * q); G.push({ line: [m(a, c), m(e, d)], roof: 1, of: pts }); } }
    }
    for (const c of (house && b.chimneys) || []) for (let i = 0; i < c.n; i++) {
      const x = L * (0.3 + 0.15 * i), y = W * 0.3, a = c.a / 100, e = c.b / 100, z0 = H + k * y - 0.4, z1 = H + (k * W) / 2 + 0.6, C = "#B9B0AC";
      poly([[x, y, z0], [x + a, y, z0], [x + a, y, z1], [x, y, z1]], C, { roof: 2 }); poly([[x + a, y, z0], [x + a, y + e, z0], [x + a, y + e, z1], [x + a, y, z1]], C, { roof: 2 }); poly([[x, y, z1], [x + a, y, z1], [x + a, y + e, z1], [x, y + e, z1]], C, { roof: 2 });
    }
    dims.push([[0, 0, 0], [L, 0, 0], `${ru(L)} м`], [[L, 0, 0], [L, W, 0], `${ru(W)} м`], [[0, 0, 0], [0, 0, H], `${ru(H)} м`]);
    return { G, dims, c: [L / 2, W / 2, (H + (k * W) / 2) / 2] };
  }
  function normal(p) {
    const u = p[1].map((v, i) => v - p[0][i]), v = p[2].map((x, i) => x - p[1][i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    return n.map((x) => x / l);
  }
  const svg = (w, h, s, print, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${F(h)}" width="${w}" height="${F(h)}" font-family="${print ? "Roboto" : "Arial"}"${label && !print ? ` role="img" aria-label="${label}"` : ""}>${s}</svg>`;
  /* Ферма (или две) рамы в координатах здания: узлы [поперёк, вверх], стержни [i, j, вид] */
  function trusses(r) {
    const f = r.F, sh = f.shape, W = r.B2.W, H = r.B2.H, one = (x0, z0, flip) => ({ nodes: sh.nodes.map(([x, y]) => [flip ? x0 - x : x0 + x, z0 + y]), bars: sh.bars.map((b, i) => [...b, sh.kind[i]]), n: sh.n });
    if (!r.mid) return [one(0, H)];
    return r.roof === "2" ? [one(0, H), one(W, H, true)] : [one(0, H), one(W / 2, H + (f.k * W) / 2)];
  }
  const columnsAt = (r) => { const { W, H } = r.B2, hi = H + (r.roof === "1" ? r.F.rise : 0); return [[0, H], ...(r.mid ? [[W / 2, r.roof === "2" ? H + r.F.rise : H + r.F.rise / 2]] : []), ...(r.att ? [] : [[W, hi]])]; };
  /* Каркас линиями: рамы, прогоны, связи, проёмы */
  function frame3d(st, r, yaw, print) {
    const f = r.F, { L, W, H } = r.B2, T = trusses(r), cols = columnsAt(r), X = Array.from({ length: f.nf }, (_, i) => i * f.B), G = [], add = (a, b, c, w) => G.push({ a, b, c, w });
    const RED = "#821308", DARK = "#3a3230", LITE = "#8a817e", step = Math.max(1, Math.ceil(T[0].n / 10));
    if (r.att) { const z = H + f.rise + 1; for (const [a, b] of [[[0, W, 0], [0, W, z]], [[0, W, z], [L, W, z]], [[L, W, z], [L, W, 0]]]) add(a, b, "#c9bfbc", 1.2); }
    for (const x of X) {
      for (const [y, h] of cols) add([x, y, 0], [x, y, h], DARK, 2.6);
      for (const t of T) for (const [i, j, k] of t.bars) add([x, ...t.nodes[i]], [x, ...t.nodes[j]], DARK, k === "top" || k === "bot" ? 1.5 : 0.7);
    }
    for (const t of T) for (let i = 0; i <= t.n; i += i + step > t.n && i < t.n ? t.n - i : step) add([0, ...t.nodes[i]], [L, ...t.nodes[i]], LITE, 0.7);
    const bay = r.braceBay * f.B, lev = Math.ceil(H / 6.01), sides = r.att ? [0] : [0, W];
    for (const y of sides) for (let q = 0; q < lev; q++) { const z0 = (H * q) / lev, z1 = (H * (q + 1)) / lev; add([bay, y, z0], [bay + f.B, y, z1], RED, 1); add([bay, y, z1], [bay + f.B, y, z0], RED, 1); }
    const zr = (y) => H + (r.roof === "2" ? f.k * Math.min(y, W - y) : f.k * y), nc = Math.max(2, Math.round(W / 6));
    for (const x0 of f.nb >= 4 ? [0, L - f.B] : [0]) for (let i = 0; i < nc; i++) { const y0 = (W * i) / nc, y1 = (W * (i + 1)) / nc; add([x0, y0, zr(y0)], [x0 + f.B, y1, zr(y1)], RED, 0.8); add([x0, y1, zr(y1)], [x0 + f.B, y0, zr(y0)], RED, 0.8); }
    if (st.m.wallType !== "none") for (const x of [0, L]) for (const y of f.xs) add([x, y, 0], [x, y, zr(y)], DARK, 1.6);
    const maps = { "А": (u, z) => [u, 0, z], "Б": (u, z) => [L - u, W, z], "1": (u, z) => [0, r.B.two ? W - u : u, z], "2": (u, z) => [L, u, z] };
    for (const w of r.view) for (const o of w.openings) { const p = [[o.x0, o.y0], [o.x1, o.y0], [o.x1, o.y1], [o.x0, o.y1]].map(([u, z]) => maps[w.code](u / 1000, z / 1000)); p.forEach((q, i) => add(q, p[(i + 1) % 4], RED, 2)); }
    const c = [L / 2, W / 2, (H + f.rise) / 2], cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(0.36), sp = Math.sin(0.36);
    const rot = ([x, y, z]) => { x -= c[0]; y -= c[1]; z -= c[2]; const d = x * sy + y * cy; return [x * cy - y * sy, d * sp + z * cp, d * cp - z * sp]; };
    const all = G.flatMap((g) => [rot(g.a), rot(g.b)]), y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1])), rad = Math.hypot(L, W) / 2, VW = 440, VH = 300, k = Math.min((VW - 90) / (2 * rad), (VH - 80) / (y1 - y0)), oy = (VH - (y1 - y0) * k) / 2 - 4 + y1 * k;
    const pr = (p) => { const q = rot(p); return [VW / 2 + q[0] * k, oy - q[1] * k, q[2]]; };
    let s = `<path d="${[[0, 0, 0], [L, 0, 0], [L, W, 0], [0, W, 0]].map((p, i) => (i ? "L" : "M") + pr(p).slice(0, 2).map(F).join(" ")).join("")}Z" fill="#e7dcda"/>`;
    for (const g of G.map((g) => ({ ...g, p: pr(g.a), q: pr(g.b) })).sort((a, b) => b.p[2] + b.q[2] - a.p[2] - a.q[2])) { const far = Math.min(1, Math.max(0, (g.p[2] + g.q[2]) / 2 / rad / 2 + 0.5)); s += `<path d="M${F(g.p[0])} ${F(g.p[1])}L${F(g.q[0])} ${F(g.q[1])}" stroke="${g.c}" stroke-width="${g.w}" stroke-opacity="${(1 - far * 0.55).toFixed(2)}" stroke-linecap="round" fill="none"/>`; }
    for (const [a, b, t] of [[[0, 0, 0], [L, 0, 0], `${ru(L)} м`], [[L, 0, 0], [L, W, 0], `${ru(W)} м`], [[0, 0, 0], [0, 0, H], `${ru(H)} м`]]) {
      const p = pr(a), q = pr(b), vert = a[2] !== b[2], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; if (!vert && (p[2] + q[2]) / 2 > 0) continue;
      s += `<text x="${F(mx + (vert ? (mx < VW / 2 ? -10 : 10) : 0))}" y="${F(vert ? my : my + 20)}" text-anchor="${vert ? (mx < VW / 2 ? "end" : "start") : "middle"}" font-size="14" font-weight="bold" fill="#821308"${print ? "" : ' paint-order="stroke" stroke="#f8efed" stroke-width="4"'}>${t}</text>`;
    }
    return svg(VW, VH, s, print, "Схема каркаса");
  }
  /* Рама с сечениями */
  function frame2d(r, print) {
    const { W, H } = r.B2, f = r.F, T = trusses(r), cols = columnsAt(r), top = H + f.rise, VW = 760, k = Math.min(600 / W, 260 / top), h = top * k, mx = (VW - W * k) / 2, X = (x) => F(mx + x * k), Y = (y) => F(34 + h - y * k), VH = h + 118;
    let s = `<rect width="${VW}" height="${F(VH)}" fill="#ffffff"/>`; const line = (a, b, c, w) => { s += `<path d="M${X(a[0])} ${Y(a[1])}L${X(b[0])} ${Y(b[1])}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`; }, text = (x, y, t, o = "") => { s += `<text x="${F(x)}" y="${F(y)}" font-size="12.5" fill="#1a1a1a" text-anchor="middle" ${o}>${t}</text>`; };
    line([-0.6, 0], [W + 0.6, 0], "#8a817e", 1);
    if (r.att) line([W, 0], [W, top + 0.6], "#c9bfbc", 8);
    for (const [x, z] of cols) line([x, 0], [x, z], "#3a3230", 5);
    for (const t of T) { for (const [i, j, kd] of t.bars) line(t.nodes[i], t.nodes[j], kd === "end" ? "#821308" : "#3a3230", kd === "top" || kd === "bot" ? 3 : 1.6); for (let i = 0; i <= t.n; i++) s += `<rect x="${F(+X(t.nodes[i][0]) - 3)}" y="${F(+Y(t.nodes[i][1]) - 8)}" width="6" height="6" fill="#821308"/>`; }
    const p = new Proxy(Object.fromEntries(f.parts.map((x) => [x.id, x.s.full])), { get: (o, id) => o[id] || "не подобрано" }), y0 = 34 + h;
    const cx = mx + (W * k) / 2; text(cx, y0 + 20, `${ru(W)} м`, 'font-weight="bold"'); s += `<text x="${F(mx - 14)}" y="${F(34 + h - (H * k) / 2)}" font-size="12.5" font-weight="bold" text-anchor="end" fill="#1a1a1a">${ru(H)} м</text>`;
    const col = f.parts.filter((x) => x.col).map((x) => `${x.name.toLowerCase()}: ${x.s.full}`).join("; ");
    text(VW / 2, y0 + 42, `Верхний пояс: ${p["truss-top"]}; нижний: ${p["truss-bot"]}; опорные раскосы: ${p["truss-end"]}; решётка: ${p["truss-web"]}`); text(VW / 2, y0 + 60, col.replace(/^./, (c) => c.toUpperCase())); text(VW / 2, y0 + 78, `Прогоны: ${p.purlin}, шаг по горизонтали ${ru(f.shape.d)} м; шаг рам ${ru(f.B)} м`);
    return svg(VW, VH, s, print);
  }
  /* План колонн и анкеров */
  function plan2d(r, print) {
    const { L, W } = r.B2, f = r.F, VW = 760, k = Math.min(640 / L, 330 / W), w = L * k, h = W * k, mx = (VW - w) / 2 + 12, my = 34, X = (x) => mx + x * k, Y = (y) => my + h - y * k, VH = h + 96;
    let s = `<rect width="${VW}" height="${F(VH)}" fill="#ffffff"/><rect x="${F(mx)}" y="${my}" width="${F(w)}" height="${F(h)}" fill="none" stroke="#c9bfbc"/>`;
    const text = (x, y, t, o = "") => { s += `<text x="${F(x)}" y="${F(y)}" font-size="12" fill="#1a1a1a" text-anchor="middle" ${o}>${t}</text>`; }, box = (x, y, a, fill) => { s += `<rect x="${F(X(x) - a / 2)}" y="${F(Y(y) - a / 2)}" width="${a}" height="${a}" fill="${fill}"/>`; };
    const cols = columnsAt(r), each = Math.ceil(26 / (f.B * k)), a = Math.max(5, Math.min(11, f.B * k * 0.35));
    for (let i = 0; i < f.nf; i++) { const x = i * f.B; s += `<path d="M${F(X(x))} ${my - 6}V${F(my + h + 6)}" stroke="#c9bfbc" stroke-dasharray="6 3 1 3" stroke-width="0.8"/>`; if (i % each === 0) text(X(x), my + h + 20, i + 1); for (const [y] of cols) box(x, y, a, "#821308"); }
    if (f.parts.some((x) => x.id === "fw")) for (const x of [0, L]) for (const y of f.xs) box(x, y, a * 0.75, "#3a3230");
    text(mx + w / 2, my - 14, `${ru(L)} м, шаг ${ru(f.B)} м`, 'font-weight="bold"'); s += `<text x="${F(mx - 14)}" y="${F(my + h / 2)}" font-size="12" font-weight="bold" text-anchor="end" fill="#1a1a1a">${ru(W)} м</text>`;
    f.bases.forEach((b, i) => text(VW / 2, my + h + 40 + i * 16, `${b.name}: ${b.n} шт, плита ${Math.round(b.a * 1000)}×${Math.round(b.b * 1000)}×${b.pt}, анкеры ${b.bolts} М${b.d}`));
    return svg(VW, VH + Math.max(0, f.bases.length - 2) * 16, s, print).replace(/height="[\d.]+" fill="#ffffff"/, `height="${F(VH + 40)}" fill="#ffffff"`);
  }

  function view3d(st, r, yaw = -0.55, print) {
    if (st.kind === "metal") return frame3d(st, r, yaw, print);
    const S = scene(st, r), pit = 0.42, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
    // камера смотрит со стороны стены А (y < 0) сверху
    const rot = ([x, y, z]) => { x -= S.c[0]; y -= S.c[1]; z -= S.c[2]; const a = x * cy - y * sy, d = x * sy + y * cy; return [a, d * sp + z * cp, d * cp - z * sp]; };
    const all = S.G.flatMap((g) => (g.pts || g.line).map(rot)), rad = Math.max(...S.G.filter((g) => g.pts).flatMap((g) => g.pts).map((p) => Math.hypot(p[0] - S.c[0], p[1] - S.c[1])));
    const y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
    const VW = 440, VH = 300, k = Math.min((VW - 90) / (2 * rad), (VH - 80) / (y1 - y0)), oy = (VH - (y1 - y0) * k) / 2 - 4 + y1 * k;
    const pr = (p) => { const q = rot(p); return [VW / 2 + q[0] * k, oy - q[1] * k, q[2]]; };
    const faceTo = (n) => (n[0] * sy + n[1] * cy) * cp - n[2] * sp; // меньше нуля: грань видна
    const vis = (g) => g.two || faceTo(normal(g.pts)) < -1e-3 || (g.wall === "1" && false);
    const wallN = {}; for (const g of S.G) if (g.wall && g.pts && !(g.wall in wallN)) { const n = normal(g.pts); const m = g.pts.reduce((s, p) => [s[0] + p[0] / g.pts.length, s[1] + p[1] / g.pts.length], [0, 0]); const out = (m[0] - S.c[0]) * n[0] + (m[1] - S.c[1]) * n[1] < 0 ? n.map((x) => -x) : n; wallN[g.wall] = faceTo(out) < -1e-3; }
    const light = (n) => 0.8 + 0.2 * Math.abs(n[1]) + 0.12 * Math.max(0, n[2]);
    const depth = (g) => { const p = (g.pts || g.line).map(rot); return p.reduce((s, q) => s + q[2], 0) / p.length; };
    let list = S.G.filter((g) => (g.wall ? wallN[g.wall] : g.line ? vis({ pts: g.of }) : g.roof === 2 || vis(g)));
    if (st.kind === "fence") list = [...list].sort((a, b) => depth(b) - depth(a));
    const P = (pts) => pts.map((p, i) => { const q = pr(p); return (i ? "L" : "M") + F(q[0]) + " " + F(q[1]); }).join("");
    let s = "";
    for (const g of list) {
      if (g.line) s += `<path d="${P(g.line)}" fill="none" stroke="#000000" stroke-opacity="0.28" stroke-width="0.6"/>`;
      else s += `<path d="${P(g.pts)}Z" fill="${shade(g.fill, light(normal(g.pts)))}" stroke="${g.stroke && g.stroke.length === 7 ? g.stroke : "#3a3230"}" stroke-width="${g.w || 1}" stroke-linejoin="round"/>`;
    }
    for (const [a, b, t] of S.dims) {
      const p = pr(a), q = pr(b), vert = a[2] !== b[2], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const back = !vert && st.kind !== "fence" && !((a[0] === b[0] ? wallN["2"] : wallN["А"])); if (back) continue;
      const dx = vert ? (p[0] < VW / 2 ? -10 : 10) : mx < VW / 2 ? -8 : 8;
      s += `<text x="${F(mx + dx)}" y="${F(vert ? my : my + 20)}" text-anchor="${vert ? (dx < 0 ? "end" : "start") : "middle"}" font-size="14" font-weight="bold" fill="#821308"${print ? "" : ' paint-order="stroke" stroke="#f8efed" stroke-width="4"'}>${t}</text>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" width="${VW}" height="${VH}" font-family="${print ? "Roboto" : "Arial"}"${print ? "" : ' role="img" aria-label="Схема объекта"'}>${s}</svg>`;
  }

  /* Развёртка стены: каждая панель с длиной */
  function wall2d(w, print) {
    const rise = w.gable ? w.gable.rise : 0, H = w.height + rise, L = w.x1 - w.x0, VW = 760, m = 44, k = Math.min((VW - 2 * m) / L, 250 / H), h = H * k, mx = (VW - L * k) / 2;
    let labels = "";
    const X = (x) => mx + (x - w.x0) * k, Y = (y) => 14 + h - y * k, R = (x0, y0, x1, y1, f, s, sw) => `<rect x="${F(X(x0))}" y="${F(Y(y1))}" width="${F((x1 - x0) * k)}" height="${F((y1 - y0) * k)}" fill="${f}" stroke="${s}" stroke-width="${sw}"/>`;
    let s = `<rect x="0" y="0" width="${VW}" height="${F(h + 58)}" fill="#ffffff"/>`;
    for (const p of w.pieces) {
      s += R(p.x0, p.y0, p.x1, p.y1, "#f3e7e5", "#821308", 0.7);
      for (const c of p.cuts) s += R(c.x0, c.y0, c.x1, c.y1, "#ffffff", "#821308", 0.5);
      const pw = (p.x1 - p.x0) * k, ph = (p.y1 - p.y0) * k, fs = Math.min(12, ph * 0.6, pw / 3.2);
      if (fs >= 5) {
        const cut = p.cuts[0], left = cut ? cut.x0 - p.x0 : 0, right = cut ? p.x1 - cut.x1 : 0;
        let cx = (p.x0 + p.x1) / 2, cyy = (p.y0 + p.y1) / 2; if (cut) { const side = Math.max(left, right); if (side * k > 26) cx = left >= right ? p.x0 + left / 2 : p.x1 - right / 2; else cyy = cut.y0 > p.y0 ? (p.y0 + cut.y0) / 2 : (cut.y1 + p.y1) / 2; }
        const cut2 = cut && !(Math.max(left, right) * k > 26) && Math.max(cut.y0 - p.y0, p.y1 - cut.y1) * k < 10;
        if (p.diag && !p.vertical) { const mid = w.gable.type === "1" ? w.x1 : (w.x0 + w.x1) / 2; cx = Math.max(p.x0, Math.min(p.x1, mid)) + (cx < mid ? -1 : 1) * (p.x1 - p.x0) * 0.2; cyy = p.y0 + Math.min(p.y1 - p.y0, rise) * 0.28; }
        if (!cut2) labels += p.vertical ? `<text x="${F(X(cx))}" y="${F(Y(cyy))}" transform="rotate(-90 ${F(X(cx))} ${F(Y(cyy))})" font-size="${F(Math.min(10, pw * 0.6))}" text-anchor="middle" fill="#1a1a1a">${p.L}</text>` : `<text x="${F(X(cx))}" y="${F(Y(cyy) + fs * 0.35)}" font-size="${F(fs)}" text-anchor="middle" fill="#1a1a1a">${p.L}</text>`;
      }
    }
    for (const o of w.openings) { s += R(o.x0, o.y0, o.x1, o.y1, "#ffffff", "#1a1a1a", 1.2); if ((o.x1 - o.x0) * k > 60) s += `<text x="${F(X((o.x0 + o.x1) / 2))}" y="${F(Y((o.y0 + o.y1) / 2) + 4)}" font-size="11" text-anchor="middle" fill="#1a1a1a">${o.type}</text>`; }
    if (rise) { const top = w.gable.type === "1" ? `L${F(X(w.x1))} ${F(Y(H))}` : `L${F(X((w.x0 + w.x1) / 2))} ${F(Y(H))}`; const p0 = `${F(X(w.x0))} ${F(Y(w.height))}`, tl = `${F(X(w.x0))} ${F(Y(H) - 2)}`, tr = `${F(X(w.x1))} ${F(Y(H) - 2)}`, p1 = `${F(X(w.x1))} ${F(Y(w.gable.type === "1" ? H : w.height))}`; s += `<path d="M${p0}${top}L${p1}L${tr}L${tl}Z" fill="#ffffff" fill-opacity="0.85"/><path d="M${p0}${top}L${p1}" fill="none" stroke="#1a1a1a" stroke-width="1.6"/>`; }
    s += labels;
    for (const c of w.columns) s += `<path d="M${F(X(c))} ${F(Y(0))}V${F(Y(0) + 10)}" stroke="#1a1a1a" stroke-width="2"/>`;
    const cs = [...w.columns].sort((a, b) => a - b); for (let i = 1; i < cs.length; i++) if ((cs[i] - cs[i - 1]) * k > 30) s += `<text x="${F(X((cs[i] + cs[i - 1]) / 2))}" y="${F(Y(0) + 13)}" font-size="10" text-anchor="middle" fill="#5f5a59">${cs[i] - cs[i - 1]}</text>`;
    s += `<text x="${VW / 2}" y="${F(Y(0) + 34)}" font-size="12.5" text-anchor="middle" font-weight="bold" fill="#821308">стена ${ru(L / 1000)} × ${ru(w.height / 1000)} м${rise ? `, конёк ${ru(H / 1000)} м` : ""}</text>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${F(h + 58)}" width="${VW}" height="${F(h + 58)}" font-family="${print ? "Roboto" : "Arial"}">${s}</svg>`;
  }
  root.View = { view3d, wall2d, frame2d, plan2d, hex };
})(self);

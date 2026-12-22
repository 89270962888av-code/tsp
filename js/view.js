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
      dims.push([[0, 0, 0], [a, 0, 0], `всего ${ru(r.len)} м`], [[a, 0, 0], [a, 0, H], `${ru(h)} м`]);
      return { G, dims, c: [a / 2, a / 2, H / 2] };
    }
    const house = st.kind === "house", b = house ? st.h : st.b;
    let L = b.L, W = b.W; if (house && b.form === "hip" && L < W) [L, W] = [W, L];
    const H = house ? Math.max(2.4, Math.min(b.height, 9)) : b.H, ov = b.over || 0;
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
  function view3d(st, r, yaw = -0.55, print) {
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
  root.View = { view3d, wall2d, hex };
})(self);

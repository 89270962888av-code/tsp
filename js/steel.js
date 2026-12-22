/* Предварительный подбор стального каркаса: колонны, фермы, прогоны, связи, фахверк, базы.
   Нагрузки по СП 20.13330.2016, проверки сечений упрощённо по СП 16.13330.2017. Не заменяет раздел КМ.
   Единицы: кН, м, кПа. Модуль не трогает страницу. */
(function (root, make) {
  if (typeof module !== "undefined" && module.exports) module.exports = make();
  else root.Steel = make();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const E = 2.06e8, RO = 7850, G = 9.81; // кПа, кг/м³
  // вес снега на земле Sg и ветровое давление w0, кПа, по районам
  const SNOW = { 1: 0.5, 2: 1, 3: 1.5, 4: 2, 5: 2.5, 6: 3, 7: 3.5, 8: 4 };
  const WIND = { "1а": 0.17, 1: 0.23, 2: 0.3, 3: 0.38, 4: 0.48, 5: 0.6, 6: 0.73, 7: 0.85 };
  // тип местности: коэффициент k и пульсации ζ на высоте 5, 10, 20 м
  const TERRAIN = { A: { k: [0.75, 1, 1.25], z: [0.85, 0.76, 0.69] }, B: { k: [0.5, 0.65, 0.85], z: [1.22, 1.06, 0.92] } };
  const STEEL = { "С255": 240e3, "С345": 320e3 };
  const up = (x) => Math.ceil(x - 1e-9), sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
  const lerp = (x, xs, ys) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]); return ys[ys.length - 1]; };

  /* ---------- сечения: свойства из размеров, мм → м ---------- */
  function tube(h, b, t) {
    const R = 2 * t, box = (B, H, r) => { const c = (1 - Math.PI / 4) * r * r, y = H / 2 - 0.2234 * r; return { A: B * H - 4 * c, I: (B * H ** 3) / 12 - 4 * c * y * y }; };
    const o = box(b, h, R), i = box(b - 2 * t, h - 2 * t, R - t), oy = box(h, b, R), iy = box(h - 2 * t, b - 2 * t, R - t);
    return props(`${h}×${b}×${t}`, "труба", "a", h, b, t, o.A - i.A, o.I - i.I, oy.I - iy.I, 2 * (h + b) - 8 * R + 2 * Math.PI * R);
  }
  function ibeam(name, h, b, s, t, r) {
    const c = (1 - Math.PI / 4) * r * r, hw = h - 2 * t, y = hw / 2 - 0.2234 * r, x = s / 2 + 0.2234 * r;
    return props(name, "двутавр", "b", h, b, t, 2 * b * t + hw * s + 4 * c, (b * h ** 3 - (b - s) * hw ** 3) / 12 + 4 * c * y * y, (2 * t * b ** 3 + hw * s ** 3) / 12 + 4 * c * x * x, 2 * h + 4 * b - 2 * s);
  }
  function channel(name, h, b, s, t) {
    const hw = h - 2 * t, A = 2 * b * t + hw * s, z = (2 * b * t * (b / 2) + hw * s * (s / 2)) / A;
    const Iy = (2 * t * b ** 3 + hw * s ** 3) / 3 - A * z * z;
    return { ...props(name, "швеллер", "c", h, b, t, A, (b * h ** 3 - (b - s) * hw ** 3) / 12, Iy, 2 * h + 4 * b - 2 * s), Wy: Iy / (b - z) / 1e9 };
  }
  function props(name, type, curve, h, b, t, A, Ix, Iy, U) {
    return { name, type, curve, h, b, t, A: A / 1e6, Ix: Ix / 1e12, Iy: Iy / 1e12, Wx: (2 * Ix) / h / 1e9, Wy: (2 * Iy) / b / 1e9, ix: Math.sqrt(Ix / A) / 1e3, iy: Math.sqrt(Iy / A) / 1e3, kg: (A / 1e6) * RO, U: U / 1e3, full: `${type} ${name}` };
  }
  const SQ = [[50, [3]], [60, [3, 4]], [80, [3, 4, 5]], [100, [3, 4, 5, 6]], [120, [4, 5, 6]], [140, [4, 5, 6, 7, 8]], [160, [5, 6, 8]], [180, [5, 6, 8, 10]], [200, [5, 6, 8, 10]], [250, [6, 8, 10]], [300, [8, 10, 12]]].flatMap(([a, l]) => l.map((t) => tube(a, a, t)));
  const RT = [[80, 40, [3, 4]], [80, 60, [3, 4]], [100, 60, [3, 4, 5]], [120, 60, [4, 5]], [120, 80, [4, 5, 6]], [140, 100, [4, 5, 6]], [160, 80, [4, 5, 6]], [160, 120, [5, 6]], [180, 100, [5, 6]], [200, 100, [5, 6, 8]], [200, 160, [6, 8]], [250, 150, [6, 8]]].flatMap(([h, b, l]) => l.map((t) => tube(h, b, t)));
  // двутавры с параллельными полками: h, b, s, t, r
  const IB = [["20Б1", 200, 100, 5.5, 8, 11], ["25Б1", 248, 124, 5, 8, 12], ["25Б2", 250, 125, 6, 9, 12], ["30Б1", 298, 149, 5.5, 8, 13], ["30Б2", 300, 150, 6.5, 9, 13], ["35Б1", 346, 174, 6, 9, 14], ["35Б2", 350, 175, 7, 11, 14], ["40Б1", 396, 199, 7, 11, 16], ["20Ш1", 194, 150, 6, 9, 13], ["25Ш1", 244, 175, 7, 11, 16], ["30Ш1", 294, 200, 8, 12, 18], ["35Ш1", 334, 249, 8, 11, 20], ["40Ш1", 383, 299, 9.5, 12.5, 22], ["20К1", 196, 199, 6.5, 10, 13], ["20К2", 200, 200, 8, 12, 13], ["25К1", 246, 249, 8, 12, 16], ["25К2", 250, 250, 9, 14, 16], ["30К1", 298, 299, 9, 14, 18], ["30К2", 300, 300, 10, 15, 18], ["35К1", 342, 348, 10, 15, 20], ["40К1", 394, 398, 11, 18, 22]].map((x) => ibeam(...x));
  // швеллеры с параллельными полками: h, b, s, t
  const CH = [["10П", 100, 46, 4.5, 7.6], ["12П", 120, 52, 4.8, 7.8], ["14П", 140, 58, 4.9, 8.1], ["16П", 160, 64, 5, 8.4], ["18П", 180, 70, 5.1, 8.7], ["20П", 200, 76, 5.2, 9], ["22П", 220, 82, 5.4, 9.5], ["24П", 240, 90, 5.6, 10], ["27П", 270, 95, 6, 10.5], ["30П", 300, 100, 6.5, 11]].map((x) => channel(...x));
  // гнутые равнополочные швеллеры по ГОСТ 8278-83: h, b, s; внутренний радиус гиба принят 1,5 толщины
  function bent(h, b, s) {
    const c = (1 - Math.PI / 4) * ((2.5 * s) ** 2 - (1.5 * s) ** 2), hw = h - 2 * s, A = 2 * b * s + hw * s - 2 * c, z = (b * b * s + (hw * s * s) / 2 - c * s) / A, y = h / 2 - s;
    const Iy = (2 * s * b ** 3 + hw * s ** 3) / 3 - A * z * z;
    return { ...props(`${h}×${b}×${s}`, "гнутый швеллер", "c", h, b, s, A, (b * h ** 3 - (b - s) * hw ** 3) / 12 - 2 * c * y * y, Iy, 2 * h + 4 * b - 2 * s), Wy: Iy / (b - z) / 1e9 };
  }
  const BC = [[100, 50, [3, 4]], [120, 50, [3]], [120, 60, [4, 5]], [140, 60, [5, 6]], [160, 50, [4]], [160, 60, [4, 5]], [160, 80, [4, 5]], [180, 80, [5]], [200, 80, [4, 5, 6]], [200, 100, [6]], [250, 125, [6]]].flatMap(([h, b, l]) => l.map((s) => bent(h, b, s)));
  const light = (list) => [...list].sort((a, b) => a.kg - b.kg);
  const ANCHOR = [[16, 1.57], [20, 2.45], [24, 3.53], [30, 5.61], [36, 8.17], [42, 11.2]]; // диаметр, мм; площадь нетто, см²
  const RBA = 185e3; // растяжение фундаментных болтов из Ст3, кПа

  /* Коэффициент устойчивости φ, СП 16.13330.2017, п. 7.1.3 */
  function phi(lam, Ry, curve) {
    const l = lam * Math.sqrt(Ry / E), [a, b] = { a: [0.03, 0.06], b: [0.04, 0.09], c: [0.04, 0.14] }[curve];
    if (l < 0.4) return 1;
    const d = 9.87 * (1 - a + b * l) + l * l;
    return Math.min((0.5 * (d - Math.sqrt(d * d - 39.48 * l * l))) / (l * l), l > 3.8 ? 7.6 / (l * l) : 1);
  }
  const sagLimit = (l) => l / lerp(l, [1, 3, 6, 24, 36], [120, 150, 200, 250, 300]);

  /* ---------- нагрузки ---------- */
  function loads(p) {
    const w = (z) => { const t = TERRAIN[p.terrain], k = lerp(z, [5, 10, 20], t.k), c = lerp(z, [5, 10, 20], t.z); return WIND[p.wind] * k * (1 + c * 0.75); };
    return { snowN: SNOW[p.snow] * p.mu, snow: SNOW[p.snow] * p.mu * 1.4, w, roofN: p.roofLoad, roof: p.roofLoad * 1.2 };
  }

  /* ---------- плоская шарнирная ферма, метод перемещений ---------- */
  function solve(nodes, bars, force, fix, area) {
    const n = nodes.length * 2, K = Array.from({ length: n }, () => new Float64Array(n + 1)), geo = [];
    bars.forEach(([a, b], i) => {
      const dx = nodes[b][0] - nodes[a][0], dy = nodes[b][1] - nodes[a][1], l = Math.hypot(dx, dy), c = dx / l, s = dy / l, k = (E * area[i]) / l, d = [2 * a, 2 * a + 1, 2 * b, 2 * b + 1], v = [-c, -s, c, s];
      geo.push({ l, d, v, k }); for (let q = 0; q < 4; q++) for (let r = 0; r < 4; r++) K[d[q]][d[r]] += k * v[q] * v[r];
    });
    for (let i = 0; i < n; i++) K[i][n] = force[i] || 0;
    for (const f of fix) { for (let j = 0; j <= n; j++) K[f][j] = 0; for (let i = 0; i < n; i++) K[i][f] = 0; K[f][f] = 1; }
    for (let i = 0; i < n; i++) {
      let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(K[r][i]) > Math.abs(K[m][i])) m = r;
      [K[i], K[m]] = [K[m], K[i]];
      for (let r = i + 1; r < n; r++) { const q = K[r][i] / K[i][i]; if (q) for (let j = i; j <= n; j++) K[r][j] -= q * K[i][j]; }
    }
    const u = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) { let s = K[i][n]; for (let j = i + 1; j < n; j++) s -= K[i][j] * u[j]; u[i] = s / K[i][i]; }
    return { u, N: geo.map((g) => g.k * sum(g.d, (d, i) => 0) + g.k * g.d.reduce((s, d, i) => s + g.v[i] * u[d], 0)), len: geo.map((g) => g.l) };
  }
  /* Ферма с треугольной решёткой, опирание верхним поясом. two: двускатная с горизонтальным нижним поясом, иначе пояса параллельны */
  function trussShape(span, k, two, step, depth) {
    let n = Math.max(4, Math.round(span / step)); if (n % 2) n++;
    const d = span / n, top = (x) => (two ? k * Math.min(x, span - x) : k * x), h = depth || Math.max(0.6, span / 10);
    const h0 = two ? Math.max(0.45, h - (k * span) / 2) : h, bot = (x) => (two ? -h0 : k * x - h0);
    const nodes = [], bars = [], kind = [];
    for (let i = 0; i <= n; i++) nodes.push([i * d, top(i * d)]);
    for (let i = 0; i < n; i++) nodes.push([(i + 0.5) * d, bot((i + 0.5) * d)]);
    const add = (a, b, t) => { bars.push([a, b]); kind.push(t); };
    for (let i = 0; i < n; i++) add(i, i + 1, "top");
    for (let i = 0; i < n - 1; i++) add(n + 1 + i, n + 2 + i, "bot");
    for (let i = 0; i < n; i++) { const e = i < 1 || i >= n - 1 ? "end" : "web"; add(i, n + 1 + i, e); add(n + 1 + i, i + 1, e); }
    return { n, d, nodes, bars, kind, h0, mid: two ? h0 + (k * span) / 2 : h0, span };
  }
  function pickBar(list, cases, Ry, o) {
    return list.find((s) => cases.every(({ N, l }) => {
      const lam = l / Math.min(s.ix, s.iy);
      if (N >= 0) return N / (s.A * Ry) <= 0.95 && lam <= (o.tie || 400);
      return lam <= (o.lim || 180) && -N / (phi(lam, Ry, s.curve) * s.A * Ry) <= 0.95;
    }));
  }
  function truss(sh, qFull, qDead, qNorm, Ry) {
    const { nodes, bars, kind, n, d } = sh, fix = [0, 1, 2 * n + 1], A0 = bars.map(() => 1e-3);
    const load = (f) => { const F = {}; for (let i = 0; i <= n; i++) F[2 * i + 1] = -f(i * d) * d * (i === 0 || i === n ? 0.5 : 1); return F; };
    // снег на всём пролёте и на половине
    const cs = [() => qFull, (x) => (x < sh.span / 2 ? qFull : qDead + (qFull - qDead) * 0.5)].map((f) => solve(nodes, bars, load(f), fix, A0));
    const of = (t) => bars.flatMap((_, i) => (kind[i] === t ? cs.flatMap((c) => { const N = c.N[i], l = c.len[i] * (t === "top" ? 1 : 0.9); return t === "bot" ? [{ N, l }] : [{ N, l }, { N: kind[i] === "web" && Math.abs(N) < 5 ? -5 : N, l }]; }) : []));
    const chord = light(SQ.filter((s) => s.h >= 80 && s.t >= 4)), web = light(SQ.filter((s) => s.t >= 3 && s.h <= 160));
    let top = pickBar(chord, of("top"), Ry, { lim: 140 }), bot = pickBar(chord.filter((s) => !top || s.h <= top.h), of("bot"), Ry, {}) || pickBar(chord, of("bot"), Ry, {});
    let use;
    for (let k = 0; k < 12 && top && bot; k++) {
      const D = Math.min(top.h, bot.h), ok = web.filter((s) => s.h <= Math.max(60, D - 20) && s.h >= D * 0.4), wide = web.filter((s) => s.h <= D);
      const end = pickBar(ok, of("end"), Ry, { lim: 150 }) || pickBar(wide, of("end"), Ry, { lim: 150 }), mid = pickBar(ok, of("web"), Ry, { lim: 180 }) || pickBar(wide, of("web"), Ry, { lim: 180 });
      const bigger = (s) => chord.find((x) => x.kg > s.kg && x.h >= s.h && x.A > s.A);
      if (!end || !mid) { if (top.h <= bot.h) top = chord.find((x) => x.kg > top.kg && x.h > top.h); else bot = chord.find((x) => x.kg > bot.kg && x.h > bot.h); use = null; continue; }
      use = { top, bot, end, web: mid };
      const r = solve(nodes, bars, load(() => qNorm), fix, bars.map((_, i) => use[kind[i]].A)), sag = Math.max(...nodes.map((_, i) => -r.u[2 * i + 1]));
      use.sag = sag; if (sag <= sagLimit(sh.span)) break;
      top = bigger(top); bot = bigger(bot); use = null;
    }
    if (!use) return null;
    const len = { top: 0, bot: 0, end: 0, web: 0 }; bars.forEach((_, i) => (len[kind[i]] += cs[0].len[i]));
    const kg = sum(Object.keys(len), (t) => len[t] * use[t].kg);
    return { ...use, len, kg, react: (qFull * sh.span) / 2, maxTop: Math.min(...cs.flatMap((c) => c.N.filter((_, i) => kind[i] === "top"))), maxBot: Math.max(...cs.flatMap((c) => c.N.filter((_, i) => kind[i] === "bot"))) };
  }

  /* Балка на двух опорах: прочность в двух плоскостях, прогиб, гибкость */
  function beam(list, l, q, qn, Ry, o = {}) {
    return list.find((s) => {
      const Mx = (q * l * l) / 8, My = (o.qy || 0) * (l / (o.ties || 1)) ** 2 / 8;
      return Mx / s.Wx + My / s.Wy <= 0.95 * Ry && (5 * qn * l ** 4) / (384 * E * s.Ix) <= sagLimit(l) && (!o.lim || l / Math.min(s.ix, s.iy) <= o.lim);
    });
  }
  /* Колонна: сжатие с изгибом в плоскости рамы, устойчивость из плоскости, гибкость, смещение верха */
  function column(list, c, Ry) {
    return list.find((s) => {
      const lx = c.mu * c.H, lamX = lx / s.ix, lamY = c.ly / s.iy;
      if (lamX > 150 || lamY > 150) return false;
      const Ncr = (Math.PI ** 2 * E * s.Ix) / lx ** 2;
      const ok = c.cases.every(({ N, M }) => N < 0.7 * Ncr && N / (phi(lamX, Ry, s.curve) * s.A * Ry) + M / (s.Wx * Ry * (1 - N / Ncr)) <= 0.95 && N / (phi(lamY, Ry, s.curve) * s.A * Ry) + (0.8 * M) / (s.Wx * Ry) <= 0.95);
      return ok && c.drift(s) <= c.H / lerp(c.H, [6, 15], [150, 200]);
    });
  }

  /* ---------- каркас ----------
     p: L, W, H, roof "2"|"1"|"0", slope доля, step, fw, purlin, over, att, mid, snow, wind, terrain, roofLoad, wall "none"|"h"|"v", rigel, wallLoad,
        steel, colType "auto"|"i"|"t", purlinType "c"|"b"|"t", bolted, depth, details %, gates [{w,h,n}], small [{t,w,h,n}], rails, fnd {d, depth} | null */
  function frame(p) {
    const Ry = STEEL[p.steel], flags = [], k = p.roof === "0" ? 0 : p.slope, two = p.roof === "2" && !p.mid;
    const nb = Math.max(1, Math.round(p.L / p.step)), B = p.L / nb, nf = nb + 1, Q = loads(p);
    const rise = p.roof === "2" ? (k * p.W) / 2 : k * p.W, span = p.mid ? p.W / 2 : p.W, cosA = Math.cos(Math.atan(k)), parts = [];
    const put = (id, name, s, pcs, m, more = {}) => { if (pcs > 0 && m > 0) parts.push({ id, name, s, pcs, m, kg: m * s.kg, ...more }); };
    const fail = (where, t) => { flags.push({ lvl: "err", where, t }); return null; };

    /* прогоны */
    const sh = trussShape(span, k, two, p.purlin, p.depth), dp = sh.d;
    const qp = ((Q.roof + 0.12 * 1.05) + Q.snow) * dp, qpn = (Q.roofN + 0.12 + Q.snowN) * dp, sinA = Math.sin(Math.atan(k));
    const ties = B > 4 && k > 0.03 ? 2 : 1;
    const prl = beam(light(p.purlinType === "t" ? [...RT, ...SQ].filter((s) => s.t >= 3 && s.h >= 80) : p.purlinType === "b" ? BC : CH), B, qp * cosA, qpn * cosA, Ry, { qy: qp * sinA, ties }) || fail("Прогоны", `пролёт ${B.toFixed(1)} м при такой нагрузке слишком большой: уменьшите шаг рам или шаг прогонов`);
    const nTruss = p.mid ? 2 : 1, rows = (sh.n + 1) * nTruss - (p.mid && p.roof !== "2" ? 1 : 0) + (two ? 1 : 0);
    if (prl) put("purlin", "Прогоны кровли", prl, rows * nb, rows * (p.L + 2 * p.over), { one: B });
    if (prl && ties > 1) put("tie", "Тяжи прогонов", { ...tube(20, 20, 2), name: "Ø16", full: "круг Ø16", type: "круг", kg: 1.58, U: 0.05 }, nb * nTruss * sh.n, nb * p.W / cosA);

    /* фермы: собственный вес уточняем за два прохода */
    let own = 0.12, tr = null;
    for (let i = 0; i < 3; i++) {
      const dead = Q.roof + ((prl ? (prl.kg * G) / 1000 / dp : 0.1) + own) * 1.05, norm = Q.roofN + (prl ? (prl.kg * G) / 1000 / dp : 0.1) + own;
      tr = truss(sh, (dead + Q.snow) * B, dead * B, (norm + Q.snowN) * B, Ry); if (!tr) break;
      tr.dead = dead; tr.norm = norm; own = (tr.kg * 1.1 * G) / 1000 / (B * span);
    }
    if (!tr) fail("Фермы", "не подобралась ферма из профильной трубы: уменьшите шаг рам или пролёт, либо увеличьте высоту фермы");
    const nT = nf * nTruss;
    if (tr) for (const [t, name] of [["top", "Фермы, верхний пояс"], ["bot", "Фермы, нижний пояс"], ["end", "Фермы, опорные раскосы"], ["web", "Фермы, решётка"]]) put("truss-" + t, name, tr[t], t === "top" || t === "bot" ? nT : nT * sh.kind.filter((x) => x === t).length, nT * tr.len[t], { truss: true });

    /* колонны */
    const list = light(p.colType === "i" ? IB : p.colType === "t" ? [...SQ, ...RT].filter((s) => s.h >= 100 && s.t >= 4 && s.h / s.t <= 40) : [...IB, ...SQ.filter((s) => s.h >= 100 && s.t >= 4 && s.h / s.t <= 40)]);
    const rowsC = [{ id: "low", name: p.roof === "1" && !p.att ? "Колонны, низкая сторона" : "Колонны крайние", H: p.H, n: nf }];
    if (!p.att) { if (p.roof === "1" && rise > 0.05) rowsC.push({ id: "high", name: "Колонны, высокая сторона", H: p.H + rise, n: nf }); else rowsC[0].n = 2 * nf; }
    if (p.mid) rowsC.push({ id: "mid", name: "Колонны средние", H: p.roof === "2" ? p.H + rise : p.H + rise / 2, n: nf, mid: true });
    const Hm = Math.max(p.H, p.att ? 0 : p.roof === "1" ? p.H + rise : 0), wq = Q.w(Hm) * 1.4 * B, wn = Q.w(Hm) * B, bases = [];
    // ветер выше опоры фермы: на торец кровли двускатного здания
    const above = p.roof === "2" ? rise * 0.6 : 0.3;
    for (const c of rowsC) {
      const H = c.H, R = tr ? tr.react * (c.mid ? 2 : 1) : 0, deadR = tr ? (tr.dead * B * span) / 2 * (c.mid ? 2 : 1) : 0, wallN = c.mid ? 0 : p.wallLoad * B * H * 1.2, lat = p.att ? 1 : rowsC.length > 1 && p.mid ? 3 : 2;
      const total = ((0.8 + 0.5) * (3 / 8) * H + 1.3 * above) * wq, M0 = p.att ? (0.8 * wq * H * H) / 8 : c.mid ? (total / lat) * H : (0.8 * wq * H * H) / 2 - (3 / 16) * (0.8 - 0.5) * wq * H * H + (1.3 * above * wq * H) / 2;
      const Mmin = R * 0.02, cs = [{ N: R + wallN, M: 0.9 * M0 + Mmin }, { N: deadR + 0.9 * (R - deadR) + wallN, M: M0 + Mmin }], levels = up(H / 6.01);
      const drift = (s) => p.att ? 0 : ((total / wq) * wn / lat) * H ** 3 / (3 * E * s.Ix);
      const s = column(list, { H, mu: p.att ? 0.7 : 2, ly: H / levels, cases: cs, drift }, Ry) || fail(c.name, "не подобралось сечение: уменьшите шаг рам или высоту, нужен расчёт конструктора");
      if (!s) continue;
      put("col-" + c.id, c.name, s, c.n, c.n * H, { one: H, col: true });
      // база: четыре анкера, растяжение от момента при минимальной вертикальной нагрузке
      const a = (s.h + 200) / 1000, b = (s.b + 200) / 1000, z = a - 0.12, lift = Q.w(Hm) * 0.8 * 1.4 * B * span / 2 * (c.mid ? 2 : 1), Nmin = 0.9 * deadR / 1.15 + wallN * 0.75 - lift;
      const T = Math.max(0, M0 / z - Nmin / 2) / 2, an = ANCHOR.find((x) => (x[1] / 1e4) * RBA >= T) || ANCHOR[ANCHOR.length - 1];
      if (T > (an[1] / 1e4) * RBA) flags.push({ lvl: "warn", where: "Анкеры", t: "четырёх анкеров М42 на колонну мало, базу считает конструктор" });
      const pt = an[0] <= 24 ? 20 : an[0] <= 30 ? 25 : 30;
      bases.push({ id: c.id, name: c.name, n: c.n, N: cs[0].N, M: M0, V: p.att ? 0.8 * wq * H * 5 / 8 : c.mid ? total / lat : (0.8 * wq * H) - (3 / 16) * 0.3 * wq * H, Nmin, a, b, pt, d: an[0], bolts: 4, kg: a * b * pt * RO / 1000 * 1.25 });
    }
    const colMax = Math.max(...rowsC.map((c) => c.H));

    /* торцевой фахверк */
    const nFw = Math.max(0, Math.round(p.W / p.fw) - 1), xs = Array.from({ length: nFw }, (_, i) => ((i + 1) * p.W) / (nFw + 1)).filter((x) => !p.mid || Math.abs(x - p.W / 2) > 1.2), stepF = p.W / (nFw + 1);
    const hAt = (x) => p.H + (p.roof === "2" ? k * Math.min(x, p.W - x) : k * x), beams = light([...SQ, ...RT].filter((s) => s.h >= 80 && s.t >= 4));
    if (xs.length && p.wall !== "none") {
      const h = Math.max(...xs.map(hAt)), q = Q.w(h) * 0.8 * stepF, s = beam([...beams, ...light(IB)], h, q * 1.4, q, Ry, { lim: 150 });
      if (s) { put("fw", "Стойки фахверка на торцах", s, 2 * xs.length, 2 * sum(xs, hAt), { one: h }); bases.push({ id: "fw", name: "Стойки фахверка", n: 2 * xs.length, N: 0.25 * stepF * h * 1.2, M: 0, V: (q * 1.4 * h) / 2, a: (s.h + 160) / 1000, b: (s.b + 100) / 1000, pt: 16, d: 20, bolts: 2, kg: ((s.h + 160) * (s.b + 100) * 16 * RO) / 1e9 }); }
      else fail("Фахверк", "не подобралась стойка торца: уменьшите шаг стоек");
    }

    /* стеновые ригели: под профлист или вертикальные панели */
    if (p.wall === "v") {
      const lev = up(p.H / p.rigel) + 1, sp = Math.max(B, stepF), q = Q.w(p.H) * 1.0 * p.rigel, s = beam(beams.length ? light([...SQ, ...RT].filter((x) => x.t >= 3 && x.h >= 60)) : [], sp, q * 1.4, q, Ry, { qy: 0.15 * p.rigel * 1.2, lim: 200 });
      const cut = sum(p.gates, (g) => g.n * g.w * Math.floor(g.h / p.rigel)), m = (p.att ? p.L + 2 * p.W : 2 * (p.L + p.W)) * lev + (rise > p.rigel ? (p.W * rise) / p.rigel : 0) - cut;
      if (s) put("girt", "Стеновые ригели", s, up(m / sp), m, { one: sp }); else fail("Ригели", "не подобрался ригель: уменьшите шаг рам или шаг ригелей");
    }

    /* связи и распорки: сечения по гибкости, проверка силой ветра на торец */
    const cross = Math.max(1, up(p.L / 60)), roofB = nb >= 4 ? 2 + Math.max(0, up(p.L / 60) - 1) : 1, Fw = Q.w(colMax) * 1.4 * 1.3 * p.W * (p.H + rise / 2) / 2 * 0.6;
    const struts = light(SQ.filter((s) => s.h >= 60)), lev = up(p.H / 6.01), hd = p.H / lev, dv = Math.hypot(B, hd), nc = Math.max(2, Math.round(p.W / 6)), dr = Math.hypot(B, p.W / nc / cosA);
    const vb = pickBar(struts, [{ N: ((Fw / 2) * dv) / B / cross, l: dv }], Ry, { tie: 300 }), rb = pickBar(struts, [{ N: ((Fw / 2) * dr) / B, l: dr }], Ry, { tie: 350 }), st = pickBar(struts, [{ N: -Math.max(10, Fw / 2), l: B }], Ry, { lim: 200 });
    const wallsC = p.att ? 1 : 2, strutRows = wallsC * lev + (p.roof === "2" ? 1 : 0) + Math.max(1, nc - 1) + (p.mid ? 1 : 0);
    if (vb) put("vb", "Вертикальные связи по колоннам", vb, 2 * lev * cross * (wallsC + (p.mid ? 1 : 0)), 2 * lev * cross * (wallsC + (p.mid ? 1 : 0)) * dv, { brace: true });
    if (rb) put("rb", "Горизонтальные связи покрытия", rb, 2 * nc * roofB, 2 * nc * roofB * dr, { brace: true });
    if (st) put("strut", "Распорки", st, strutRows * nb, strutRows * p.L, { one: B, brace: true });

    /* обрамление проёмов */
    const small = tube(80, 80, 4);
    for (const g of p.gates) {
      const q = Q.w(p.H) * 0.8 * Math.max(1.5, B / 2), s = beam(beams, p.H, q * 1.4, q, Ry, { lim: 200 }) || small;
      put("gate", `Каркас ворот ${Math.round(g.w * 1000)}×${Math.round(g.h * 1000)}`, s, g.n, g.n * (2 * p.H + g.w), { open: true });
      if (p.rails) put("rail", "Каркас под направляющие ворот", tube(60, 60, 3), g.n, g.n * (2 * (g.h + 0.5) + 2 * g.w), { open: true });
    }
    for (const o of p.small) put("small", `Каркас: ${o.t.toLowerCase()} ${Math.round(o.w * 1000)}×${Math.round(o.h * 1000)}`, small, o.n, o.n * (o.t === "Окно" ? 2 * (o.w + o.h) : 2 * o.h + o.w), { open: true });

    /* детали, базы, метизы */
    const kgOf = (f) => sum(parts.filter(f), (x) => x.kg), tK = kgOf((x) => x.truss), cK = kgOf((x) => x.col), bK = kgOf((x) => x.brace), rest = kgOf(() => true) - tK - cK - bK;
    const cleats = p.bolted && prl ? rows * nf * 0.9 : 0, dk = p.details / 8, det = (tK * 0.08 + cK * 0.05 + bK * 0.1 + rest * 0.02) * dk + cleats, plate = sum(bases, (b) => b.n * b.kg), main = kgOf(() => true);
    const kg = main + det + plate, bolts = kg * (p.bolted ? 0.012 : 0.008);
    const anchors = {}; for (const b of bases) { const l = up(b.d * 0.25) * 0.1 + 0.3; const a = (anchors[b.d] ||= { d: b.d, n: 0, sets: 0, l, kg: 0 }); a.n += b.n * b.bolts; a.sets += b.n; a.kg += b.n * b.bolts * l * 0.00617 * b.d * b.d * 1.15 + b.n * 4; }
    const paint = sum(parts, (x) => x.m * x.s.U) * 1.08, prof = new Map();
    for (const x of parts) { const q = prof.get(x.s.full) || { name: x.s.full, m: 0, kg: 0 }; q.m += x.m; q.kg += x.kg; prof.set(x.s.full, q); }
    let fnd = null; if (p.fnd) { const n = sum(bases, (b) => b.n), V = (Math.PI * p.fnd.d ** 2) / 4 * p.fnd.depth; fnd = { n, m3: n * V, kg: n * (6 * p.fnd.depth * 0.888 + up(p.fnd.depth / 0.2) * Math.PI * (p.fnd.d - 0.1) * 0.222) }; }
    if (tr) { const clear = p.H - sh.h0; if (clear < 2.2) flags.push({ lvl: "warn", where: "Высота", t: `до низа фермы остаётся ${clear.toFixed(2).replace(".", ",")} м` }); for (const g of p.gates) if (g.h > p.H - 0.3) flags.push({ lvl: "warn", where: "Ворота", t: "ворота почти на всю высоту стены, места для верхнего подвеса нет" }); }
    return { parts, bases, anchors: Object.values(anchors), det, plate, bolts, kg, main, paint, prof: [...prof.values()].sort((a, b) => b.kg - a.kg), fnd, flags, truss: tr, shape: sh, purlin: prl, rows, nb, nf, B, rise, xs, k, Q, two, weldM: p.bolted || !prl ? 0 : rows * nf * 0.2, clear: p.H - sh.h0, area: p.L * p.W, perM2: kg / (p.L * p.W), colMax };
  }
  return { frame, truss, trussShape, solve, phi, loads, tube, SQ, RT, IB, CH, BC, SNOW, WIND, TERRAIN, STEEL };
});

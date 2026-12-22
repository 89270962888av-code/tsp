/* Правила расчёта СКИФ для калькулятора менеджера.
   Источник: справочник СКИФ и памятки «Правило расчёта проекта», «…профлиста», «…кровли дома».
   Модуль не трогает страницу: на вход данные шагов и нормы, на выход позиции, проверки и допущения.
   Размеры зданий в метрах, проёмы и толщины в миллиметрах. */
(function (root, make) {
  if (typeof module !== "undefined" && module.exports) module.exports = make(require("./core-tsp.js"), require("./steel.js"));
  else root.Rules = make({ compute, DEFAULTS, clone }, root.Steel);
})(typeof self !== "undefined" ? self : this, function (Core, Steel) {
  "use strict";

  /* ---------- нормы, которые менеджер может поменять ---------- */
  const NORMS = {
    foam: 20, wallReserve: 0, wallCheck: 4, roofReserve: 5, roofOverlap: 300, roofOne: 16,
    sheetReserve: 5, sheetOverlap: 250, tileReserve: 5, tileOverlap: 150,
    doborReserve: 10, fixReserve: 10, scrWall: 2, scrRoof: 3, scrDobor: 5, scrWallAdd: 40, scrRoofAdd: 80,
    scrHouse: 8, sealTube: 17.5, pipeArea: 94, truckKg: 20000,
    steelDetails: 8, steelWaste: 3,
  };

  /* ---------- справочники ---------- */
  // full/work — полная и рабочая ширина, м; wave — шаг волны, м
  const SHEETS = {
    "С-8": { full: 1.2, work: 1.15, wave: 0.115, use: "забор, обшивка" },
    "С-10": { full: 1.18, work: 1.15, wave: 0.115, use: "забор, облицовка" },
    "МП-20 (С-20)": { full: 1.15, work: 1.1, wave: 0.1375, use: "кровля, стена, забор" },
    "С-21": { full: 1.051, work: 1.0, wave: 0.1, use: "стена, забор, кровля" },
    "НС-35": { full: 1.06, work: 1.0, wave: 0.2, use: "кровля, стена" },
    "НС-44": { full: 1.047, work: 1.0, wave: 0.2, use: "кровля, ограждения" },
    "Н-57": { full: 0.801, work: 0.75, wave: 0.1875, high: true, use: "кровля" },
    "Н-60": { full: 0.902, work: 0.845, wave: 0.21125, high: true, use: "кровля" },
    "Н-75": { full: 0.8, work: 0.75, wave: 0.1875, high: true, use: "кровля, большие пролёты" },
  };
  const TILES = {
    "МП-20 (R)": { full: 1.15, work: 1.1, wave: 0.1375, maxL: 12, sheet: true },
    "Монтерроса": { full: 1.17, work: 1.11, wave: 0.2775, maxL: 8 },
    "Монтекристо": { full: 1.2, work: 1.15, wave: 0.23, maxL: 8 },
    "Трамонтана": { full: 1.195, work: 1.155, wave: 0.23, maxL: 8 },
    "Ламонтерра": { full: 1.19, work: 1.1, wave: 0.55 / 3, maxL: 8.2, banned: true },
    "Монкатта": { full: 1.18, work: 1.12, wave: 0.56 / 3, maxL: 8.2, banned: true },
  };
  // снегозадержатели СЗТ-150: наибольшая длина ската на ряд, м, по снеговым районам I–V
  const SNOW = [[18, [18.3, 9, 6, 4.5, 3.6]], [23, [14.4, 7.2, 4.8, 3.6, 2.7]], [27, [12.3, 6, 3.9, 3, 2.4]], [33, [10.2, 5.1, 3.3, 2.4, 0]], [38, [9, 4.5, 3, 0, 0]], [45, [7.8, 3.9, 2.4, 0, 0]]];
  // развёртки доборных, м: для сэндвич-панелей и профлиста типовые сечения, для дома сумма полок без подгибов
  const UNFOLD = { corner: 0.42, frame: 0.21, plinth: 0.2, ridge: 0.5, eave: 0.2, verge: 0.35, parapet: 0.36 };

  /* ---------- арифметика ---------- */
  const up = (x) => Math.ceil(x - 1e-9);
  const upTo = (x, step) => Math.round(up(x / step) * step * 1e6) / 1e6;
  const pct = (n, p) => up(n * (1 + p / 100));
  const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
  const r2 = (x) => Math.round(x * 100) / 100;
  const ru = (x, d = 2) => Number(x).toLocaleString("ru-RU", { maximumFractionDigits: d });
  const count = (lens) => {
    const m = new Map();
    for (const l of lens) m.set(l, (m.get(l) || 0) + 1);
    return [...m].map(([L, n]) => ({ L, n })).sort((a, b) => b.L - a.L);
  };
  const planks = (len, N) => up((len / 2) * (1 + N.doborReserve / 100));
  const packUp = (n, pack) => up(n / pack) * pack;

  const item = (group, key, name, qty, unit, more = {}) => ({ group, key, name, qty, unit, ...more });
  /* Доборка: штуки по 2 м, погонные метры и м² = развёртка × длина планок */
  function dobor(list, N) {
    return list.filter((d) => d.len > 0).map((d) => {
      const pcs = planks(d.len, N);
      return item("Доборные элементы", "Доборные элементы", d.name, r2(pcs * 2 * d.unfold), "м²", { pcs, len: r2(d.len), unfold: d.unfold, id: d.name });
    });
  }
  const screws = (name, size, raw, N, pack, note) => {
    const calc = pct(raw, N.fixReserve);
    return item("Крепёж и уплотнение", `Саморез ${size}`, `${name}, ${size}`, packUp(calc, pack), "шт", { calc, note });
  };
  const PRELIM = "Цены предварительные. Окончательную цену и срок подтверждает отдел снабжения.";

  // Монтаж: площадь и длину берём без запаса на раскрой, цену за единицу вписывает менеджер
  const works = (list) => list.filter((x) => x[1] > 0).map(([name, qty, unit]) => item("Работы", name, name, r2(qty), unit));
  const doborLen = (items) => sum(items.filter((x) => x.group === "Доборные элементы"), (x) => x.len || 0);

  /* ---------- здание: общие размеры ---------- */
  // out: от линии, по которой дан размер, до наружной грани стены, м. Вылет кровли считаем от этой грани
  function building(b, out = 0) {
    const two = b.roof === "2", one = b.roof === "1", k = (b.slope || 0) / 100;
    const run = two ? b.W / 2 : b.W, rise = two || one ? run * k : 0;
    const slopeRaw = Math.hypot(run, rise), over = b.over || 0, sides = one ? 2 : 1;
    return {
      two, one, slopes: two ? 2 : one ? 1 : 0, rise, slopeRaw, out,
      slope: (run + sides * out) * Math.hypot(1, two || one ? k : 0) + over * sides, len: b.L + 2 * (out + over), over,
      deg: (Math.atan(k) * 180) / Math.PI, perim: 2 * (b.L + b.W),
      corners: one ? 4 * b.H + 2 * rise : 4 * b.H,
      wallArea: 2 * (b.L + b.W) * b.H + b.W * rise + (one ? b.L * rise : 0),
    };
  }
  /* Проёмы: окна и двери меньше 3 м² из площади не вычитаем */
  const opArea = (o) => (o.w * o.h) / 1e6;
  const bigArea = (ops) => sum(ops.filter((o) => opArea(o) >= 3), (o) => opArea(o) * o.n);
  const opPerim = (ops) => sum(ops, (o) => (o.n * (o.t === "Окно" ? 2 * (o.w + o.h) : o.w + 2 * o.h)) / 1000);

  /* Раздать проёмы по стенам и поставить их по центрам пролётов */
  function place(openings, walls, flags) {
    const by = Object.fromEntries(walls.map((w) => [w.code, []]));
    const sides = { "А": ["А"], "Б": ["Б"], "А+Б": ["А", "Б"], "Торцы": ["1", "2"], "Торец 1": ["1"], "Торец 2": ["2"] };
    for (const o of openings) {
      const to = sides[o.wall] || ["А"];
      for (let i = 0; i < o.n; i++) by[to[i % to.length]].push(o);
    }
    for (const w of walls) {
      const list = by[w.code].sort((a, b) => (b.t === "Ворота") - (a.t === "Ворота") || b.w - a.w);
      if (!list.length) continue;
      const g = w.grid;
      let slots = g.slice(1).map((x, i) => [g[i], x]);
      if (list.length > slots.length) {
        const L = g[g.length - 1] - g[0];
        slots = list.map((_, i) => [g[0] + (L * i) / list.length, g[0] + (L * (i + 1)) / list.length]);
      }
      const free = slots.map((_, i) => i);
      const groups = [list.filter((o) => o.t === "Ворота"), list.filter((o) => o.t !== "Ворота")];
      for (const grp of groups) {
        const pick = grp.map((_, i) => Math.floor(((i + 0.5) * free.length) / grp.length)).map((i) => free[i]);
        pick.forEach((s) => free.splice(free.indexOf(s), 1));
        grp.forEach((o, i) => {
          const [a, b] = slots[pick[i]], c = Math.round((a + b) / 2 / 10) * 10;
          const y0 = o.t === "Окно" ? o.sill || 0 : 0;
          const top = w.heightAt ? w.heightAt(c) : w.height;
          if (o.w > b - a) flags.push({ lvl: "err", where: `Стена ${w.code}`, t: `${o.t} шириной ${o.w} мм не помещается в пролёт ${Math.round(b - a)} мм` });
          if (y0 + o.h > top) flags.push({ lvl: "err", where: `Стена ${w.code}`, t: `${o.t}: верх на ${y0 + o.h} мм, а стена высотой ${Math.round(top)} мм` });
          w.openings.push({ type: o.t, x0: c - o.w / 2, x1: c + o.w / 2, y0, y1: y0 + o.h, label: `${o.t} ${o.w}×${o.h}` });
        });
      }
      w.openings.sort((a, b) => a.x0 - b.x0);
    }
  }
  const gridOf = (Lmm, stepMm) => {
    const n = Math.max(1, Math.round(Lmm / stepMm));
    return Array.from({ length: n + 1 }, (_, i) => Math.round((i * Lmm) / n));
  };

  /* ================= 1. СКЛАД ИЗ СЭНДВИЧ-ПАНЕЛЕЙ ================= */
  /* Подбор ширины: меньше отход по высоте; рядов = высота ÷ ширина, вверх */
  function pickWidth(H) {
    const v = [1000, 1190].map((w) => { const rows = up((H * 1000) / w); return { w, rows, waste: Math.round(rows * w - H * 1000) }; });
    return { list: v, best: v[1].waste < v[0].waste ? 1190 : 1000 };
  }
  const STEP_UP = [50, 80, 100, 120, 150, 200, 250];
  const thicker = (t) => STEP_UP[Math.min(STEP_UP.length - 1, STEP_UP.indexOf(+t) + 1)];

  function panelProject(st, N) {
    const { b, pan } = st, flags = [], t = +pan.t;
    const half = b.from === "edge" ? 0 : (b.col || 0) / 2, B = building(b, (half + t) / 1000);
    const width = pan.width === "auto" ? pickWidth(b.H).best : +pan.width;
    const P = Core.clone(Core.DEFAULTS);
    Object.assign(P.panel, { thickness: t, width, core: pan.core === "ПИР" ? "PIR" : pan.core, outer: pan.outer, inner: pan.inner, orient: pan.orient, metal: +pan.metal || 0.5, maxL: 12000, gap: N.foam, gapEach: true, partThickness: t, spanWarn: 6500 });
    // Скат длиннее 12 м по умолчанию закрываем одним листом, длину согласуют с заводом. По выбору менеджера или сверх roofOne делим на ряды до 12 м.
    const slopeLen = upTo(B.slope, 0.1), whole = !pan.roofSplit && slopeLen <= N.roofOne;
    Object.assign(P.roof, { thickness: +pan.rt, width: 1000, outer: pan.router || pan.outer, inner: pan.inner, overlap: N.roofOverlap, eave: 0, maxL: whole ? Math.max(12000, N.roofOne * 1000) : 12000, minDeg: 2.8 });
    // Длина самореза: толщина панели + 40 мм на стену, + 80 мм на кровлю (крепим в гребень волны)
    const longer = (add) => Object.fromEntries(STEP_UP.map((x) => [x, x + add]));
    P.screws = { ...P.screws, "Z-LOCK": longer(N.scrWallAdd), roof: longer(N.scrRoofAdd) };
    const L = Math.round(b.L * 1000), W = Math.round(b.W * 1000), H = Math.round(b.H * 1000), rise = Math.round(B.rise * 1000);
    // Угол: от середины колонны + половина колонны + толщина панели, от края колонны + толщина панели.
    // Продольные стены закрывают угол, торцевые упираются в них и толщину не получают.
    const offA = half + t, offB = half;
    const step = Math.round(b.step * 1000), gl = gridOf(L, step), gw = gridOf(W, Math.round((b.fw || b.step) * 1000));
    const mk = (code, title, len, off, grid, h, gable) => ({
      code, title, kind: "ext", base: 0, x0: -off, x1: len + off, height: h, grid, gable, openings: [],
      axes: grid.map((x, i) => ({ x, name: String(i + 1) })), columns: grid, posts: [], jointAt: grid.slice(1, -1),
      heightAt: (x) => !gable ? h : h + (gable.type === "1" ? (gable.rise * x) / len : gable.rise * (1 - Math.abs(x - len / 2) / (len / 2))),
    });
    const gable = rise ? { rise, type: B.one ? "1" : "2" } : undefined;
    const walls = [mk("А", "Продольная стена А", L, offA, gl, H), mk("Б", "Продольная стена Б", L, offA, gl, H + (B.one ? rise : 0)), mk("1", "Торец 1", W, offB, gw, H, gable), mk("2", "Торец 2", W, offB, gw, H, gable)];
    place(st.ops, walls, flags);
    for (const w of walls) {
      // крайняя панель длиннее 12 м: стык посередине крайнего пролёта, под него нужна стойка
      const g = w.grid, extraPosts = [];
      if (pan.orient !== "vertical" && g[1] - g[0] - w.x0 - N.foam > P.panel.maxL) {
        const mids = [...new Set([Math.round((g[0] + g[1]) / 2), Math.round((g[g.length - 2] + g[g.length - 1]) / 2)])];
        extraPosts.push(...mids); w.jointAt = [...new Set([...w.jointAt, ...mids])].sort((x, y) => x - y);
        flags.push({ lvl: "warn", where: `Стена ${w.code}`, t: "крайняя панель вместе с углом длиннее 12 м: нужна стойка посередине крайнего пролёта" });
      }
      w.columns = w.columns.filter((c) => !w.openings.some((o) => c > o.x0 + 1 && c < o.x1 - 1));
      w.posts = [...new Set([...extraPosts, ...w.openings.flatMap((o) => [o.x0, o.x1])])].filter((x) => !w.columns.includes(x));
      delete w.heightAt; delete w.grid;
    }
    const roof = B.slopes && pan.roofOn ? { length: Math.round(B.len * 1000), slopes: B.slopes, slopeDeg: B.deg, purlinStep: Math.round((b.purlin || 1.5) * 1000), slopeLength: Math.round(slopeLen * 1000) } : null;
    const project = { name: st.name || `Склад ${ru(b.L)}×${ru(b.W)}×${ru(b.H)} м`, walls, roof, corners: 4, notes: ["Проект передан из калькулятора менеджера. Стойки у проёмов приняты предусмотренными в каркасе."] };
    return { project, P, B, width, flags, slopeLen };
  }

  function calcPanel(st, N) {
    const { b, pan, ext } = st, m = panelProject(st, N), { B, P, width, flags } = m;
    P.spare = { wall: N.wallReserve, roof: N.roofReserve };
    const core = Core.compute(m.project, P), items = [], notes = [];
    const seen = new Set();
    for (const f of core.flags) {
      if (f.wall === "Логистика" && /длинномер/.test(f.t)) continue; // своё замечание о длине кровельной панели ниже
      const t = f.t.replace(/ряд \d+, x [^:]+: /, "").replace(/ \(вкладка[^)]*\)/, ""), id = f.wall + t;
      if (!seen.has(id)) { seen.add(id); flags.push({ lvl: f.lvl, where: /^[АБ12]$/.test(f.wall) ? `Стена ${f.wall}` : f.wall, t }); }
    }
    if (B.slopes && b.slope < 5) flags.push({ lvl: "err", where: "Кровля", t: "уклон меньше 5 %: кровельные панели не кладут" });

    const metal = ru(+pan.metal), skin = `снаружи ${ral(P.panel.outer)} ${metal} мм, внутри ${ral(pan.inner)} ${metal} мм`;
    const group = (kind) => core.order.filter((o) => o.kind === kind);
    const lens = (list) => count(list.flatMap((o) => Array(o.n).fill(o.L)));
    const wl = group("wall"), wn = sum(wl, (o) => o.n), wA = sum(wl, (o) => o.area);
    const wExtra = pct(wn, N.wallReserve) - wn, stepMm = Math.round(b.step * 1000);
    const wallL = lens(wl);
    const wallArea = r2(sum(wallL, (x) => x.L * x.n) * width / 1e6);
    items.push(item("Панели", `Стена ${pan.core} ${pan.t} мм (${width})`, `Стеновая панель ТСП ${width}, ${pan.t} мм, ${CORE[pan.core]}`, wallArea, "м²", { pcs: wn, lens: wallL, note: skin, deal: `ТСП ${width}, ${pan.t} мм, ${pan.core} | ${skin}` }));
    // Запас панелей идёт своей строкой, чтобы площадь по раскладке была видна отдельно
    const spare = (n, L, w, p) => { if (!n) return 0; const src = items[items.length - 1], q = r2((n * L * w) / 1e6); items.push({ ...src, name: `${src.name}, запас ${ru(p)} %`, qty: q, pcs: n, lens: [{ L, n }], note: "сверх раскладки, самой длинной панелью", deal: `${src.deal} | запас ${ru(p)} %` }); return q; };
    const wallSpare = spare(wExtra, wallL[0].L, width, N.wallReserve);
    let roofArea = 0, roofPcs = 0, roofSpare = 0, roofExtra = 0;
    if (core.roof) {
      const rl = group("roof"), n = sum(rl, (o) => o.n), extra = pct(n, N.roofReserve) - n, ll = lens(rl);
      roofPcs = n; roofExtra = extra; roofArea = r2(sum(ll, (x) => x.L * x.n) / 1000);
      items.push(item("Панели", `Кровля ${pan.core} ${pan.rt} мм`, `Кровельная панель К 1000, ${pan.rt} мм, ${CORE[pan.core]}`, roofArea, "м²", { pcs: roofPcs, lens: ll, note: `снаружи ${ral(P.roof.outer)} ${metal} мм, внутри ${ral(pan.inner)} ${metal} мм`, deal: `К 1000, ${pan.rt} мм, ${pan.core} | снаружи ${ral(P.roof.outer)} ${metal} мм, внутри ${ral(pan.inner)} ${metal} мм` }));
      roofSpare = spare(extra, ll[0].L, 1000, N.roofReserve);
      const k = core.roof.k, one = `${ru(core.roof.S / 1000)} м`, truck = P.truck.L + P.truck.overhang;
      if (k === 1 && core.roof.S > 12000) flags.push({ lvl: "warn", where: "Кровля", t: `панель ${one} одним листом длиннее 12 м: согласуйте длину с заводом и перевозку${core.roof.S > truck ? ", в обычную еврофуру она не входит, нужен длинномер" : ""}` });
      if (k > 1) flags.push({ lvl: "warn", where: "Кровля", t: `скат ${one} закрыт в несколько рядов (${k}), нахлёст ${ru(N.roofOverlap)} мм` });
    }

    // проверка по площади из памятки
    const net = B.wallArea - bigArea(st.ops), one = (stepMm * width) / 1e6;
    const checkN = up((net * (1 + N.wallCheck / 100)) / one), check = r2(checkN * one);
    const diff = (wA / check - 1) * 100;

    if (diff > 8) flags.push({ lvl: "warn", where: "Отход", t: `панелей на ${ru(diff, 0)} % больше, чем по площади с запасом: отход по высоте и у проёмов. Попробуйте другую ширину или высоту стены` });
    const D = [];
    if (ext.dobor) {
      D.push({ name: "Угловой нащельник", len: B.corners, unfold: UNFOLD.corner }, { name: "Обрамление проёмов", len: opPerim(st.ops), unfold: UNFOLD.frame }, { name: "Цокольная планка", len: B.perim, unfold: UNFOLD.plinth });
      if (core.roof) D.push({ name: "Конёк", len: B.two ? B.len : 0, unfold: UNFOLD.ridge }, { name: "Карнизная планка", len: B.len * B.slopes, unfold: UNFOLD.eave }, { name: "Торцевая планка", len: B.slope * 2 * B.slopes, unfold: UNFOLD.verge });
      else D.push({ name: "Крышка парапета", len: B.perim, unfold: UNFOLD.parapet });
      items.push(...dobor(D, N));
    }
    if (ext.fix) {
      const size = (kind) => `5,5/6,3×${kind === "roof" ? P.screws.roof[pan.rt] : P.screws["Z-LOCK"][pan.t]}`;
      items.push(screws("Саморез для стеновых панелей", size("wall"), wallArea * N.scrWall, N, 100, `${N.scrWall} шт/м², толщина + ${ru(N.scrWallAdd)} мм`));
      if (core.roof) items.push(screws("Саморез для кровельных панелей", size("roof"), roofArea * N.scrRoof, N, 100, `${N.scrRoof} шт/м², в гребень, толщина + ${ru(N.scrRoofAdd)} мм`));
      if (ext.dobor) items.push(screws("Саморез для доборных элементов", "4,8×19", sum(D, (d) => d.len) * N.scrDobor, N, 250, `${N.scrDobor} шт/п.м.`));
      if (core.roof) {
        const tape = ((B.two ? B.len : 0) + B.len * B.slopes) * (1 + N.fixReserve / 100);
        items.push(item("Крепёж и уплотнение", "Лента бутиловая", "Лента бутиловая", up(tape), "п.м.", { note: "конёк и карнизы" }));
        items.push(item("Крепёж и уплотнение", "Герметик 280 мл", "Герметик, туба 280 мл", up(tape / N.sealTube), "шт", { note: "по линиям конька и карнизов, замки панелей отдельно" }));
      }
    }
    if (ext.delivery) items.push(item("Доставка", "Доставка", "Доставка (без разгрузки)", core.totals.trucks, "маш.", { note: `${P.truck.name}, число машин предварительное` }));
    if (ext.mount) items.push(...works([["Монтаж стеновых панелей", wA, "м²"], ["Монтаж кровельных панелей", core.roof ? sum(group("roof"), (o) => o.area) : 0, "м²"], ["Монтаж доборных элементов", doborLen(items), "п.м."]]));
    if (ext.fix) notes.push("Если самореза нужной длины нет в прайсе, берём следующую большую.");
    if (wallArea + wallSpare + roofArea + roofSpare < 100) flags.push({ lvl: "warn", where: "Объём", t: "заказ меньше 100 м²: возможна доплата за малый объём, уточните у снабжения" });
    if (b.slopeUnknown && B.slopes) notes.push(`Уклон кровли принят ${ru(b.slope)} %.`);
    if (b.stepUnknown) notes.push(`Шаг колонн принят ${ru(b.step)} м, раскладку уточним по проекту КМ.`);
    if (pan.fireUnknown) notes.push("Пожарные требования не предоставлены, утеплитель нужно подтвердить у проектировщика.");
    return {
      kind: "panel", items, flags, notes, core, P, project: m.project, B, width, slopeLen: core.roof ? m.slopeLen : 0, pick: pickWidth(b.H), kg: core.totals.shipKg, trucks: core.totals.trucks,
      check: { net: r2(net), area: check, pcs: checkN, layout: r2(wA), diff },
      key: [["Стены", `${ru(wallArea + wallSpare, 1)} м²`, `${wn + wExtra} шт${wExtra ? " с запасом" : ""}`], core.roof && ["Кровля", `${ru(roofArea + roofSpare, 1)} м²`, `${roofPcs + roofExtra} шт${roofSpare ? " с запасом" : ""}`], ["Машин примерно", String(core.totals.trucks), `${ru(core.totals.shipKg / 1000, 1)} т`]].filter(Boolean),
    };
  }
  const CORE = { "МВ": "минвата", "ППС": "пенополистирол", "ПИР": "ПИР" };
  const ral = (c) => (/^\d/.test(c) ? "RAL " + c : c);
  
  /* ================= 2. ПРОФЛИСТ НА ЗДАНИЕ ================= */
  const kgM = (metal) => 7.85 * metal * 1.25; // лист катают из полосы 1250 мм
  function delivery(kg, N) { return Math.max(1, up(kg / N.truckKg)); }

  /* Запас: один лист самой большой длины, остальные самой ходовой */
  function reserveLens(lens, p) {
    const n = lens.length, extra = pct(n, p) - n;
    if (!extra) return [];
    const c = count(lens), most = c.reduce((a, b) => (b.n > a.n ? b : a)).L;
    return [c[0].L, ...Array(extra - 1).fill(most)];
  }
  function sheetRoof(len, slope, slopes, mark, N) {
    const S = SHEETS[mark], one = up(slope * 100) / 100, n = up(len / S.work);
    const rows = one > 12 ? up((slope - N.sheetOverlap / 1000) / (12 - N.sheetOverlap / 1000)) : 1;
    const L = rows === 1 ? one : up(((slope + (rows - 1) * N.sheetOverlap / 1000) / rows) * 100) / 100;
    return { n, rows, L, lens: Array(n * slopes * rows).fill(L) };
  }
  /* Лист стоит вертикально. Проёмы от 3 м² сдвигаем к стыку листов, над ними короткие листы */
  function sheetWalls(st, B, mark, N, flags) {
    const S = SHEETS[mark], { b } = st, w = S.work, lens = [];
    const L = b.L * 1000, W = b.W * 1000, H = b.H, k = B.slopes ? b.slope / 100 : 0;
    const gable = B.two ? (x) => H + k * Math.min(x, b.W - x) : B.one ? (x) => H + k * x : () => H;
    const peak = B.two ? b.W / 2 : b.W;
    const walls = [["А", b.L, () => H], ["Б", b.L, () => H + (B.one ? B.rise : 0)], ["1", b.W, gable], ["2", b.W, gable]].map(([code, len, h]) => ({ code, len, h, grid: gridOf(len * 1000, Math.round((b.step || 6) * 1000)), openings: [], height: H * 1000, heightAt: (x) => h(x / 1000) * 1000 }));
    place(st.ops, walls, flags);
    for (const wl of walls) {
      const big = wl.openings.filter((o) => ((o.x1 - o.x0) * (o.y1 - o.y0)) / 1e6 >= 3).map((o) => { const a = Math.round(o.x0 / 1000 / w) * w; return { a, b: a + (o.x1 - o.x0) / 1000, y0: o.y0 / 1000, y1: o.y1 / 1000 }; });
      const n = up(wl.len / w); wl.sheets = [];
      for (let i = 0; i < n; i++) {
        const x0 = i * w, x1 = Math.min(wl.len, x0 + w);
        let top = Math.max(wl.h(x0), wl.h(x1)); if (x0 < peak && x1 > peak && B.two && wl.h === gable) top = wl.h(peak);
        top = r2(up(top * 100 - 1e-6) / 100);
        const o = big.find((q) => q.a <= x0 + 1e-6 && q.b >= x0 + w - 1e-6);
        const parts = o ? [top - o.y1, o.y0].filter((x) => x > 0.05).map(r2) : [top];
        for (const p of parts) {
          if (p > 12) { const k = up((p - 0.2) / 11.8), one = up(((p + (k - 1) * 0.2) / k) * 100) / 100; lens.push(...Array(k).fill(one)); } else lens.push(p);
        }
        wl.sheets.push({ x0, x1, parts, open: o });
      }
      if (H > 12) flags.push({ lvl: "warn", where: `Стена ${wl.code}`, t: "выше 12 м: два ряда листов, стык на ригеле, нахлёст по проекту (принято 200 мм)" });
    }
    return { lens, walls };
  }
  function sheetItem(role, mark, st, lens, extra) {
    const S = SHEETS[mark], all = [...lens, ...extra], m = r2(sum(all));
    const color = ral(st.sh.color);
    return item("Профлист", `Профлист ${mark} ${ru(+st.sh[role === "roof" ? "rmetal" : "metal"])} мм ${/^\d/.test(st.sh.color) ? "RAL" : "ОЦ"}`, `Профлист ${mark}, ${role === "roof" ? "кровля" : role === "wall" ? "стены" : "забор"}`, r2(m * S.full), "м²", {
      pcs: all.length, base: lens.length, meters: m, lens: count(all).map((x) => ({ L: Math.round(x.L * 1000), n: x.n })), note: `${ru(+st.sh[role === "roof" ? "rmetal" : "metal"])} мм, ${color}`,
      deal: `Профлист ${mark}, ${ru(+st.sh[role === "roof" ? "rmetal" : "metal"])} мм, ${color}`,
    });
  }
  function calcSheet(st, N) {
    const { b, sh, ext } = st, B = building(b), items = [], flags = [], notes = [], D = [], fix = [];
    let kg = 0, walls = null, roof = null;
    if (sh.roofOn && B.slopes) {
      const S = SHEETS[sh.roofMark]; roof = sheetRoof(B.len, B.slope, B.slopes, sh.roofMark, N);
      const it = sheetItem("roof", sh.roofMark, st, roof.lens, reserveLens(roof.lens, N.sheetReserve)); items.push(it); kg += it.meters * kgM(+sh.rmetal);
      D.push({ name: "Конёк", len: B.two ? B.len : 0, unfold: UNFOLD.ridge }, { name: "Карнизная планка", len: B.len * B.slopes, unfold: UNFOLD.eave }, { name: "Торцевая планка", len: up(B.slope * 100) / 100 * 2 * B.slopes, unfold: UNFOLD.verge });
      if (S.high) {
        const Lt = up(B.slope * 100) / 100, purl = up(Lt / (b.purlin || 1.5)) + 1, waves = Math.round(S.work / S.wave), total = roof.n * B.slopes;
        fix.push(screws("Саморез к прогонам", "5,5×25", total * (waves + (purl - 1) * up(waves / 2)), N, 250, `${purl} прогонов на скат, на карнизе в каждую волну`));
        fix.push(screws("Саморез на стыки листов", "4,8×19", (roof.n - 1) * B.slopes * up(Lt / 0.5), N, 250, "шаг 500 мм"));
        flags.push({ lvl: "warn", where: "Кровля", t: "марку и толщину высокой волны под пролёт и снег берут из проекта" });
        if (+sh.rmetal < 0.7) flags.push({ lvl: "warn", where: "Кровля", t: `${sh.roofMark}: обычная толщина металла 0,7–0,9 мм` });
      } else {
        fix.push(screws("Саморез кровельный", "5,5×25", B.len * up(B.slope * 100) / 100 * B.slopes * 8, N, 250, "8 шт/м²; к дереву 4,8×35"));
        if (+sh.rmetal < 0.5) flags.push({ lvl: "warn", where: "Кровля", t: "для кровли нужен металл от 0,5 мм" });
        notes.push("Обрешётка под кровельный профлист: шаг 500 мм.");
      }
      if (b.slope >= 20 && b.slope < 21.2) flags.push({ lvl: "warn", where: "Кровля", t: "уклон на границе допустимого (20 % это 11,3°): стыки листов герметизируют" });
      if (b.slope < 20) flags.push({ lvl: "err", where: "Кровля", t: "уклон меньше 20 % (около 12°): для профлиста нужна дополнительная гидроизоляция, решение согласуйте с проектировщиком" });
      if (roof.rows > 1) flags.push({ lvl: "warn", where: "Кровля", t: `скат длиннее 12 м: рядов ${roof.rows}, нахлёст ${N.sheetOverlap} мм` });
      if (ext.fix && B.two) fix.push(item("Крепёж и уплотнение", "Уплотнитель под конёк", "Уплотнитель под конёк", up(B.len * 2), "п.м.", { note: `под профиль ${sh.roofMark}` }));
    }
    if (sh.wallOn) {
      const S = SHEETS[sh.wallMark]; walls = sheetWalls(st, B, sh.wallMark, N, flags);
      const it = sheetItem("wall", sh.wallMark, st, walls.lens, reserveLens(walls.lens, N.sheetReserve)); items.push(it); kg += it.meters * kgM(+sh.metal);
      const rig = up(b.H / (b.rigel || 1.5)) + 1, waves = Math.round(S.work / S.wave);
      fix.push(screws("Саморез стеновой", "5,5×19", walls.lens.length * rig * up(waves / 2), N, 250, `${rig} ригелей, через одну волну`));
      D.push({ name: "Угловая планка", len: B.corners, unfold: UNFOLD.corner }, { name: "Цокольная планка", len: B.perim, unfold: UNFOLD.plinth }, { name: "Обрамление проёмов", len: opPerim(st.ops), unfold: UNFOLD.frame });
    }
    if (!items.length) flags.push({ lvl: "err", where: "Материал", t: "выберите кровлю или стены" });
    if (ext.dobor) items.push(...dobor(D, N));
    if (ext.fix) {
      if (ext.dobor) fix.push(screws("Саморез для доборных элементов", "4,8×19", sum(D, (d) => d.len) * N.scrDobor, N, 250, `${N.scrDobor} шт/п.м.`));
      items.push(...fix);
    }
    const trucks = delivery(kg, N);
    if (ext.delivery) items.push(item("Доставка", "Доставка", "Доставка (без разгрузки)", trucks, "маш.", { note: "число машин предварительное, по массе листа" }));
    if (b.slopeUnknown && sh.roofOn && B.slopes) notes.push(`Уклон кровли принят ${ru(b.slope)} %, его нужно уточнить до заказа.`);
    const net = r2(B.wallArea - bigArea(st.ops));
    if (ext.mount) items.push(...works([["Монтаж профлиста на кровлю", roof ? B.len * B.slope * B.slopes : 0, "м²"], ["Монтаж профлиста на стены", walls ? net : 0, "м²"], ["Монтаж доборных элементов", doborLen(items), "п.м."]]));
    return { kind: "sheet", items, flags, notes, B, roof, walls, kg, trucks, net, key: [...items.filter((x) => x.group === "Профлист").map((x) => [x.name.split(", ")[1].replace(/^./, (c) => c.toUpperCase()), `${ru(x.qty, 1)} м²`, `${x.pcs} шт`]), ["Масса листа", `${ru(kg / 1000, 1)} т`, `машин: ${trucks}`]] };
  }

  /* ================= 3. ЗАБОР ================= */
  const fenceMark = (h) => (h <= 2 ? "С-8" : h <= 2.5 ? "МП-20 (С-20)" : "С-21");
  function calcFence(st, N) {
    const { f, sh, ext } = st, items = [], flags = [], notes = [];
    const mark = f.mark === "auto" ? fenceMark(f.h) : f.mark, S = SHEETS[mark];
    const sides = (f.sides || []).filter((x) => x > 0);
    const cut = f.gates * f.gateW + f.wickets * f.wicketW, len = sides.length ? r2(sum(sides)) : r2(f.len - cut);
    if (len <= 0) flags.push({ lvl: "err", where: "Размеры", t: "ворота и калитки длиннее забора" });
    const L = Math.max(0, len), two = f.two ? 2 : 1;
    const base = (sides.length ? sum(sides, (x) => up(x / S.work)) : up(L / S.work)) * two;
    const lens = Array(base).fill(f.h), extra = reserveLens(lens, N.sheetReserve);
    const it = sheetItem("fence", mark, { sh }, lens, extra); items.push(it);
    const rows = f.h > 2.2 ? 3 : 2, gatePosts = (f.gates + f.wickets) * 2, line = up(L / f.step) + 1, corners = Math.min(f.corners || 0, line);
    const postL = upTo(f.h + f.deep, 0.5), posts = line + gatePosts, laps = up(((L * rows) / 6) * 1.1);
    if (ext.frame) {
      const g = "Каркас", lag = f.h <= 2 ? "40×20" : f.h <= 2.5 ? "40×25" : "60×30";
      items.push(item(g, "Столб 60×60", "Столб рядовой 60×60", line - corners, "шт", { note: `длина ${ru(postL)} м` }));
      if (corners) items.push(item(g, "Столб 80×80", "Столб угловой 80×80", corners, "шт", { note: `длина ${ru(postL)} м` }));
      if (gatePosts) items.push(item(g, "Столб 80×80", "Столб у ворот и калитки 80×80", gatePosts, "шт", { note: `длина ${ru(postL)} м` }));
      items.push(item(g, `Лага ${lag}`, `Лага ${lag}, 6 м`, laps, "шт", { note: `${rows} ряда` }));
    }
    if (ext.fix) items.push(screws("Саморез для профлиста", "5,5×19", it.pcs * (f.h > 2.2 ? 15 : 10), N, 250, `${f.h > 2.2 ? 15 : 10} шт на лист`));
    if (ext.dobor) items.push(...dobor([{ name: "П-планка на верх забора", len: L * 1, unfold: 0.12 }], N));
    const kg = it.meters * kgM(+sh.metal), trucks = delivery(kg, N);
    if (ext.delivery) items.push(item("Доставка", "Доставка", "Доставка (без разгрузки)", trucks, "маш.", { note: "число машин предварительное, по массе листа" }));
    if (+sh.metal < 0.45) flags.push({ lvl: "warn", where: "Материал", t: "0,35–0,40 мм подходит для временного забора, для дома берут 0,45–0,50 мм" });
    if (ext.mount) items.push(...works([["Монтаж забора", L, "п.м."]]));
    if (!sides.length) notes.push("Количество листов посчитано по общей длине. По плану участка с размерами сторон листов может стать больше.");
    if (gatePosts) notes.push("Полотна ворот и калитки в расчёт не входят.");
    return { kind: "fence", items, flags, notes, len: L, mark, rows, posts, line, laps, postL, kg, trucks, key: [["Профлист", `${ru(it.qty, 1)} м²`, `${it.pcs} листов`], ["Столбы", `${posts} шт`, `длина ${ru(postL)} м`], ["Лаги", `${laps} шт`, "по 6 м"]] };
  }

  /* ================= 4. КРОВЛЯ ЧАСТНОГО ДОМА ================= */
  /* Раскладка на трапецию или треугольник: длина листа по его высокой точке */
  function hipLay(width, work, cap, k) {
    const n = up(width / work), off = (n * work - width) / 2, o = [], c = width / 2;
    for (let i = 0; i < n; i++) {
      const x0 = i * work - off, x1 = x0 + work;
      const h = Math.min(x0 < c && c < x1 ? c : Math.max(Math.min(x0, width - x0), Math.min(x1, width - x1)), cap);
      o.push(Math.max(0.5, up((h * k + 0.05) * 100) / 100));
    }
    return o;
  }
  function gutters(sides, height, corners, slopeArea, N) {
    const q = sides.map((x) => up(x / 3)), hd = sides.map((x) => up(x / 0.5) + 1);
    const v = sides.map((x, i) => Math.max(up(x / 10), up(slopeArea[i] / N.pipeArea))), pi = sum(v), pipe = Math.max(0.5, height - 0.3);
    return { gutter: sum(q), joint: sum(q, (x) => x - 1) + 2 * corners, holder: sum(hd), cap: corners ? 0 : 2 * sides.length, corner: corners, funnel: pi, knee: 2 * pi, link: pi, pipe: pi * up(pipe / 3), pipeHolder: pi * (up(pipe) + up(pipe / 3) - 1), drain: pi };
  }
  function calcHouse(st, N) {
    const { h, ext } = st, items = [], flags = [], notes = [], T = TILES[h.mark];
    let A = h.L, W = h.W; if (h.form === "hip" && A < W) [A, W] = [W, A];
    const a = (h.deg * Math.PI) / 180, k = 1 / Math.cos(a), sv = h.over;
    const L = A + 2 * sv, half = h.form === "one" ? W + 2 * sv : W / 2 + sv, s0 = half * k, S = up((s0 + 0.05) * 100) / 100;
    const slopes = h.form === "one" ? 1 : 2, width = W + 2 * sv, area = L * width * k;
    // длина одного места раскладки → один или несколько листов
    const step = h.step / 1000, ovS = N.sheetOverlap / 1000, ovT = N.tileOverlap / 1000;
    const split = (l) => {
      if (l <= T.maxL) return [l];
      if (T.sheet) { const n = up((l - ovS) / (T.maxL - ovS)); return Array(n).fill(up(((l + (n - 1) * ovS) / n) * 100) / 100); }
      const parts = up((l - ovT) / (T.maxL - ovT)), out = []; let rest = l;
      for (let i = parts; i > 1; i--) { const low = up(rest / i / step) * step; out.push(r2(low + ovT)); rest -= low; }
      out.push(r2(rest)); return out;
    };
    let places, hipLen = 0, ridge, eaves, ends;
    if (h.form === "hip") {
      const tr = hipLay(L, T.work, half, k), vl = hipLay(width, T.work, half, k);
      places = [...tr, ...tr, ...vl, ...vl]; hipLen = half * Math.sqrt(2 + Math.tan(a) ** 2); ridge = L - width; eaves = [L, L, width, width]; ends = 0;
    } else { places = Array(up(L / T.work) * slopes).fill(S); ridge = L; eaves = Array(slopes).fill(L); ends = 2 * slopes; }
    const lens = places.flatMap(split), extraPlaces = pct(places.length, N.tileReserve) - places.length;
    const extra = Array(extraPlaces).fill(Math.max(...places)).flatMap(split);
    const all = [...lens, ...extra], m = r2(sum(all));
    items.push(item("Кровельный лист", `${T.sheet ? "Профлист МП-20 (С-20)" : "Металлочерепица " + h.mark} ${ru(+h.metal)} мм ${/^\d/.test(h.color) ? "RAL" : "ОЦ"}`, T.sheet ? "Профлист МП-20, исполнение R" : `Металлочерепица ${h.mark}, шаг ${h.step} мм`, r2(m * T.full), "м²", { pcs: all.length, base: lens.length, meters: m, lens: count(all).map((x) => ({ L: Math.round(x.L * 1000), n: x.n })), note: `${ru(+h.metal)} мм, ${ral(h.color)}`, deal: `${T.sheet ? "Профлист МП-20 (С-20)" : `Металлочерепица ${h.mark}, шаг ${h.step} мм`}, ${ru(+h.metal)} мм, ${ral(h.color)}` }));

    const eaveSum = sum(eaves), tor = ends * S, chP = sum(h.chimneys || [], (c) => c.n * ((2 * (c.a + c.b)) / 100 + 0.6)) + (h.wallJoint ? h.wallJoint : 0);
    if (ext.dobor) {
      const D = h.form === "hip"
        ? [{ name: "Конёк плоский 150×150", len: ridge, unfold: 0.3 }, { name: "Конёк на рёбра 150×150", len: 4 * hipLen, unfold: 0.3 }]
        : h.form === "one" ? [{ name: "Конёк односкатный 185×185", len: ridge, unfold: 0.37 }] : [{ name: "Конёк плоский 150×150", len: ridge, unfold: 0.3 }];
      D.push({ name: "Карнизная планка 100×69", len: eaveSum, unfold: 0.169 }, { name: "Капельник 79×55", len: eaveSum, unfold: 0.134 }, { name: "Торцевая планка 95×120", len: tor, unfold: 0.215 }, { name: "Примыкание нижнее 250×122", len: chP, unfold: 0.372 }, { name: "Примыкание верхнее 250×147", len: chP, unfold: 0.397 });
      items.push(...dobor(D, N));
      if (h.form === "hip" && ridge > 0) items.push(item("Доборные элементы", "Y-тройник конька", "Y-образный тройник конька", 2, "шт"));
    }
    if (ext.fix) {
      const rl = ridge + 4 * hipLen, sidesN = h.form === "one" ? 1 : 2;
      items.push(screws("Саморез кровельный, листы", "4,8×35", area * N.scrHouse, N, 250, `${N.scrHouse} шт/м²`));
      items.push(screws("Саморез на конёк и торцы", "4,8×70", sidesN * up(rl / (2 * T.wave)) + tor / 0.5, N, 250, "конёк через одну волну, торцы через 500 мм"));
      if (tor) items.push(screws("Саморез на торцы сбоку", "4,8×35", tor / 0.5, N, 250, "шаг 500 мм"));
      items.push(screws("Саморез оцинкованный, карниз", "4,2×16", eaveSum / 0.3, N, 250, "шаг 300 мм"));
      items.push(item("Крепёж и уплотнение", "Уплотнитель под конёк", "Уплотнитель под конёк", up(rl * sidesN), "п.м.", { note: `под профиль ${h.mark}` }));
    }
    let snowRows = 0;
    if (ext.snow) {
      const row = SNOW.find((r) => r[0] >= h.deg - 1e-9), v = row ? row[1][h.snow - 1] : 0;
      if (!v) flags.push({ lvl: "warn", where: "Снегозадержатели", t: "для этого уклона и снегового района решение даёт завод" });
      else { snowRows = up(s0 / v); items.push(item("Безопасность кровли", "Снегозадержатель СЗТ-150, п.м.", "Снегозадержатель трубчатый СЗТ-150", r2(snowRows * eaveSum), "п.м.", { note: `рядов на скат: ${snowRows}` })); }
    }
    let g = null;
    if (ext.gutter) {
      const slopeA = h.form === "hip" ? [((L + ridge) / 2) * s0, ((L + ridge) / 2) * s0, (width * s0) / 2, (width * s0) / 2] : eaves.map(() => s0 * L);
      g = gutters(eaves, h.height, h.form === "hip" ? 4 : 0, slopeA, N);
      const add = (n, q, note) => q && items.push(item("Водосток 125/90", n, n, q, "шт", { note }));
      add("Жёлоб 3 м", g.gutter); add("Держатель жёлоба", g.holder); add("Соединитель жёлоба", g.joint); add("Угол жёлоба наружный 90°", g.corner); add("Заглушка жёлоба", g.cap);
      add("Воронка", g.funnel); add("Паук", g.funnel); add("Колено 60°", g.knee); add("Соединительная труба 1 м", g.link); add("Труба 3 м", g.pipe); add("Держатель трубы", g.pipeHolder); add("Колено сливное", g.drain);
    }
    const kg = m * kgM(+h.metal), trucks = delivery(kg, N);
    if (ext.delivery) items.push(item("Доставка", "Доставка", "Доставка (без разгрузки)", trucks, "маш.", { note: "число машин предварительное, по массе листа" }));
    if (ext.mount) items.push(...works([["Монтаж кровли дома", area, "м²"], ["Монтаж доборных элементов", doborLen(items), "п.м."], ["Монтаж водостока по карнизу", g ? sum(eaves) : 0, "п.м."]]));
    if (h.deg < 12) flags.push({ lvl: "err", where: "Уклон", t: T.sheet ? "меньше 12°: продольные и поперечные стыки герметизируют, решение согласуйте" : "меньше 12°: металлочерепицу не кладут" });
    if (T.banned) flags.push({ lvl: "warn", where: "Длина листа", t: `у марки ${h.mark} есть запретные длины, сверьте список с таблицей завода` });
    if (S > T.maxL) flags.push({ lvl: "warn", where: "Длина листа", t: `скат ${ru(S)} м длиннее листа ${ru(T.maxL)} м: листы в несколько рядов, нахлёст ${T.sheet ? N.sheetOverlap : N.tileOverlap} мм` });
    if (+h.metal < 0.5) flags.push({ lvl: "warn", where: "Материал", t: "для кровли нужен металл от 0,5 мм" });
    if ((h.chimneys || []).length) notes.push("Для трубы нужен «галстук» из плоского листа, его длину уточним по месту.");
    notes.push("Перед заказом листов нужен контрольный обмер стропил.");
    return { kind: "house", items, flags, notes, L, width, half, s0, S, k, area: r2(area), slopes, places, lens, extra, ridge, hipLen, eaves, snowRows, gutter: g, kg, trucks, key: [["Кровля", `${ru(items[0].qty, 1)} м²`, `${all.length} листов`], ["Площадь крыши", `${ru(area, 1)} м²`, `скат ${ru(s0)} м`], ["Лист", `${ru(S)} м`, "самый длинный"]] };
  }

  /* ================= 5. МЕТАЛЛОКОНСТРУКЦИИ ================= */
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const ROOF_KN = { panel: 0.3, sheet: 0.12 }, WALL_KN = { h: 0.25, v: 0.1, none: 0 };
  function calcMetal(st, N) {
    const { b, m, ext } = st, roof = m.att ? "1" : b.roof, mid = m.mid && !m.att, B = building({ ...b, roof, over: 0 }), items = [], flags = [], notes = [];
    const L = b.L * 1000, W = b.W * 1000, k = B.slopes ? b.slope / 100 : 0, gable = B.two ? (x) => b.H + k * Math.min(x, b.W - x) : B.one ? (x) => b.H + k * x : () => b.H;
    const walls = [["А", b.L, () => b.H], ["Б", b.L, () => b.H + (B.one ? B.rise : 0)], ["1", b.W, gable], ["2", b.W, gable]].map(([code, len, h]) => ({ code, len, grid: gridOf(len * 1000, Math.round((code < "А" ? b.fw : b.step) * 1000)), openings: [], height: b.H * 1000, heightAt: (x) => h(x / 1000) * 1000 }));
    place(st.ops, walls, flags);
    if (m.att && walls[1].openings.length) flags.push({ lvl: "err", where: "Стена Б", t: "здесь каркас примыкает к зданию, перенесите проёмы на другие стены" });
    // связи по колоннам ставим в пролёт без проёмов, ближайший к середине
    const nb = walls[0].grid.length - 1, busy = (i) => walls.slice(0, m.att ? 1 : 2).some((w) => { const g = w.grid, [a, z] = w.code === "Б" ? [g[nb] - g[nb - i], g[nb] - g[nb - i - 1]] : [g[i], g[i + 1]]; return w.openings.some((o) => { const [p, q] = w.code === "Б" ? [g[nb] - o.x1, g[nb] - o.x0] : [o.x0, o.x1]; return p < z && q > a; }); });
    const order0 = Array.from({ length: nb }, (_, i) => i).sort((x, y) => Math.abs(x - (nb - 1) / 2) - Math.abs(y - (nb - 1) / 2)), free = order0.find((i) => !busy(i)), braceBay = free ?? order0[0];
    if (free == null) flags.push({ lvl: "warn", where: "Связи", t: "проёмы заняли все пролёты: вертикальные связи делают портальными, это решает конструктор" });
    const gates = st.ops.filter((o) => o.t === "Ворота" && o.n > 0).map((o) => ({ w: o.w / 1000, h: o.h / 1000, n: o.n })), small = st.ops.filter((o) => o.t !== "Ворота" && o.n > 0).map((o) => ({ t: o.t, w: o.w / 1000, h: o.h / 1000, n: o.n }));
    const F = Steel.frame({ L: b.L, W: b.W, H: b.H, roof, slope: k, step: b.step, fw: b.fw, purlin: b.purlin, over: B.slopes ? b.over : 0, att: m.att, mid, snow: m.snow, wind: m.wind, terrain: m.terrain, mu: m.att ? 2 : 1, roofLoad: ROOF_KN[m.roofType] + (m.extra || 0) * 0.00981, wall: m.wallType, wallLoad: WALL_KN[m.wallType], rigel: b.rigel, steel: m.steel, colType: m.colType, purlinType: m.purlinType, bolted: m.bolted, depth: m.depth || 0, details: N.steelDetails, gates, small, rails: m.rails, fnd: m.fnd ? { d: m.fndD, depth: m.fndH } : null });
    flags.push(...F.flags);
    const T = (group, name, x, more) => items.push(item(group, "Металлоконструкции", name, r3(x / 1000), "т", { steel: true, ...more }));
    for (const x of F.parts) T(x.open ? "Обрамление проёмов" : "Каркас", `${x.name}, ${x.s.full}`, x.kg, { pcs: x.pcs, meters: r2(x.m), note: [x.one ? `длина ${ru(x.one)} м` : "", x.id === "tie" ? "" : m.steel].filter(Boolean).join(", ") });
    T("Детали и метизы", "Фасонки, фланцы, рёбра, столики", F.det, { note: `доля на узлы, ${ru(N.steelDetails)} % от ферм` });
    T("Детали и метизы", "Опорные плиты колонн", F.plate, { pcs: sum(F.bases, (x) => x.n), note: "плиты под колонны и стойки" });
    if (m.anchors) for (const a of F.anchors) items.push(item("Детали и метизы", `Анкерный блок М${a.d}`, `Анкерный блок М${a.d}`, a.sets, "шт", { note: `болтов ${a.n}, длина около ${ru(a.l, 1)} м, всего ${ru(a.kg, 0)} кг` }));
    items.push(item("Детали и метизы", "Болты, гайки, шайбы", "Болты, гайки, шайбы", up(F.bolts), "кг", { note: m.bolted ? "все соединения на болтах" : "прогоны на сварке" }));
    if (F.fnd) { items.push(item("Фундамент", "Бетон для свай", "Бетон для буронабивных свай", r2(F.fnd.m3), "м³", { note: `${F.fnd.n} свай, диаметр ${ru(m.fndD)} м, глубина ${ru(m.fndH)} м` }), item("Фундамент", "Арматура для свай", "Арматура для свай", r3(F.fnd.kg / 1000), "т", { note: "6 стержней Ø12, хомуты Ø6 через 200 мм" })); notes.push("Размеры свай заданы условно. Их определяют по геологии и нагрузкам на фундамент."); }
    if (m.works) {
      const w = [["Изготовление металлоконструкций", F.kg / 1000, "т"], ["Огрунтовка и окраска", F.paint, "м²"], ["Установка анкерных блоков", m.anchors ? sum(F.bases, (x) => x.n) : 0, "шт"], ["Монтаж металлоконструкций", F.kg / 1000, "т"], ["Сварка прогонов на монтаже", F.weldM, "м шва"], ["Бурение и бетонирование свай", F.fnd ? F.fnd.m3 : 0, "м³"]];
      for (const [name, q, u] of w) if (q > 0) items.push(item("Работы", name, name, u === "т" ? r3(q) : r2(q), u));
    }
    const trucks = Math.max(1, up(F.kg / (N.truckKg * 0.75)));
    if (ext.delivery) items.push(item("Доставка", "Доставка", "Доставка (без разгрузки)", trucks, "маш.", { note: "число машин предварительное, фермы занимают много места" }));
    if (F.shape.span > 12) flags.push({ lvl: "warn", where: "Фермы", t: "длиннее 12 м: перевозят частями, стык на фланцах в середине" });
    if (m.att) flags.push({ lvl: "warn", where: "Примыкание", t: "каркас опирается на существующее здание, его несущую способность проверяет конструктор. Снег у стены принят вдвое больше" });
    if (F.shape.span > 30) flags.push({ lvl: "warn", where: "Пролёт", t: "больше 30 м: упрощённый подбор грубее, закажите расчёт КМ" });
    const order = F.kg * (1 + N.steelWaste / 100), tons = `${ru(F.kg / 1000)} т`;
    notes.push(`Сечения подобраны предварительно: снеговой район ${ROMAN[m.snow]}, ветровой ${ROMAN[m.wind]}, сталь ${m.steel}. Подбор не заменяет раздел КМ и расчёт конструктора.`, "Краны, стеллажи на каркасе и сейсмика не учтены.");
    if (m.wallType === "h") notes.push("Стеновые ригели не нужны: сэндвич-панели лежат горизонтально и крепятся к колоннам.");
    if (b.slopeUnknown && B.slopes) notes.push(`Уклон кровли принят ${ru(b.slope)} %.`);
    if (b.stepUnknown) notes.push(`Шаг колонн принят ${ru(b.step)} м.`);
    return { kind: "metal", items, flags, notes, B, F, view: walls, roof, mid, att: m.att, braceBay, B2: { L: b.L, W: b.W, H: b.H }, kg: F.kg, trucks, order, sum: `Масса каркаса ${tons}, это ${ru(F.perM2, 0)} кг на м² здания. К закупке с запасом ${ru(N.steelWaste)} % на раскрой: ${ru(order / 1000)} т.`,
      key: [["Масса каркаса", tons, `с запасом ${ru(order / 1000)} т`], ["Металлоёмкость", `${ru(F.perM2, 0)} кг/м²`, `площадь ${ru(F.area)} м²`], ["До низа фермы", `${ru(F.clear)} м`, `ферма ${ru(F.shape.mid)} м`]] };
  }
  const ROMAN = { "1а": "Iа", 1: "I", 2: "II", 3: "III", 4: "IV", 5: "V", 6: "VI", 7: "VII", 8: "VIII" };

  /* Текст для сделки в Битрикс24: раскладка «длина × шт» в мм и остальные позиции количеством */
  function amount(x) {
    return [x.pcs && x.unit !== "шт" ? `${ru(x.pcs)} шт${x.unfold ? " по 2 м" : ""}` : "", x.steel && x.meters ? `${ru(x.meters, 1)} м` : "", `${ru(x.qty, x.unit === "т" ? 3 : 2)} ${x.unit}`].filter(Boolean).join(", ");
  }
  function layoutText(rows) {
    return rows.filter((x) => x.deal).map((x) => [x.deal, ...x.lens.map((l) => `${l.L} × ${l.n}`), `Итого: ${amount(x)}`].join("\n")).join("\n\n");
  }
  function volumeText(d) {
    const rest = d.rows.filter((x) => !x.deal), out = [[d.title, ...d.facts].join("\n"), layoutText(d.rows)];
    for (const g of new Set(rest.map((x) => x.group))) out.push([`${g}:`, ...rest.filter((x) => x.group === g).map((x) => `${x.name}: ${amount(x)}`)].join("\n"));
    const notes = [...d.notes, ...(d.terms || "").split("\n").filter((x) => x.trim())];
    if (notes.length) out.push(["Примечания:", ...notes].join("\n"));
    return out.filter(Boolean).join("\n\n");
  }

  function calc(st, norms) {
    const N = { ...NORMS, ...norms };
    const r = { panel: calcPanel, sheet: calcSheet, fence: calcFence, house: calcHouse, metal: calcMetal }[st.kind](st, N);
    r.notes.push(PRELIM);
    r.items.forEach((x, i) => { x.id = `${x.group}|${x.name}`; x.i = i; });
    return r;
  }
  return { NORMS, SHEETS, TILES, PRELIM, amount, layoutText, volumeText, calc, building, pickWidth, thicker, STEP_UP, ROMAN, WORKS: [["Монтаж стеновых панелей", "м²"], ["Монтаж кровельных панелей", "м²"], ["Монтаж профлиста на кровлю", "м²"], ["Монтаж профлиста на стены", "м²"], ["Монтаж кровли дома", "м²"], ["Монтаж забора", "п.м."], ["Монтаж доборных элементов", "п.м."], ["Монтаж водостока по карнизу", "п.м."], ["Изготовление металлоконструкций", "т"], ["Монтаж металлоконструкций", "т"], ["Огрунтовка и окраска", "м²"], ["Установка анкерных блоков", "шт"], ["Сварка прогонов на монтаже", "м шва"], ["Бурение и бетонирование свай", "м³"]], panelProject, hipLay, gutters, fenceMark, ral, ru, up, r2 };
});

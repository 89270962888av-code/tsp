/* Сверка расчёта с примерами из памяток СКИФ. Запуск: node --test js/tests/*.test.js */
const test = require("node:test"), eq = require("node:assert").strictEqual, ok = require("node:assert").ok;
const R = require("../rules.js"), Core = require("../core-tsp.js");
const N = R.NORMS, near = (a, b, d = 0.051) => ok(Math.abs(a - b) <= d, `${a} вместо ${b}`);
const get = (r, name) => { const x = r.items.find((i) => i.name.startsWith(name)); ok(x, "нет позиции " + name); return x; };
const ext = { dobor: true, fix: true, delivery: true, frame: true, gutter: true, snow: true };
const ops = [{ t: "Ворота", w: 4000, h: 4000, n: 1, wall: "А" }, { t: "Дверь", w: 1000, h: 2100, n: 1, wall: "Б" }, { t: "Окно", w: 1500, h: 1200, n: 4, wall: "А+Б", sill: 1500 }];
const store = (o = {}) => ({ kind: "panel", ops, ext, b: { L: 30, W: 12, H: 6, roof: "2", slope: 10, over: 0.3, step: 6, fw: 6, from: "axis", col: 200, purlin: 1.5, ...o.b }, pan: { core: "МВ", t: 100, rt: 120, width: "auto", outer: "7004", inner: "9003", metal: 0.5, orient: "horizontal", roofOn: true, ...o.pan } });

test("склад 30×12×6: площадь, кровля, доборка, крепёж", () => {
  const r = R.calc(store());
  eq(r.width, 1000);
  near(r.check.net, 495.2); eq(r.check.pcs, 86); eq(r.check.area, 516);
  const k = get(r, "Кровельная"); eq(k.pcs, 62); near(k.qty, 409.2); eq(k.lens[0].L, 6600);
  const d = r.items.filter((x) => x.pcs && x.group === "Доборные элементы");
  near(d.reduce((s, x) => s + x.len, 0), 265.9, 0.1); eq(d.reduce((s, x) => s + x.pcs, 0), 151);
  eq(get(r, "Саморез для кровельных").calc, 1351);
  near(get(r, "Саморез для доборных").calc, 1463, 1); eq(get(r, "Саморез для доборных").qty, 1500);
  eq(get(r, "Герметик").qty, 6);
  eq(r.flags.filter((f) => f.lvl === "err").length, 0, JSON.stringify(r.flags));
});
test("углы и 2 см на пену: 5980, 6180, 6080 мм", () => {
  for (const [from, A, B] of [["axis", 6180, 6080], ["edge", 6080, 5980]]) {
    const r = R.calc({ ...store({ b: { from } }), ops: [] });
    const len = (code, x) => r.core.walls.find((w) => w.code === code).pieces.filter((p) => p.row === 0).map((p) => p.L)[x];
    eq(len("А", 1), 5980); eq(len("А", 0), A); eq(len("1", 0), B);
  }
});
test("подбор ширины по высоте стены", () => {
  for (const [h, w] of [[4, 1000], [4.76, 1190], [5.95, 1190], [6, 1000], [7.14, 1190], [7.2, 1000], [8.33, 1190], [9.52, 1190], [11.9, 1190], [12, 1000]]) eq(R.pickWidth(h).best, w, String(h));
});
const sheet = (roofMark, o = {}) => ({ kind: "sheet", ops: [ops[0]], ext, b: { L: 30, W: 12, H: 6, roof: "2", slope: 20, over: 0.3, step: 6, purlin: 1.5, rigel: 1.5 }, sh: { roofOn: true, wallOn: false, roofMark, wallMark: "С-21", metal: 0.5, rmetal: 0.7, color: "5005", ...o } });
test("профлист, кровля Н-75, Н-57, Н-60, МП-20", () => {
  let r = R.calc(sheet("Н-75")), x = get(r, "Профлист");
  eq(x.base, 82); eq(x.pcs, 87); near(x.qty, 446.8); eq(x.lens[0].L, 6420);
  eq(get(r, "Саморез к прогонам").calc, 1263); eq(get(r, "Саморез на стыки").calc, 1144);
  eq(r.items.filter((i) => i.group === "Доборные элементы").reduce((s, i) => s + i.pcs, 0), 66);
  near(get(R.calc(sheet("Н-57")), "Профлист").qty, 447.4); near(get(R.calc(sheet("Н-60")), "Профлист").qty, 451.7);
  r = R.calc(sheet("МП-20 (С-20)")); x = get(r, "Профлист"); eq(x.pcs, 59); near(x.qty, 435.6); eq(get(r, "Саморез кровельный").calc, 3458);
});
test("профлист, стены С-21", () => {
  const r = R.calc(sheet("С-21", { roofOn: false, wallOn: true })), x = get(r, "Профлист");
  eq(x.base, 84); eq(x.pcs, 89); near(r.walls.lens.reduce((a, b) => a + b, 0), 504.8); near(x.qty, 563.3);
  eq(get(r, "Саморез стеновой").calc, 2310);
  eq(r.items.filter((i) => i.group === "Доборные элементы").reduce((s, i) => s + i.pcs, 0), 68);
});
const fence = (o) => ({ kind: "fence", ext, sh: { metal: 0.45, color: "8017" }, f: { len: 120, h: 2, gates: 1, gateW: 4, wickets: 1, wicketW: 1, step: 2.5, deep: 1.2, corners: 0, mark: "С-8", two: false, sides: [], ...o } });
test("забор 120 м", () => {
  let r = R.calc(fence()), x = get(r, "Профлист");
  eq(x.base, 100); eq(x.pcs, 105); near(x.qty, 252); eq(r.posts, 51); eq(r.postL, 3.5); eq(r.laps, 43); eq(get(r, "Саморез").calc, 1155);
  r = R.calc(fence({ sides: [40, 20, 40, 15] })); eq(get(r, "Профлист").base, 102);
});
const house = (o) => ({ kind: "house", ext, h: { L: 12, W: 9, form: "two", deg: 30, over: 0.5, mark: "МП-20 (R)", step: 350, metal: 0.5, color: "8017", height: 3, snow: 3, chimneys: [{ a: 60, b: 60, n: 1 }], ...o } });
test("дом 12×9, двускатная", () => {
  const r = R.calc(house()), x = r.items[0];
  near(r.area, 150.1); eq(r.S, 5.83); eq(x.base, 24); eq(x.pcs, 26); near(x.qty, 174.3);
  for (const [m, q] of [["Ламонтерра", 180.4], ["Монкатта", 178.9], ["Монтерроса", 177.3], ["Монтекристо", 181.9], ["Трамонтана", 181.1]]) near(R.calc(house({ mark: m })).items[0].qty, q);
  const d = r.items.filter((i) => i.group === "Доборные элементы"); eq(d.reduce((s, i) => s + i.pcs, 0), 55); near(d.reduce((s, i) => s + i.qty, 0), 22.6);
  eq(get(r, "Саморез кровельный, листы").calc, 1321); eq(get(r, "Саморез оцинкованный").calc, 96); eq(get(r, "Уплотнитель").qty, 26); eq(get(r, "Снегозадержатель").qty, 52);
  const g = r.gutter; eq([g.gutter, g.holder, g.joint, g.corner, g.cap, g.funnel, g.knee, g.link, g.pipe, g.pipeHolder, g.drain].join(), "10,54,8,0,4,4,8,4,4,12,4");
});
test("дом 12×9, вальмовая", () => {
  const r = R.calc(house({ form: "hip" })), x = r.items[0];
  eq(x.base, 44); near(r.lens.reduce((a, b) => a + b, 0), 162.28); eq(x.pcs, 47); near(x.qty, 206.7); near(r.area, 150.1);
  eq(get(r, "Конёк плоский").pcs + get(r, "Конёк на рёбра").pcs, 19); eq(get(r, "Карнизная").pcs, 26);
  const g = r.gutter; eq([g.gutter, g.holder, g.joint, g.corner, g.cap, g.funnel, g.knee, g.link, g.pipe, g.pipeHolder, g.drain].join(), "18,96,22,4,0,6,12,6,6,18,6");
});
test("скат 9 м металлочерепицы: 4,7 + 4,45 м", () => {
  const half = (9 - 0.05) * Math.cos(Math.PI / 6), r = R.calc(house({ mark: "Монтерроса", W: (half - 0.5) * 2 }));
  eq([...new Set(r.lens)].sort().join(), "4.45,4.7");
});
test("прежнее ядро по умолчанию считает зазор как раньше", () => {
  eq(Core.DEFAULTS.panel.gapEach, false); eq(Core.DEFAULTS.panel.gap, 10);
});
test("монтаж отдельными строками и только по отметке", () => {
  ok(!R.calc(store()).items.some((x) => x.group === "Работы"));
  const m = { ...ext, mount: true };
  let r = R.calc({ ...store(), ext: m }); near(get(r, "Монтаж стеновых").qty, 515.88); near(get(r, "Монтаж кровельных").qty, 409.2); near(get(r, "Монтаж доборных").qty, 265.9, 0.1);
  r = R.calc({ ...fence(), ext: m }); eq(get(r, "Монтаж забора").qty, 115);
  r = R.calc({ ...house(), ext: m }); near(get(r, "Монтаж кровли").qty, 150.1); eq(get(r, "Монтаж водостока").qty, 26);
  for (const k of R.WORKS) ok(k.length === 2);
});
test("ГОСТ 32603-2021 только у панелей с минватой", () => {
  for (const [core, has] of [["МВ", true], ["ПИР", false], ["ППС", false]]) { const s = store(); s.pan = { ...s.pan, core }; ok(R.calc(s).core.order.every((o) => o.desig.includes("ГОСТ 32603") === has), core); }
});
test("текст раскладки для Битрикс24", () => {
  const r = R.calc(store({ b: {} })), t = R.layoutText(r.items), w = r.items[0];
  ok(t.startsWith("ТСП 1000, 100 мм, МВ | снаружи RAL 7004 0,5 мм, внутри RAL 9003 0,5 мм\n"), t.slice(0, 90));
  ok(t.includes("К 1000, 120 мм, МВ | ") && t.includes("6600 × 62"));
  const n = t.split("\n\n")[0].split("\n").slice(1, -1).map((x) => x.split(" × ").map(Number));
  near(n.reduce((s, [L, k]) => s + L * k, 0) / 1000, w.qty); eq(n.reduce((s, x) => s + x[1], 0), w.pcs);
  const all = R.volumeText({ title: "Склад", facts: [], rows: r.items, notes: ["Проверка"], terms: "" });
  for (const x of r.items) ok(all.includes(x.deal || x.name), x.name); ok(!all.includes("₽"));
  for (const k of [sheet("Н-75"), fence(), house({ mark: "Монтерроса" })]) ok(R.layoutText(R.calc(k).items).includes(" × "));
});
test("саморезы: толщина + 40 мм на стену, + 80 мм на кровлю", () => {
  for (const [t, rt] of [[50, 80], [100, 120], [150, 200], [200, 250]]) {
    const s = store(); s.pan = { ...s.pan, t, rt }; const r = R.calc(s);
    ok(get(r, "Саморез для стеновых").name.endsWith(`×${t + 40}`)); ok(get(r, "Саморез для кровельных").name.endsWith(`×${rt + 80}`));
    ok(r.core.fx.some((x) => /сэндвич/.test(x.name) && JSON.stringify(x).includes(`×${rt + 80}`)), "ядро");
  }
  eq([N.sheetReserve, N.tileReserve, N.sheetOverlap, N.tileOverlap].join(), "5,5,250,150");
});
/* ---------- металлоконструкции ---------- */
const Steel = require("../steel.js");
const metal = (b = {}, m = {}, o = ops.slice(0, 1)) => ({ kind: "metal", ops: o, ext: { delivery: true }, b: { L: 30, W: 12, H: 6, roof: "2", slope: 10, over: 0.3, step: 6, fw: 6, purlin: 1.5, rigel: 1.5, ...b }, m: { snow: 3, wind: 3, terrain: "A", wallType: "h", roofType: "panel", extra: 10, att: false, mid: false, steel: "С255", colType: "auto", purlinType: "c", bolted: true, depth: 0, rails: false, anchors: true, works: true, fnd: false, fndD: 0.4, fndH: 2, ...m } });
test("сортамент: масса метра сходится со стандартами", () => {
  const ref = { "20Б1": 21.3, "30Б1": 32, "40Б1": 56.6, "25Ш1": 44.1, "35Ш1": 65.3, "20К1": 41.4, "30К1": 87, "40К1": 146.6, "12П": 10.4, "16П": 14.2, "20П": 18.4, "30П": 31.8 };
  for (const s of [...Steel.IB, ...Steel.CH]) if (ref[s.name]) near(s.kg / ref[s.name], 1, 0.015);
});
test("ферма: усилие в поясе близко к qL²/8h, равновесие", () => {
  const sh = Steel.trussShape(24, 0.015, false, 1.5, 2), r = Steel.truss(sh, 20, 6, 15, 240e3);
  near(r.maxBot / ((20 * 24 * 24) / 8 / 2), 1, 0.02);
});
test("фермы против ГОСТ 27579-88: масса в пределах 15 %", () => {
  for (const [L, q, m] of [[18, 2.4, 1035], [18, 3.2, 1220], [18, 4.3, 1605], [24, 1.5, 1340], [24, 2.2, 1870], [24, 2.9, 2385], [30, 1.3, 2000], [30, 2, 3000]]) {
    const r = Steel.truss(Steel.trussShape(L, 0.015, false, 3, 2), q * 9.81, q * 2.94, (q * 9.81) / 1.3, 240e3); near((r.kg * 1.08) / m, 1, 0.15);
  }
});
test("каркас: тоннаж против данных заводов, III снеговой район", () => {
  for (const [L, W, H, per] of [[24, 12, 4, 29.5], [30, 12, 6, 32], [48, 24, 6, 45], [60, 30, 9, 58.3], [72, 36, 10, 61]]) near(R.calc(metal({ L, W, H })).F.perM2 / per, 1, 0.26);
});
test("каркас: больше снег и пролёт, больше масса; ведомость сходится", () => {
  let last = 0; for (const snow of [1, 3, 5, 8]) { const v = R.calc(metal({}, { snow })).F.kg; ok(v >= last); last = v; }
  const r = R.calc(metal()), t = r.items.filter((x) => x.steel).reduce((s, x) => s + x.qty, 0); near(t, r.kg / 1000, 0.02);
  eq(get(r, "Колонны крайние").pcs, 12); near(r.F.prof.reduce((s, x) => s + x.kg, 0), r.F.main, 1);
  near(get(r, "Монтаж металлоконструкций").qty, r.kg / 1000, 0.001);
  for (const roof of ["0", "1", "2"]) for (const m of [{}, { att: true }, { mid: true }, { wallType: "v" }, { wallType: "none" }, { colType: "t" }, { purlinType: "t" }, { steel: "С345" }, { bolted: false }]) { const q = R.calc(metal({ roof, W: 18 }, m)); ok(isFinite(q.kg) && q.F.truss && !q.flags.some((f) => f.lvl === "err"), roof + JSON.stringify(m) + JSON.stringify(q.flags)); }
});
test("каркас: связи не попадают в пролёт с воротами", () => {
  const r = R.calc(metal()), g = r.view[0].openings[0], a = r.braceBay * 6000; ok(g.x1 <= a || g.x0 >= a + 6000);
  ok(R.calc(metal({}, {}, [{ ...ops[0], n: 5 }])).flags.some((f) => f.where === "Связи"));
});
test("каркас: гнутые прогоны подбираются и легче горячекатаных", () => {
  const S = require("../steel.js"), b = S.BC.find((s) => s.name === "140×60×5"); near(b.kg, 9.5, 0.1);
  const kg = (t) => { const r = R.calc(metal({}, { purlinType: t })), x = r.F.parts.find((p) => p.id === "purlin"); ok(x); return x.kg; };
  ok(kg("b") < kg("c"));
});
test("вылет кровли из панелей от наружной грани стены", () => {
  const L = (b) => R.calc({ ...store({ b }), ops: [] }).core.roof.S;
  eq(L({}), 6600); eq(L({ from: "edge" }), 6500);
  near(R.building({ L: 25, W: 14.8, H: 5, roof: "1", slope: 14.05, over: 0.3 }, 0.2).slope, 15.95, 0.02);
});
test("граница уклона: 14 % со стыком и 8,5 % без стыка проходят, меньше нельзя", () => {
  const f = (b) => { const q = store({ b }); q.pan = { ...q.pan, roofSplit: true }; return R.calc({ ...q, ops: [] }).flags.filter((x) => x.where === "Кровля" && /уклон/.test(x.t)).length; };
  eq(f({ roof: "1", W: 15, slope: 14 }), 0); eq(f({ roof: "1", W: 15, slope: 13 }), 1); eq(f({ slope: 8.5 }), 0); eq(f({ slope: 7 }), 1);
});
test("запас кровельных панелей: отдельной строкой, саморезы по раскладке", () => {
  const r = R.calc(store()), p = r.items.filter((x) => x.group === "Панели"), s = p.find((x) => /запас/.test(x.name));
  eq(p.length, 3); eq(s.pcs, 4); near(s.qty, 26.4); eq(get(r, "Саморез для кровельных").calc, 1351);
  eq(r.core.packs.filter((x) => x.kind === "roof").reduce((a, x) => a + x.n, 0), 66);
  eq(R.calc(store(), { roofReserve: 0 }).items.filter((x) => x.group === "Панели").length, 2);
});
test("скат длиннее 12 м: одним листом с замечанием, по выбору рядами с нахлёстом 300 мм", () => {
  const f = (W, roofSplit) => { const q = store({ b: { roof: "1", W, slope: 14 } }); q.pan = { ...q.pan, roofSplit }; const r = R.calc({ ...q, ops: [] }); return { L: get(r, "Кровельная").lens[0].L, S: r.core.roof.S, k: r.core.roof.k, t: r.flags.filter((x) => x.where === "Кровля").map((x) => x.t).join() }; };
  let x = f(13, false); eq(x.k, 1); eq(x.L, x.S); eq(/согласуйте длину с заводом/.test(x.t), true);
  x = f(13, true); eq(x.k, 2); near(x.L, (x.S + 300) / 2, 10); eq(/нахлёст 300 мм/.test(x.t), true);
  eq(f(10, false).t, ""); eq(f(20, false).k, 2);
});

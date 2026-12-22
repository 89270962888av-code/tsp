/* Калькулятор менеджера: шаги, поля, итог. Расчёт — в rules.js, раскладка панелей — в core-tsp.js. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const { ru } = Rules, clone = (o) => JSON.parse(JSON.stringify(o));
  const num = (v) => { const n = parseFloat(String(v).replace(/[\s\u00a0]/g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* хранилище закрыто: расчёт работает без него */ } } };
  const K = { calc: "skif-calc-v1", norms: "skif-calc-norms", price: "skif-calc-prices", me: "skif-calc-manager", money: "skif-calc-money" };

  /* Нормы сохраняются целиком, поэтому прежние исходные значения запаса и нахлёста кровли один раз меняем на новые */
  function savedNorms() {
    const n = store.get(K.norms, {});
    if (Object.keys(n).length && !("roofOne" in n)) { if (n.roofReserve === 0) delete n.roofReserve; if (n.roofOverlap === 200) delete n.roofOverlap; }
    return n;
  }
  const START = {
    v: 1, kind: "panel", cover: "panel", step: 0, name: "", client: "", disc: 0, prices: {}, custom: [], terms: "",
    b: { L: 30, W: 12, H: 6, roof: "2", slope: 10, slopeUnknown: false, over: 0.3, step: 6, stepUnknown: false, fw: 6, from: "axis", col: 200, purlin: 1.5, rigel: 1.5 },
    ops: [{ t: "Ворота", w: 4000, h: 4000, n: 1, wall: "А" }],
    pan: { use: "", core: "МВ", t: 100, rt: 120, rtAuto: true, width: "auto", outer: "7004", inner: "9003", router: "", metal: 0.5, orient: "horizontal", roofOn: true, roofSplit: false, fireUnknown: true },
    sh: { roofOn: true, wallOn: false, roofMark: "МП-20 (С-20)", wallMark: "С-21", metal: 0.5, rmetal: 0.5, color: "7004" },
    f: { len: 120, h: 2, gates: 1, gateW: 4, wickets: 1, wicketW: 1, step: 2.5, deep: 1.2, corners: 4, mark: "auto", two: false, sidesText: "", sides: [] },
    h: { L: 12, W: 9, form: "two", deg: 30, over: 0.5, mark: "МП-20 (R)", step: 350, metal: 0.5, color: "8017", height: 3, snow: 3, chimneys: [], wallJoint: 0 },
    m: { snow: 3, wind: 3, terrain: "A", wallType: "h", roofType: "panel", extra: 10, att: false, mid: false, steel: "С255", colType: "auto", purlinType: "c", bolted: true, depth: 0, rails: false, anchors: true, works: true, fnd: false, fndD: 0.4, fndH: 2 },
    ext: { dobor: true, fix: true, delivery: true, frame: true, gutter: true, snow: true, mount: false },
  };
  const merge = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) ? merge(a[k] && typeof a[k] === "object" ? a[k] : {}, b[k]) : b[k]; return a; };
  let st = merge(clone(START), store.get(K.calc, {})), norms = { ...Rules.NORMS, ...savedNorms() }, priceBook = store.get(K.price, {}), me = store.get(K.me, { name: "", phone: "" }), money = store.get(K.money, false); // money: цены и КП, включаются в «Настройках»
  let R = null, yaw = -0.55, timer = 0;

  const get = (p) => p.split(".").reduce((o, k) => o?.[k], st);
  const set = (p, v) => { const k = p.split("."), last = k.pop(); k.reduce((o, x) => o[x], st)[last] = v; };

  /* ---------- поля ---------- */
  const field = (p, label, unit, hint) => `<label class="fld">${label}<div class="in"><input id="i-${p}" data-n="${p}" inputmode="decimal" autocomplete="off" value="${ru(get(p), 3)}"><span>${unit || ""}</span></div>${hint ? `<small class="hint">${hint}</small>` : ""}</label>`;
  const chips = (p, opts, dot) => `<div class="chips" role="group">${opts.map((o) => { const [v, t, d] = Array.isArray(o) ? o : [o, o]; return `<button type="button" data-set="${p}" data-v="${esc(v)}" aria-pressed="${String(get(p)) === String(v)}">${dot ? `<i style="background:${View.hex(v)}"></i>` : ""}${t}${d ? ` <small>${d}</small>` : ""}</button>`; }).join("")}</div>`;
  const check = (p, label) => `<label class="chk"><input type="checkbox" data-c="${p}" ${get(p) ? "checked" : ""}> ${label}</label>`;
  const sel = (p, label, opts) => `<label class="fld">${label}<select data-s="${p}">${opts.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(get(p)) === String(v) ? "selected" : ""}>${t}</option>`; }).join("")}</select></label>`;
  const COLORS = [["7004", "7004 серый"], ["9003", "9003 белый"], ["5005", "5005 синий"], ["3005", "3005 винный"], ["6005", "6005 зелёный"], ["8017", "8017 коричневый"], ["7024", "7024 графит"], ["1014", "1014 бежевый"]];
  const colors = (p, zinc) => { const v = get(p), list = zinc ? [...COLORS, ["оцинковка", "оцинковка"]] : COLORS; return chips(p, list, true) + `<label class="fld" style="max-width:220px;margin-top:10px">Другой RAL<input class="txt" data-t="${p}" inputmode="numeric" maxlength="4" placeholder="например, 7035" value="${list.some((c) => c[0] === v) ? "" : esc(v)}"></label>`; };

  /* ---------- шаги ---------- */
  const KINDS = { panel: ["Склад из сэндвич-панелей", "стены и кровля, раскладка, машины"], sheet: ["Профлист на здание", "кровля и стены каркаса"], fence: ["Забор из профлиста", "листы, столбы и лаги"], house: ["Кровля дома", "МП-20 или металлочерепица, водосток"] };
  const STEPS = () => st.kind === "metal" ? ["Здание", "Размеры", "Проёмы", "Каркас", "Комплект", money ? "Итог и КП" : "Объёмы"] : ["Что считаем", "Размеры", { fence: "Ворота", house: "Трубы" }[st.kind] || "Проёмы", "Материал", "Комплект", money ? "Итог и КП" : "Объёмы"];
  const DEMO = { panel: {}, sheet: { sh: { ...START.sh, wallOn: true, color: "5005" } }, fence: {}, house: {} };
  const icon = (k) => { const s = merge(clone(START), { kind: k, ...DEMO[k] }); try { return View.view3d(s, Rules.calc(s, norms)).replace(/<text.*?<\/text>/g, "").replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"'); } catch (e) { return ""; } };
  let icons;

  const pages = {
    kind() {
      if (st.kind === "metal") return `<h2>Каркас здания</h2><p class="lead">Калькулятор подберёт колонны, фермы, прогоны и связи, посчитает тоннаж и работы. Это предварительный подбор, он не заменяет раздел КМ.</p>
        <div class="f two"><label class="fld">Объект<input class="txt" data-t="name" placeholder="например, склад в Энгельсе" value="${esc(st.name)}"></label><label class="fld">Клиент<input class="txt" data-t="client" placeholder="компания или имя" value="${esc(st.client)}"></label></div>
        <h3>Снеговой район</h3>${chips("m.snow", [1, 2, 3, 4, 5, 6, 7, 8].map((x) => [x, Rules.ROMAN[x], `${ru(Steel.SNOW[x] * 100)} кг/м²`]))}
        <h3>Ветровой район</h3>${chips("m.wind", ["1а", 1, 2, 3, 4, 5, 6, 7].map((x) => [x, Rules.ROMAN[x], `${ru(Steel.WIND[x] * 100)} кг/м²`]))}<p class="hint">Районы по городу смотрите на картах СП 20.13330 или в проекте. От них зависят сечения и тоннаж.</p>
        <h3>Местность</h3>${chips("m.terrain", [["A", "Открытая: поле, степь, берег"], ["B", "Город, лес, промзона"]])}`;
      icons ||= Object.fromEntries(Object.keys(KINDS).map((k) => [k, icon(k)]));
      return `<h2>Что считаем?</h2><p class="lead">Выберите, что нужно клиенту. Дальше калькулятор спросит только то, что нужно для этого расчёта.</p>
      <div class="kinds">${Object.entries(KINDS).map(([k, [t, d]]) => `<button type="button" data-set="kind" data-v="${k}" aria-pressed="${st.kind === k}">${icons[k]}<b>${t}</b><span>${d}</span></button>`).join("")}</div>
      <div class="f two"><label class="fld">Объект<input class="txt" data-t="name" placeholder="например, склад в Энгельсе" value="${esc(st.name)}"></label><label class="fld">Клиент<input class="txt" data-t="client" placeholder="компания или имя" value="${esc(st.client)}"></label></div>`;
    },
    size() {
      if (st.kind === "fence") return `<h2>Размеры забора</h2><p class="lead">Общая длина вместе с воротами и калиткой. Если есть план участка, впишите стороны: листы округлятся по каждой отдельно.</p>
        <div class="f">${field("f.len", "Длина забора", "м")}${field("f.h", "Высота", "м")}${field("f.corners", "Углов", "шт")}</div>
        <h3>Стороны без ворот, если известны</h3><label class="fld"><input class="txt" data-sides placeholder="40, 20, 40, 15" value="${esc(st.f.sidesText)}"></label>
        <details><summary>Столбы</summary><div class="f">${field("f.step", "Шаг столбов", "м")}${field("f.deep", "Заглубление", "м")}</div></details>`;
      if (st.kind === "house") return `<h2>Размеры дома</h2><p class="lead">Размеры дома по стенам. Свесы калькулятор добавит сам.</p>
        <h3>Форма крыши</h3>${chips("h.form", [["two", "Двускатная"], ["hip", "Вальмовая"], ["one", "Односкатная"]])}
        <h3>Размеры</h3><div class="f">${field("h.L", st.h.form === "one" ? "Длина по карнизу" : "Длина дома", "м")}${field("h.W", st.h.form === "one" ? "Ширина по скату" : "Ширина дома", "м")}${field("h.deg", "Уклон", "°", `подъём ${ru(st.h.W / (st.h.form === "one" ? 1 : 2) * Math.tan(st.h.deg * Math.PI / 180))} м`)}${field("h.over", "Свес", "м", "обычно 0,3–0,5 м")}${field("h.height", "Жёлоб над землёй", "м", "для водостока")}</div>
        <div class="note">Г-образную крышу с ендовой калькулятор не считает: для неё нужна раскладка по плану крыши.</div>`;
      if (st.kind === "metal") { const att = st.m.att, one = st.b.roof === "1" || att; return `<h2>Размеры каркаса</h2><p class="lead">Длина и ширина по осям колонн. Высота от пола до верха крайней колонны.</p>
        <div class="f">${field("b.L", "Длина", "м")}${field("b.W", "Ширина", "м")}${field("b.H", "Высота колонн", "м", R ? `до низа фермы ${ru(R.F.clear)} м` : "")}</div>
        <h3>Крыша</h3>${att ? "" : chips("b.roof", [["2", "Двускатная"], ["1", "Односкатная"], ["0", "Плоская"]])}${check("m.att", "Односкатная пристройка к существующему зданию")}${att ? "" : check("m.mid", "Средний ряд колонн по центру")}
        ${st.b.roof !== "0" || att ? `<div class="f">${field("b.slope", "Уклон", "%", `подъём ${ru(st.b.W / (one ? 1 : 2) * st.b.slope / 100)} м`)}${field("b.over", "Выпуск прогонов у торцов", "м", "от оси крайней рамы")}</div>${check("b.slopeUnknown", "Клиент не знает уклон, взять 10 % и указать это в примечаниях")}` : ""}
        <h3>Шаги</h3><div class="f">${field("b.step", "Шаг рам", "м")}${field("b.purlin", "Шаг прогонов", "м")}${field("b.fw", "Шаг стоек на торцах", "м")}</div>${check("b.stepUnknown", "Клиент не знает шаг рам, взять 6 м и указать это в примечаниях")}`; }
      const p = st.kind === "panel";
      return `<h2>Размеры здания</h2><p class="lead">Возьмите из чертежей АР и КМ или спросите у клиента.</p>
        <div class="f">${field("b.L", "Длина", "м")}${field("b.W", "Ширина", "м")}${field("b.H", "Высота стен", "м")}</div>
        <h3>Крыша</h3>${chips("b.roof", [["2", "Двускатная"], ["1", "Односкатная"], ["0", "Плоская"]])}
        ${st.b.roof !== "0" ? `<div class="f" style="margin-top:16px">${field("b.slope", "Уклон", "%", `подъём ${ru(st.b.W / (st.b.roof === "2" ? 2 : 1) * st.b.slope / 100)} м`)}${field("b.over", "Свес", "м", p ? "от наружной грани стены, обычно 0,3–0,5 м" : "обычно 0,3–0,5 м")}</div>${check("b.slopeUnknown", p ? "Клиент не знает уклон, взять 10 % и указать это в примечаниях" : "Уклон пока неизвестен, взять 20 % и уточнить до заказа")}` : `<p class="hint">Кровельные ${p ? "панели" : "листы"} не считаем, на стены добавим крышку парапета${p ? "" : " вручную"}.</p>`}
        <h3>Каркас</h3><div class="f">${field("b.step", "Шаг колонн", "м", p ? "длина панели = шаг колонн минус 2 см" : "")}${p ? "" : field("b.purlin", "Шаг прогонов", "м") + field("b.rigel", "Шаг ригелей", "м")}</div>${p ? check("b.stepUnknown", "Клиент не знает шаг, взять 6 м и указать это в примечаниях") : ""}
        ${p ? `<h3>Откуда взяты длина и ширина?</h3>${chips("b.from", [["axis", "По осям, от середины колонн"], ["edge", "По наружному краю колонн"]])}
        <p class="hint">${st.b.from === "axis" ? "На угол добавим половину колонны и толщину панели." : "На угол добавим толщину панели."}</p>
        <details><summary>Дополнительно</summary><div class="f">${st.b.from === "axis" ? field("b.col", "Ширина колонны", "мм") : ""}${field("b.fw", "Шаг стоек на торцах", "м")}${field("b.purlin", "Шаг прогонов", "м")}</div></details>` : ""}`;
    },
    open() {
      if (st.kind === "fence") return `<h2>Ворота и калитка</h2><p class="lead">Их ширину вычтем из длины забора, а столбы для них добавим.</p><div class="f">${field("f.gates", "Ворот", "шт")}${field("f.gateW", "Ширина ворот", "м")}${field("f.wickets", "Калиток", "шт")}${field("f.wicketW", "Ширина калитки", "м")}</div>`;
      if (st.kind === "house") return `<h2>Трубы и примыкания</h2><p class="lead">К каждой трубе добавим планки примыкания. Если труб нет, переходите дальше.</p>
        ${st.h.chimneys.map((c, i) => `<div class="op"><header>Труба ${i + 1}<button type="button" class="link" data-del="h.chimneys.${i}">Убрать</button></header><div class="f">${field(`h.chimneys.${i}.a`, "Ширина", "см")}${field(`h.chimneys.${i}.b`, "Глубина", "см")}${field(`h.chimneys.${i}.n`, "Количество", "шт")}</div></div>`).join("")}
        <button type="button" data-add="chimney">+ Труба</button><h3>Кровля примыкает к стене?</h3><div class="f">${field("h.wallJoint", "Длина примыкания", "м")}</div>`;
      return `<h2>Проёмы</h2><p class="lead">${st.kind === "metal" ? "Для каждого проёма добавим стойки и перемычки из трубы." : "Поставим их по центрам пролётов. Проёмы от 3 м² вычтем из площади, для всех посчитаем обрамление."}</p>
        ${st.ops.map((o, i) => `<div class="op"><header>${o.t}<button type="button" class="link" data-del="ops.${i}">Убрать</button></header><div class="f">${field(`ops.${i}.w`, "Ширина", "мм")}${field(`ops.${i}.h`, "Высота", "мм")}${field(`ops.${i}.n`, "Всего", "шт")}${o.t === "Окно" ? field(`ops.${i}.sill`, "Низ окна", "мм") : ""}<div style="grid-column:span 2">${sel(`ops.${i}.wall`, "Где", [["А", "длинная стена А"], ["Б", "длинная стена Б"], ["А+Б", "обе длинные"], ["Торцы", "оба торца"], ["Торец 1", "торец 1"], ["Торец 2", "торец 2"]])}</div></div></div>`).join("") || `<p class="note">Проёмов пока нет.</p>`}
        <div class="acts"><button type="button" data-add="gate">+ Ворота</button><button type="button" data-add="door">+ Дверь</button><button type="button" data-add="win">+ Окна</button></div>${st.kind === "metal" ? `<h3>Подъёмные ворота</h3>${check("m.rails", "Добавить каркас под направляющие ворот")}` : ""}`;
    },
    mat() {
      if (st.kind === "metal") return `<h2>Каркас</h2><p class="lead">От обшивки зависят нагрузка и стеновые ригели.</p>
        <h3>Чем обшиваем стены?</h3>${chips("m.wallType", [["h", "Сэндвич-панели горизонтально"], ["v", "Профлист или панели вертикально"], ["none", "Без стен, навес"]])}
        ${st.m.wallType === "v" ? `<div class="f" style="margin-top:12px">${field("b.rigel", "Шаг ригелей", "м")}</div>` : `<p class="hint">${st.m.wallType === "h" ? "Панели крепятся прямо к колоннам, ригели не нужны." : "Стойки фахверка и ригели не считаем."}</p>`}
        <h3>Кровля</h3>${chips("m.roofType", [["panel", "Сэндвич-панели"], ["sheet", "Профлист"]])}
        <h3>Крепление прогонов</h3>${chips("m.bolted", [[true, "Полностью на болтах"], [false, "Прогоны на сварке"]])}<p class="hint">${st.m.bolted ? "Монтаж быстрее, к фермам приваривают столики." : "Металла чуть меньше, но нужна сварка на высоте."}</p>
        <h3>Колонны</h3>${chips("m.colType", [["auto", "Подобрать легче"], ["i", "Двутавр"], ["t", "Профильная труба"]])}
        <h3>Прогоны</h3>${chips("m.purlinType", [["c", "Швеллер"], ["b", "Гнутый швеллер"], ["t", "Профильная труба"]])}
        <h3>Сталь</h3>${chips("m.steel", ["С255", "С345"])}
        <details><summary>Дополнительно</summary><div class="f">${field("m.depth", "Высота фермы в середине", "м", "0: подобрать, 1/10 пролёта")}${field("m.extra", "Свет, вентиляция", "кг/м²", "подвешено к фермам")}</div></details>
        ${R && R.F.truss ? `<div class="note"><b>Подобрано:</b> ${esc(R.F.parts.filter((x) => x.col || x.truss || x.id === "purlin").map((x) => `${x.name.toLowerCase()} ${x.s.full}`).join("; "))}.</div>` : ""}`;
      if (st.kind === "panel") {
        const w = Rules.pickWidth(st.b.H), one = w.list.find((x) => x.w === 1000), big = w.list.find((x) => x.w === 1190);
        return `<h2>Панели</h2><p class="lead">Назначение подставит обычный вариант, потом его можно поменять.</p>
        <h3>Что будет внутри?</h3>${chips("pan.use", [["cold", "Холодный склад"], ["warm", "Тёплый склад или цех"], ["food", "Пищевое производство"], ["plus", "Камера 0…+5 °C"], ["minus", "Камера −18 °C"]])}
        ${st.pan.use ? `<p class="note">${USES[st.pan.use].why}</p>` : ""}
        <h3>Утеплитель</h3>${chips("pan.core", [["МВ", "Минвата"], ["ПИР", "ПИР"], ["ППС", "Пенополистирол"]])}
        ${st.pan.core === "МВ" ? "" : check("pan.fireUnknown", "Пожарные требования неизвестны, указать это в примечаниях")}
        <h3>Толщина стен, мм</h3>${chips("pan.t", [50, 80, 100, 120, 150, 200])}
        ${st.b.roof !== "0" ? `<h3>Толщина кровли, мм</h3>${check("pan.roofOn", "Кровля тоже из сэндвич-панелей")}${st.pan.roofOn ? chips("pan.rt", [80, 100, 120, 150, 200, 250]) + `<p class="hint">Обычно на ступень толще стен. Кровельные панели всегда шириной 1000 мм.</p>${R && R.slopeLen > 12 ? `<h3>Скат ${ru(R.slopeLen)} м, длиннее 12 м</h3>${R.slopeLen > norms.roofOne ? `<p class="hint">Длиннее ${ru(norms.roofOne)} м, поэтому делим на ряды с нахлёстом ${ru(norms.roofOverlap)} мм.</p>` : chips("pan.roofSplit", [[false, "Одним листом"], [true, "Разделить на ряды"]]) + `<p class="hint">${st.pan.roofSplit ? `Нахлёст рядов ${ru(norms.roofOverlap)} мм.` : "Согласуйте длину с заводом и отдельно перевозку."}</p>`}` : ""}` : ""}` : ""}
        <h3>Ширина стеновой панели</h3>${chips("pan.width", [["auto", `Подобрать (${w.best})`], ["1000", "1000"], ["1190", "1190"]])}
        <div class="cmp">${[one, big].map((x) => `<div class="${x.w === w.best ? "best" : ""}"><span>${x.w} мм</span><span>${x.rows} рядов, отход по высоте ${ru(x.waste / 1000)} м${x.w === w.best ? ", выгоднее" : ""}</span></div>`).join("")}</div>
        <h3>Цвет снаружи</h3>${colors("pan.outer")}<h3>Цвет внутри</h3>${colors("pan.inner")}
        <details><summary>Дополнительно</summary><h3>Раскладка</h3>${chips("pan.orient", [["horizontal", "Горизонтально"], ["vertical", "Вертикально"]])}<h3>Металл обшивки, мм</h3>${chips("pan.metal", [["0.45", "0,45"], ["0.5", "0,5"], ["0.6", "0,6"], ["0.7", "0,7"]])}</details>`;
      }
      const mets = (p, list) => chips(p, list.map((x) => [x, ru(x)]));
      if (st.kind === "sheet") return `<h2>Профлист</h2><p class="lead">Листы считаем по рабочей ширине, м² к заказу по полной.</p>
        <h3>Что закрываем?</h3>${st.b.roof !== "0" ? check("sh.roofOn", "Кровлю") : ""}${check("sh.wallOn", "Стены")}
        ${st.sh.roofOn && st.b.roof !== "0" ? `<h3>Марка на кровлю</h3>${chips("sh.roofMark", ["МП-20 (С-20)", "С-21", "НС-35", "НС-44", "Н-57", "Н-60", "Н-75"])}<p class="hint">${sheetHint(st.sh.roofMark)}</p><h3>Металл на кровлю, мм</h3>${mets("sh.rmetal", [0.5, 0.55, 0.6, 0.7, 0.8, 0.9])}` : ""}
        ${st.sh.wallOn ? `<h3>Марка на стены</h3>${chips("sh.wallMark", ["С-8", "С-10", "МП-20 (С-20)", "С-21", "НС-35"])}<p class="hint">${sheetHint(st.sh.wallMark)}</p><h3>Металл на стены, мм</h3>${mets("sh.metal", [0.45, 0.5, 0.55, 0.6, 0.7])}` : ""}
        <h3>Цвет</h3>${colors("sh.color", true)}`;
      if (st.kind === "fence") return `<h2>Профлист на забор</h2><p class="lead">Марку подберём по высоте, её можно поменять.</p>
        <h3>Марка</h3>${chips("f.mark", [["auto", `Подобрать (${Rules.fenceMark(st.f.h)})`], "С-8", "С-10", "МП-20 (С-20)", "С-21"])}<p class="hint">${sheetHint(st.f.mark === "auto" ? Rules.fenceMark(st.f.h) : st.f.mark)}</p>
        <h3>Металл, мм</h3>${mets("sh.metal", [0.4, 0.45, 0.5, 0.7])}<h3>Стороны</h3>${check("f.two", "Профлист с двух сторон")}<h3>Цвет</h3>${colors("sh.color", true)}`;
      return `<h2>Кровля</h2><p class="lead">У каждой марки своя рабочая ширина. Ширины сверяйте с прайсом завода.</p>
        <h3>Материал</h3>${chips("h.mark", Object.keys(Rules.TILES))}<p class="hint">Рабочая ширина ${ru(Rules.TILES[st.h.mark].work, 3)} м, полная ${ru(Rules.TILES[st.h.mark].full, 3)} м.</p>
        ${Rules.TILES[st.h.mark].sheet ? "" : `<h3>Шаг ступеньки, мм</h3>${chips("h.step", st.h.mark === "Монкатта" ? [350] : [350, 400])}`}
        <h3>Металл, мм</h3>${mets("h.metal", [0.45, 0.5])}<h3>Цвет</h3>${colors("h.color", true)}`;
    },
    ext() {
      const row = (k, t, d) => `<label class="sw"><input type="checkbox" data-c="ext.${k}" ${st.ext[k] ? "checked" : ""}><span><b>${t}</b><span>${d}</span></span></label>`;
      if (st.kind === "metal") { const sw = (p, t, d) => `<label class="sw"><input type="checkbox" data-c="${p}" ${get(p) ? "checked" : ""}><span><b>${t}</b><span>${d}</span></span></label>`; return `<h2>Что входит в комплект?</h2><p class="lead">Каркас, детали и болты считаются всегда.</p>
        ${sw("m.anchors", "Анкерные блоки", "болты с шаблоном под каждую колонну")}${sw("m.works", "Работы", "изготовление, окраска, монтаж")}${sw("m.fnd", "Свайный фундамент", "бетон и арматура по вашим размерам свай")}
        ${st.m.fnd ? `<div class="f">${field("m.fndD", "Диаметр сваи", "м")}${field("m.fndH", "Глубина", "м")}</div><p class="hint">Одна свая под колонну. Настоящие размеры даёт проектировщик по геологии.</p>` : ""}${sw("ext.delivery", "Доставка", "число машин по массе, без разгрузки")}`; }
      return `<h2>Что входит в комплект?</h2><p class="lead">Лишнее можно снять, расчёт сразу обновится.</p>
        ${st.kind === "fence" ? row("frame", "Столбы и лаги", "рядовые, угловые и для ворот") + row("dobor", "П-планка", "закрывает верхний край листа") : row("dobor", "Доборные элементы", "в штуках, погонных метрах и м²")}
        ${row("fix", "Крепёж и уплотнение", `запас ${ru(norms.fixReserve)} %, до целой упаковки`)}
        ${st.kind === "house" ? row("gutter", "Водосток 125/90", "желоба, трубы и крепления") + row("snow", "Снегозадержатели", "число рядов зависит от снегового района") + (st.ext.snow ? `<h3>Снеговой район</h3>${chips("h.snow", [[1, "I"], [2, "II"], [3, "III"], [4, "IV"], [5, "V"]])}` : "") : ""}
        ${row("delivery", "Доставка", st.kind === "panel" ? "машины по пачкам, без разгрузки" : "машины по массе листа, без разгрузки")}
        ${row("mount", "Монтаж", money ? "отдельными строками, объём посчитаем, цену впишете вы" : "объём работ отдельными строками")}`;
    },
    kp() {
      if (!money) return volumes();
      const d = rows(), show = (r, i) => `<tr><td>${r.own != null ? `<input class="ed" data-own="${r.own}" data-k="name" aria-label="Название" value="${esc(r.name)}">` : esc(r.name)}<small>${esc([r.pcs ? `${ru(r.pcs)} шт` : "", r.len ? `${ru(r.len, 1)} п.м.` : "", r.calc ? `расчёт ${ru(r.calc)} шт` : "", r.note].filter(Boolean).join(" · "))}</small>${r.lens ? `<details style="margin:0;border:0;padding:0"><summary style="font-size:14px;min-height:32px">Длины</summary><small>${r.lens.map((l) => `${ru(l.L)} мм × ${l.n}`).join(", ")}</small></details>` : ""}${r.own != null ? `<button type="button" class="link" data-del="custom.${r.own}">Убрать</button>` : ""}</td>
        <td class="n">${r.own != null ? `<input class="p" style="width:70px" data-own="${r.own}" data-k="qty" inputmode="decimal" aria-label="Количество" value="${ru(r.qty)}">` : ru(r.qty, r.unit === "т" ? 3 : 2)} ${esc(r.unit)}</td>
        <td class="n"><input class="p" ${r.own != null ? `data-own="${r.own}" data-k="price"` : `data-price="${esc(r.key)}"`} inputmode="decimal" placeholder="цена, ₽" aria-label="Цена за ${esc(r.unit)}: ${esc(r.name)}" value="${r.price ? ru(r.price) : ""}"></td><td class="n" data-sum="${i}">${r.price ? ru(r.sum) + " ₽" : ""}</td></tr>`;
      let g = "", body = "";
      d.rows.forEach((r, i) => { if (r.group !== g) { g = r.group; body += `<tr class="g"><td colspan="4">${esc(g)}</td></tr>`; } body += show(r, i); });
      const c = R.check;
      return `<h2>Итог и КП</h2><p class="lead">Впишите цены для клиента с НДС. Позиции без цены уйдут в КП как «по запросу».</p>${R.items.some((x) => x.group === "Панели" && st.prices[x.key] == null && priceBook[x.key]) && volume().text ? `<p class="note">Цены панелей из прайса уже пересчитаны. ${volume().text}.</p>` : ""}
        <table class="kp"><thead><tr><th>Позиция</th><th class="n">Кол-во</th><th class="n">Цена с НДС, ₽</th><th class="n">Сумма</th></tr></thead><tbody>${body}</tbody></table>
        <button type="button" class="link" data-add="row">+ Своя строка: разгрузка, проект, другое</button>
        <div class="f">${field("disc", "Скидка на материалы", "%")}</div><p class="hint">Не действует на монтаж, доставку и свои строки. Размер согласуйте с ценовым комитетом.</p>
        <div class="split" id="split"></div>
        <div class="total" id="total"></div>
        <h3>Для КП</h3><div class="f"><label class="fld">Объект<input class="txt" data-t="name" value="${esc(st.name)}" placeholder="${esc(title())}"></label><label class="fld">Клиент<input class="txt" data-t="client" value="${esc(st.client)}"></label><label class="fld">Менеджер<input class="txt" data-me="name" value="${esc(me.name)}" autocomplete="name"></label><label class="fld">Телефон менеджера<input class="txt" data-me="phone" value="${esc(me.phone)}" inputmode="tel" autocomplete="tel"></label></div>
        <label class="fld" style="margin-top:16px">Условия, каждое с новой строки<textarea data-t="terms" placeholder="Например: оплата 50 / 50, срок от 15 рабочих дней">${esc(st.terms)}</textarea></label>
        <div class="note"><b>В КП попадут допущения:</b><ul style="margin:6px 0 0;padding-left:20px">${R.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>
        <div class="acts"><button type="button" class="red" data-do="pdf">Скачать КП в PDF</button><button type="button" data-do="xls">Скачать Excel</button><button type="button" data-do="keep">Запомнить цены в прайс</button></div>
        ${layoutBlock()}`;
    },
  };
  const schemes = (print) => (R.F && R.F.truss ? [["Рама", View.frame2d(R, print)], ["План колонн и анкеров", View.plan2d(R, print)]] : []);
  const metalBlock = () => `${schemes().map(([t, s]) => `<h3>${t}</h3><figure class="wall"><div class="scroll">${s}</div></figure>`).join("")}
    <h3>Нагрузки на фундамент, предварительно</h3><div class="scroll"><table class="plain"><tr><th>Опора</th><th>Штук</th><th>Вниз, т</th><th>Момент, т·м</th><th>Сдвиг, т</th><th>Анкеры</th></tr>${R.F.bases.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.n}</td><td>${ru(x.N / 9.81, 1)}</td><td>${ru(x.M / 9.81, 1)}</td><td>${ru(x.V / 9.81, 1)}</td><td>${x.bolts} М${x.d}</td></tr>`).join("")}</table></div><p class="hint">Расчётные значения на одну опору. Фундамент по ним проверяет проектировщик.</p>
    <h3>Металл по профилям</h3><div class="scroll"><table class="plain"><tr><th>Профиль</th><th>Метров</th><th>Тонн</th><th>С запасом, т</th></tr>${R.F.prof.map((x) => `<tr><td>${esc(x.name)}</td><td>${ru(x.m, 1)}</td><td>${ru(x.kg / 1000, 3)}</td><td>${ru((x.kg / 1000) * (1 + norms.steelWaste / 100), 3)}</td></tr>`).join("")}</table></div>
    <details><summary>Как считали</summary><p class="hint">Снег, ветер и сочетания по СП 20.13330.2016, прочность, устойчивость и гибкость упрощённо по СП 16.13330.2017. Колонны защемлены в фундаменте, фермы опираются шарнирно. Массу ферм сверили с ГОСТ 27579-88, общий тоннаж с данными заводов: отдельные каркасы могут отличаться на четверть и больше.</p></details>`;
  const layoutBlock = () => { if (R.F) return metalBlock(); const c = R.check; return R.core ? `<h3>Раскладка стен</h3>${c ? `<p class="hint">По раскладке ${ru(c.layout, 1)} м², по площади с запасом ${ru(norms.wallCheck)} % ${ru(c.area, 1)} м², расхождение ${ru(Math.abs(c.diff), 1)} %.</p>` : ""}${R.core.walls.map((w) => `<figure class="wall"><figcaption>${esc(w.title)}</figcaption><div class="scroll">${View.wall2d(w)}</div></figure>`).join("")}
        <h3>Пачки и машины, предварительно</h3><p class="hint">Пачки формируют под каждый заказ отдельно, поэтому их число и число машин подтверждает снабжение.</p><div class="scroll"><table class="plain"><tr><th>Машина</th><th>Пачки</th><th>Масса</th><th>Занято по длине</th></tr>${R.core.trucks.map((t) => `<tr><td>${t.no}</td><td>${t.packs.map((p) => p.id).join(", ")}</td><td>${ru(t.kg / 1000, 1)} т</td><td>${ru(t.fillL * 100, 0)} %</td></tr>`).join("")}</table></div>
        <div class="acts"><button type="button" data-do="pro">Открыть в подробном режиме</button></div><p class="hint">Там можно двигать проёмы и стойки, добавить перегородки, посмотреть загрузку машин. Доборка и крепёж в нём считаются по каталогу «Металл Профиль», поэтому числа по ним отличаются.</p>` : ""; };
  /* Последний шаг без цен: ведомость объёмов, цены проставляет снабжение в Битрикс24 */
  function volumes() {
    const d = rows(); let g = "", body = "";
    for (const r of d.rows) {
      if (r.group !== g) { g = r.group; body += `<tr class="g"><td colspan="3">${esc(g)}</td></tr>`; }
      const own = r.own != null, note = [r.unit === "шт" || own ? "" : r.meters ? `${ru(r.meters, 1)} п.м.` : r.unfold ? `${ru(r.pcs * 2)} п.м.` : "", r.calc ? `расчёт ${ru(r.calc)} шт` : "", r.note].filter(Boolean).join(" · ");
      body += `<tr><td>${own ? `<input class="ed" data-own="${r.own}" data-k="name" aria-label="Название" value="${esc(r.name)}"><button type="button" class="link" data-del="custom.${r.own}">Убрать</button>` : esc(r.name)}${note ? `<small>${esc(note)}</small>` : ""}${r.lens ? `<small class="lens">${r.lens.map((l) => `<span>${ru(l.L)} × ${l.n}</span>`).join("")}</small>` : ""}</td>
        <td class="n">${r.pcs && r.unit !== "шт" ? `${ru(r.pcs)} шт${r.unfold ? "<small>по 2 м</small>" : ""}` : ""}</td><td class="n">${own ? `<input class="p" style="width:70px" data-own="${r.own}" data-k="qty" inputmode="decimal" aria-label="Количество" value="${ru(r.qty)}">` : ru(r.qty, r.unit === "т" ? 3 : 2)} ${esc(r.unit)}</td></tr>`;
    }
    return `<h2>Объёмы</h2><p class="lead">Передайте ведомость снабжению, цены оно проставит в Битрикс24.${R.F ? "" : " Длины указаны в миллиметрах: длина × штук."}</p>${R.sum ? `<p class="note"><b>${esc(R.sum)}</b></p>` : ""}
      <table class="kp vol"><thead><tr><th>Позиция</th><th class="n">Штук</th><th class="n">Объём</th></tr></thead><tbody>${body}</tbody></table>
      <button type="button" class="link" data-add="row">+ Своя строка: разгрузка, проект, другое</button>
      <h3>Для ведомости</h3><div class="f"><label class="fld">Объект<input class="txt" data-t="name" value="${esc(st.name)}" placeholder="${esc(title())}"></label><label class="fld">Клиент<input class="txt" data-t="client" value="${esc(st.client)}"></label><label class="fld">Менеджер<input class="txt" data-me="name" value="${esc(me.name)}" autocomplete="name"></label><label class="fld">Телефон менеджера<input class="txt" data-me="phone" value="${esc(me.phone)}" inputmode="tel" autocomplete="tel"></label></div>
      <label class="fld" style="margin-top:16px">Примечание для снабжения<textarea data-t="terms" placeholder="Например: нужна доставка в Энгельс, срок до 1 марта">${esc(st.terms)}</textarea></label>
      <div class="note"><b>В ведомость попадут примечания:</b><ul style="margin:6px 0 0;padding-left:20px">${volNotes().map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>
      <div class="acts"><button type="button" class="red" data-do="xls">Скачать Excel</button><button type="button" data-do="pdf">Скачать PDF</button></div>
      <h3>Текст для Битрикс24</h3><p class="hint">${R.F ? "Можно вставить в комментарий к сделке." : "Раскладка записана так же, как во вкладке «Раскладка»: товар, цвета, «длина × шт»."}</p>
      <pre class="deal" id="deal" tabindex="0"></pre>
      <div class="acts">${R.F ? "" : `<button type="button" class="red" data-do="copyLay">Скопировать раскладку</button>`}<button type="button" ${R.F ? `class="red" ` : ""}data-do="copyAll">Скопировать всё</button></div>
      ${layoutBlock()}`;
  }
  const volNotes = () => [...R.flags.map((f) => `Проверить: ${f.where.toLowerCase()}, ${f.t}.`), ...R.notes.filter((n) => n !== Rules.PRELIM), ...(R.items.some((x) => x.unfold) ? ["Площадь доборных посчитана по типовым развёрткам, уточните её по чертежам."] : []), "Объёмы предварительные, перед заказом сверьте их с проектом."];
  const PAGE = ["kind", "size", "open", "mat", "ext", "kp"];
  const USES = {
    cold: { core: "ППС", t: 80, rt: 100, why: "Холодный склад: ППС 80 на стены и 100 на кровлю, если это разрешает проект. Если пожарные требования строгие, берите минвату." },
    warm: { core: "МВ", t: 100, rt: 120, why: "Тёплый склад или цех: минвата 100 на стены и 120 на кровлю. Для холодных регионов кровля 150." },
    food: { core: "МВ", t: 100, rt: 120, why: "Пищевое производство: минвата или ПИР по проекту, внутри белое пищевое покрытие." },
    plus: { core: "ПИР", t: 80, rt: 100, why: "Камера 0…+5 °C: ПИР 80–100 мм, стыки с герметиком. Уточните у проектировщика." },
    minus: { core: "ПИР", t: 150, rt: 200, why: "Камера −18 °C: ПИР от 150 мм. Минвата для камер холоднее −5 °C не подходит." },
  };
  const sheetHint = (m) => { const s = Rules.SHEETS[m]; return `Рабочая ширина ${ru(s.work * 1000)} мм, полная ${ru(s.full * 1000)} мм. Куда: ${s.use}.`; };

  /* ---------- цены ---------- */
  const SUR = ["Доплата за объём до 50 м², %", "Доплата за объём 50–100 м², %", "Скидка за объём от 100 м², %"];
  /* Проценты за объём панелей берём из прайса: доплата до 100 м², скидка от 100 м² */
  function volume() {
    const a = R.items.filter((x) => x.group === "Панели").reduce((s, x) => s + x.qty, 0), i = a < 50 ? 0 : a < 100 ? 1 : 2, v = priceBook[SUR[i]] || 0;
    return { v, k: i === 2 ? 1 - Math.min(v, 100) / 100 : 1 + v / 100, text: v ? `${SUR[i].replace(", %", "")}: ${ru(v)} %` : "" };
  }
  function priceOf(it) {
    if (st.prices[it.key] != null) return st.prices[it.key];
    let p = priceBook[it.key] || 0;
    if (p && it.group === "Панели") p = Math.round(p * volume().k);
    return p;
  }
  function rows() {
    const list = R.items.filter((x) => x.qty > 0).map((x) => ({ ...x, price: money ? priceOf(x) : 0 }));
    st.custom.forEach((c, i) => list.push({ group: "Дополнительно", key: "", name: c.name, qty: c.qty, unit: c.unit, price: money ? c.price : 0, own: i }));
    for (const r of list) r.sum = Math.round(r.price * r.qty * 100) / 100;
    const cents = (x) => Math.round(x * 100) / 100, parts = [], own = ["Работы", "Доставка", "Дополнительно"];
    for (const r of list) { let p = parts.find((x) => x.name === r.group); if (!p) parts.push((p = { name: r.group, sum: 0, missing: 0 })); p.sum = cents(p.sum + r.sum); if (!r.price) p.missing++; }
    const goods = parts.filter((p) => !own.includes(p.name)).reduce((s, p) => s + p.sum, 0), disc = money ? Math.min(100, st.disc || 0) : 0, off = cents((goods * disc) / 100);
    return { rows: list, parts, disc, off, total: cents(parts.reduce((s, p) => s + p.sum, 0) - off), missing: list.filter((r) => !r.price).length };
  }
  const title = () => { const { b, f, h } = st; return st.name || { panel: `Склад ${ru(b.L)} × ${ru(b.W)} × ${ru(b.H)} м`, sheet: `Профлист на здание ${ru(b.L)} × ${ru(b.W)} × ${ru(b.H)} м`, fence: `Забор ${ru(f.len)} м, высота ${ru(f.h)} м`, house: `Кровля дома ${ru(h.L)} × ${ru(h.W)} м`, metal: `Каркас ${ru(b.L)} × ${ru(b.W)} × ${ru(b.H)} м` }[st.kind]; };
  function facts() {
    const { b, h, f } = st, roof = { 2: "двускатная", 1: "односкатная", 0: "плоская" }[b.roof];
    if (st.kind === "fence") return [`Длина под профлист ${ru(R.len)} м, высота ${ru(f.h)} м`, `Профлист ${R.mark}${f.two ? ", с двух сторон" : ""}`, `Ворот ${f.gates}, калиток ${f.wickets}`];
    if (st.kind === "house") return [`Дом ${ru(h.L)} × ${ru(h.W)} м, крыша ${{ two: "двускатная", hip: "вальмовая", one: "односкатная" }[h.form]}`, `Уклон ${ru(h.deg)}°, свес ${ru(h.over)} м`, `Площадь крыши ${ru(R.area, 1)} м²`];
    if (st.kind === "metal") return [R.sum, `Каркас ${ru(b.L)} × ${ru(b.W)} м, высота колонн ${ru(b.H)} м, до низа фермы ${ru(R.F.clear)} м`, `Крыша ${st.m.att ? "односкатная, пристройка" : roof}${R.mid ? ", средний ряд колонн" : ""}${R.roof !== "0" ? `, уклон ${ru(b.slope)} %` : ""}`, `Шаг рам ${ru(R.F.B)} м, рам ${R.F.nf}`, `Районы: снег ${Rules.ROMAN[st.m.snow]}, ветер ${Rules.ROMAN[st.m.wind]}`];
    return [`Здание ${ru(b.L)} × ${ru(b.W)} м, высота стен ${ru(b.H)} м`, `Крыша ${roof}${b.roof !== "0" ? `, уклон ${ru(b.slope)} %, свес ${ru(b.over)} м` : ""}`, `Шаг колонн ${ru(b.step)} м`, ...(st.ops.length ? [`Проёмы: ${st.ops.map((o) => `${o.t.toLowerCase()} ${o.w}×${o.h} мм, ${o.n} шт`).join("; ")}`] : [])];
  }

  /* ---------- вывод ---------- */
  function problems() {
    const bad = (v) => !(v > 0), { b, f, h } = st, e = [];
    if (st.kind === "panel" || st.kind === "sheet") { if (bad(b.L) || bad(b.W) || bad(b.H)) e.push("Заполните длину, ширину и высоту здания."); if (bad(b.step)) e.push("Укажите шаг колонн."); if (Math.max(b.L, b.W) > 400 || b.H > 40) e.push("Размеры указаны в метрах, проверьте числа."); if (st.kind === "panel" && b.step < 2) e.push("Шаг колонн меньше 2 м, проверьте число."); if (b.roof !== "0" && (b.slope < 0 || b.slope > 100)) e.push("Проверьте уклон в процентах."); if (st.ops.some((o) => bad(o.w) || bad(o.h))) e.push("У каждого проёма нужны ширина и высота."); if (st.ops.some((o) => o.w < 300 || o.h < 300)) e.push("Размеры проёмов указаны в миллиметрах, проверьте числа."); }
    if (st.kind === "metal") {
      if (bad(b.L) || bad(b.W) || bad(b.H)) e.push("Заполните длину, ширину и высоту."); else if (b.L > 300 || b.H > 15 || b.H < 2.2 || b.W < 5 || b.W / (st.m.mid && !st.m.att ? 2 : 1) > 36) e.push("Считаем каркасы шириной от 5 м, с пролётом до 36 м, высотой от 2,2 до 15 м и длиной до 300 м.");
      if (!(b.step >= 2 && b.step <= 12)) e.push("Шаг рам должен быть от 2 до 12 м."); if (!(b.purlin >= 0.8 && b.purlin <= 3)) e.push("Шаг прогонов должен быть от 0,8 до 3 м."); if (!(b.fw >= 2)) e.push("Шаг стоек на торцах должен быть от 2 м."); if (st.m.wallType === "v" && !(b.rigel >= 0.6)) e.push("Шаг ригелей должен быть от 0,6 м.");
      if (b.slope > 60) e.push("Проверьте уклон в процентах."); if (st.m.depth && (st.m.depth < 0.5 || st.m.depth > 5)) e.push("Высота фермы: от 0,5 до 5 м, 0 для автоматического подбора."); if (st.m.fnd && (bad(st.m.fndD) || bad(st.m.fndH))) e.push("Укажите диаметр и глубину сваи.");
      if (st.ops.some((o) => o.w < 300 || o.h < 300)) e.push("Размеры проёмов указаны в миллиметрах, проверьте числа.");
    }
    if (st.kind === "fence") { if (bad(f.len) || bad(f.h) || bad(f.step)) e.push("Заполните длину, высоту и шаг столбов."); if (f.len > 20000 || f.h > 6) e.push("Размеры указаны в метрах, проверьте числа."); }
    if (st.kind === "house") { if (bad(h.L) || bad(h.W)) e.push("Заполните длину и ширину дома."); if (h.L > 200 || h.W > 200) e.push("Размеры указаны в метрах, проверьте числа."); if (bad(h.deg) || h.deg > 60) e.push("Уклон должен быть от 1 до 60 градусов."); }
    return e;
  }
  function recalc() {
    const e = problems();
    if (e.length) R = null; else try { R = Rules.calc(st, norms); } catch (err) { console.error(err); R = null; e.push("Не получилось посчитать, проверьте размеры."); }
    store.set(K.calc, st); side(e);
  }
  function side(errs = []) {
    if (!R) { $("#scheme").innerHTML = ""; $("#keys").innerHTML = ""; $("#sum").innerHTML = ""; $("#flags").innerHTML = errs.map((t) => `<div class="flag err">${esc(t)}</div>`).join(""); $("#barSum").textContent = ""; return; }
    draw();
    $("#keys").innerHTML = R.key.map(([a, b, c]) => `<div><span>${a}</span><b>${b}</b><span>${c}</span></div>`).join("");
    $("#flags").innerHTML = R.flags.length ? `<p class="good" style="margin:0 0 6px"><b>Проверьте:</b></p>` + R.flags.map((f) => `<div class="flag ${f.lvl === "err" ? "err" : ""}"><b>${esc(f.where)}.</b> ${esc(f.t.replace(/^./, (c) => c.toUpperCase()))}</div>`).join("") : `<p class="good" style="margin:0">Замечаний к расчёту нет.</p>`;
    const d = rows();
    $("#barSum").innerHTML = d.total ? `<b>${ru(d.total, 0)} ₽</b><br>${d.missing ? `без цены: ${d.missing}` : "предварительно, с НДС"}` : `<b>${R.key[0][1]}</b><br>${R.key[0][0].toLowerCase()}, ${R.key[0][2]}`;
    const split = d.total ? d.parts.map((p) => `<div><span>${esc(p.name)}</span><span>${p.sum ? ru(p.sum, 0) + " ₽" + (p.missing ? " + по запросу" : "") : "по запросу"}</span></div>`).join("") + (d.off ? `<div><span>Скидка на материалы ${ru(d.disc)} %</span><span>−${ru(d.off, 0)} ₽</span></div>` : "") : "";
    $("#sum").innerHTML = split && st.step !== 5 ? `${split}<div class="all"><span>Предварительно с НДС</span><span>${ru(d.total, 0)} ₽</span></div>` : ""; if ($("#split")) $("#split").innerHTML = split;
    if ($("#deal")) $("#deal").textContent = Rules.volumeText(pack());
    const t = $("#total"); if (t) t.innerHTML = `<div>Предварительный итог${d.total ? " с НДС" : ""}${d.missing ? `<br><span>без цены позиций: ${d.missing}</span>` : ""}</div><b>${d.total ? ru(d.total) + " ₽" : "нет цен"}</b>`;
    if (t) $$("[data-sum]").forEach((c) => { const r = d.rows[c.dataset.sum]; c.textContent = r && r.price ? ru(r.sum) + " ₽" : ""; });
  }
  const draw = () => { $("#scheme").innerHTML = View.view3d(st, R, yaw) + `<p>Поверните схему${st.kind === "fence" ? ", высота увеличена" : ""}</p>`; };
  function render(keep) {
    const y = scrollY, act = document.activeElement?.id;
    recalc();
    if (st.kind !== "metal") st.cover = st.kind;
    $$("#tabs button").forEach((x) => x.setAttribute("aria-pressed", String((x.dataset.tab === "metal") === (st.kind === "metal"))));
    $("#steps").innerHTML = STEPS().map((t, i) => `<li><button type="button" data-step="${i}" class="${i < st.step ? "done" : ""}" ${i === st.step ? 'aria-current="step"' : ""}><b>${i + 1}</b>${t}</button></li>`).join("");
    const p = PAGE[st.step];
    $("#mPrice").hidden = !money;
    $("#main").innerHTML = p === "kp" && !R ? `<h2>${STEPS()[5]}</h2><p class="note">Сначала исправьте размеры: ${esc(problems().join(" "))}</p>` : pages[p]();
    if (R) side(); // у шага «Итог» есть свои суммы
    $("#back").disabled = !st.step; $("#next").hidden = st.step === 5;
    if (keep) { scrollTo(0, y); if (act) document.getElementById(act)?.focus({ preventScroll: true }); }
  }
  /* После ввода в поле обновляем подсказки и отметки на месте: полная перерисовка сбила бы ввод в соседнем поле */
  function refresh() {
    recalc();
    const p = PAGE[st.step]; if (p === "kp") return;
    const main = $("#main"), next = document.createElement("div"); next.innerHTML = pages[p]();
    const pairs = (q, f) => { const a = $$(q, main), b = $$(q, next); if (a.length === b.length) a.forEach((x, i) => f(x, b[i])); };
    pairs(".hint, .cmp", (x, y) => { x.innerHTML = y.innerHTML; });
    pairs("input[type=checkbox]", (x, y) => { x.checked = y.checked; });
    pairs("button[data-set]", (x, y) => x.setAttribute("aria-pressed", y.getAttribute("aria-pressed")));
  }
  function go(i) { st.step = Math.max(0, Math.min(5, i)); render(); scrollTo(0, 0); const cur = $("#steps [aria-current]"); $("#steps").scrollLeft = cur.offsetLeft - 16; $("#main h2")?.setAttribute("tabindex", "-1"); $("#main h2")?.focus({ preventScroll: true }); }
  function toast(t) { const e = $("#toast"); e.textContent = t; e.hidden = false; clearTimeout(e.t); e.t = setTimeout(() => (e.hidden = true), 4000); }

  /* У профлиста уклон от 20 %, у панелей и каркаса обычно 10 %: для каждого расчёта помним свой уклон */
  function slopeFor(from, to) {
    if (from === to) return;
    st.slopes ||= {}; st.slopes[from] = [st.b.slope, st.b.slopeUnknown];
    [st.b.slope, st.b.slopeUnknown] = st.slopes[to] || [to === "sheet" ? Math.max(20, st.b.slope) : from === "sheet" ? st.slopes.panel?.[0] ?? 10 : st.b.slope, false];
  }

  /* ---------- события ---------- */
  const ints = /^(f\.(gates|wickets|corners)|ops\.\d+\.n|h\.chimneys\.\d+\.n)$/;
  document.addEventListener("input", (e) => {
    const t = e.target, d = t.dataset;
    if (d.n) { let v = Math.max(0, num(t.value)); if (ints.test(d.n)) v = Math.min(200, Math.round(v)); if (d.n === "disc") v = Math.min(100, v); set(d.n, v); if (d.n === "b.slope") st.b.slopeUnknown = false; if (d.n === "b.step") st.b.stepUnknown = false; }
    else if (d.t) set(d.t, d.t.endsWith("er") && d.t !== "pan.outer" && d.t !== "pan.inner" ? t.value : /color|outer|inner/.test(d.t) ? (/^\d{4}$/.test(t.value) ? t.value : get(d.t)) : t.value);
    else if (d.me) { me[d.me] = t.value; store.set(K.me, me); return; }
    else if ("sides" in d) { st.f.sidesText = t.value; st.f.sides = t.value.split(/[;+\s]+|,\s+|,(?=\d{2,})/).map(num).filter((x) => x > 0); }
    else if (d.price) { const v = num(t.value); if (t.value.trim() === "") delete st.prices[d.price]; else st.prices[d.price] = v; $$(`[data-price]`).forEach((x) => { if (x !== t && x.dataset.price === d.price) x.value = t.value; }); }
    else if (d.own) st.custom[d.own][d.k] = d.k === "name" ? t.value : num(t.value);
    else return;
    clearTimeout(timer); timer = setTimeout(recalc, 180);
  });
  document.addEventListener("change", (e) => {
    const t = e.target, d = t.dataset;
    if (d.c) { set(d.c, t.checked); if (d.c === "b.slopeUnknown" && t.checked) st.b.slope = st.kind === "sheet" ? 20 : 10; if (d.c === "b.stepUnknown" && t.checked) st.b.step = 6; render(true); }
    else if (d.s) { set(d.s, t.value); render(true); }
    else if (d.n && t.closest("main")) refresh();
    else if (d.t && /color|outer|inner/.test(d.t)) refresh();
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.set) {
      const old = get(d.set), num0 = typeof old === "number"; set(d.set, typeof old === "boolean" ? d.v === "true" : d.set === "m.wind" ? d.v : num0 ? +d.v : d.v);
      if (d.set === "kind" && d.v !== old) { if (old === "metal") st.step = 0; slopeFor(old, d.v); if (d.v === "house" || d.v === "fence") st.sh.color = d.v === "fence" ? "8017" : st.sh.color; }
      if (d.set === "pan.use") { const u = USES[d.v]; Object.assign(st.pan, { core: u.core, t: u.t, rt: u.rt }); }
      if (d.set === "pan.t") st.pan.rt = Rules.thicker(st.pan.t);
      if (d.set === "sh.roofMark" && Rules.SHEETS[d.v].high && st.sh.rmetal < 0.7) st.sh.rmetal = 0.7;
      if (d.set === "h.mark" && d.v === "Монкатта") st.h.step = 350;
      render(true);
    } else if (d.tab) { const k = d.tab === "metal" ? "metal" : st.cover || "panel"; if (k !== st.kind) { slopeFor(st.kind, k); st.kind = k; history.replaceState(null, "", k === "metal" ? "#metal" : location.pathname + location.search); go(0); } }
    else if (d.step) go(+d.step);
    else if (d.del) { const k = d.del.split("."), i = k.pop(); get(k.join(".")).splice(i, 1); render(true); }
    else if (d.add) {
      const N = { gate: { t: "Ворота", w: 4000, h: 4000, n: 1, wall: "Торцы" }, door: { t: "Дверь", w: 1000, h: 2100, n: 1, wall: "Б" }, win: { t: "Окно", w: 1500, h: 1200, n: 4, wall: "А+Б", sill: 1500 } };
      if (N[d.add]) st.ops.push(N[d.add]); if (d.add === "chimney") st.h.chimneys.push({ a: 60, b: 60, n: 1 }); if (d.add === "row") st.custom.push({ name: "Разгрузка", qty: 1, unit: "усл.", price: 0 });
      render(true);
    } else if (d.do) act[d.do](b);
  });
  $("#next").onclick = () => go(st.step + 1); $("#back").onclick = () => go(st.step - 1);
  { // поворот схемы
    let x = null; const s = $("#scheme");
    s.addEventListener("pointerdown", (e) => { x = e.clientX; s.setPointerCapture(e.pointerId); });
    s.addEventListener("pointermove", (e) => { if (x == null || !R) return; yaw -= (e.clientX - x) / 120; x = e.clientX; draw(); });
    for (const n of ["pointerup", "pointercancel"]) s.addEventListener(n, () => (x = null));
  }

  /* ---------- выгрузка ---------- */
  const fileName = (what, ext) => `${what} ${title()}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90) + "." + ext;
  const pack = () => { const d = rows(); return { ...d, rows: d.rows.map((r) => ({ ...r, sub: !money ? (r.group.startsWith("Крепёж") ? "" : r.note) : [r.pcs ? `${ru(r.pcs)} шт` : "", r.len ? `${ru(r.len, 1)} п.м.` : "", r.group.startsWith("Крепёж") ? "" : r.note].filter(Boolean).join(", ") })), title: title(), client: st.client, manager: me.name, phone: me.phone, date: new Date().toLocaleDateString("ru-RU"), facts: facts(), money, notes: money ? R.notes : volNotes(), terms: st.terms, scheme: View.view3d(st, R, yaw, true), walls: R.core ? R.core.walls.map((w) => ({ title: w.title, svg: View.wall2d(w, true) })) : schemes(true).map(([title, svg]) => ({ title, svg })), metal: !!R.F }; };
  const busy = async (b, f) => { b.disabled = true; try { await f(); } catch (e) { if (e?.code !== "declined") { console.error(e); toast("Файл не получился. Обновите страницу и попробуйте ещё раз."); } } b.disabled = false; };
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); } catch (e) {
      const t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select();
      const ok = document.execCommand("copy"); t.remove(); if (!ok) return toast("Браузер не дал скопировать. Выделите текст и скопируйте вручную.");
    }
    toast(done);
  }
  const act = {
    pdf: (b) => busy(b, () => Export.kpPdf(pack(), fileName(money ? "КП СКИФ" : "Объёмы СКИФ", "pdf"))),
    copyLay: () => copy(Rules.layoutText(rows().rows), "Раскладка скопирована."),
    copyAll: () => copy(Rules.volumeText(pack()), "Ведомость скопирована."),
    xls: (b) => busy(b, () => Export.specBook(pack(), R, fileName(money ? "Расчёт СКИФ" : "Объёмы СКИФ", "xlsx"))),
    keep() { const n = Object.entries(st.prices).filter(([, v]) => v > 0); const panel = new Set(R.items.filter((x) => x.group === "Панели").map((x) => x.key)), vol = volume().k || 1; for (const [k, v] of n) priceBook[k] = panel.has(k) ? Math.round((v / vol) * 100) / 100 : v; store.set(K.price, priceBook); toast(n.length ? `Запомнили цен: ${n.length}. Они подставятся в следующие расчёты.` : "Сначала впишите цены."); },
    pro() { const m = Rules.panelProject(st, { ...Rules.NORMS, ...norms }); m.project.name = title(); store.set("tsp-kit-handoff", { project: m.project, params: m.P }); location.href = "pro/"; },
    tpl: (b) => busy(b, () => Export.book([["Прайс", priceRows(), [58, 10, 14]]], "Прайс для калькулятора СКИФ.xlsx")),
    load: () => $("#filePrice").click(),
    wipe(b) { if (b.dataset.sure) { priceBook = {}; store.set(K.price, priceBook); $("#dlg").close(); render(true); toast("Прайс очищен."); } else { b.dataset.sure = 1; b.textContent = "Точно очистить?"; } },
    close: () => $("#dlg").close(),
    reset() { norms = { ...Rules.NORMS }; store.set(K.norms, {}); normsDlg(); render(true); },
  };
  /* Все позиции, которые умеет калькулятор, с текущими ценами */
  function priceRows() {
    const out = [["Позиция", "Ед.", "Цена с НДС, ₽"]], add = (k, u) => out.push([k, u, priceBook[k] || ""]);
    for (const c of ["МВ", "ПИР", "ППС"]) { for (const w of [1190, 1000]) for (const t of [50, 80, 100, 120, 150, 200]) add(`Стена ${c} ${t} мм (${w})`, "м²"); for (const t of [80, 100, 120, 150, 200, 250]) add(`Кровля ${c} ${t} мм`, "м²"); }
    SUR.forEach((k) => add(k, "%"));
    for (const m of Object.keys(Rules.SHEETS)) for (const t of Rules.SHEETS[m].high ? [0.7, 0.8, 0.9] : [0.4, 0.45, 0.5, 0.55, 0.6, 0.7]) for (const z of ["RAL", "ОЦ"]) add(`Профлист ${m} ${ru(t)} мм ${z}`, "м²");
    for (const m of Object.keys(Rules.TILES)) if (!Rules.TILES[m].sheet) for (const t of [0.45, 0.5]) add(`Металлочерепица ${m} ${ru(t)} мм RAL`, "м²");
    add("Доборные элементы", "м²");
    const N = { ...Rules.NORMS, ...norms }; for (const L of [...new Set([...[50, 80, 100, 120, 150, 200].map((t) => t + N.scrWallAdd), ...[80, 100, 120, 150, 200, 250].map((t) => t + N.scrRoofAdd)])].sort((a, b) => a - b)) add(`Саморез 5,5/6,3×${L}`, "шт");
    for (const s of ["4,8×19", "4,8×35", "4,8×70", "5,5×19", "5,5×25", "4,2×16"]) add(`Саморез ${s}`, "шт");
    for (const [k, u] of [["Лента бутиловая", "п.м."], ["Герметик 280 мл", "шт"], ["Уплотнитель под конёк", "п.м."], ["Y-тройник конька", "шт"], ["Снегозадержатель СЗТ-150, п.м.", "п.м."], ["Столб 60×60", "шт"], ["Столб 80×80", "шт"], ["Лага 40×20", "шт"], ["Лага 40×25", "шт"], ["Лага 60×30", "шт"]]) add(k, u);
    for (const k of ["Жёлоб 3 м", "Держатель жёлоба", "Соединитель жёлоба", "Угол жёлоба наружный 90°", "Заглушка жёлоба", "Воронка", "Паук", "Колено 60°", "Соединительная труба 1 м", "Труба 3 м", "Держатель трубы", "Колено сливное"]) add(k, "шт");
    add("Доставка", "маш."); add("Металлоконструкции", "т"); for (const d of [16, 20, 24, 30, 36, 42]) add(`Анкерный блок М${d}`, "шт"); add("Болты, гайки, шайбы", "кг"); add("Бетон для свай", "м³"); add("Арматура для свай", "т");
    for (const [k, u] of Rules.WORKS) add(k, u);
    return out;
  }
  function priceDlg() {
    const n = Object.keys(priceBook).length;
    $("#dlg").innerHTML = `<h2>Прайс</h2><p>${n ? `Загружено цен: ${n}.` : "Цены пока не загружены."} Прайс хранится только в этом браузере и на сайт не попадает.</p><p class="hint">Скачайте таблицу, впишите цены для клиента с НДС в последний столбец и загрузите её обратно. Там же строки с доплатой за малый объём панелей и скидкой от 100 м². В КП любую цену можно поменять.</p><div class="acts"><button type="button" class="red" data-do="load">Загрузить Excel</button><button type="button" data-do="tpl">Скачать таблицу</button>${n ? `<button type="button" data-do="wipe">Очистить</button>` : ""}<button type="button" data-do="close">Закрыть</button></div>`;
    $("#dlg").open || $("#dlg").showModal();
  }
  const NF = [
    ["foam", "Зазор на пену", "мм", "вычитается один раз из каждой панели"], ["wallCheck", "Запас в проверке стен по площади", "%", "сравнивается с раскладкой"], ["wallReserve", "Запасные стеновые панели сверх раскладки", "%", ""], ["roofReserve", "Запас кровельных панелей", "%", "обычно 5–10 %, в ведомости отдельной строкой"], ["roofOverlap", "Нахлёст кровельных панелей по скату", "мм", ""], ["roofOne", "Кровельная панель одним листом, не длиннее", "м", "длиннее 12 м согласуют с заводом"],
    ["sheetReserve", "Запас профлиста", "%", ""], ["sheetOverlap", "Нахлёст рядов профлиста на кровле", "мм", ""], ["tileReserve", "Запас листа на кровлю дома", "%", ""], ["tileOverlap", "Нахлёст рядов металлочерепицы", "мм", ""],
    ["doborReserve", "Запас доборных", "%", ""], ["fixReserve", "Запас крепежа", "%", ""], ["scrWall", "Саморезов на м² стены", "шт", ""], ["scrRoof", "Саморезов на м² кровли из панелей", "шт", ""], ["scrWallAdd", "Саморез на стену: толщина панели плюс", "мм", ""], ["scrRoofAdd", "Саморез на кровлю из панелей: толщина плюс", "мм", "крепим в гребень волны"], ["scrHouse", "Саморезов на м² кровли дома", "шт", "обычно 6–8"], ["steelDetails", "Каркас: фасонки и сварка", "%", "от массы ферм"], ["steelWaste", "Каркас: запас металла на раскрой", "%", ""], ["pipeArea", "Площадь крыши на одну трубу водостока", "м²", ""],
  ];
  function normsDlg() {
    $("#dlg").innerHTML = `<h2>Настройки</h2><label class="chk"><input type="checkbox" id="money" ${money ? "checked" : ""}> Считать цены и делать КП</label><p class="hint">Обычно выключено: цены проставляет снабжение в Битрикс24. Если включить, появятся кнопка «Прайс», цены и КП в PDF.</p><h3>Нормы расчёта</h3><p class="hint">Меняйте, если правило или завод другие. Нормы сохраняются в этом браузере.</p>${NF.map(([k, t, u, h]) => `<label class="nrm"><span>${t}${h ? `<small>${h}</small>` : ""}</span><span class="fld"><span class="in"><input data-norm="${k}" inputmode="decimal" value="${ru(norms[k])}"><span>${u}</span></span></span></label>`).join("")}
      <div class="acts"><button type="button" class="red" data-do="close">Готово</button><button type="button" data-do="reset">Вернуть исходные</button></div>`;
    $("#dlg").open || $("#dlg").showModal();
  }
  $("#dlg").addEventListener("change", (e) => { if (e.target.id === "money") { money = e.target.checked; store.set(K.money, money); render(true); return; } const k = e.target.dataset.norm; if (!k) return; norms[k] = Math.max(0, num(e.target.value)); store.set(K.norms, norms); render(true); });
  $("#mPrice").onclick = priceDlg; $("#mNorms").onclick = normsDlg;
  $("#mNew").onclick = () => { const old = st; st = clone(START); if (old.kind === "metal") st.kind = "metal"; st.cover = old.cover || st.cover; go(0); toast("Начат новый расчёт. Прежний можно вернуть кнопкой «Назад» в течение минуты."); undo = old; $("#back").disabled = false; setTimeout(() => (undo = null), 60000); };
  let undo = null; const back = $("#back").onclick; $("#back").onclick = () => { if (undo && st.step === 0) { st = undo; undo = null; go(st.step); toast("Прежний расчёт вернулся."); } else back(); };
  $("#mSave").onclick = (e) => busy(e.currentTarget, () => Export.save(fileName("Расчёт", "json"), new Blob([JSON.stringify({ format: "skif-calc", calc: { ...st, prices: Object.fromEntries((R ? R.items : []).map((x) => [x.key, priceOf(x)]).filter((x) => x[1])) } }, null, 1)], { type: "application/json" })));
  $("#mOpen").onclick = () => $("#fileCalc").click();
  $("#fileCalc").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (d.format === "tsp-kit") { store.set("tsp-kit-handoff", { project: d.project, params: d.params }); location.href = "pro/"; return; } if (d.format !== "skif-calc" || !(KINDS[d.calc?.kind] || d.calc?.kind === "metal")) throw 0; st = merge(clone(START), d.calc); go(5); toast("Расчёт открыт."); } catch (x) { toast("Это не файл расчёта СКИФ."); }
  };
  $("#filePrice").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { const p = await Export.readPrice(f), known = new Set(priceRows().map((r) => r[0])), ok = Object.entries(p).filter(([k]) => known.has(k)); if (!ok.length) throw 0; priceBook = { ...priceBook, ...Object.fromEntries(ok) }; store.set(K.price, priceBook); $("#dlg").close(); render(true); toast(`Загружено цен: ${ok.length}.`); } catch (x) { console.error(x); toast("В файле не нашлись позиции калькулятора. Скачайте таблицу из окна «Прайс» и впишите цены в неё."); } };
  self.SkifCalc = { priceRows, get state() { return st; }, get result() { return R; } };
  if (location.hash === "#metal") { st.kind = "metal"; st.step = 0; }
  st.step = Math.min(5, st.step || 0); render();
})();

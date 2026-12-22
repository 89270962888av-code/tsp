/* Выгрузка: КП в PDF, Excel, прайс. Библиотеки лежат в vendor/ и загружаются только по нажатию. */
(function (root) {
  "use strict";
  const load = (src) => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error(src)); document.head.append(s); });
  let pdf, xls;
  const needPdf = () => (pdf ||= load("vendor/pdfmake.min.js").then(() => load("vendor/vfs_fonts.js")).catch((e) => { pdf = null; throw e; }));
  const needXls = () => (xls ||= load("vendor/xlsx.full.min.js").catch((e) => { xls = null; throw e; }));

  async function save(name, blob) {
    const api = root.claude && typeof root.claude.use === "function" ? await Promise.resolve(root.claude.use("downloads")).catch(() => null) : null;
    if (api) return api.save({ filename: name, data: blob });
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 20000);
  }
  const dataUrl = async (src) => { const b = await (await fetch(src)).blob(); return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); };
  const money = (x) => Number(x).toLocaleString("ru-RU", { maximumFractionDigits: 2 });
  const lensText = (l) => (l ? "Длины, мм × шт: " + l.map((x) => `${x.L} × ${x.n}`).join("; ") : "");

  /* d: {title, client, manager, phone, date, facts[], rows[], total, missing, notes[], terms, scheme, walls[]} */
  async function kpPdf(d, file) {
    await needPdf();
    const logo = await dataUrl("img/logo.png").catch(() => null), RED = "#821308", MUTE = "#5f5a59";
    const body = [(d.money ? ["Наименование", "Кол-во", "Ед.", "Цена с НДС, ₽", "Сумма, ₽"] : ["Наименование", "Штук", "П.м.", "Объём", "Ед."]).map((t, i) => ({ text: t, color: "#ffffff", fillColor: RED, bold: true, alignment: i ? "right" : "left" }))];
    let g = "";
    for (const r of d.rows) {
      // заголовок раздела стоит в одной строке таблицы с первой позицией, чтобы не оставался один внизу листа
      const head = r.group !== g; g = r.group;
      const cells = [{ stack: [{ text: r.name }, ...[r.sub, lensText(r.lens)].filter(Boolean).map((t) => ({ text: t, fontSize: 7.5, color: MUTE }))] }, ...(!d.money ? [r.unit !== "шт" && r.pcs ? money(r.pcs) : "", r.unit !== "п.м." && (r.unfold ? r.pcs * 2 : r.meters) ? money(r.unfold ? r.pcs * 2 : r.meters) : "", r.unit === "т" ? Number(r.qty).toLocaleString("ru-RU", { maximumFractionDigits: 3 }) : money(r.qty), r.unit].map((t) => ({ text: t, alignment: "right" })) : [{ text: money(r.qty), alignment: "right" }, { text: r.unit, alignment: "right" }, { text: r.price ? money(r.price) : "по запросу", alignment: "right", color: r.price ? "#1a1a1a" : MUTE }, { text: r.price ? money(r.sum) : "", alignment: "right" }])];
      if (head) { cells[0].stack.unshift({ text: g, bold: true, color: RED, fontSize: 10.5, margin: [0, 7, 0, 3] }); for (const c of cells.slice(1)) c.margin = [0, 22.1, 0, 0]; }
      body.push(cells);
    }
    const split = [];
    if (d.total && d.parts.length > 1) {
      for (const p of d.parts) split.push([p.name, { text: p.sum ? `${money(p.sum)} ₽${p.missing ? " + по запросу" : ""}` : "по запросу", alignment: "right" }]);
      if (d.off) split.push([`Скидка на материалы ${money(d.disc)} %`, { text: `−${money(d.off)} ₽`, alignment: "right" }]);
    }
    const doc = {
      info: { title: `${d.money ? "КП" : "Объёмы"} СКИФ: ${d.title}`, author: "ГК «СКИФ»" }, pageSize: "A4", pageMargins: [40, 36, 40, 48],
      defaultStyle: { font: "Roboto", fontSize: 9.5, lineHeight: 1.15, color: "#1a1a1a" },
      footer: (p, n) => ({ columns: [{ text: "ГК «СКИФ» · +7 (800) 201-36-94 · skifholding.ru · info@skifholding.ru" }, { text: `${p} / ${n}`, alignment: "right", width: 50 }], margin: [40, 14, 40, 0], fontSize: 8, color: MUTE }),
      content: [
        { columns: [logo ? { image: logo, width: 92 } : { text: "СКИФ", bold: true, fontSize: 24, color: RED }, { stack: [{ text: d.money ? "Коммерческое предложение" : "Ведомость объёмов", fontSize: 19, bold: true, color: RED }, { text: `${d.money ? "предварительное, " : ""}от ${d.date}`, color: MUTE, fontSize: 10.5 }], alignment: "right" }] },
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 2, lineColor: RED }], margin: [0, 10, 0, 10] },
        { columns: [{ width: "*", stack: [{ text: d.title, bold: true, fontSize: 13, margin: [0, 0, 0, 4] }, d.client ? { text: `${d.money ? "Для" : "Клиент"}: ${d.client}`, margin: [0, 0, 0, 4] } : "", { ul: d.facts, markerColor: RED }] }, { width: 190, svg: d.scheme, fit: [190, 118] }], columnGap: 14, margin: [0, 0, 0, 4] },
        { table: { headerRows: 1, dontBreakRows: true, widths: d.money ? ["*", 48, 34, 70, 72] : ["*", 48, 52, 62, 40], body }, layout: { hLineColor: () => "#e0d9d7", hLineWidth: () => 0.6, vLineWidth: () => 0, paddingTop: () => 2.4, paddingBottom: () => 2.2 } },
        !d.money ? "" : { unbreakable: true, stack: [
          split.length ? { text: "Итого по разделам", bold: true, color: RED, margin: [0, 10, 0, 2] } : "",
          split.length ? { table: { widths: ["*", "auto"], body: split }, layout: { hLineColor: () => "#e0d9d7", hLineWidth: () => 0.6, vLineWidth: () => 0, paddingTop: () => 2, paddingBottom: () => 1.6 } } : "",
          { table: { widths: ["*", "auto"], body: [[{ text: d.missing && d.total ? "Предварительный итог с НДС, без позиций «по запросу»" : d.total ? "Предварительный итог с НДС" : "Предварительный итог", color: "#ffffff", margin: [4, 5, 0, 3] }, { text: d.total ? `${money(d.total)} ₽` : "по запросу", color: "#ffffff", bold: true, fontSize: 15, alignment: "right", margin: [0, 2, 4, 2] }]] }, layout: { fillColor: () => RED, hLineWidth: () => 0, vLineWidth: () => 0 }, margin: [0, 8, 0, 10] },
        ] },
        { stack: [{ text: d.money ? "Условия и допущения" : "Примечания", bold: true, color: RED, margin: [0, d.money ? 0 : 10, 0, 3] }, { ul: [...d.notes, ...(d.terms ? d.terms.split("\n").filter((x) => x.trim()) : [])], markerColor: RED }], unbreakable: true },
        d.manager || d.phone ? { text: [{ text: d.money ? "Ваш менеджер: " : "Менеджер: ", color: MUTE }, { text: [d.manager, d.phone].filter(Boolean).join(", "), bold: true }], margin: [0, 10, 0, 0] } : "",
        ...(d.walls && d.walls.length ? [{ text: d.metal ? "Схемы каркаса" : "Раскладка стеновых панелей", bold: true, fontSize: 14, color: RED, pageBreak: "before", margin: [0, 0, 0, 4] }, { text: d.metal ? "Предварительный подбор сечений, не заменяет раздел КМ." : "Числа на панелях: длина, мм. Раскладку перед заказом сверяем с проектом.", color: MUTE, margin: [0, 0, 0, 8] }, ...d.walls.map((w) => ({ stack: [{ text: w.title, bold: true, margin: [0, 0, 0, 3] }, { svg: w.svg, fit: [515, d.metal ? 330 : 158] }], unbreakable: true, margin: [0, 0, 0, 10] }))] : []),
      ],
    };
    const blob = await new Promise((ok, no) => { try { root.pdfMake.createPdf(doc).getBlob(ok); } catch (e) { no(e); } });
    await save(file, blob);
  }

  async function book(sheets, file) {
    await needXls();
    const X = root.XLSX, wb = X.utils.book_new();
    for (const [name, rows, widths] of sheets) { const ws = X.utils.aoa_to_sheet(rows); ws["!cols"] = widths.map((wch) => ({ wch })); X.utils.book_append_sheet(wb, ws, name); }
    await save(file, new Blob([X.write(wb, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  }
  function specBook(d, r, file) {
    const n = (x) => Math.round(x * 100) / 100;
    const S = !d.money ? [["Объёмы", [["Объект", d.title], ["Клиент", d.client || ""], ["Менеджер", [d.manager, d.phone].filter(Boolean).join(", ")], ["Дата", d.date], ...d.facts.map((t) => ["", t]), [], ["Раздел", "Наименование", "Характеристики", "Штук", "П.м.", "Объём", "Ед."], ...d.rows.map((x) => [x.group, x.name, x.note || "", x.unit === "шт" ? "" : x.pcs ?? "", x.unfold ? x.pcs * 2 : x.meters ?? "", x.qty, x.unit]), [], ...[...d.notes, ...(d.terms || "").split("\n").filter((t) => t.trim())].map((t) => ["Примечание", t])], [24, 52, 48, 9, 10, 11, 8]]] : [["Спецификация", [["Объект", d.title], ["Клиент", d.client || ""], ["Дата", d.date], [], ["Раздел", "Наименование", "Характеристики", "Шт", "П.м.", "Кол-во", "Ед.", "Цена с НДС, ₽", "Сумма, ₽"], ...d.rows.map((x) => [x.group, x.name, x.note || "", x.pcs ?? "", x.len ?? x.meters ?? "", x.qty, x.unit, x.price || "", x.price ? n(x.sum) : ""]), [], ...(d.off ? [["", "", "", "", "", "", "", `Скидка на материалы ${d.disc} %`, -n(d.off)]] : []), ["", "", "", "", "", "", "", "Итого с НДС", n(d.total)], [], ...d.notes.map((t) => [t])], [24, 48, 48, 8, 9, 10, 7, 12, 14]]];
    const L = d.rows.filter((x) => x.lens).flatMap((x) => x.lens.map((l) => [x.name, l.L, l.n, n((l.L * l.n) / 1000)]));
    if (L.length) S.push(["Длины", [["Материал", "Длина, мм", "Шт", "П.м."], ...L], [52, 12, 8, 10]]);
    if (r.F) {
      const f = r.F, t = (x) => Math.round(x) / 1000;
      S.push(["Металл по профилям", [["Профиль", "Метров", "Тонн", "Тонн с запасом на раскрой"], ...f.prof.map((x) => [x.name, n(x.m), t(x.kg), t((x.kg * r.order) / r.kg)])], [30, 12, 12, 26]]);
      S.push(["Базы и нагрузки", [["Предварительно, на одну опору. Фундамент проверяет проектировщик."], ["Опора", "Штук", "Вниз, т", "Момент, т·м", "Сдвиг, т", "Плита, мм", "Анкеры"], ...f.bases.map((x) => [x.name, x.n, n(x.N / 9.81), n(x.M / 9.81), n(x.V / 9.81), `${Math.round(x.a * 1000)}×${Math.round(x.b * 1000)}×${x.pt}`, `${x.bolts} М${x.d}`])], [30, 8, 11, 13, 11, 16, 12]]);
    }
    const EARLY = "Предварительно: пачки формируют под каждый заказ, число пачек и машин подтверждает снабжение.";
    if (r.core) {
      const c = r.core;
      S.push(["Раскладка", [["Стена", "Марка", "Ряд", "x от оси, мм", "x до, мм", "Низ, мм", "Верх, мм", "Длина, мм", "Вырезы"], ...c.walls.flatMap((w) => w.pieces.map((p) => [w.code, p.mark, p.row + 1, p.x0, p.x1, p.y0, p.y1, p.L, p.cuts.map((q) => `${q.x1 - q.x0}×${q.y1 - q.y0}`).join("; ")]))], [8, 12, 6, 13, 12, 10, 10, 11, 24]]);
      S.push(["Панели", [["Поз.", "Обозначение", "Длина, мм", "Ширина, мм", "Шт", "м²", "кг", "Марки", "Примечание"], ...c.order.map((o) => [o.pos, o.desig, o.L, o.W, o.n, n(o.area), Math.round(o.kg), o.marks.join(", "), o.notes.join("; ")]), ...d.rows.filter((x) => /, запас .*%$/.test(x.name)).map((x) => ["", x.name, x.lens[0].L, "", x.pcs, n(x.qty), "", "", x.note])], [6, 66, 11, 11, 6, 10, 9, 40, 60]]);
      S.push(["Пачки", [[EARLY], ["Пачка", "Тип", "Шт", "Длины, мм", "Высота, мм", "м²", "Масса, кг", "Содержимое", "Машина"], ...c.packs.map((p) => [p.id, p.kind === "fi" ? "доборка и крепёж" : `${p.kind === "roof" ? "кровля" : "стена"} ${p.t}`, p.n || "", p.lengths, p.h, n(p.area || 0), Math.round(p.kg), p.content, p.truck])], [9, 18, 6, 14, 11, 9, 11, 60, 9]]);
      S.push(["Машины", [[EARLY], ["Машина", "Ряд", "Место от кабины", "Ярус", "Пачка", "Длина, мм", "Масса, кг"], ...c.trucks.flatMap((t) => t.lanes.flatMap((lane, i) => lane.flatMap((s, j) => s.items.map((p, q) => [t.no, i + 1, j + 1, q + 1, p.id, p.lengths, Math.round(p.kg)]))))], [9, 6, 16, 7, 9, 14, 11]]);
    }
    if (r.flags.length) S.push(["Проверить", [["Где", "Что"], ...r.flags.map((f) => [f.where, f.t])], [20, 110]]);
    return book(S, file);
  }
  /* Прайс: первый столбец — позиция, последнее число в строке — цена */
  async function readPrice(file) {
    await needXls();
    const wb = root.XLSX.read(await file.arrayBuffer(), { type: "array" }), out = {};
    for (const name of wb.SheetNames) for (const row of root.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true })) {
      const key = String(row[0] ?? "").trim(), v = row.slice(1).map((x) => (typeof x === "number" ? x : parseFloat(String(x ?? "").replace(/[\s\u00a0]/g, "").replace(",", ".")))).filter((x) => x > 0).pop();
      if (key && v) out[key] = v;
    }
    return out;
  }
  root.Export = { kpPdf, specBook, book, readPrice, save };
})(self);

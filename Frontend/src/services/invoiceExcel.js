import ExcelJS from "exceljs";
import { emptyText } from "./invoice";

const ink = "FF152D48",
  teal = "FF096E64",
  gold = "FFBD944D",
  white = "FFFFFFFF",
  muted = "FF50677E";
const currencyFormat = "#,##0.00;[Red]-#,##0.00;0.00";
const formula = (formula, result) => ({ formula, result });
const fill = (argb) => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
});

async function addLogo(book, sheet, src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 180;
  const scale = 180 / Math.max(image.width, image.height);
  const w = image.width * scale,
    h = image.height * scale;
  canvas.getContext("2d").drawImage(image, (180 - w) / 2, (180 - h) / 2, w, h);
  const id = book.addImage({ base64: canvas.toDataURL(), extension: "png" });
  sheet.addImage(id, {
    tl: { col: 0.14, row: 1.25 },
    ext: { width: 65, height: 65 },
    editAs: "oneCell",
  });
}

export async function invoiceExcel(m) {
  const book = new ExcelJS.Workbook();
  book.creator = m.brand;
  book.title = m.title + " " + m.ref;
  book.calcProperties.fullCalcOnLoad = true;
  const sheet = book.addWorksheet(m.title, {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      printTitlesRow: "10:10",
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.6,
        header: 0.2,
        footer: 0.25,
      },
    },
    headerFooter: {
      oddFooter: "&L" + m.brand + "&C" + m.ref + "&RPage &P of &N",
    },
  });
  const widths = m.directory
    ? [13, 27, 19, 16, 17, 17, 20]
    : m.title === "SUMMARY"
      ? [17, 22, 26, 15, 17, 17, 20]
      : [17, 28, 17, 15, 17, 17, 20];
  sheet.columns = widths.map((width) => ({ width }));
  function cell(
    row,
    from,
    to,
    value,
    {
      bg = white,
      color = ink,
      size = 11,
      bold = false,
      right = false,
      center = false,
      font = "Calibri",
      line = false,
      format,
    } = {},
  ) {
    if (to > from) sheet.mergeCells(row, from, row, to);
    const c = sheet.getCell(row, from);
    c.value = value;
    c.font = { name: font, size, bold, color: { argb: color } };
    c.fill = fill(bg);
    c.alignment = {
      vertical: "middle",
      horizontal: center ? "center" : right ? "right" : "left",
      indent: center ? 0 : 1,
      wrapText: typeof value === "string",
    };
    if (line)
      c.border = { bottom: { style: "thin", color: { argb: "FFDCE5EE" } } };
    if (format) c.numFmt = format;
    return c;
  }
  const height = (row, h) => {
    sheet.getRow(row).height = h;
  };
  function lines(value, chars) {
    return String(value || "")
      .split("\n")
      .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / chars)), 0);
  }
  height(1, 4);
  cell(1, 1, 2, "", { bg: gold });
  cell(1, 3, 7, "", { bg: ink });
  height(2, 37);
  height(3, Math.max(21, lines(m.contacts[0], 60) * 16));
  height(4, Math.max(20, lines(m.contacts[1], 60) * 16));
  sheet.mergeCells("A2:A4");
  if (m.logo) await addLogo(book, sheet, m.logo);
  else
    cell(2, 1, 1, "AG", {
      font: "Georgia",
      size: 24,
      bold: true,
      center: true,
      bg: ink,
      color: "FFE6C587",
    });
  cell(2, 2, 4, m.brand, { font: "Georgia", size: 20, bold: true });
  cell(2, 5, 7, m.title, { size: 22, right: true, bold: true });
  for (let i = 0; i < 2; i++)
    cell(3 + i, 2, 4, m.contacts[i] || "", { size: 10, color: muted });
  cell(3, 5, 7, "REF   /   " + m.ref, { bold: true, right: true, color: teal });
  height(5, 10);
  cell(6, 1, 4, m.label.toUpperCase(), { bold: true, color: teal, size: 10 });
  height(6, 21);
  cell(7, 1, 4, m.name, { size: 16, bold: true });
  height(7, Math.max(26, lines(m.name, 40) * 23));
  cell(8, 1, 4, m.details.join("\n"), { color: muted });
  height(8, Math.max(25, lines(m.details.join("\n"), 58) * 18));
  [
    ["Issued", m.issued],
    [m.directory ? "Filter" : "Period", m.period],
    ["Currency", m.currency],
  ].forEach(([label, value], i) => {
    cell(6 + i, 5, 5, label, { color: muted });
    cell(6 + i, 6, 7, value, { bold: true, right: true, size: 10 });
  });
  height(9, 12);
  height(10, 30);
  const numberStart = m.directory ? 6 : 4;
  m.columns.forEach((col, i) =>
    cell(10, i + 1, i + 1, col, {
      bg: ink,
      color: white,
      bold: true,
      right: i >= numberStart,
    }),
  );
  const end = 10 + Math.max(1, m.rows.length),
    summary = end + 2;
  const change = (n) => (m.supplier ? "F" + n + "-E" + n : "E" + n + "-F" + n);
  if (!m.rows.length) {
    cell(11, 1, 7, emptyText, { center: true, color: muted, line: true });
    height(11, 32);
  }
  m.rows.forEach((row, index) => {
    const n = 11 + index;
    let lineCount = 1;
    row.forEach((raw, i) => {
      let value = raw ?? "–";
      const isDate =
        (m.directory ? [4, 5].includes(i) : i === 0) &&
        /^\d{4}-\d\d-\d\d/.test(raw);
      if (isDate) value = new Date(raw.slice(0, 10) + "T00:00:00Z");
      if (!m.directory && i === 6) {
        const prior = index === 0 ? "F" + summary : "G" + (n - 1);
        value = formula("ROUND(" + prior + "+" + change(n) + ",2)", raw);
      }
      if (typeof value === "string")
        lineCount = Math.max(
          lineCount,
          lines(value, Math.floor(widths[i] * 0.78) - 3),
        );
      cell(n, i + 1, i + 1, value, {
        line: true,
        right: i >= numberStart,
        bold: i === 6,
        color: i === 5 && !m.directory ? teal : ink,
        bg: index % 2 ? white : "FFF3F7FA",
        format: isDate
          ? "dd mmm yyyy"
          : i >= numberStart
            ? currencyFormat
            : undefined,
      });
    });
    height(n, Math.min(409, Math.max(29, lineCount * 17 + 9)));
  });
  height(end + 1, 16);
  cell(summary, 1, 3, "BALANCE GUIDE", { size: 10, color: teal, bold: true });
  cell(summary + 1, 1, 3, m.note, { color: muted, size: 10 });
  const range = "G11:G" + end;
  const calculations = m.directory
    ? [
        "SUMIF(" + range + ',">0")',
        "-SUMIF(" + range + ',"<0")',
        "ROUND(SUM(" + range + "),2)",
      ]
    : [
        null,
        "SUM(E11:E" + end + ")",
        "SUM(F11:F" + end + ")",
        m.rows.length ? "G" + end : "F" + summary,
      ];
  m.totals.forEach(([label, value], i) => {
    const last = i === m.totals.length - 1,
      n = summary + i;
    const style = last
      ? { bg: ink, color: white, bold: true, size: 13 }
      : { line: true };
    height(n, i === 1 ? 43 : last ? 35 : 26);
    cell(n, 4, 5, label, style);
    cell(n, 6, 7, calculations[i] ? formula(calculations[i], value) : value, {
      ...style,
      right: true,
      bold: true,
      format: currencyFormat,
    });
  });
  const sign = summary + m.totals.length + 2;
  cell(sign, 1, 2, "", { line: true });
  cell(sign + 1, 1, 2, "Authorized signature", { size: 10, color: muted });
  height(sign + 1, 22);
  sheet.pageSetup.printArea = "A1:G" + (sign + 1);
  return new Blob([await book.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

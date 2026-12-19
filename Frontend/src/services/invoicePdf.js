import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { displayRow, money, emptyText } from "./invoice";

const ink = "#152d48",
  muted = "#50677e",
  teal = "#096e64",
  gold = "#bd944d",
  light = "#d9e2e9";

export function invoicePdf(m) {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const left = 14,
    right = 196;
  doc.setProperties({
    title: [m.brand, m.title, m.ref].join(" "),
    author: m.brand,
  });
  function text(
    value,
    x,
    y,
    size = 9,
    color = ink,
    style = "normal",
    align = "left",
    width = 182,
    font = "helvetica",
  ) {
    doc.setFont(font, style).setFontSize(size).setTextColor(color);
    const lines = doc.splitTextToSize(value, width);
    doc.text(lines, x, y, { align, lineHeightFactor: 1.25 });
    return y + (lines.length * size * 1.25 * 25.4) / 72;
  }
  const rule = (y, color = light, x = left, end = right, weight = 0.25) =>
    doc.setDrawColor(color).setLineWidth(weight).line(x, y, end, y);
  function continuingHeader() {
    text(m.brand, left, 15, 13, ink, "bold", "left", 95, "times");
    text(m.title + "   /   " + m.ref, right, 15, 9, teal, "bold", "right");
    rule(19, gold);
  }
  rule(12, ink, left, right, 1);
  rule(12, gold, left, 54, 1);
  if (m.logo) {
    const { width, height } = doc.getImageProperties(m.logo);
    const scale = 17 / Math.max(width, height);
    doc.addImage(
      m.logo,
      left + (17 - width * scale) / 2,
      19 + (17 - height * scale) / 2,
      width * scale,
      height * scale,
    );
  } else {
    doc.setFillColor(ink).rect(left, 19, 17, 17, "F");
    text("AG", 22.5, 29.8, 17, "#e6c587", "bold", "center", 17, "times");
  }
  let y = text(m.brand, 36, 25, 21, ink, "bold", "left", 97, "times");
  for (const line of m.contacts)
    y = text(line, 36, y, 8.5, muted, "normal", "left", 98);
  text(m.title, right, 26, 24, ink, "bold", "right");
  text("REF   /   " + m.ref, right, 34, 9, teal, "bold", "right");
  y = Math.max(43, y + 3);
  rule(y);
  text(m.label.toUpperCase(), left, y + 9, 8, teal, "bold");
  let detailY = text(m.name, left, y + 17, 15, ink, "bold", "left", 94);
  for (const line of m.details)
    detailY = text(line, left, detailY, 9, muted, "normal", "left", 94);
  let metaY = y + 9;
  for (const [label, value] of [
    ["Issued", m.issued],
    [m.directory ? "Filter" : "Period", m.period],
    ["Currency", m.currency],
  ]) {
    text(label, 115, metaY, 9, muted);
    metaY = text(value, right, metaY, 9, ink, "bold", "right", 61) + 3;
  }
  const widths = m.directory
    ? [11, 35, 28, 24, 27, 27, 30]
    : m.title === "SUMMARY"
      ? [24, 26, 33, 20, 25, 25, 29]
      : [24, 36, 23, 20, 25, 25, 29];
  const numberStart = m.directory ? 6 : 4;
  autoTable(doc, {
    startY: Math.max(detailY, metaY) + 4,
    margin: { left, right: left, top: 25, bottom: 23 },
    head: [m.columns],
    body: m.rows.length
      ? m.rows.map((row) => displayRow(m, row))
      : [
          [
            {
              content: emptyText,
              colSpan: 7,
              styles: { halign: "center", textColor: muted },
            },
          ],
        ],
    theme: "plain",
    rowPageBreak: "avoid",
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      cellPadding: { horizontal: 1.7, vertical: 3.6 },
      valign: "middle",
      textColor: ink,
      lineWidth: { bottom: 0.15 },
      lineColor: light,
    },
    headStyles: { fillColor: ink, textColor: "#ffffff", fontStyle: "bold" },
    alternateRowStyles: { fillColor: "#f3f7fa" },
    columnStyles: Object.fromEntries(
      widths.map((cellWidth, i) => [i, { cellWidth }]),
    ),
    didParseCell({ section, column, cell }) {
      const i = column.index;
      if (i >= numberStart) cell.styles.halign = "right";
      if (section === "body" && i === 6) cell.styles.fontStyle = "bold";
      if (section === "body" && !m.directory && i === 5)
        cell.styles.textColor = teal;
      if (i >= numberStart || (!m.directory && i === 0)) {
        doc.setFont("helvetica", cell.styles.fontStyle).setFontSize(8.5);
        const w = doc.getTextWidth(String(cell.raw));
        if (w > widths[i] - 3.5)
          cell.styles.fontSize = (8.5 * (widths[i] - 3.5)) / w;
      }
    },
    willDrawPage({ pageNumber }) {
      if (pageNumber > 1) continuingHeader();
    },
  });
  y = doc.lastAutoTable.finalY + 10;
  if (y + 53 > 274) {
    doc.addPage();
    continuingHeader();
    y = 30;
  }
  text("BALANCE GUIDE", left, y + 5, 8, teal, "bold");
  text(m.note, left, y + 12, 9, muted, "normal", "left", 74);
  rule(y + 41, muted, left, 75);
  text("Authorized signature", left, y + 46, 8, muted);
  let totalY = y;
  m.totals.forEach(([label, value], i) => {
    const last = i === m.totals.length - 1;
    if (last) {
      doc.setFillColor(ink).rect(101, totalY, 95, 14, "F");
      doc.setFillColor(gold).rect(101, totalY, 1.2, 14, "F");
    } else rule(totalY + 9, light, 101, right);
    const baseline = totalY + (last ? 8.5 : 6);
    text(
      label,
      105,
      baseline,
      last ? 10 : 9,
      last ? "#ffffff" : muted,
      last ? "bold" : "normal",
    );
    const amount = (last ? m.currency + " " : "") + money(value);
    doc.setFont("helvetica", "bold").setFontSize(12);
    const size = Math.min(
      last ? 12 : 9.5,
      (12 * 46) / doc.getTextWidth(amount),
    );
    text(
      amount,
      192,
      baseline,
      size,
      last ? "#ffffff" : ink,
      "bold",
      "right",
      47,
    );
    totalY += 10;
  });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    rule(278, gold);
    text(m.brand, left, 285, 10, ink, "bold", "left", 55, "times");
    text(m.ref, 105, 285, 8, muted, "normal", "center");
    text("Page " + i + " of " + pages, right, 285, 8, muted, "normal", "right");
  }
  return doc.output("blob");
}

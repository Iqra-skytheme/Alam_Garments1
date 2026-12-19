import { useEffect, useState, useRef } from "react";
import QRCode from "qrcode";
import { Save, Download, Printer, Share2 } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost } from "../services/api";
import { download, shareFile } from "../services/exportService";
import { Field, Photo } from "../components/BookUI";
import { numberKey } from "../utils/ledger";
const designs = [
  ["Noir & gold", "#101418", "#e4bd73"],
  ["Minimal", "#f6f5f0", "#10493f"],
  ["Velvet", "#30164e", "#df8fce"],
  ["Executive", "#162c42", "#76d9cd"],
  ["Selvedge", "#692f3d", "#f5c791"],
  ["Ivory", "#fffaf0", "#936321"],
  ["Midnight", "#141728", "#97b3ff"],
  ["Heritage", "#123e35", "#efcd85"],
  ["Cobalt", "#103eab", "#95e6ff"],
  ["Studio", "#fff3e7", "#b13e29"],
];
function theme(template) {
  const [, base, accent] = designs[template];
  return { template, base, accent };
}
function defaults(s) {
  return {
    ...theme(0),
    name: s.name,
    owner: s.owner,
    phone: s.phone,
    whatsapp: s.whatsapp || s.phone,
    website: s.website || "",
    address: s.location || "",
    email: s.email,
    description: s.bio || s.category,
    logo: s.logo || "",
    photo: s.avatar?.startsWith("data:image/") ? s.avatar : "",
  };
}
function contact(c) {
  const safe = (s) =>
    String(s || "")
      .replace(/[\\,;]/g, "\\$&")
      .replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    "N:" + safe(c.owner || c.name) + ";;;;",
    "FN:" + safe(c.owner || c.name),
    "ORG:" + safe(c.name),
    c.phone && "TEL;TYPE=CELL:+" + numberKey(c.phone),
    c.whatsapp && "TEL;TYPE=WORK:+" + numberKey(c.whatsapp),
    c.email && "EMAIL:" + safe(c.email),
    c.website && "URL:" + safe(c.website),
    c.address && "ADR;TYPE=WORK:;;" + safe(c.address) + ";;;;",
    "END:VCARD",
  ]
    .filter(Boolean)
    .join("\r\n");
}
function picture(src) {
  if (!src) return null;
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}
async function draw(c) {
  const canvas = document.createElement("canvas");
  canvas.width = 2100;
  canvas.height = 1200;
  const ctx = canvas.getContext("2d");
  ctx.scale(3, 3);
  const { base, accent, template: n } = c;
  const [logo, photo, qr] = await Promise.all([
    picture(c.logo),
    picture(c.photo),
    QRCode.toDataURL(contact(c), {
      margin: 3,
      width: 500,
      errorCorrectionLevel: "M",
    }).then(picture),
  ]);
  const light =
    [1, 3, 5].reduce(
      (s, i, j) =>
        s + parseInt(base.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][j],
      0,
    ) > 150;
  const ink = light ? "#162233" : "#ffffff";
  const serif = [0, 2, 4, 5, 7].includes(n);
  const font = serif ? "Georgia" : "Arial";
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const line = (pts, w = 1, color = accent) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  const circle = (x, y, r, color) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  function type(
    text,
    x,
    y,
    size,
    color,
    width,
    weight = 400,
    family = "Arial",
  ) {
    ctx.fillStyle = color;
    ctx.font = weight + " " + size + "px " + family;
    ctx.fillText(text || "", x, y, width);
  }
  function portrait(img, x, y, r) {
    circle(x, y, r + 2, accent);
    circle(x, y, r, base);
    ctx.save();
    ctx.clip();
    const d = Math.min(img.width, img.height);
    ctx.drawImage(
      img,
      (img.width - d) / 2,
      (img.height - d) / 2,
      d,
      d,
      x - r,
      y - r,
      2 * r,
      2 * r,
    );
    ctx.restore();
  }
  rect(0, 0, 700, 400, base);
  if (n === 0 || n === 5) {
    ctx.strokeStyle = accent;
    ctx.strokeRect(15, 15, 670, 370);
    for (const x of [22, 678])
      for (const y of [22, 378]) {
        const a = x === 22 ? 1 : -1,
          b = y === 22 ? 1 : -1;
        line(
          [
            [x + 80 * a, y],
            [x, y],
            [x, y + 66 * b],
          ],
          2,
        );
        line(
          [
            [x, y + 25 * b],
            [x + 25 * a, y],
            [x + 50 * a, y + 25 * b],
            [x + 25 * a, y + 50 * b],
            [x, y + 25 * b],
          ],
          0.8,
        );
      }
  } else if (n === 1) {
    rect(0, 0, 13, 400, accent);
    rect(497, 0, 203, 400, accent + "13");
  } else if (n === 2) {
    const g = ctx.createLinearGradient(20, 0, 700, 380);
    g.addColorStop(0, base);
    g.addColorStop(1, accent + "bd");
    rect(0, 0, 700, 400, g);
    for (let i = 0; i < 30; i++) {
      ctx.beginPath();
      ctx.ellipse(570, 30, 300 + i * 6, 120 + i * 3, -0.7, 0, 7);
      ctx.strokeStyle = ink + "1f";
      ctx.stroke();
    }
  } else if (n === 3) {
    line(
      [
        [510, -20],
        [730, 395],
      ],
      138,
      accent + "24",
    );
    line(
      [
        [593, -20],
        [783, 340],
      ],
      24,
    );
    rect(0, 390, 700, 10, accent);
  } else if (n === 4) {
    for (let x = 496; x < 740; x += 12)
      for (let y = 0; y < 430; y += 16)
        line(
          [
            [x, y],
            [x + 6, y + 8],
            [x + 12, y],
          ],
          2,
          accent + "55",
        );
    ctx.setLineDash([5, 4]);
    line([
      [18, 18],
      [682, 18],
      [682, 382],
      [18, 382],
      [18, 18],
    ]);
    ctx.setLineDash([]);
  } else if (n === 6) {
    for (let i = 0; i < 16; i++) circle(642, 25, 332 - i * 17, accent + "09");
    rect(0, 0, 700, 6, accent);
  } else if (n === 7) {
    for (let y = 0; y < 410; y += 40)
      for (const x of [20, 680]) {
        for (let j = 0; j < 8; j++) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate((j * Math.PI) / 4);
          line(
            [
              [0, 0],
              [4, 12],
              [0, 20],
              [-4, 12],
              [0, 0],
            ],
            0.7,
          );
          ctx.restore();
        }
      }
    line([
      [45, 24],
      [655, 24],
    ]);
    line([
      [45, 375],
      [655, 375],
    ]);
  } else if (n === 8) {
    rect(0, 0, 700, 20, accent);
    line(
      [
        [465, 440],
        [715, -30],
      ],
      90,
      accent + "36",
    );
    line(
      [
        [514, 440],
        [764, -30],
      ],
      4,
    );
  } else {
    circle(680, 70, 176, accent + "22");
    circle(610, 40, 100, accent + "44");
    rect(0, 378, 700, 22, accent);
  }
  const flipped = [1, 5, 8].includes(n),
    left = flipped ? 235 : 53,
    right = flipped ? 119 : 578;
  if (logo) portrait(logo, left + 25, 76, 25);
  else {
    line(
      [
        [left, 72],
        [left + 26, 48],
        [left + 52, 72],
        [left + 26, 98],
        [left, 72],
      ],
      1.6,
    );
    type(
      (c.name || "")
        .split(/\s+/)
        .map((s) => s[0])
        .join("")
        .slice(0, 2),
      left + 13,
      79,
      17,
      accent,
      28,
      700,
      font,
    );
  }
  type(c.name, left + 70, 83, serif ? 36 : 32, ink, 344, 700, font);
  type(c.description, left, 129, 15, accent, 408, 600);
  line(
    [
      [left, 151],
      [left + 405, 151],
    ],
    1,
    accent + "aa",
  );
  type(c.owner, left, 192, 24, ink, 405, 600, font);
  const lines = [
    ["MOBILE", c.phone],
    ["WHATSAPP", c.whatsapp],
    ["EMAIL", c.email],
    ["WEB", c.website],
    ["ADDRESS", c.address],
  ].filter(([, v]) => v);
  lines.forEach(([k, v], i) => {
    type(k, left, 229 + i * 28, 10, accent, 77, 700);
    type(v, left + 83, 229 + i * 28, 15, ink, 329);
  });
  if (photo) portrait(photo, right, 94, 46);
  const y = photo ? 174 : 122;
  ctx.drawImage(qr, right - 71, y, 142, 142);
  type("SCAN TO SAVE", right - 42, y + 164, 11, ink, 87, 700);
  return canvas;
}
export default function Cards({ shop }) {
  const [c, set] = useState(() => defaults(shop)),
    [cards, update] = useState([]),
    [rendered, mark] = useState(null),
    [busy, wait] = useState(false);
  const ref = useRef(null),
    ready = rendered === c;
  useEffect(() => {
    apiGet("/cards")
      .then(update)
      .catch((e) => toast.error(e.message));
  }, []);
  useEffect(() => {
    let live = true;

    draw(c)
      .then((canvas) => {
        if (live) {
          ref.current.getContext("2d").drawImage(canvas, 0, 0);
          mark(c);
        }
      })
      .catch(() => {
        if (live) toast.error("Check card images and contact details.");
      });
    return () => {
      live = false;
    };
  }, [c]);
  async function save(e) {
    e.preventDefault();
    wait(true);
    try {
      const saved = await apiPost("/cards", c);
      set(saved);
      update([saved, ...cards.filter((x) => x._id !== saved._id)]);
      toast.success("Business card saved");
    } catch (err) {
      toast.error(err.message);
    } finally {
      wait(false);
    }
  }
  async function output(kind) {
    try {
      if (kind === "print") return window.print();
      if (kind === "pdf") {
        const { jsPDF } = await import("jspdf");
        const doc = new jsPDF({
          orientation: "landscape",
          unit: "mm",
          format: [88.9, 50.8],
        });
        doc.addImage(ref.current, "PNG", 0, 0, 88.9, 50.8);
        doc.save(c.name + ".pdf");
        return;
      }
      const blob = await new Promise((resolve) =>
        ref.current.toBlob(
          resolve,
          kind === "jpg" ? "image/jpeg" : "image/png",
          0.97,
        ),
      );
      if (kind === "share")
        return shareFile(
          blob,
          c.name + ".png",
          "",
          [c.name, c.owner, c.phone, c.website].filter(Boolean).join("\n"),
        );
      download(blob, c.name + "." + kind);
    } catch (err) {
      toast.error(err.message);
    }
  }
  return (
    <div className="ag ag-cards">
      <section className="ag-panel ag-stack">
        <div className="ag-split">
          <h3>Live preview</h3>
          <small>{designs[c.template][0]}</small>
        </div>
        <canvas ref={ref} className="ag-card" width="2100" height="1200" />
        <div className="ag-row">
          {[
            ["png", "PNG", Download],
            ["jpg", "JPG", Download],
            ["pdf", "PDF", Download],
            ["print", "Print", Printer],
            ["share", "WhatsApp", Share2],
          ].map(([key, name, Icon]) => (
            <button key={key} disabled={!ready} onClick={() => output(key)}>
              <Icon />
              {name}
            </button>
          ))}
        </div>
        <h3>Choose a design</h3>
        <div className="ag-swatches">
          {designs.map(([name, b, a], i) => (
            <button
              key={name}
              aria-pressed={c.template === i}
              style={{ background: b, color: a }}
              onClick={() => set({ ...c, ...theme(i) })}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="ag-grid">
          {["base", "accent"].map((x, i) => (
            <Field
              key={x}
              data={c}
              set={set}
              name={x}
              type="color"
              label={i ? "Accent" : "Background"}
            />
          ))}
        </div>
      </section>
      <form className="ag-panel ag-stack" onSubmit={save}>
        <label>
          Saved cards
          <select
            value={c._id || ""}
            onChange={(e) =>
              set(cards.find((x) => x._id === e.target.value) || defaults(shop))
            }
          >
            <option value="">New from business profile</option>
            {cards.map((x, i) => (
              <option key={x._id} value={x._id}>
                {i + 1} · {x.name} / {designs[x.template][0]}
              </option>
            ))}
          </select>
        </label>
        {Object.entries({
          name: "Business name",
          owner: "Owner name",
          phone: "Mobile",
          whatsapp: "WhatsApp number",
          address: "Address",
          email: "Email",
          website: "Website",
          description: "Description",
        }).map(([name, label]) => (
          <Field
            key={name}
            name={name}
            label={label}
            data={c}
            set={set}
            required={name === "name"}
            maxLength={200}
          />
        ))}
        {["logo", "photo"].map((k) => (
          <Photo
            key={k}
            small
            label={k === "photo" ? "Profile photo" : "Logo"}
            value={c[k]}
            onChange={(value) => set({ ...c, [k]: value })}
          />
        ))}
        <button className="ag-primary" disabled={!ready || busy}>
          <Save />
          {c._id ? "Update card" : "Save card"}
        </button>
        {c._id && (
          <button type="button" onClick={() => set({ ...c, _id: undefined })}>
            Make a copy
          </button>
        )}
      </form>
    </div>
  );
}

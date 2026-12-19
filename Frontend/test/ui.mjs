import ExcelJS from "exceljs";
import jsQR from "jsqr";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
const root = fileURLToPath(new URL("..", import.meta.url));
const dir = root + "/test/output/";
mkdirSync(dir, { recursive: true });
async function inspect(name) {
  const pdf = await getDocument({
    data: new Uint8Array(readFileSync(dir + name)),
    useSystemFonts: true,
  }).promise;
  if (name.startsWith("Customer") || name.startsWith("Supplier"))
    assert.equal(pdf.numPages, 1);
  const page = await pdf.getPage(1);
  const text = (await page.getTextContent()).items
    .map((x) => x.str)
    .join(" ")
    .replace(/\s+/g, " ");
  console.log(name, text.slice(0, 420));
  if (!name.startsWith("card")) {
    assert.match(text, /Alam Garments/);
    assert.doesNotMatch(text, /Udhaar|Jama|HisabKitab|Previous|Later/);
    assert.match(text, /Silk/);
  }
  const { createCanvas } = await import("@napi-rs/canvas");
  const viewport = page.getViewport({ scale: 1.15 });
  const canvas = createCanvas(
    Math.ceil(viewport.width),
    Math.ceil(viewport.height),
  );
  await page.render({ canvasContext: canvas.getContext("2d"), viewport })
    .promise;
  await import("node:fs").then((fs) =>
    fs.writeFileSync(dir + name + ".png", canvas.toBuffer("image/png")),
  );
  await pdf.destroy();
  return text;
}
export async function browserTest(base) {
  const server = await preview({
    root,
    preview: { host: "localhost", port: 5174, strictPort: true },
  });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => {
    console.log("page error", e.message);
    errors.push(e.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error")
      console.log("console", msg.text().slice(0, 200));
  });
  page.on("dialog", (dialog) => dialog.accept());
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith("http://localhost:5000/api/")) {
      const res = await route.fetch({ url: base + url.split("/api")[1] });
      return route.fulfill({ response: res });
    }
    if (url.startsWith("https://fonts.googleapis.com/"))
      return route.fulfill({ contentType: "text/css", body: "" });
    if (url.startsWith("http://localhost:5174/") || url.startsWith("blob:"))
      return route.continue();
    return route.abort();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", {
      value: () => false,
      configurable: true,
    });
    window.open = (url) => (window.lastURL = url);
    window.print = () => (window.printed = true);
  });
  const btn = (name) =>
    page
      .locator("main, [role=dialog]")
      .getByRole("button", { name, exact: true });
  const click = async (name) => btn(name).first().click();
  const nav = async (name) =>
    page.locator(".sidebar .nav-item").filter({ hasText: name }).click();
  const field = (name) =>
    page
      .locator("label")
      .filter({ hasText: new RegExp("^" + name) })
      .locator("input:not([hidden]),select")
      .first();
  const screen = async (name) =>
    page.screenshot({ path: dir + name + ".png", fullPage: true });
  async function download(button, name) {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      click(button),
    ]);
    await file.saveAs(dir + name);
    if (name.endsWith(".csv"))
      assert(readFileSync(dir + name, "utf8").startsWith("\ufeffname,phone"));
    else assert(readFileSync(dir + name).length > 500);
  }
  async function sizes(name) {
    for (const width of [390, 820, 1360]) {
      await page.setViewportSize({ width, height: 880 });
      await page.waitForFunction(
        (w) =>
          Math.abs(
            document.querySelector(".sidebar").getBoundingClientRect().right -
              (w === 1360 ? 260 : 0),
          ) < 1,
        width,
      );
      const excess = await page
        .locator("main")
        .evaluate((el) => el.scrollWidth - el.clientWidth);
      assert(excess < 3, name + " overflow at " + width + ": " + excess);
      if (width !== 820) await screen(name + width);
    }
  }
  try {
    await page.goto("http://localhost:5174/", {
      waitUntil: "domcontentloaded",
    });
    await page.addStyleTag({
      content: "[data-sonner-toaster]{visibility:hidden!important}",
    });
    await page.fill("#login-pin", "1234");
    await page.locator("button[type=submit]").click();
    await page.locator("main").waitFor();
    console.log("PASS Chrome login");

    await nav("Settings");
    await click("Shop & Business");
    const logo = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 160;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#142845";
      ctx.fillRect(0, 0, 160, 160);
      ctx.fillStyle = "#f7cf87";
      ctx.font = "bold 80px Georgia";
      ctx.fillText("AG", 16, 106);
      return canvas.toDataURL().split(",")[1];
    });
    await page
      .locator(".ag-upload input")
      .first()
      .setInputFiles({
        name: "test-logo.png",
        mimeType: "image/png",
        buffer: Buffer.from(logo, "base64"),
      });
    await page.getByAltText("Business logo").waitFor();
    await field("Website").fill("example.test");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/settings") && r.status() === 200,
      ),
      click("Save Settings"),
    ]);
    await nav("Reports");
    for (const [label, name] of [
      ["Customer", "Zara"],
      ["Supplier", "Indigo"],
    ]) {
      await click(label + "s");
      await page.locator("input[type=search]").fill(name);
      await page.locator("select").first().selectOption({ index: 1 });
      await field("Start Date").fill("2024-01-05");
      await field("End Date").fill("2024-01-05");
      await page
        .locator(".ag-report")
        .getByText("Silk", { exact: true })
        .waitFor();
      await page.locator(".ag-report img").waitFor();
      await sizes(label);
      await download("Download PDF", label + ".pdf");
      const text = await inspect(label + ".pdf");
      assert(
        text.includes("Opening balance 100.00") &&
          text.includes("INVOICE") &&
          text.includes("150.00") &&
          text.includes(
            label === "Customer" ? "Due from customer" : "Payable to supplier",
          ) &&
          text.includes(name),
      );
      await download("Download Excel", label + ".xlsx");
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(dir + label + ".xlsx");
      const ws = wb.getWorksheet("INVOICE");
      assert.equal(ws.getImages().length, 1);
      assert.match(ws.getCell("A7").text, new RegExp(name));
      assert.equal(ws.getCell("A10").fill.fgColor.argb, "FF152D48");
      assert.equal(
        ws.getCell("A11").value.toISOString().slice(0, 10),
        "2024-01-05",
      );
      assert.equal(ws.getCell("B11").text, "Silk");
      assert.equal(ws.getCell(label === "Customer" ? "E11" : "F11").value, 70);
      assert.equal(ws.getCell("G11").result, 170);
      assert.equal(ws.getCell("G12").result, 150);
      assert.equal(ws.getCell("F14").value, 100);
      assert.equal(ws.getCell("F17").result, 150);
      assert.equal(
        ws.getCell("D17").text,
        label === "Customer" ? "Due from customer" : "Payable to supplier",
      );
      assert(text.includes(ws.getCell("E3").text.split(" ").pop()));
      assert.match(
        ws.getCell("G11").formula,
        label === "Customer" ? /E11-F11/ : /F11-E11/,
      );
      await click("Print");
      await page.waitForFunction(() => window.printed);
      await page.pdf({
        path: dir + label + "Print.pdf",
        landscape: true,
        preferCSSPageSize: true,
      });
      await inspect(label + "Print.pdf");
      await download("WhatsApp", label + "Share.pdf");
      assert(
        (await page.evaluate(() => window.lastURL)).startsWith(
          "https://wa.me/92",
        ),
      );
      await page.evaluate(() => {
        Object.defineProperty(navigator, "canShare", {
          value: () => true,
          configurable: true,
        });
        navigator.share = async (data) => {
          window.fileSent = data.files[0].name;
        };
      });
      await click("WhatsApp");
      await page.waitForFunction(() => window.fileSent?.endsWith(".pdf"));
      await page.evaluate(() => {
        window.fileSent = "";
        Object.defineProperty(navigator, "canShare", {
          value: () => false,
          configurable: true,
        });
      });
      await field("Start Date").fill("2024-03-01");
      await page.getByText("No transactions in this date range.").waitFor();
      assert.equal(
        await page.locator(".ag-report strong").last().innerText(),
        "Rs. 150.00",
      );
      await page.locator("input[type=search]").fill("Not registered");
      assert.equal(await btn("Download PDF").count(), 0);
    }
    console.log(
      "PASS statements, print, share, historical dates and unknown parties",
    );
    await nav("Business Cards");
    await btn("PNG").waitFor();
    assert.equal(await field("Website").inputValue(), "example.test");
    for (let i = 0; i < 10; i++) {
      await page.locator(".ag-swatches button").nth(i).click();
      await page.waitForFunction(
        () => !document.querySelector("button.ag-primary:disabled"),
      );
    }
    await field("Owner name").fill("Test Owner");
    await click("Save card");
    await btn("Update card").waitFor();
    await field("Description").fill("Summer textiles");
    await click("Update card");
    await sizes("cards");
    await download("PNG", "card.png");
    const { createCanvas, loadImage } = await import("@napi-rs/canvas");
    const cardImage = await loadImage(dir + "card.png");
    assert.equal(cardImage.width, 2100);
    const ctx = createCanvas(1050, 600).getContext("2d");
    ctx.drawImage(cardImage, 0, 0, 1050, 600);
    const qr = jsQR(ctx.getImageData(0, 0, 1050, 600).data, 1050, 600);
    assert(
      qr?.data.includes("ORG:Alam Garments") &&
        qr.data.includes("FN:Test Owner"),
    );
    await download("WhatsApp", "cardShare.png");
    assert.equal(
      readFileSync(dir + "cardShare.png").length,
      readFileSync(dir + "card.png").length,
    );
    await download("JPG", "card.jpg");
    await download("PDF", "card.pdf");
    await inspect("card.pdf");
    await page.pdf({
      path: dir + "cardPrint.pdf",
      landscape: true,
      preferCSSPageSize: true,
    });
    await inspect("cardPrint.pdf");
    console.log("PASS card designs, edit, PNG, JPG, PDF and print");
    for (const [label, phone] of [
      ["Customer", "03211234321"],
      ["Supplier", "03217654321"],
    ]) {
      await nav(label + "s");
      await sizes(label + "List");
      await field("Sort by").selectOption("Highest balance");
      await field("Filter").selectOption("Overdue");
      assert.equal(await page.locator(".ag-party").count(), 1);
      await page.locator(".ag-party").first().click();
      await page.locator(".ag-entry").filter({ hasText: "Silk" }).click();
      await download("Receipt PDF", label + "Receipt.pdf");
      await inspect(label + "Receipt.pdf");
      await page.keyboard.press("Escape");
      await click("Reminder");
      await page.locator("textarea").fill("Test reminder");
      await click("Open WhatsApp");
      assert(
        (await page.evaluate(() => window.lastURL)).includes("Test%20reminder"),
      );
      await page.keyboard.press("Escape");
      await sizes(label + "Profile");

      const dial = page.getByRole("combobox", { name: "Country code" });
      const mobile = field("Mobile Number");
      await click("Edit profile");
      assert.equal(await dial.inputValue(), "PK");
      assert.equal(
        await mobile.inputValue(),
        label === "Customer" ? "3001234567" : "3111112222",
      );
      await page.keyboard.press("Escape");
      const deleteLabel = "Delete " + label;
      const partyName = label === "Customer" ? "Zara Textiles" : "Indigo Mill";
      const dialog = page.getByRole("dialog");
      await click(deleteLabel);
      await dialog.getByText("Cancel").click();
      await page.getByText("Silk", { exact: true }).first().waitFor();
      await click(deleteLabel);
      assert((await dialog.innerText()).includes(partyName));
      await dialog.getByRole("button", { name: deleteLabel }).click();
      const recycle = page.getByRole("button", { name: /Recycle bin/ });
      await recycle.click();
      const restore = page.getByRole("button", {
        name: "Restore " + label + " " + partyName,
        exact: true,
      });
      await restore.click();
      await restore.waitFor({ state: "hidden" });
      await field("Filter").selectOption("Active");
      const row = page.locator(".ag-party").filter({ hasText: partyName });
      await row.waitFor();
      await page.setViewportSize({ width: 390, height: 880 });
      await click(deleteLabel + " " + partyName);
      await dialog.getByRole("button", { name: deleteLabel }).click();
      await row.waitFor({ state: "hidden" });
      await recycle.click();
      await restore.click();
      await restore.waitFor({ state: "hidden" });
      await field("Filter").selectOption("Active");
      await row.click();
      await page.setViewportSize({ width: 1360, height: 880 });
      assert.equal(await page.locator(".ag-entry").count(), 4);
      assert.equal(
        await page.locator(".ag-entry [aria-label='Bill attached']").count(),
        2,
      );
      console.log(
        "PASS",
        label,
        "cancel, profile and directory delete, restore with bills",
      );

      const smsBox = page.getByRole("checkbox", {
        name: "Send SMS Notification",
      });
      await click("Settle balance");
      assert(await smsBox.isChecked());
      await smsBox.uncheck();
      const optedOut = page.waitForResponse(
        (res) =>
          res.url().endsWith("/transactions") &&
          res.request().method() === "POST",
      );
      await click("Save transaction");
      assert.equal((await (await optedOut).json()).sms.status, "skipped");
      await page.getByText("Settled", { exact: true }).waitFor();
      await nav(label + "s");
      await click("Add " + label);
      await field("Full Name").fill("Test " + label);
      assert.equal(await dial.inputValue(), "PK");
      await mobile.fill("123");
      await click("Save " + label);
      await dialog.getByText(/Enter a Pakistani mobile/).waitFor();
      await mobile.fill("+971 50 123 4567");
      assert.equal(await dial.inputValue(), "AE");
      assert.equal(await mobile.inputValue(), "501234567");
      await dial.selectOption("PK");
      await mobile.fill("+923001234567");
      assert.equal(await mobile.inputValue(), "3001234567");
      await page.getByRole("alert").getByText("Zara Textiles").waitFor();
      await mobile.fill(phone);
      assert.equal(await mobile.inputValue(), phone.slice(1));
      await sizes(label + "Phone");
      await click("Save " + label);
      await page.locator('a[href="tel:+92' + phone.slice(1) + '"]').waitFor();
      await click("Edit profile");
      assert.equal(await dial.inputValue(), "PK");
      assert.equal(await mobile.inputValue(), phone.slice(1));
      await dial.selectOption("AE");
      await mobile.fill("501234567");
      await click("Save " + label);
      await page.locator('a[href="tel:+971501234567"]').waitFor();
      await click("Edit profile");
      assert.equal(await dial.inputValue(), "AE");
      assert.equal(await mobile.inputValue(), "501234567");
      await mobile.fill("0092" + phone.slice(1));
      assert.equal(await dial.inputValue(), "PK");
      await click("Save " + label);
      await page.locator('a[href="tel:+92' + phone.slice(1) + '"]').waitFor();
      console.log(
        "PASS",
        label,
        "country code selection, paste, save, edit and call links",
      );
      await click("YOU GAVE");
      assert(await smsBox.isChecked());
      await screen(label + "Sms");
      await page.locator("input[type=number]").first().fill("80");
      await page
        .locator("input[type=file]")
        .first()
        .setInputFiles(dir + "card.png");
      await page.getByAltText("Bill image").waitFor();
      const smsResponse = page.waitForResponse(
        (res) =>
          res.url().endsWith("/transactions") &&
          res.request().method() === "POST",
      );
      await click("Save transaction");
      await page.locator(".ag-entry").first().click();
      assert.equal((await (await smsResponse).json()).sms.status, "failed");
      await page
        .getByText(/SMS not sent. Configure the TextBee/)
        .first()
        .waitFor({ state: "attached" });
      await click("Zoom in");
      await click("Edit");
      assert.equal(await smsBox.count(), 0);
      await click("Remove");
      await click("Save transaction");
      await page.locator("[role=dialog]").waitFor({ state: "hidden" });
      await page.locator(".ag-entry").first().click();
      await click("Delete");
      await page.getByText("No transactions in this view.").waitFor();
      await nav(label + "s");
      await page.locator("input[type=search]").fill(phone);
      assert.equal(await page.locator(".ag-party").count(), 1);
      console.log(
        "PASS",
        label,
        "directory, filters, reminders, settle, create, duplicate warning, attach, zoom, edit, delete",
      );
    }
    await page.locator("input[type=search]").fill("");
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles({
        name: "parties.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "name,phone\nCSV Check,03226665555\nDuplicate,923226665555",
        ),
      });
    await page.getByText("1 skipped row").waitFor();
    await download("Excel", "directory.xlsx");
    const directoryBook = new ExcelJS.Workbook();
    await directoryBook.xlsx.readFile(dir + "directory.xlsx");
    const directory = directoryBook.getWorksheet("DIRECTORY");
    assert(directory.getColumn(3).values.includes("03226665555"));
    await download("PDF", "directory.pdf");
    await download("CSV", "parties.csv");
    assert.equal(
      readFileSync(dir + "parties.csv", "utf8").split("03226665555").length,
      2,
    );

    await page.locator(".ag-party").filter({ hasText: "CSV Check" }).click();
    await page
      .locator(".app-header button")
      .filter({ hasText: "New Entry" })
      .click();
    assert.match(await page.locator("[role=dialog]").innerText(), /CSV Check/);
    await page.keyboard.press("Escape");
    await nav("Transactions");
    await click("All");
    await sizes("ledger");
    assert.doesNotMatch(await page.locator("main").innerText(), /Udhaar|Jama/);
    assert.deepEqual(errors, []);
    console.log("PASS mobile, tablet, desktop");
  } catch (e) {
    await screen("error");
    console.log((await page.locator("body").innerText()).slice(-650));
    throw e;
  } finally {
    await browser.close();
    await server.close();
  }
}

// Usage: node tools/crumple/worksheet.mjs <outDir> — photographs the printed worksheet, without its marks.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const out = process.argv[2] ?? "out";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 560, height: 725 }, deviceScaleFactor: 4 });
await page.goto("http://localhost:3100", { waitUntil: "networkidle" });
await page.evaluate(() => {
  const sheet = document.querySelector(".print-page");
  sheet.querySelectorAll("mark").forEach((m) => m.replaceWith(m.textContent));
  sheet.classList.add("sheet");
  sheet.style.cssText = "scale: 1; border-radius: 0";
  document.body.replaceChildren(sheet);
});
await page.screenshot({ path: `${out}/worksheet.png` });
await browser.close();

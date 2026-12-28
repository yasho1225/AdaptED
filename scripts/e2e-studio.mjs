// Usage: node scripts/e2e-studio.mjs [calm=true|false] — drives the workspace end to end against `npm start` on :3100.
import { chromium } from "playwright";

const base = "http://localhost:3100";
const calm = process.argv[2] ?? "true";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
await ctx.addInitScript((c) => {
  localStorage.setItem("adapted-calm", c);
  window.__printed = 0;
  window.print = () => (window.__printed += 1);
}, calm);
const p = await ctx.newPage();
const errors = [];
let ignoreNetwork = false;
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => m.type() === "error" && !ignoreNetwork && errors.push(m.text()));
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
const studio = p.locator("#studio");
const text = (t) => studio.getByText(t).first();
const kept = () => studio.locator("dl > div", { hasText: "Questions kept" }).innerText().then((t) => t.replace(/\s+/g, " "));
const adapt = async () => {
  await studio.getByRole("button", { name: /^(Adapt|Update) for/ }).click();
  await studio.getByRole("button", { name: "Copy text" }).waitFor({ timeout: 60000 });
};

// Home → workspace.
await p.goto(base, { waitUntil: "networkidle" });
if (calm !== "true") {
  // The versions are dealt at the end of the opening, so scroll through it first.
  await p.evaluate(() => {
    const el = document.querySelector(".opening");
    scrollTo({ top: el.offsetHeight - innerHeight, behavior: "instant" });
  });
  await p.waitForSelector('.opening[data-stage="dealt"]');
  await p.waitForTimeout(900);
}
await p.getByRole("tab", { name: "Autism" }).first().click();
check("home: picking a version shows its numbers", await p.getByText(/Questions kept:/).first().isVisible());
await p.getByRole("link", { name: "Open this version" }).click();
await text("New version for Autism").waitFor({ timeout: 15000 });
check("home: opens that version in the workspace", p.url().endsWith("/studio?need=autism"));

await p.goto(`${base}/studio`, { waitUntil: "networkidle" });
check("nothing runs until asked, and the original is marked up", (await studio.getByText(/New version for/).count()) === 0 && (await studio.locator("mark").count()) > 3);
await adapt();
check("Adapt shows a result", /5 of 5/.test(await kept()), await kept());

// Changing the student asks for an update.
await studio.getByRole("button", { name: "ADHD", exact: true }).click();
await studio.getByRole("button", { name: "Dyslexia", exact: true }).click();
check("changing the student offers an update", await studio.getByRole("button", { name: "Update for ADHD" }).isVisible());
await adapt();
await text("New version for ADHD").waitFor();

await studio.getByRole("tab", { name: "Student view" }).click();
await studio.getByRole("button", { name: "Larger text" }).click();
check("student view: larger text", await studio.getByRole("button", { name: "Smaller text" }).isEnabled());
await studio.getByLabel("One section at a time").uncheck(); // ADHD opens one section at a time
const box = studio.locator('ul[aria-label="Checklist"] input[type=checkbox]').first();
await box.locator("xpath=..").click();
check("student view: checklist box ticks", await box.isChecked());
await studio.getByRole("tab", { name: "What changed" }).click();
check("what changed lists changes", (await studio.locator("#panel-why h3").count()) >= 4);
await studio.getByRole("tab", { name: "Teacher notes" }).click();
check("teacher notes", await studio.getByText("Tips for giving this to your student").isVisible());

await studio.getByRole("button", { name: "Copy text" }).click();
const clip = await p.evaluate(() => navigator.clipboard.readText());
check("copy puts the worksheet on the clipboard", clip.includes("Photosynthesis"), `${clip.length} chars`);
await studio.getByRole("button", { name: /^Print/ }).click();
check("print opens the print dialog", (await p.evaluate(() => window.__printed)) === 1);
const [dl] = await Promise.all([p.waitForEvent("download"), studio.getByRole("button", { name: "Download PDF" }).click()]);
check("PDF downloads", dl.suggestedFilename().endsWith(".pdf"), dl.suggestedFilename());

await studio.getByRole("tab", { name: "All four" }).click();
await p.waitForFunction(() => document.querySelectorAll('[aria-label$="adapted assignment, scrollable"]').length === 4);
await studio.getByRole("button", { name: "Open the Auditory Processing version" }).click();
await text("New version for Auditory Processing").waitFor();
check("all four, then open one", true);

// Asking for AI: with no key on the server it must say plainly that AI was not used.
await studio.getByRole("button", { name: "Make it with AI now" }).click();
await text(/Made without AI|Made just now by AI/).waitFor({ timeout: 60000 });
check("an AI request is labelled honestly", true, (await text(/Made without AI|Made just now by AI/).innerText()).slice(0, 70));

// A teacher's own worksheet, pasted without line breaks.
await studio.getByRole("button", { name: "Clear" }).click();
await studio.getByRole("button", { name: /^Update for/ }).click();
check("an empty box explains what to do", await studio.getByRole("alert").isVisible());
await p.locator("#assignment-text").fill("The Water Cycle. Water evaporates from oceans when the sun heats it. The vapor rises and condenses into clouds. 1. What makes water evaporate? 2. Where does the vapor go? 3. What is condensation?");
await adapt();
check("own worksheet: all questions found and kept", /3 of 3/.test(await kept()), await kept());

// The server is down or too slow: a version still appears.
ignoreNetwork = true;
await p.route("**/api/adapt", (r) => r.fulfill({ status: 504, contentType: "text/html", body: "<html>timeout</html>" }));
await p.locator("#assignment-text").fill("Cells\n\n1. What is a cell?\n2. Name two parts of a plant cell.");
await adapt();
check("server error: still gets a version, and says why", /2 of 2/.test(await kept()) && (await text(/server couldn’t be reached/).isVisible()));
await p.unroute("**/api/adapt");
ignoreNetwork = false;

// Language: translated, or says plainly that it couldn't.
await studio.getByLabel("Language").selectOption("spanish");
await adapt();
const translated = (await studio.locator('article[lang="es"]').count()) > 0;
check("language: translated, or says it couldn't", translated || (await studio.getByText(/Translating needs AI/).isVisible()), translated ? "Spanish" : "English kept, with a note");
await studio.getByLabel("Language").selectOption("english");

await studio.getByRole("tab", { name: "Create with AI" }).click();
await studio.getByLabel("What should it be about?").fill("the water cycle");
await studio.getByRole("button", { name: "Create assignment" }).click();
await studio.locator("#source-status").getByText(/Created just now by AI|starter outline/).waitFor({ timeout: 60000 });
const made = await p.locator("#assignment-text").inputValue();
check("create: fills the box and labels where it came from", /water cycle/i.test(made) && made.includes("1. "));

check("no page or console errors", errors.length === 0, errors.join(" | "));
console.log(`calm=${calm}\n${results.join("\n")}`);
await b.close();
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);

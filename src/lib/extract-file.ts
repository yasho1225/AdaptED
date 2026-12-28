"use client";

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Extract text from a teacher's file entirely in the browser — the file itself
 * never leaves the device; only the text is sent when the teacher clicks Adapt.
 */
export async function extractFileText(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error("That file is larger than 10 MB. Try exporting just the assignment pages.");
  const name = file.name.toLowerCase();

  if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    const { getDocumentProxy } = await import("unpdf");
    let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
    try {
      pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    } catch (e) {
      throw new Error(/password/i.test(String(e)) ? "This PDF is locked with a password. Save a copy without one, or paste the text." : "This PDF couldn't be opened. Try saving it again, or paste the text.");
    }
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      pages.push(tidy(pageText(items.filter((it) => "str" in it) as PdfItem[])));
    }
    const joined = pages.join("\n\n").trim();
    if (joined.length < 20) throw new Error("This PDF looks like a scanned image, so there's no text to read. Try copying the text, or use a PDF with selectable text.");
    return joined;
  }

  if (name.endsWith(".docx") || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    const mammoth = (await import("mammoth/mammoth.browser.js")) as unknown as {
      convertToHtml: (o: { arrayBuffer: ArrayBuffer }, opts?: object) => Promise<{ value: string }>;
    };
    let html: string;
    try {
      html = (await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { includeDefaultStyleMap: true })).value;
    } catch {
      throw new Error("This Word file couldn't be opened. Try saving it again as .docx, or paste the text.");
    }
    const text = tidy(htmlToText(html));
    if (!text) throw new Error("There's no text in this Word file. If it's a picture of a worksheet, try pasting the text.");
    return text;
  }

  if (file.type.startsWith("text/") || /\.(txt|md|rtf)$/.test(name)) {
    const text = tidy(await file.text());
    if (name.endsWith(".rtf") || text.startsWith("{\\rtf")) throw new Error("AdaptED can't read RTF files. Open it in Word or Google Docs and save it as .docx or PDF, or paste the text.");
    if (!text) throw new Error("There's no text in this file.");
    return text;
  }

  throw new Error("AdaptED can read PDF, Word (.docx), and text files.");
}

interface PdfItem {
  str: string;
  transform: number[];
  height: number;
  hasEOL: boolean;
}

/** PDF text has no paragraphs, only pieces with positions: a taller gap between two lines means a new one. */
export function pageText(items: PdfItem[]): string {
  const lines: { y: number; h: number; text: string }[] = [];
  for (const it of items) {
    if (!it.str) continue;
    const y = it.transform[5];
    const h = it.height || Math.abs(it.transform[3]);
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - y) < Math.max(h, last.h) * 0.5) last.text += it.str;
    else if (it.str.trim()) lines.push({ y, h, text: it.str });
  }
  const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
  const usual = gaps[Math.floor(gaps.length * 0.3)] ?? 0;
  const full = Math.max(0, ...lines.map((l) => l.text.length)) * 0.75;
  return lines
    .map((l, i) => {
      const prev = lines[i - 1];
      if (!prev) return l.text;
      if (prev.y - l.y > usual * 1.35 || l.y > prev.y) return `\n\n${l.text}`;
      // A nearly full line followed by plain text is one sentence wrapped by the page, not a new line.
      const wrapped = prev.text.trim().length >= full && !/^\s*(\(?([A-Ha-h]|\d{1,2})[.):]|[-•*_])/.test(l.text);
      return `${wrapped ? " " : "\n"}${l.text}`;
    })
    .join("");
}

/** Word keeps list numbers out of the text, so "1." and "A." are written back in. */
function htmlToText(html: string): string {
  const out: string[] = [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  let count = 0;
  const own = (el: Element) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll("ol, ul").forEach((l) => l.remove());
    copy.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
    return (copy.textContent ?? "").trim();
  };
  const list = (el: Element, depth: number) => {
    [...el.children].forEach((li, i) => {
      const text = own(li);
      const mark = el.tagName !== "OL" ? "-" : depth === 0 ? `${++count}.` : `${String.fromCharCode(65 + (i % 26))}.`;
      if (text) out.push(`${mark} ${text}\n`);
      [...li.children].filter((c) => /^[OU]L$/.test(c.tagName)).forEach((c) => list(c, depth + 1));
    });
  };
  const walk = (el: Element) => {
    for (const c of el.children) {
      if (/^[OU]L$/.test(c.tagName)) {
        list(c, 0);
        out.push("\n");
      } else if (c.tagName === "TABLE") {
        c.querySelectorAll("tr").forEach((tr) => out.push(`${[...tr.children].map((td) => (td.textContent ?? "").trim()).filter(Boolean).join("  ")}\n`));
        out.push("\n");
      } else {
        const text = own(c);
        // A new part or heading starts its numbers again; other paragraphs between questions don't.
        if (/^H\d$/.test(c.tagName) || /^(part|section)\b/i.test(text)) count = 0;
        // Typed lists ("1. …", "A. …") stay together; everything else is a paragraph.
        out.push(/^\(?([A-Ha-h]|\d{1,2})[.)]\s/.test(text) ? `${text}\n` : `\n${text}\n\n`);
      }
    }
  };
  walk(doc.body);
  return out.join("");
}

/** Normalize whitespace from PDF/Word extraction while keeping paragraph and list breaks. */
function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

"use client";
/**
 * Reads a file's text in the browser. The PDF and Word readers are large, so
 * they're loaded only when the student first attaches one of those files.
 */
import { kindOf, makeFileText, type FileText } from "./files";

export class FileReadError extends Error {}

async function pdfText(data: ArrayBuffer): Promise<{ text: string; pages: number }> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  let doc;
  try {
    doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") throw new FileReadError("This PDF is password-protected.");
    throw new FileReadError("This PDF couldn't be opened. It may be damaged.");
  }
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    let page = "";
    for (const item of content.items) {
      if ("str" in item) page += item.str + (item.hasEOL ? "\n" : "");
    }
    pages.push(page);
  }
  await doc.loadingTask.destroy();
  return { text: pages.join("\n\n"), pages: doc.numPages };
}

async function docxText(data: ArrayBuffer): Promise<string> {
  const mammoth = await import("mammoth");
  try {
    return (await mammoth.extractRawText({ arrayBuffer: data })).value;
  } catch {
    throw new FileReadError("This Word file couldn't be read. Try saving it again, or as PDF.");
  }
}

export async function readFileText(file: File): Promise<FileText> {
  const kind = kindOf(file.name, file.type);
  if (!kind) throw new FileReadError("Only PDF, Word (.docx), text and CSV files.");

  if (kind === "pdf") {
    const { text, pages } = await pdfText(await file.arrayBuffer());
    if (text.replace(/\s/g, "").length < 20) {
      throw new FileReadError("No text found in this PDF. It's probably scanned pages (images), which can't be read yet.");
    }
    return makeFileText(file.name, kind, text, undefined, { pages });
  }
  const text = kind === "docx" ? await docxText(await file.arrayBuffer()) : await file.text();
  if (!text.trim()) throw new FileReadError("No text found in this file.");
  return makeFileText(file.name, kind, text);
}

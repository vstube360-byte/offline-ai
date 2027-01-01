export const MAX_PDF_PAGES = 120;
export const MAX_DOCUMENT_CHARS = 250_000;

let pdfWorkerConfigured = false;

export function isPdfFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'application/pdf') return true;
  return file.name.trim().toLowerCase().endsWith('.pdf');
}

export function isDocxFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type || '').toLowerCase();
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return true;
  }
  return file.name.trim().toLowerCase().endsWith('.docx');
}

/**
 * Extracts text from a PDF file strictly offline in the browser using pdfjs-dist
 * with a bundled local worker (no CDN requests).
 */
export async function extractTextFromPdf(
  file: File
): Promise<{ text: string; pageCount: number; truncated: boolean }> {
  const pdfjs = await import('pdfjs-dist');

  if (!pdfWorkerConfigured) {
    const workerUrlMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
    pdfWorkerConfigured = true;
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });

  const pdf = await loadingTask.promise;
  try {
    const totalPages = pdf.numPages;
    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    const parts: string[] = [];
    let totalChars = 0;
    let truncated = totalPages > MAX_PDF_PAGES;

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let lastY: number | null = null;
      let currentLine = '';

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const textItem = item as { str: string; transform?: number[]; hasEOL?: boolean };
        const y = Array.isArray(textItem.transform) ? Math.round(textItem.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = textItem.str;
        } else {
          currentLine += (currentLine && textItem.str && !currentLine.endsWith(' ') ? ' ' : '') + textItem.str;
        }
        if (textItem.hasEOL) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = '';
          lastY = null;
        } else if (y !== null) {
          lastY = y;
        }
      }
      if (currentLine.trim()) lines.push(currentLine.trim());

      const pageText = lines.join('\n').trim();
      if (pageText) {
        const block = `[Page ${pageNum}]\n${pageText}`;
        if (totalChars + block.length > MAX_DOCUMENT_CHARS) {
          parts.push(block.slice(0, Math.max(0, MAX_DOCUMENT_CHARS - totalChars)));
          truncated = true;
          break;
        }
        parts.push(block);
        totalChars += block.length + 2;
      }
    }

    const joined = parts.join('\n\n').trim();
    if (!joined) {
      throw new Error(
        `"${file.name}" has no selectable text (it may be a scanned image PDF). Try exporting screenshots as images for a vision model.`
      );
    }

    return { text: joined, pageCount: totalPages, truncated };
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}

/**
 * Extracts raw text from a .docx Word document strictly offline in the browser.
 */
export async function extractTextFromDocx(
  file: File
): Promise<{ text: string; truncated: boolean }> {
  const mammothMod = await import('mammoth');
  const mammoth = (mammothMod.default ?? mammothMod) as {
    extractRawText: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
  };

  const buffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  const cleaned = (result.value || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  if (!cleaned) {
    throw new Error(`"${file.name}" does not contain readable text.`);
  }

  const truncated = cleaned.length > MAX_DOCUMENT_CHARS;
  return {
    text: truncated ? cleaned.slice(0, MAX_DOCUMENT_CHARS) : cleaned,
    truncated,
  };
}

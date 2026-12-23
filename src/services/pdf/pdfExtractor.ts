import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfPageData, PdfTextItem } from './types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface RawTextContentItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

/**
 * Extrai todos os blocos de texto com coordenadas exatas (x, y) de um PDF nativo.
 * Roda em segundo plano usando o Web Worker do pdfjs-dist empacotado pelo Vite.
 */
export async function extractPdfPages(buffer: ArrayBuffer | Uint8Array): Promise<PdfPageData[]> {
  const data = buffer instanceof Uint8Array ? buffer.slice() : new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
  });

  const doc = await loadingTask.promise;
  const pages: PdfPageData[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();

      const items: PdfTextItem[] = [];
      for (const raw of textContent.items as RawTextContentItem[]) {
        if (!raw.str || !raw.transform || raw.transform.length < 6) continue;
        const text = raw.str.trim();
        if (!text) continue;
        items.push({
          str: text,
          x: raw.transform[4],
          y: raw.transform[5],
          width: raw.width ?? 0,
          height: raw.height ?? 0,
        });
      }

      pages.push({
        pageNumber,
        width: viewport.width,
        height: viewport.height,
        items,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  return pages;
}

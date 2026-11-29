import { GlassError, type Source } from '../../../packages/shared/protocol';
import { lines, makeSource, type SourcePiece } from '../../../packages/privacy/source';

export type TabTarget = { tabId: number; documentId: string };

export async function readTab(kind: 'page' | 'selection' | 'github', tabId?: number) {
  try {
    const id = tabId ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
    if (id === undefined) throw new GlassError('unsupported_source');
    const [frame] = await chrome.scripting.executeScript({ target: { tabId: id }, files: ['content.js'] });
    if (!frame?.documentId) throw new GlassError('unsupported_source');
    const target = { tabId: id, documentId: frame.documentId };
    const pieces = await chrome.tabs.sendMessage<unknown, SourcePiece[]>(id, { action: 'extract', kind }, { documentId: frame.documentId });
    return { source: makeSource(kind, pieces), target };
  } catch (error) {
    if (error instanceof GlassError) throw error;
    throw new GlassError('unsupported_source');
  }
}

export async function readPdf(file: File, signal: AbortSignal): Promise<Source> {
  if (!/\.pdf$/i.test(file.name) || file.size > 12_000_000) throw new GlassError('unsupported_source');
  if (await file.slice(0, 5).text() !== '%PDF-') throw new GlassError('unsupported_source');
  const [pdf, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const job = pdf.getDocument({
    data, useWasm: false, useSystemFonts: false, useWorkerFetch: false,
    disableFontFace: true, stopAtErrors: true, verbosity: 0,
  });
  let destroyed: Promise<void> | undefined;
  const destroy = () => { destroyed ??= job.destroy().catch(() => undefined); };
  signal.addEventListener('abort', destroy, { once: true });
  try {
    const document = await job.promise;
    if (document.numPages > 20) throw new GlassError('source_too_large');
    const pieces: SourcePiece[] = [];
    for (let i = 1; i <= document.numPages; i++) {
      signal.throwIfAborted();
      const page = await document.getPage(i);
      const { items } = await page.getTextContent();
      const text = items.map((item) => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('');
      pieces.push(...lines(text, `Page ${i}, line`));
    }
    if (!pieces.some(({text}) => text.trim())) throw new GlassError('pdf_no_text');
    return makeSource('pdf', pieces);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof GlassError) throw error;
    throw new GlassError('unsupported_source');
  } finally {
    signal.removeEventListener('abort', destroy);
    destroy();
    await destroyed;
  }
}

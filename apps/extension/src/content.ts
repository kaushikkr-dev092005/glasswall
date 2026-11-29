import { elementAt, renderAnnotations, type Annotation } from './annotations';
import type { SourcePiece } from '../../../packages/privacy/source';

const scope = globalThis as { glasswallContentInstalled?: boolean };
if (!scope.glasswallContentInstalled) {
  scope.glasswallContentInstalled = true;
  let dismiss: (() => void) | undefined;
  const captured = new Map<string, HTMLElement>();
  const resolve = (path: number[]) => {
    const target = elementAt(path);
    return target === captured.get(path.join('.')) ? target : undefined;
  };

  chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('index.html') || !message || typeof message !== 'object') return;
    const request = message as { action?: string; kind?: string; items?: Annotation[] };
    if (request.action === 'extract') {
      dismiss?.();
      dismiss = undefined;
      captured.clear();
      const pieces = extract(request.kind);
      for (const { domPath } of pieces) {
        if (!domPath) continue;
        const element = elementAt(domPath);
        if (element) captured.set(domPath.join('.'), element);
      }
      reply(pieces);
    } else if (request.action === 'annotate' && Array.isArray(request.items)) {
      dismiss?.();
      const anchored = request.items.slice(0, 16).filter((item) => Array.isArray(item.path) && resolve(item.path));
      dismiss = anchored.length ? renderAnnotations(anchored, resolve) : undefined;
      if (!request.items.length) captured.clear();
      reply(anchored.length);
    }
  });
}

function pathTo(element: Element): number[] {
  const path: number[] = [];
  for (let item = element; item !== document.body && item.parentElement; item = item.parentElement) {
    path.unshift(Array.from(item.parentElement.children).indexOf(item));
  }
  return path;
}

function visible(elements: NodeListOf<Element>): HTMLElement[] {
  const output: HTMLElement[] = [];
  for (const element of elements) {
    if (element instanceof HTMLElement && !element.closest('[hidden],[aria-hidden="true"]') &&
        element.getClientRects().length && getComputedStyle(element).visibility === 'visible' && element.innerText.trim()) {
      output.push(element);
      if (output.length === 33) break;
    }
  }
  return output;
}

function extract(kind?: string): SourcePiece[] {
  if (kind === 'selection') {
    const selection = getSelection();
    if (!selection || selection.isCollapsed || !selection.anchorNode) return [];
    const container = selection.getRangeAt(0).commonAncestorContainer;
    const element = container instanceof Element ? container : container.parentElement;
    const path = element ? pathTo(element) : [];
    return selection.toString().split(/\r?\n/, 34).map((text, i) => ({ text: text.slice(0, 14_001), label: `Selection line ${i + 1}`, domPath: path }));
  }
  if (kind === 'github') {
    if (location.hostname !== 'github.com' || !/^\/[^/]+\/[^/]+\/pull\/\d+/.test(location.pathname)) return [];
    const diff = visible(document.querySelectorAll('.blob-code-inner:not(.blob-code-hunk):not([data-code-marker="-"]):not(.blob-code-deletion *), [data-testid="diff-line-content"], [data-testid="diff-line-code"], .react-diff-line'));
    return diff.map((element, index) => {
      const cell = element.closest('td');
      const line = cell?.previousElementSibling?.getAttribute('data-line-number');
      const marker = element.getAttribute('data-code-marker') === '+' ? '+ ' : '';
      return {
        text: `${marker}${element.innerText}`.slice(0, 14_001),
        label: `Diff line ${line && /^\d{1,8}$/.test(line) ? line : index + 1}`,
        domPath: pathTo(element),
      };
    });
  }
  const main = document.querySelector('main, article, [role="main"]') ?? document.body;
  const blocks = visible(main.querySelectorAll('h1,h2,h3,p,li,pre,blockquote,td'));
  const selected = blocks.filter((element) => !blocks.some((other) => other !== element && element.contains(other)));
  return (selected.length ? selected : [main]).map((element, index) => ({
    text: ((element as HTMLElement).innerText ?? '').slice(0, 14_001),
    label: `Page block ${index + 1}`, domPath: pathTo(element),
  }));
}

// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { elementAt, renderAnnotations } from '../apps/extension/src/annotations';

it('renders untrusted annotation labels as text in a closed shadow tree', () => {
  document.body.append(document.createElement('article'));
  const attach = vi.spyOn(Element.prototype, 'attachShadow');
  try {
    const suspicious = '<img src=x onerror="throw 1"><script>alert(1)</script>';
    const dismiss = renderAnnotations([{ path: [0], severity: 'high', title: suspicious, explanation: suspicious }]);
    const tree = attach.mock.results[0]?.value as ShadowRoot;
    expect(tree.mode).toBe('closed');
    expect(tree.querySelector('script,img')).toBeNull();
    expect(tree.textContent).toContain(suspicious);
    expect(elementAt([0])?.tagName).toBe('ARTICLE');
    const close = tree.querySelector('button');
    close?.click();
    expect(tree.host.isConnected).toBe(false);
    dismiss();
  } finally { attach.mockRestore(); }
});

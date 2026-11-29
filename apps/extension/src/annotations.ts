export type Annotation = { path: number[]; severity: string; title: string; explanation: string };

export function elementAt(path: number[], root: Element = document.body): HTMLElement | undefined {
  let target: Element | undefined = root;
  for (const index of path) target = target?.children[index];
  return target instanceof HTMLElement ? target : undefined;
}

export function renderAnnotations(annotations: Annotation[], resolve = elementAt): () => void {
  const host = document.createElement('section');
  const shadow = host.attachShadow({ mode: 'closed' });
  host.style.cssText = 'all:initial;display:block;position:fixed;right:18px;bottom:18px;z-index:2147483647';
  const style = document.createElement('style');
  style.textContent = ':host{font:14px system-ui;color:#eaf3ff}aside{box-sizing:border-box;width:min(360px,90vw);max-height:60vh;overflow:auto;background:#101c2b;border:1px solid #385167;padding:16px;border-radius:14px;box-shadow:0 12px 40px #0009}header{display:flex;justify-content:space-between;align-items:center}article{border-top:1px solid #385167;padding-top:10px;margin-top:10px}p{line-height:1.45}button{background:#18384b;border:1px solid #527890;color:#fff;border-radius:6px;padding:6px 9px;cursor:pointer}small{color:#7fe4e4;text-transform:uppercase}';
  const list = document.createElement('aside');
  list.setAttribute('aria-label', 'GlassWall annotations');
  const header = document.createElement('header');
  const label = document.createElement('strong');
  label.textContent = 'GlassWall findings';
  const close = document.createElement('button');
  close.textContent = 'Dismiss all';
  close.addEventListener('click', () => host.remove());
  header.append(label, close);
  list.append(header);
  for (const annotation of annotations) {
    const row = document.createElement('article');
    const severity = document.createElement('small');
    severity.textContent = annotation.severity;
    const title = document.createElement('p');
    title.textContent = annotation.title;
    const detail = document.createElement('p');
    detail.textContent = annotation.explanation;
    const jump = document.createElement('button');
    jump.textContent = 'Highlight source';
    jump.addEventListener('click', () => {
      const source = resolve(annotation.path);
      source?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      source?.animate([{ outline: '3px solid #56e6dc', outlineOffset: '3px' }, { outline: '3px solid transparent' }], { duration: 1800 });
    });
    const dismiss = document.createElement('button');
    dismiss.textContent = 'Dismiss';
    dismiss.addEventListener('click', () => {
      row.remove();
      if (!list.querySelector('article')) host.remove();
    });
    row.append(severity, title, detail, jump, document.createTextNode(' '), dismiss);
    list.append(row);
  }
  shadow.append(style, list);
  document.documentElement.append(host);
  return () => host.remove();
}

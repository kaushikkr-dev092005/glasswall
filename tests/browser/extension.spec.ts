import { mkdtemp, readFile, writeFile, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect, test, type Page } from '@playwright/test';
import { fixtures } from '../../demo-fixtures/scenarios';
import { telemetrySchema } from '../../packages/shared/protocol';

const dashboard = 'http://127.0.0.1:4173';
const artifact = resolve('apps/extension/dist');

async function browserWithExtension(extension = artifact) {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const id = new URL(worker.url()).hostname;
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${id}/index.html`);
  return { context, panel, id };
}

async function fakeLocalModel(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(globalThis, 'LanguageModel', {
      configurable: true,
      value: {
        async availability() { return 'available'; },
        async create(options?: { expectedInputs?: { type: string }[] }) {
          if (options?.expectedInputs?.some(({ type }) => type !== 'text')) {
            throw new DOMException('This profile only supports text input.', 'InvalidStateError');
          }
          return {
            async prompt(
              input: string | { content: { type: 'text'; value: string }[] }[],
              options?: { responseConstraint?: { properties?: { relations?: { minItems: number; maxItems: number }; valid?: { type: string } } } },
            ) {
              // The native adapter sends a string, while Firebase converts it to Prompt API messages.
              const text = typeof input === 'string'
                ? input
                : input.flatMap(({ content }) => content.map(({ value }) => value)).join('\n');
              const payload = JSON.parse(text.slice(text.lastIndexOf('\n') + 1)) as { segments?: { anchor: string }[] };
              const properties = options?.responseConstraint?.properties;
              if (payload.segments) {
                const count = payload.segments.length;
                if (properties?.relations?.minItems !== count || properties.relations.maxItems !== count) {
                  throw new Error('Expected a classification constraint covering every source segment.');
                }
              } else if (properties?.valid?.type !== 'boolean') {
                throw new Error('Expected a structured verification verdict.');
              }
              return payload.segments
                ? JSON.stringify({ relations: payload.segments.map(({ anchor }) => ({ anchor, kind: 'STATEMENT', mentions: [] })) })
                : '{"valid":true}';
            },
            destroy() {},
          };
        },
      },
    });
  });
}

function textPdf(text: string) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const positions = objects.map((contents, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${index + 1} 0 obj\n${contents}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${positions.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

test('packaged MV3 extension sends only allowed demo telemetry and dashboard receives it live', async () => {
  const { context, panel, id } = await browserWithExtension();
  const requests: string[] = [];
  const errors: string[] = [];
  const logs: string[] = [];
  context.on('request', (request) => requests.push(request.url() + (request.postData() ?? '')));
  panel.on('pageerror', (error) => errors.push(error.message));
  panel.on('console', (message) => logs.push(message.text()));
  try {
    const manifest = await panel.evaluate(() => chrome.runtime.getManifest());
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.host_permissions).toBeUndefined();
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await expect(popup.getByRole('button', { name: 'Open side panel' })).toBeVisible();
    await popup.close();
    await context.addInitScript(() => {
      const surfaced: unknown[] = [];
      Object.assign(window, { glasswallBridgeMessages: surfaced });
      window.addEventListener('message', (event) => {
        if (event.data?.channel === 'glasswall-v1') surfaced.push(event.data);
      });
    });
    await panel.getByRole('button', { name: 'Demo fixtures' }).click();
    await expect(panel.getByText('Demo data', { exact: true })).toBeVisible();
    const hosted = panel.waitForEvent('popup');
    await panel.getByRole('button', { name: 'Open telemetry dashboard' }).click();
    const telemetry = await hosted;
    telemetry.on('console', (message) => logs.push(message.text()));
    await expect(telemetry.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await panel.getByText('Telemetry & connection').click();
    await expect(panel.getByText('Loopback demo dashboard connected')).toBeVisible();
    await panel.getByRole('checkbox', { name: 'Share privacy-safe event metadata' }).check();
    await panel.getByRole('button', { name: 'Analyze', exact: true }).click();
    const preview = panel.getByLabel('Approved payload preview');
    await expect(preview).toContainText('PRIVILEGED_OPERATION');
    await expect(preview).not.toContainText('gw_demo_QuillBasin8844Only');
    await expect(panel.locator('.hero-status')).toHaveAttribute('data-hero', 'running');
    await expect(panel.locator('.signal-field')).toHaveAttribute('data-field', 'review');
    await panel.getByRole('button', { name: 'Firewall validated' }).click();
    await expect(panel.getByText(/outbound graph passed the privacy firewall/)).toBeVisible();
    await panel.getByRole('button', { name: 'Original', exact: true }).click();
    await expect(panel.getByLabel('Original local excerpt')).toContainText('gw_demo_QuillBasin8844Only');
    await panel.getByRole('button', { name: 'Abstracted', exact: true }).click();
    await expect(preview.locator('mark').first()).toBeVisible();
    await panel.getByRole('button', { name: 'Approve and run demo' }).click();
    await expect(panel.getByRole('heading', { name: 'Authorization follows a privileged operation' })).toBeVisible();
    await expect(panel.locator('.hero-status')).toHaveAttribute('data-hero', 'complete');
    await expect(panel.getByRole('button', { name: 'Restored', exact: true })).toBeVisible();
    const analyzeTab = panel.getByRole('tab', { name: 'Analyze' });
    await analyzeTab.focus();
    await analyzeTab.press('ArrowRight');
    await expect(panel.getByRole('tab', { name: 'Privacy vault' })).toBeFocused();
    const history = panel.getByRole('list').filter({ has: panel.getByRole('heading', { name: 'Security audit' }) });
    await expect(history).toContainText('Verified');
    await panel.getByRole('searchbox', { name: 'Search this session' }).fill('missing');
    await expect(panel.getByText('No analyses match your search.')).toBeVisible();
    await telemetry.getByRole('button', { name: 'Analysis history' }).click();
    await expect(telemetry.getByRole('cell', { name: 'completed' })).toBeVisible();
    await telemetry.getByRole('button', { name: /Details for/ }).click();
    await expect(telemetry.getByText('Authorization follows a privileged operation')).toBeVisible();
    const messages = await telemetry.evaluate(() => (window as unknown as { glasswallBridgeMessages: {type: string; events?: unknown[]}[] }).glasswallBridgeMessages);
    const received = messages.flatMap((message) => message.events ?? []);
    expect(received).toHaveLength(7);
    expect(received.every((event) => telemetrySchema.safeParse(event).success)).toBe(true);
    expect(messages.some((message) => message.type === 'reason')).toBe(false);
    expect(JSON.stringify({ messages, requests, errors, logs })).not.toContain(fixtures.security.relations[2]!.mentions[0]!.value);
    expect(JSON.stringify({ messages, requests, errors, logs })).not.toContain('gw_demo_QuillBasin8844Only');
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('packaged extension extracts text PDFs, rejects unsupported files, and can finish locally', async () => {
  const { context, panel } = await browserWithExtension();
  try {
    await fakeLocalModel(panel);
    await panel.getByLabel('Source', { exact: true }).selectOption('pdf');
    await panel.getByLabel('Upload local PDF').setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: Buffer.from('bad input') });
    await panel.getByRole('button', { name: 'Analyze', exact: true }).click();
    await expect(panel.getByRole('alert')).toContainText('No supported text was found');
    await expect(panel.locator('.hero-status')).toHaveAttribute('data-hero', 'blocked');
    await panel.getByLabel('Upload local PDF').setInputFiles({ name: 'blank.pdf', mimeType: 'application/pdf', buffer: textPdf('') });
    await panel.getByRole('button', { name: 'Analyze', exact: true }).click();
    await expect(panel.getByRole('alert')).toContainText('no extractable text');
    await panel.getByLabel('Upload local PDF').setInputFiles({ name: 'fictional.pdf', mimeType: 'application/pdf', buffer: textPdf('Private Q7 review') });
    await panel.getByRole('button', { name: 'Analyze', exact: true }).click();
    await expect(panel.getByLabel('Approved payload preview')).toContainText('STATEMENT');
    await panel.getByRole('button', { name: 'Finish on device' }).click();
    await expect(panel.getByRole('heading', { name: 'Structural summary' })).toBeVisible();
    await panel.getByText('Page 1, line 1').click();
    await expect(panel.getByText('Private Q7 review')).toBeVisible();
  } finally { await context.close(); }
});

test('isolated content extraction and annotation work on a permitted fixture tab', async () => {
  const copy = await mkdtemp(join(tmpdir(), 'glasswall-browser-'));
  try {
    await cp(artifact, copy, { recursive: true });
    const path = join(copy, 'manifest.json');
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    manifest.host_permissions = ['http://127.0.0.1/*'];
    await writeFile(path, JSON.stringify(manifest));
    const { context, panel } = await browserWithExtension(copy);
    try {
      await fakeLocalModel(panel);
      await context.route(`${dashboard}/test-source`, (request) => request.fulfill({
        contentType: 'text/html', body: '<main><h1>Private fixture</h1><p>Confidential excerpt for source annotation.</p></main>',
      }));
      const source = await context.newPage();
      await source.goto(`${dashboard}/test-source`);
      await source.bringToFront();
      const tab = await panel.evaluate(async (url) => (await chrome.tabs.query({ url }))[0]?.id, `${dashboard}/test-source`);
      expect(tab).toBeDefined();
      await source.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('p')!);
        getSelection()?.addRange(range);
      });
      await panel.evaluate(async (tabId) => {
        const win = await chrome.windows.getCurrent();
        await chrome.storage.session.set({ [`glasswall-context-${win.id}`]: { tabId, at: Date.now() } });
      }, tab);
      await expect(panel.getByLabel('Approved payload preview')).toContainText('STATEMENT');
      await panel.getByRole('button', { name: 'Finish on device' }).click();
      await panel.getByRole('button', { name: 'Annotate analyzed tab' }).click();
      await expect(panel.getByRole('status')).toContainText('Annotations added');
      const host = source.locator('html > section').first();
      await expect(host).toBeVisible();
      expect(await host.evaluate((node) => node.shadowRoot)).toBeNull();
      await panel.getByRole('tab', { name: 'Privacy vault' }).click();
      await panel.getByRole('button', { name: 'Delete local session' }).click();
      await expect(host).toHaveCount(0);
    } finally { await context.close(); }
  } finally { await rm(copy, { recursive: true, force: true }); }
});

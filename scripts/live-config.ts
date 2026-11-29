import { createHash, createPublicKey } from 'node:crypto';
import { extensionIdSchema, trustedOrigin } from '../packages/shared/bridge';

const requiredFirebaseFields = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_RECAPTCHA_SITE_KEY',
];

function present(value: string | undefined) {
  return Boolean(value && value.trim() === value);
}

function idFromPublicKey(value: string) {
  const der = Buffer.from(value, 'base64');
  if (!der.length || der.toString('base64') !== value) return undefined;
  try {
    createPublicKey({ key: der, format: 'der', type: 'spki' });
  } catch {
    return undefined;
  }
  // Chromium maps the first 16 SHA-256 bytes to letters a through p.
  return createHash('sha256').update(der).digest('hex').slice(0, 32)
    .replace(/./g, (digit) => 'abcdefghijklmnop'[Number.parseInt(digit, 16)]!);
}

export function assertLiveConfig(env: Record<string, string | undefined>) {
  const errors = requiredFirebaseFields.filter((field) => !present(env[field])).map((field) => `${field} is required.`);
  if (!trustedOrigin(env.VITE_BRIDGE_ORIGIN)) {
    errors.push('VITE_BRIDGE_ORIGIN must be an exact HTTPS origin without a path or trailing slash.');
  }
  const extensionId = extensionIdSchema.safeParse(env.VITE_EXTENSION_ID);
  if (!extensionId.success) errors.push('VITE_EXTENSION_ID must be the 32-letter ID shown in Chrome.');
  const publicKey = env.VITE_EXTENSION_PUBLIC_KEY;
  if (publicKey) {
    const keyId = idFromPublicKey(publicKey);
    if (!keyId) errors.push('VITE_EXTENSION_PUBLIC_KEY must be the base64 public manifest key.');
    else if (extensionId.success && keyId !== extensionId.data) {
      errors.push('VITE_EXTENSION_ID does not match VITE_EXTENSION_PUBLIC_KEY.');
    }
  }
  if (!present(env.VITE_AI_TEMPLATE_ID || env.VITE_GEMINI_MODEL)) {
    errors.push('Set VITE_AI_TEMPLATE_ID or VITE_GEMINI_MODEL.');
  }
  const backend = env.VITE_AI_BACKEND;
  if (backend && backend !== 'developer' && backend !== 'vertex') {
    errors.push('VITE_AI_BACKEND must be developer or vertex.');
  }
  const adapter = env.VITE_LOCAL_ADAPTER;
  if (adapter && adapter !== 'native' && adapter !== 'firebase') {
    errors.push('VITE_LOCAL_ADAPTER must be native or firebase.');
  }
  if (errors.length) throw new Error(`Live build configuration is incomplete or invalid.\n${errors.map((error) => `- ${error}`).join('\n')}`);
}

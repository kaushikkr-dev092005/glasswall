import { describe, expect, it } from 'vitest';
import { assertLiveConfig } from '../scripts/live-config';

const liveConfig = {
  VITE_BRIDGE_ORIGIN: 'https://glasswall.example',
  VITE_EXTENSION_ID: 'ginldoclfeikjapbglanoncdhegbalgn',
  VITE_FIREBASE_API_KEY: 'example-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'glasswall.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'glasswall',
  VITE_FIREBASE_APP_ID: 'example-app',
  VITE_RECAPTCHA_SITE_KEY: 'example-site-key',
  VITE_AI_TEMPLATE_ID: 'glasswall-reason-v1',
};
const manifestKey = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEcKF9ozF4XtXZ6b+gPKkL2YD+Ez1MthgVMnQczx14D5jDNMo7+vf9MWbgUFtX1WtoQO6o9047V/LS+9sDcYZIWQ==';

describe('live build configuration', () => {
  it('accepts a model fallback and a path-based unpacked extension ID', () => {
    expect(() => assertLiveConfig({ ...liveConfig, VITE_AI_TEMPLATE_ID: '', VITE_GEMINI_MODEL: 'example-model' })).not.toThrow();
  });

  it('accepts a public manifest key that produces the configured extension ID', () => {
    expect(() => assertLiveConfig({ ...liveConfig, VITE_EXTENSION_PUBLIC_KEY: manifestKey, VITE_AI_BACKEND: 'vertex' })).not.toThrow();
  });

  it('rejects a different extension ID and a malformed manifest key', () => {
    expect(() => assertLiveConfig({ ...liveConfig, VITE_EXTENSION_ID: 'a'.repeat(32), VITE_EXTENSION_PUBLIC_KEY: manifestKey }))
      .toThrow('VITE_EXTENSION_ID does not match VITE_EXTENSION_PUBLIC_KEY.');
    expect(() => assertLiveConfig({ ...liveConfig, VITE_EXTENSION_PUBLIC_KEY: 'YWJj' }))
      .toThrow('VITE_EXTENSION_PUBLIC_KEY must be the base64 public manifest key.');
  });

  it('reports missing and invalid settings without printing their values', () => {
    const check = () => assertLiveConfig({
      ...liveConfig,
      VITE_BRIDGE_ORIGIN: 'https://glasswall.example/dashboard',
      VITE_EXTENSION_ID: 'invalid-id',
      VITE_RECAPTCHA_SITE_KEY: '',
      VITE_AI_TEMPLATE_ID: '',
      VITE_AI_BACKEND: 'unknown-backend',
      VITE_LOCAL_ADAPTER: 'unknown-adapter',
    });
    expect(check).toThrow(/VITE_RECAPTCHA_SITE_KEY[\s\S]+VITE_BRIDGE_ORIGIN[\s\S]+VITE_EXTENSION_ID[\s\S]+VITE_AI_TEMPLATE_ID[\s\S]+VITE_AI_BACKEND[\s\S]+VITE_LOCAL_ADAPTER/);
    expect(check).not.toThrow(/glasswall\.example|example-key|invalid-id|unknown-backend|unknown-adapter/);
  });
});

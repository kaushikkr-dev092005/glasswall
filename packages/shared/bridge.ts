import { z } from 'zod';
import { errorSchema, graphSchema, planSchema, telemetrySchema, uuid } from './protocol';

export const nonceSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const extensionIdSchema = z.string().regex(/^[a-p]{32}$/);
const session = z.strictObject({ channel: z.literal('glasswall-v1'), nonce: nonceSchema });
export const bridgeRequest = z.discriminatedUnion('type', [
  session.extend({ type: z.literal('hello') }),
  session.extend({ type: z.literal('reason'), id: uuid, graph: graphSchema }),
  session.extend({ type: z.literal('cancel'), id: uuid }),
  session.extend({ type: z.literal('telemetry'), batch: uuid, events: z.array(telemetrySchema).min(1).max(24) }),
]);
export const bridgeResponse = z.discriminatedUnion('type', [
  session.extend({ type: z.literal('status'), signedIn: z.boolean(), configured: z.boolean() }),
  session.extend({ type: z.literal('result'), id: uuid, plan: planSchema, tokens: z.number().int().min(0).max(100_000).nullable() }),
  session.extend({ type: z.literal('error'), id: uuid, error: errorSchema }),
  session.extend({ type: z.literal('telemetry-status'), batch: uuid, ok: z.boolean() }),
]);
type Envelope = {channel: 'glasswall-v1'; nonce: string};
export type BridgeRequest = Omit<Extract<z.infer<typeof bridgeRequest>, {type: 'reason'}>, keyof Envelope>
  | Omit<Extract<z.infer<typeof bridgeRequest>, {type: 'telemetry'}>, keyof Envelope>
  | Omit<Extract<z.infer<typeof bridgeRequest>, {type: 'cancel'}>, keyof Envelope>
  | {type: 'hello'};
export function envelope(nonce: string): Envelope { return { channel: 'glasswall-v1', nonce }; }

export const defaultDemoOrigin = 'http://127.0.0.1:4173';

export function trustedOrigin(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value ? url.origin : undefined;
  } catch { return undefined; }
}

export function sessionNonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

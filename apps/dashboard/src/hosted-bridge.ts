import { bridgeRequest, bridgeResponse, defaultDemoOrigin, envelope, extensionIdSchema, nonceSchema } from '../../../packages/shared/bridge';
import { GlassError, type ErrorCode, type Telemetry } from '../../../packages/shared/protocol';
import { cloudConfigured, firebase, runCloud, verifiedUser, writeEvents } from './firebase';

export function installHostedBridge(collectDemo: (events: Telemetry[]) => void) {
  const mode = new URLSearchParams(location.search).get('bridge');
  const opener = window.opener as Window | null;
  const nonce = nonceSchema.safeParse(location.hash.slice(1));
  const extensionId = import.meta.env.VITE_EXTENSION_ID as string | undefined;
  const demo = mode === 'demo' && location.origin === defaultDemoOrigin;
  const live = mode === 'live' && location.protocol === 'https:' &&
    location.origin === import.meta.env.VITE_BRIDGE_ORIGIN && extensionIdSchema.safeParse(extensionId).success;
  if (!opener || !nonce.success || (!demo && !live)) return () => undefined;
  let origin: string | undefined;
  let boundUid: string | undefined;
  let operations: number[] = [];
  let batches: number[] = [];
  let active: { id: string; abort: AbortController } | undefined;
  const seen = new Set<string>();
  const signedInUser = () => {
    const user = firebase?.auth.currentUser;
    return verifiedUser(user) && user.uid === boundUid ? user : undefined;
  };

  const send = (value: object) => {
    if (origin && !opener.closed) opener.postMessage(bridgeResponse.parse({ ...envelope(nonce.data), ...value }), origin);
  };
  const error = (id: string, code: ErrorCode) => send({ type: 'error', id, error: code });
  const receive = async (message: MessageEvent) => {
    if (message.source !== opener || (origin && origin !== message.origin)) return;
    if (live && message.origin !== `chrome-extension://${extensionId}`) return;
    if (demo && !/^chrome-extension:\/\/[a-p]{32}$/.test(message.origin)) return;
    const parsed = bridgeRequest.safeParse(message.data);
    if (!parsed.success || parsed.data.nonce !== nonce.data) return;
    const request = parsed.data;
    if (request.type === 'hello') {
      origin = message.origin;
      const user = firebase?.auth.currentUser;
      if (live && !boundUid && verifiedUser(user)) boundUid = user.uid;
      send({ type: 'status', signedIn: live && Boolean(signedInUser()), configured: live && cloudConfigured });
      return;
    }
    if (!origin) return;
    if (request.type === 'cancel') {
      if (active?.id === request.id) active.abort.abort(new GlassError('cancelled'));
      return;
    }
    if (request.type === 'telemetry') {
      const now = Date.now();
      batches = batches.filter((time) => now - time < 60_000);
      try {
        if (batches.length >= 40 || request.events.some((event) => event.mode !== (demo ? 'demo' : 'live'))) throw new Error();
        batches.push(now);
        if (demo) collectDemo(request.events);
        else {
          const user = signedInUser();
          if (!user) throw new Error();
          await writeEvents(user, request.events);
        }
        send({ type: 'telemetry-status', batch: request.batch, ok: true });
      } catch { send({ type: 'telemetry-status', batch: request.batch, ok: false }); }
      return;
    }
    if (!live || !cloudConfigured) return error(request.id, 'cloud_unavailable');
    if (!signedInUser()) return error(request.id, 'auth_required');
    const now = Date.now();
    operations = operations.filter((time) => now - time < 60_000);
    if (active || operations.length >= 6 || seen.size >= 300 || seen.has(request.id)) return error(request.id, 'rate_limited');
    operations.push(now);
    seen.add(request.id);
    const run = { id: request.id, abort: new AbortController() };
    active = run;
    try {
      const result = await runCloud(request.graph, AbortSignal.any([run.abort.signal, AbortSignal.timeout(50_000)]));
      if (!run.abort.signal.aborted) send({ type: 'result', id: request.id, ...result });
    } catch (reason) {
      if (!run.abort.signal.aborted) {
        error(request.id, reason instanceof GlassError ? reason.code : reason instanceof DOMException && reason.name === 'TimeoutError' ? 'timeout' : 'cloud_unavailable');
      }
    } finally {
      if (active === run) active = undefined;
    }
  };
  const teardown = () => active?.abort.abort(new GlassError('cancelled'));
  const poll = window.setInterval(() => { if (opener.closed) teardown(); }, 1000);
  window.addEventListener('message', receive);
  window.addEventListener('pagehide', teardown);
  return () => {
    teardown();
    window.clearInterval(poll);
    window.removeEventListener('message', receive);
    window.removeEventListener('pagehide', teardown);
  };
}

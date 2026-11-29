import { bridgeRequest, bridgeResponse, defaultDemoOrigin, envelope, sessionNonce, trustedOrigin, type BridgeRequest } from '../../../packages/shared/bridge';
import { GlassError, type Telemetry } from '../../../packages/shared/protocol';
import { inspectOutbound } from '../../../packages/privacy/firewall';
import type { CloudInference } from '../../../packages/inference/edge-proxy';

export const liveBridgeOrigin = trustedOrigin(import.meta.env.VITE_BRIDGE_ORIGIN);
export const getBridgeOrigin = (demo: boolean) => demo ? defaultDemoOrigin : liveBridgeOrigin;
type Status = { connected: boolean; signedIn: boolean; configured: boolean };

export class BridgeClient {
  private session?: { popup: Window; origin: string; nonce: string; timer: number; demo: boolean };
  private state: Status = { connected: false, signedIn: false, configured: false };
  private reasoning?: { id: string; receive: (event: ReturnType<typeof bridgeResponse.parse>) => void; reject: (error: GlassError) => void };
  private batch?: { id: string; done: (ok: boolean) => void };

  constructor(private readonly onStatus: (status: Status) => void) {
    window.addEventListener('message', this.receive);
  }

  private status(next: Status) {
    if (JSON.stringify(next) !== JSON.stringify(this.state)) {
      this.state = next;
      this.onStatus(next);
    }
  }

  open(demo: boolean) {
    const origin = getBridgeOrigin(demo);
    if (!origin) return false;
    if (this.session?.demo === demo && !this.session.popup.closed) {
      this.session.popup.focus();
      return true;
    }
    this.close();
    const nonce = sessionNonce();
    const popup = window.open(`${origin}/?bridge=${demo ? 'demo' : 'live'}#${nonce}`, '_blank', 'popup,width=1060,height=800');
    if (!popup) return false;
    const timer = window.setInterval(() => {
      if (popup.closed) this.close();
      else this.send({ type: 'hello' });
    }, 900);
    this.session = { popup, origin, nonce, timer, demo };
    this.send({ type: 'hello' });
    return true;
  }

  private send(request: BridgeRequest) {
    const session = this.session;
    if (!session || session.popup.closed) return false;
    const validated = bridgeRequest.parse({ ...envelope(session.nonce), ...request });
    session.popup.postMessage(validated, session.origin);
    return true;
  }

  private receive = (message: MessageEvent) => {
    const session = this.session;
    if (!session || message.origin !== session.origin || message.source !== session.popup) return;
    const parsed = bridgeResponse.safeParse(message.data);
    if (!parsed.success || parsed.data.nonce !== session.nonce) return;
    const event = parsed.data;
    if (event.type === 'status') this.status({ connected: true, signedIn: event.signedIn, configured: event.configured });
    if (event.type === 'telemetry-status' && event.batch === this.batch?.id) this.batch.done(event.ok);
    if ((event.type === 'result' || event.type === 'error') && this.reasoning?.id === event.id) this.reasoning.receive(event);
  };

  reason: CloudInference = (approved, id, signal) => {
    signal.throwIfAborted();
    if (!this.session || this.session.demo || !this.state.configured || !this.state.connected || this.reasoning) {
      throw new GlassError('cloud_unavailable');
    }
    if (!this.state.signedIn) throw new GlassError('auth_required');
    const graph = JSON.parse(inspectOutbound(JSON.parse(approved)));
    return new Promise((resolve, reject) => {
      const finish = () => {
        this.reasoning = undefined;
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        this.send({ type: 'cancel', id });
        finish();
        reject(signal.reason);
      };
      this.reasoning = {
        id,
        receive: (event) => {
          finish();
          if (event.type === 'result') resolve({ plan: event.plan, tokens: event.tokens });
          else if (event.type === 'error') reject(new GlassError(event.error));
        },
        reject: (error) => { finish(); reject(error); },
      };
      signal.addEventListener('abort', cancel, { once: true });
      if (!this.send({ type: 'reason', id, graph })) this.reasoning.reject(new GlassError('cloud_unavailable'));
    });
  };

  async telemetry(events: Telemetry[]) {
    const session = this.session;
    if (!session || !this.state.connected || (!session.demo && !this.state.signedIn) || this.batch) return false;
    if (events.some((event) => event.mode !== (session.demo ? 'demo' : 'live'))) return false;
    return new Promise<boolean>((resolve) => {
      const id = crypto.randomUUID();
      const done = (ok: boolean) => {
        window.clearTimeout(timer);
        this.batch = undefined;
        resolve(ok);
      };
      const timer = window.setTimeout(() => done(false), 10_000);
      this.batch = { id, done };
      if (!this.send({ type: 'telemetry', batch: id, events })) done(false);
    });
  }

  close() {
    if (this.reasoning) this.send({ type: 'cancel', id: this.reasoning.id });
    this.reasoning?.reject(new GlassError('cloud_unavailable'));
    this.batch?.done(false);
    if (this.session) {
      window.clearInterval(this.session.timer);
      this.session.popup.close();
    }
    this.session = undefined;
    this.status({ connected: false, signedIn: false, configured: false });
  }

  dispose() {
    window.removeEventListener('message', this.receive);
    this.close();
  }
}

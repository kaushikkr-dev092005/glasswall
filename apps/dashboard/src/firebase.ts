import { initializeApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAuth, type User } from 'firebase/auth';
import { AgentPlatformBackend, getAI, getGenerativeModel, getTemplateGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import { collection, doc, getDocs, getFirestore, limit, onSnapshot, orderBy, query, Timestamp, writeBatch } from 'firebase/firestore';
import { cloudInstructions } from '../../../packages/inference/cloud-instructions';
import { abortable } from '../../../packages/inference/edge-proxy';
import { inspectOutbound, verifyPlan } from '../../../packages/privacy/firewall';
import { GlassError, planSchema, strictJson, telemetrySchema, type Graph, type Telemetry } from '../../../packages/shared/protocol';

const env = import.meta.env;
const options = {
  apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID,
};
const templateId = env.VITE_AI_TEMPLATE_ID as string | undefined;
const modelName = env.VITE_GEMINI_MODEL as string | undefined;
const liveOrigin = env.VITE_BRIDGE_ORIGIN as string | undefined;

function initialize() {
  if (location.protocol !== 'https:' || location.origin !== liveOrigin || !Object.values(options).every(Boolean) || !env.VITE_RECAPTCHA_SITE_KEY) return undefined;
  try {
    const app = initializeApp(options, { automaticDataCollectionEnabled: false });
    const check = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true,
    });
    const auth = getAuth(app);
    const backend = env.VITE_AI_BACKEND === 'vertex' ? new AgentPlatformBackend('global') : new GoogleAIBackend();
    return { check, auth, db: getFirestore(app), ai: getAI(app, { backend, useLimitedUseAppCheckTokens: true }) };
  } catch { return undefined; }
}

export const firebase = initialize();
export const cloudConfigured = Boolean(firebase && (templateId || modelName));
export const retentionChoices = [1, 7, 14, 30];
const retentionKey = 'glasswall-retention-days';
const day = 86_400_000;

export function retentionDays() {
  const days = Number(localStorage.getItem(retentionKey));
  return retentionChoices.includes(days) ? days : 14;
}

export function setRetention(days: number) {
  if (retentionChoices.includes(days)) localStorage.setItem(retentionKey, String(days));
}

export function verifiedUser(user: User | null | undefined): user is User {
  return Boolean(user?.emailVerified);
}

export async function runCloud(graph: Graph, signal: AbortSignal) {
  if (!firebase || !cloudConfigured) throw new GlassError('cloud_unavailable');
  const { ai, auth, check } = firebase;
  if (!verifiedUser(auth.currentUser)) throw new GlassError('auth_required');
  const uid = auth.currentUser.uid;
  const input = inspectOutbound(graph);
  try {
    await abortable(getToken(check), signal);
    if (auth.currentUser?.uid !== uid) throw new GlassError('auth_required');
    signal.throwIfAborted();
    const request = { timeout: 45_000 };
    const response = templateId
      ? await getTemplateGenerativeModel(ai, request).generateContent(templateId, { graph: input }, { signal })
      : await abortable(getGenerativeModel(ai, {
        model: modelName!, mode: InferenceMode.ONLY_IN_CLOUD, systemInstruction: cloudInstructions,
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4096 },
      }, request).generateContent(input, { signal }), signal);
    if (auth.currentUser?.uid !== uid) throw new GlassError('auth_required');
    const result = response.response;
    const plan = verifyPlan(strictJson(planSchema, result.text(), 'invalid_cloud_output'), graph);
    const tokens = result.usageMetadata?.totalTokenCount ?? null;
    return { plan, tokens: tokens !== null && tokens <= 100_000 ? tokens : null };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof GlassError) throw error;
    const message = error instanceof Error ? error.message : '';
    if (/\b429\b|resource.exhausted|quota/i.test(message)) throw new GlassError('rate_limited');
    if (/\b401\b|unauthenticated/i.test(message)) throw new GlassError('auth_required');
    throw new GlassError('cloud_unavailable');
  }
}

function eventsCollection(uid: string) {
  if (!firebase || firebase.auth.currentUser?.uid !== uid || !verifiedUser(firebase.auth.currentUser)) {
    throw new GlassError('auth_required');
  }
  return collection(firebase.db, 'users', uid, 'events');
}

export async function writeEvents(user: User, events: Telemetry[]) {
  if (!firebase) throw new GlassError('cloud_unavailable');
  const target = eventsCollection(user.uid);
  const batch = writeBatch(firebase.db);
  const now = Date.now();
  for (const item of events) {
    const event = telemetrySchema.parse(item);
    if (event.mode !== 'live' || Math.abs(now - event.at) > day) throw new GlassError('privacy_blocked');
    const expireAt = Timestamp.fromMillis(event.at + retentionDays() * day);
    batch.set(doc(target, `${event.analysisId}.${event.stage}`), { ...event, expireAt });
  }
  await batch.commit();
}

export function watchEvents(user: User, update: (events: Telemetry[]) => void, failed: () => void) {
  return onSnapshot(query(eventsCollection(user.uid), orderBy('at', 'desc'), limit(500)), (snapshot) => {
    const events: Telemetry[] = [];
    for (const record of snapshot.docs) {
      const { expireAt, ...data } = record.data();
      const parsed = telemetrySchema.safeParse(data);
      if (expireAt instanceof Timestamp && expireAt.toMillis() > Date.now() && parsed.success) events.push(parsed.data);
    }
    update(events);
  }, failed);
}

export async function deleteEvents(user: User) {
  if (!firebase) throw new GlassError('cloud_unavailable');
  const target = eventsCollection(user.uid);
  while (true) {
    const snapshot = await getDocs(query(target, limit(250)));
    if (snapshot.empty) return;
    const batch = writeBatch(firebase.db);
    snapshot.docs.forEach((row) => batch.delete(row.ref));
    await batch.commit();
  }
}

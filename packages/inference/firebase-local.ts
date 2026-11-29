import { InferenceMode, InferenceSource, getAI, getGenerativeModel, GoogleAIBackend, type GenerativeModel } from 'firebase/ai';
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { GlassError } from '../shared/protocol';
import { availability, localAdapter } from './local';

export function configuredLocalInference(options: FirebaseOptions) {
  if (!options.apiKey || !options.projectId) throw new GlassError('local_unavailable');
  const app = initializeApp(options, { name: 'glasswall-nano-only', automaticDataCollectionEnabled: false });
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  const models = new WeakMap<object, GenerativeModel>();
  return localAdapter(async (prompt, signal, constraint) => {
    const status = await availability();
    signal.throwIfAborted();
    if (status === 'unavailable') throw new GlassError('local_unavailable');
    if (status !== 'available') throw new GlassError('local_downloading');
    try {
      let model = models.get(constraint);
      if (!model) {
        model = getGenerativeModel(ai, {
          mode: InferenceMode.ONLY_ON_DEVICE,
          onDeviceParams: {
            // The SDK defaults to image-capable sessions. All GlassWall sources are extracted as text.
            createOptions: {
              expectedInputs: [{ type: 'text', languages: ['en'] }],
              expectedOutputs: [{ type: 'text', languages: ['en'] }],
            },
            promptOptions: { responseConstraint: constraint },
          },
        });
        models.set(constraint, model);
      }
      await model.initializeDeviceModel();
      signal.throwIfAborted();
      const { response } = await model.generateContent(prompt, { signal });
      signal.throwIfAborted();
      if (response.inferenceSource !== InferenceSource.ON_DEVICE) throw new GlassError('local_failed');
      return response.text();
    } catch {
      signal.throwIfAborted();
      throw new GlassError('local_failed');
    }
  });
}

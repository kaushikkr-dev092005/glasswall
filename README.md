# GlassWall

**Cloud Intelligence. Zero Data Leaks.**

GlassWall is a Chrome Manifest V3 extension and telemetry console for privacy-preserving split inference. Chrome's Gemini Nano classifies selected source on device. The extension builds a typed graph, shows its exact contents for approval, and can send the approved graph to Gemini through Firebase AI Logic. Local verification and reconstruction produce advisory findings linked to the original source.

GlassWall's protocol excludes source strings and exact values from its cloud requests. Users still review structural relationships because order, categories, and linkages can disclose context. See the [threat model](docs/threat-model.md).

## Quick start

Use Node.js 22.13 or newer, npm, and desktop Chrome 139 or newer. For emulator tests, install Java 21. The npm lockfile uses the repository's peer-resolution setting. Install using `npm ci`.

```sh
npm ci
npm run build
npm run dev
```

Open [the GlassWall workbench](http://127.0.0.1:4173) to inspect a sample graph or prepare and approve your own excerpt in the browser demo. Open [the telemetry console](http://127.0.0.1:4173/console) to see the sample stage waterfall and analysis history. The console’s **Fixture lab** runs privacy checks with scripted model responses and records **Demo events**.

### Load the extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the generated `apps/extension/dist` directory.
3. Pin GlassWall from Chrome's Extensions menu. On a regular webpage, click the GlassWall toolbar icon and choose **Open side panel**. The toolbar click grants temporary access to that tab.
4. For an offline walkthrough, select **Demo fixtures**. To see its measured events on the dashboard, keep `npm run dev` running, open **Telemetry & connection**, enable **Share privacy-safe event metadata**, then open the dashboard using the button in the panel header.
5. Choose a fixture, click **Prepare private analysis**, inspect the graph, and choose **Approve and run demo**. The dashboard's **Demo events** dataset updates as the extension completes. Repeat with the financial and document fixtures.

For a webpage, pick **Current page** or **Selection**. You can also select text and choose **Analyze Privately with GlassWall** in Chrome's context menu. For GitHub, use **GitHub diff** on a pull request's **Files changed** view or select an excerpt there. GlassWall reads rendered proposed and context lines, and GitHub coverage can vary with the view. For PDFs, upload a text-based document from the panel. Scanned pages without a text layer require OCR before upload. Extraction is bounded to 32 text segments and 14,000 characters. PDF input is additionally capped at 20 pages and 12 MB. [GitHub pull request review](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-proposed-changes-in-a-pull-request)

## Enable live inference

1. **Choose an HTTPS origin.** Use Firebase Hosting at `https://YOUR_PROJECT.web.app` or a dedicated custom domain. The extension opens an authenticated first-party popup on this origin. If you use custom hosting, keep the popup opener relationship intact and apply the response headers in `firebase.json`.
2. **Create a dedicated Firebase project and Web app.** Enable Firebase AI Logic with the **Gemini Developer API** or **Agent Platform Gemini API** (Vertex AI) and create a Firestore database in production mode. Enable Email/Password authentication and add the dashboard hostname to Authentication's authorized domains. Provision accounts in the Firebase console. The dashboard supports sending a verification email and refreshing verification before first use. [Firebase AI Logic setup](https://firebase.google.com/docs/ai-logic/get-started) · [Firebase Authentication setup](https://firebase.google.com/docs/auth/web/start)
3. **Configure Firebase App Check.** Register the Web app with a score-based reCAPTCHA Enterprise Web key for the actual hosted hostname. Enforce App Check for Firebase AI Logic and Cloud Firestore. The cloud adapter requests limited-use tokens, so you can enable AI Logic replay protection. Keep loopback origins and debug tokens out of the production setup. [Web App Check setup](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider) · [AI Logic replay protection](https://firebase.google.com/docs/ai-logic/app-check)
4. **Set project access and quotas.** Enable **Authenticated users only** in AI Logic settings. Set a low “Generate content requests” per-user quota suitable for your expected use, such as six per minute if permitted, and configure limits and budgets for your chosen Gemini tier. Disable AI monitoring that writes prompt/response traces. The app disables Firebase automatic data collection and implements its own opt-in Firestore telemetry. [AI Logic authentication](https://firebase.google.com/docs/ai-logic/auth-mode) · [Quotas](https://firebase.google.com/docs/ai-logic/quotas) · [Monitoring and logging](https://firebase.google.com/docs/ai-logic/monitoring)
5. **Configure the reasoning prompt.** Create a global template with ID `glasswall-reason-v1` using [the supplied Dotprompt](firebase/glasswall-reason-v1.prompt). Replace its model placeholder with a Gemini model supported by your chosen backend. Test with the canonical compact JSON graph from the extension, then lock the template. Enable **Template-only mode** in the dedicated project once the template works. When server prompt templates are unavailable, set `VITE_GEMINI_MODEL` for the regular `ONLY_IN_CLOUD` adapter and allow regular requests in AI Logic. The hosted bridge continues to validate inputs and outputs in either configuration. [Prompt template setup](https://firebase.google.com/docs/ai-logic/server-prompt-templates/get-started) · [Template-only mode](https://firebase.google.com/docs/ai-logic/server-prompt-templates/template-only-mode) · [Supported models](https://firebase.google.com/docs/ai-logic/models)
6. **Configure builds.** Copy `.env.example` to `.env.live` and fill in the public Firebase Web values, reCAPTCHA site key, exact HTTPS bridge origin with no trailing slash, and template ID or model. Set `VITE_AI_BACKEND=vertex` for the Agent Platform Gemini API. Copy the unpacked extension's ID shown at `chrome://extensions` into `VITE_EXTENSION_ID`. To distribute unpacked builds with a stable ID, use `VITE_EXTENSION_PUBLIC_KEY`, which takes a public manifest key. Keep any packing private key outside the repo. [Stable extension ID](https://developer.chrome.com/docs/extensions/reference/manifest/key)
7. **Build and deploy.** `npm run build:live` checks the HTTPS origin, Firebase settings, cloud prompt configuration, and Chrome extension ID before building. If you supplied a public manifest key, it checks that the key produces the configured ID. Otherwise, confirm the ID in `chrome://extensions` on each install. Replace `YOUR_PROJECT` in the commands below. Reload the extension after building, open the hosted dashboard from the panel, and sign in. Once the bridge connects, select **Live inference**, then prepare and review an analysis.

```sh
npm run build:live
npx firebase login
npx firebase deploy --project YOUR_PROJECT --only hosting,firestore
gcloud firestore fields ttls update expireAt --collection-group=events --enable-ttl --project=YOUR_PROJECT
```

TTL is asynchronous. The dashboard filters expired records when reading snapshots, and Settings offers verified-account history deletion. Retention choices apply to new events. Stages already published may remain until their per-record expiry or explicit deletion. [Firestore TTL](https://firebase.google.com/docs/firestore/ttl)

### Gemini Nano availability

The live build example selects `VITE_LOCAL_ADAPTER=firebase`. The extension uses Firebase AI Logic's `InferenceMode.ONLY_ON_DEVICE` for both classification and verification and checks that each response reports `InferenceSource.ON_DEVICE`. An explicit `VITE_LOCAL_ADAPTER=native` uses the Chrome Prompt API directly. The approved graph goes to cloud reasoning separately through the hosted dashboard.

The extension reports model availability in the current desktop Chrome profile. If Nano is downloadable, select **Prepare model** and wait for **available**. Chrome's OS, storage, memory, and network requirements apply to model provisioning. [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api) · [Firebase on-device configuration](https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options)

## Verification

```sh
npm run verify
npx playwright install chromium --no-shell
npm run test:browser
npm run test:rules
```

`verify` runs strict TypeScript checking, ESLint, Vitest, and both release builds. Playwright uses Chrome for Testing. The Firestore suite runs in the local Firebase Emulator Suite and needs Java on `PATH`. See the [verification report](docs/verification.md) for the checks run on this build.

## Project map

| Path | Responsibility |
| --- | --- |
| `apps/extension` | MV3 toolbar popup, side panel, isolated content script, bundled PDF worker, hosted bridge client |
| `apps/dashboard` | React telemetry console, hosted bridge, Firebase Auth, App Check, Firestore, cloud adapter |
| `packages/shared` | Closed schemas, identifiers, event and bridge protocol |
| `packages/privacy` | Extraction normalization, secret detection, graph validation, AES-GCM vault, local reconstruction |
| `packages/inference` | Nano adapters, cloud prompt contract, Speculative Edge Proxy |
| `packages/telemetry` | Allowlisted event creation and validation |
| `firebase` | Firestore rules, indexes, and managed reasoning template |
| `demo-fixtures`, `tests` | Three original fixtures, privacy tests, emulator authorization tests, browser tests |

Read the [architecture](docs/architecture.md), [threat model](docs/threat-model.md), and [demo walkthrough](docs/demo.md).

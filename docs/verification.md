# Verification report

GlassWall was built and tested on Windows with Node.js 22.16, Firebase Web SDK 12.19, Chrome for Testing 159, and Java 21.

| Check | Result |
| --- | --- |
| Strict TypeScript and ESLint | Passed |
| Vitest | 17 passed. Checks fixture payloads, template grammar, malformed outputs, deterministic blocking, placeholder reuse and reconstruction, approval integrity, cancellation, timeout, vault deletion, text-only DOM rendering, and live build configuration. |
| Firestore emulator | 2 passed. Checks verified owner access and deletion, cross-user and unauthenticated rejection, write-shape constraints, and retention bounds. |
| Playwright | 5 passed. Checks the public workbench and telemetry console at desktop and mobile widths, the packaged MV3 extension, the loopback telemetry bridge, PDF acceptance and rejection, local completion, and source annotations. The public workbench test verifies the source-to-graph anchor links and checks that pasted identifiers and amounts stay out of the outbound graph and network requests. |
| Production builds | Both generated. The Chrome build is at `apps/extension/dist`. The dashboard build is at `apps/dashboard/dist`. |
| Live build configuration | A missing configuration stopped the build. Both live-mode targets compiled with sample settings, and the extension manifest contained the expected public key. |
| Runtime dependency audit | `npm audit --omit=dev` reported zero known advisories after upgrading PDF.js to 6.5.438 and overriding Firestore's Node gRPC dependency to 1.13.6. [PDF.js advisory](https://github.com/advisories/GHSA-hq66-cqwq-w95j) · [gRPC advisory](https://github.com/advisories/GHSA-m9gg-hp2v-232j) |

The browser test that sends telemetry captures the envelope, browser requests, and application console output. It checks that the fictional credential and proprietary identifier are absent and that all seven stage events match the telemetry allowlist. The demo model is scripted. PDF and DOM tests use a test-only Nano stub. The DOM test grants a loopback host permission to a temporary build copy so the test can drive content injection without a toolbar gesture.

An additional browser smoke test read the rendered diff on a public GitHub pull request, extracted 14 anchors including three additions, and placed a source annotation after local-only completion. It used a Nano stub and granted GitHub permission to a temporary build copy. The browser suite confirmed that the production manifest requests no host permissions. [GitHub smoke test source](https://github.com/facebook/react/pull/30755/files)

## Live Firebase deployment

The [hosted dashboard](https://fb-ailogic26vrt-3251.web.app) uses the lab project's invite-only Firebase Authentication, reCAPTCHA Enterprise App Check, and Standard Firestore database in `asia-south1`. App Check is enforced for Firestore and Firebase AI Logic. AI Logic requires authenticated users and the locked `glasswall-reason-v1` template. The template runs Gemini 3.5 Flash-Lite through the Agent Platform Gemini API. AI Logic prompt monitoring is off, and Firestore TTL is active for `events.expireAt`.

A Chromium smoke test opened the deployed dashboard from the live extension, signed in with a temporary verified account, approved a synthetic graph, and displayed the finding returned by Gemini. The dashboard showed completion after Firestore recorded all seven allowlisted stages with expiry timestamps. The test checked that the synthetic source text was absent from Gemini and Firestore requests, then removed the test account and its records. Chromium used a test stub for the two Nano passes because its Prompt API reported `unavailable`. The hosted Firebase services and reCAPTCHA Enterprise attestation ran live.

## Recorded run with Chrome's local model

On November 28, 2026, the Firebase-adapter release build completed a real run on desktop Chrome 158.0.8127.89 using two fictional financial lines. Firebase AI Logic reported `ON_DEVICE` for both local passes. Chrome provisioned the CPU component `nano_v3_cpu_component` version `2025.8.21.1028`. The browser selected that version for this device.

Local classification took 17.70 seconds. After approval, Gemini 3.5 Flash-Lite reasoned over the validated graph in 4.07 seconds. Local verification and restoration took 2.18 seconds. Firestore received seven stage events, and the recording shows the expanded trace and the restored evidence. The recorded network requests and Firestore documents contained none of the fictional organization's name or original amounts. The temporary test account and events were removed after recording.

[Watch the recorded hybrid run](../artifacts/GlassWall-live-hybrid-run.mp4).

## Chrome Gemma 4 preview run

On November 29, 2026, the same extension completed a live run in an isolated Chrome 158.0.8127.89 profile using the experimental Gemma 4 for Built-in AI setting. The installed component was `gemma4_component` version `2026.11.3.1140`. Chrome recorded the `prompt_api_gemma4` route, and the Firebase AI Logic adapter required `ON_DEVICE` for both local passes. Chromium maps the Gemma 4 setting to its `model_version/v4` option. [Chromium flag definitions](https://github.com/chromium/chromium/blob/158.0.8127.89/chrome/browser/about_flags.cc)

Local classification took 21.99 seconds, the single approved Gemini 3.5 Flash-Lite request took 3.89 seconds, and local verification and restoration took 5.99 seconds. Firestore received seven stage events. The fictional organization's name and original amounts were absent from the outbound payloads and Firestore metadata. The temporary account and telemetry were removed after capture.

The contest rules specify Gemini Nano 4. Chrome identified the component used for this run as Gemma 4. This run's eligibility under that rule requires organizer confirmation. [Official rules](https://firebasehybridaihackathon.devpost.com/rules)

[Watch the recorded Chrome Gemma 4 run](../artifacts/GlassWall-Chrome-Gemma4-run.mp4).

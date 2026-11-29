# Threat model

## Protected assets

- Original page, diff, document, or pasted text
- Identifiers, contact details, credentials, amounts, and source locations
- Vault entries, session key, reconstructed findings, and original excerpts
- Access to another account's telemetry or paid AI quota

## Boundaries and controls

| Boundary | Controls |
| --- | --- |
| Source to extension | Explicit user gesture, temporary active-tab access, focused volume limits, local PDF worker, no unrestricted host access |
| Source and Nano output to graph | Deterministic sensitive-pattern detection, exact substring grounding, generated anchors and IDs, bounded enum schema, independent outbound inspection, human approval |
| Extension to hosted origin | HTTPS, exact origin, trusted opener identity, session nonce, expected extension ID, strict message types, request IDs and bounded replay history |
| Hosted origin to Firebase | Verified-user session binding, App Check with limited-use tokens, authenticated-users mode, template input grammar, Firebase quotas, bridge rate limits |
| Cloud output to page | Closed plan schema, allowed finding codes and evidence validation, local Nano review, static advisory copy, text-only DOM rendering, explicit annotation click |
| Telemetry to storage | Separate opt-in, fixed metadata fields, private user paths, verified owner reads and writes, time bounds, TTL configuration and explicit deletion |

## Residual exposure and limits

- Relation kinds, graph shape, order, shared placeholder identity, use of a particular task, and timing can reveal sensitive context. The preview exposes these fields before release. A highly sensitive workflow can use the local route or cancel.
- A compromised browser, extension package, device, local model, or configured hosting origin is outside the trust assumption. The extension manifest blocks network fetches from extension pages, while Chrome manages Gemini Nano provisioning. The approved graph and Firebase auth connections are visible to the trusted HTTPS origin.
- Fixed enums prevent verbatim source transfer through normal app paths. A malicious local model can still manipulate allowed relation choices or references and encode information through that structure. Exact-match secret scanning is a supplemental guard. Controlled fixtures exercise known strings and do not prove general noninterference.
- Prompt injection can distort how Nano classifies selected content. The system checks shape and evidence, but semantic correctness depends on the selected context and model quality. Findings are bounded advisory hypotheses. Legal, policy, finance, and security follow-up requires a qualified review.
- AES-GCM protects a sealed copy while a run awaits approval. Original extraction, pasted text, and rendered results can exist in memory. The browser and OS may retain memory or screenshots. Memory-only vault deletion drops keys and references and does not claim forensic erasure.
- The cloud has only a compact graph. It cannot reconstruct complete control flow, arbitrary equations, all document facts, or exact financial values. Large or unsupported sources can require a narrower selection. DOM anchors may move on dynamic pages.
- Firebase App Check mitigates abuse but does not authenticate users by itself. A dedicated project should enforce authenticated-users mode, App Check, template-only mode with the supplied locked template, and conservative provider quotas. Client-side validation assumes an untampered GlassWall build. The template grammar narrows managed endpoint input but allows structural inference and malformed graph relationships that client cross-checks would reject.
- Telemetry timestamps, sign-in identity, processing activity, and project-level billing metadata can reveal usage patterns. Firebase or the model provider may have separate retention and processing terms. Disable prompt/response logging in project monitoring, review provider data terms, and use a dedicated Firebase project.

# Architecture

```mermaid
flowchart LR
  subgraph Device["Chrome extension"]
    A["Page, selection, diff, PDF, or paste"] --> B["Gemini Nano classifies source anchors"]
    B --> C["Closed-schema graph firewall"]
    B --> V["AES-GCM session vault"]
    C --> P["Exact payload preview and approval"]
    R["Nano and deterministic verification"] --> O["Advisory findings and safe annotations"]
    V --> R
  end
  subgraph Hosted["Trusted HTTPS dashboard"]
    H["Origin-checked bridge and verified Firebase Auth"]
    T["Opt-in telemetry schema"]
  end
  P -->|"Approved graph"| H
  H -->|"App Check and approved graph"| G["Firebase AI Logic / Gemini"]
  G -->|"Bounded finding codes and evidence"| H
  H --> R
  C -.->|"Optional stage events"| T
  R -.->|"Optional stage events"| T
  T --> F["User-scoped Firestore"]
  F --> D["Realtime console"]
```

## Local classification

The user explicitly authorizes reading a tab, selecting text, uploading a PDF, or pasting an excerpt. The content script runs in Chrome's isolated world after a temporary `activeTab` grant. The extension tracks the browser's document ID for annotation. A locally bundled PDF.js worker handles PDFs with network resource fetching disabled. Sources are split into numbered anchors. Text and DOM references stay in the extension.

The first Nano pass assigns one relation to each anchor and proposes exact source substrings as sensitive mentions. Deterministic detectors add recognized credentials, URLs, email addresses, currency amounts, and account-like numbers. The graph builder checks provenance for each proposed mention and deduplicates equivalent normalized values within the current analysis. It assigns sequential opaque identifiers independent of their values. It constructs the outbound object from enums, IDs, and arrays, so source text cannot occupy a payload field. An exact-match check against recognized sensitive values adds a second guard for collisions with protocol tokens. Instruction markers recognized by the firewall can block a source before dispatch.

The model context and payload budget favor short excerpts. Withheld numbers remain available for local USD arithmetic when one revenue and one expense can be identified. The calculation displays its matching-period assumption. Other financial cases display a limitation. No exact-number export setting is provided.

## Approved cloud reasoning

Approval is bound to a randomized run ID and the exact compact canonical graph. The extension reinspects the graph and vault at dispatch time. The hosted popup session validates window identity, origin, a random 256-bit nonce, message shape, and a bound verified Firebase user. The popup validates the graph independently. Live sessions accept only the extension ID allowed in the dashboard build. The loopback demo bridge accepts only demo events and never executes live reasoning.

The managed server template validates the compact input string against the closed graph grammar, controls instructions, and requests a JSON response. The explicit cloud-only fallback shares the same graph and plan checks. Model responses use bounded finding codes, severities, confidence tiers, known evidence anchors, and placeholder references. Each finding must cite evidence supporting its code and reference only placeholders present in that evidence. There are no model tools or arbitrary cloud-authored explanations. App Check, authenticated-users mode, template-only mode, and managed API quotas are configured at deployment for defense in depth.

## Local verification and lifecycle

The third pass uses local-only Nano to review the proposed findings against the graph. Deterministic code checks the plan, vault membership, types, and source evidence before rendering. Human-readable explanations use code-specific copy plus verified local references. Credential values in finding references display as withheld. Original excerpts are expandable only in the extension. Inline annotations receive advisory copy and element paths. They use text nodes inside a closed shadow tree and require a user click to render or highlight.

The Speculative Edge Proxy reports a deterministic preview as soon as extraction finishes and a structured local insight after sanitization. It can suggest a local-only finish for summary or simple arithmetic. Each asynchronous stage has a timeout. Approval expires after ten minutes. Cancellation aborts supported adapters and prevents stale completions from being used. A cloud retry starts a new run and requires a fresh approval. Cancellation can abort the client request, but the provider may already have incurred work or charges.

The vault uses a non-extractable AES-GCM key per analysis and a fresh nonce. It stores ciphertext and the key only in the extension document's memory and drops them on completion, deletion, reset, cancellation, or expiry. The side panel retains user inputs and verified results locally for review until cleared or closed. JavaScript garbage collection and the browser lifecycle govern how soon those strings are reclaimed.

## Telemetry

Events are disabled by default and are sent only when the user enables sharing. The extension queues up to 120 safe events in memory. Live events record a randomized analysis ID, timestamps, stage, result, phase duration, broad counts, a fixed primary finding code for completed runs, and token usage if available. No plan text, payload, vault content, or original source metadata is stored. An authenticated, user-scoped Firestore collection drives the dashboard. Demo events use the same event schema and stay in loopback browser storage. Preview sample data uses a separate, explicitly labeled dataset.

Execution time sums extraction and the four processing phases. Approval wait and total elapsed are recorded separately. The processing split measures elapsed phase time. It does not estimate token share or compute work.

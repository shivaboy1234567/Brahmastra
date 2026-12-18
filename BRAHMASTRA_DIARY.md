# BRAHMĀSTRA — Project Architecture & Development Diary (`BRAHMASTRA_DIARY.md`)

> **Permanent Project Memory & Engineering Reference**
> **Last Updated:** 2026-12-16
> **Status:** Active Reference — Verified directly against repository source files.

---

## Agent Operating Protocol (Mandatory for Future Work)

Whenever modifying, debugging, or extending Brahmāstra, follow this workflow strictly:

1. **Read `BRAHMASTRA_DIARY.md` first** before inspecting or editing code.
2. **Verify against live source files** referenced below—never assume documentation is newer than the code.
3. **Trace cross-system impacts** (Frontend state ↔ Express SSE API ↔ NVIDIA NIM / Web Search ↔ Firestore / `localStorage`) before changing any contract.
4. **Never expose secrets** (`NVIDIA_API_KEY`, credentials, tokens) in client bundles, logs, or this document. Only document environment variable names.
5. **Update this document** after completing changes—revise affected system sections and **append a new dated entry** under [Development Diary](#development-diary).
6. **Preserve historical diary entries.** Never erase or rewrite past diary entries; record failures, partial work, and regressions honestly.

---

## 1. Project Overview & Stack

**Brahmāstra** is a single-page conversational AI web application backed by an Express API proxy. It connects to **NVIDIA NIM** OpenAI-compatible inference endpoints, augments answers with **real-time web search grounding** (DuckDuckGo HTML + Wikipedia OpenSearch), renders **Show Work** execution timelines and **interactive UI widgets** inside markdown responses, and persists user conversations in **Firebase Firestore** (with `localStorage` caching) behind **Firebase Google Authentication**.

### Core Technology Stack

| Layer | Technologies & Dependencies (`package.json`) |
|---|---|
| **Frontend UI** | React `19.0.1`, React DOM `19.0.1`, Tailwind CSS `4.3.3` (`@tailwindcss/vite`), `lucide-react`, `react-markdown`, `remark-gfm` |
| **Build & Tooling** | Vite `8.3.0` (`@vitejs/plugin-react`), TypeScript `7.0.2`, `tsx` `4.21.0` |
| **Backend Server** | Node.js, Express `4.21.2`, `dotenv` `17.2.3`, `@modelcontextprotocol/client` `2.5.0` |
| **Auth & Database** | Firebase Client SDK `13.0.0` (Firebase Auth + Cloud Firestore named database) |
| **Testing** | Node native test runner via `tsx --test tests/smoke.test.ts tests/mcp.test.ts` |

### Scripts (`package.json`)

- `npm run dev` → `tsx server.ts` (Express server on port `3000` with Vite middleware in dev mode, HMR disabled)
- `npm run build` → `vite build` (outputs static bundle to `dist/`)
- `npm run start` → `tsx server.ts` (serves `dist/` when `NODE_ENV=production`)
- `npm run lint` → `tsc --noEmit`
- `npm test` → `tsx --test tests/smoke.test.ts tests/mcp.test.ts`
- `npm run clean` → `rm -rf dist server.js`

### Repository Map

```text
/
├── server.ts                        # Express backend, Vite dev middleware / static prod server, /api/* routes & SSE proxy
├── index.html                       # HTML entry, Google Fonts, mobile viewport-fit & PWA meta tags
├── metadata.json                    # App metadata & AI Studio capability flags
├── package.json                     # Dependencies and npm scripts
├── tsconfig.json                    # TypeScript compiler config (ES2022, bundler resolution, noEmit)
├── vite.config.ts                   # Vite config (React, Tailwind v4, '@' alias, hmr: false)
├── .env.example                     # Documented environment variable template (no secrets)
├── firebase-applet-config.json      # Firebase client configuration & firestoreDatabaseId
├── firebase-blueprint.json          # Logical schema blueprint for Conversation & Message entities
├── firestore.rules                  # Firestore security rules (owner-scoped + field validation)
├── README.md                        # Quick-start and high-level documentation
├── BRAHMASTRA_DIARY.md              # This permanent project architecture & diary file
├── src/
│   ├── main.tsx                     # React root mount
│   ├── App.tsx                      # Theme bootstrap + Auth-gated MainRouter (LandingPage vs ChatWorkspace)
│   ├── index.css                    # Tailwind v4 import, @custom-variant dark, safe-area & animation utilities
│   ├── context/
│   │   └── AuthContext.tsx          # Firebase onAuthStateChanged subscription & login/logout context
│   ├── lib/
│   │   ├── firebase.ts              # Firebase app/auth/Firestore init & error wrapper
│   │   ├── chatStorage.ts           # Dual localStorage + Firestore persistence & attachment compaction
│   │   ├── fileUpload.ts            # File Expert client/server validation, magic bytes, CSV stats, line numbers & chunk retrieval
│   │   ├── fileArtifacts.ts         # Safe downloadable ```file artifact validator, filename sanitizer & collision protection
│   │   ├── safeFormula.ts           # Recursive-descent math expression evaluator (no eval/Function)
│   │   ├── svgSanitizer.ts          # Allowlist lexical XML/SVG sanitizer
│   │   ├── models/
│   │   │   └── catalog.ts           # Curated 9-model NIM catalog, publishers, tiers & effort params
│   │   ├── builder/                 # Widget Studio 2.0 schema, 28-component catalog, runtime engine, AI prompt & persistence
│   │   └── widgets/                 # Typed widget contracts, validator, registry, persistence & helpers
│   ├── types/
│   │   └── chat.ts                  # Shared TypeScript models & EFFORT_OPTIONS
│   ├── assistant/
│   │   ├── capabilities.ts          # Unified 8-capability router (incl. File Expert Directive)
│   │   └── context.ts               # Smart context compression, anchor preservation & multi-turn file retention
│   ├── server/
│   │   ├── auth.ts                  # Firebase ID token verification middleware
│   │   ├── rateLimit.ts             # Sliding-window rate limiter
│   │   ├── toolEngine.ts            # Extensible Universal Tool Engine (registry, custom JSON parser, permissions, retries, batching, audit log)
│   │   ├── codeExecutor.ts          # Isolated Python/JavaScript sandbox & sanitized HTML/CSS preview evaluator
│   │   ├── tools.ts                 # Canonical 3-tool registry (`web`, `file`, `code_executor`) & File Expert/math helpers
│   │   ├── nvidiaWebLoop.ts         # Unified dual-protocol (native tool_calls + custom JSON ```tool_call) orchestration loop
│   │   ├── fileExpert.ts            # Secure server-side PDF/DOCX/XLSX/PPTX parsers & ZIP-bomb guards
│   │   ├── modelTester.ts           # 9-model NIM health cache, /v1/models sync, dry probe & diagnostics
│   │   ├── search.ts                # Search trigger heuristic & Tavily Web Search client
│   │   └── mcp/                     # Isolated Milestone 3.4.1 MCP client foundation (remote Streamable HTTP)
│   │       ├── index.ts             # Public barrel exports for MCP module
│   │       ├── types.ts             # Transport, auth config, metadata, server capabilities & typed errors
│   │       ├── endpointSecurity.ts  # HTTPS-only validation, SSRF/metadata/DNS-rebinding IP pinning & redirect guards
│   │       ├── clientFactory.ts     # Config validation & StreamableHTTPClientTransport / Client builder
│   │       └── connectionManager.ts # Per-user isolated client lifecycle, handshake, timeouts & cleanup
│   ├── skills/
│   │   ├── types.ts                 # SkillManifest & SkillDefinition interfaces
│   │   ├── index.ts                 # Registry (ALL_SKILLS), getSkillsCatalog(), compileSkillsSystemPrompt()
│   │   ├── diagram_maker.ts         # type: "diagram" skill spec
│   │   ├── question_builder.ts      # type: "question" skill spec
│   │   ├── table_spreadsheet.ts     # type: "table" skill spec
│   │   ├── task_checklist.ts        # type: "checklist" skill spec
│   │   ├── progressive_explanation.ts # type: "progressive" skill spec
│   │   ├── calculator_tools.ts      # type: "calculator" skill spec
│   │   └── chart_visuals.ts         # type: "chart" skill spec
│   └── components/
│       ├── LandingPage.tsx          # Public unauthenticated marketing/sign-in page + API setup modal
│       ├── ChatWorkspace.tsx        # Main authenticated layout, SSE stream client, health polling & centered empty chat
│       ├── BrandMark.tsx            # Geometric inline SVG Brahmāstra emblem
│       ├── EffortSlider.tsx         # 4-stop segmented capsule track slider (Low/Balanced/High/Max)
│       ├── Navbar.tsx               # Minimal 56px top bar, ModelSelector host, conditional Show Work / Share, theme, profile
│       ├── ModelSelector.tsx        # Searchable, filterable model catalog popover + EffortSlider + diagnostics trigger
│       ├── Sidebar.tsx              # ~250px collapsible history rail, Search, Pinned library, date groups, bottom profile settings
│       ├── ChatComposer.tsx         # 800px rounded composer, drag-and-drop & picker upload, web search, EffortSlider, voice & send/stop
│       ├── MessageItem.tsx          # 800px user/assistant stream renderer, <think> parser, Show Work, markdown, widgets & file artifacts
│       ├── FileArtifactCard.tsx     # Validated downloadable ```file artifact card with safe plain-text preview & download
│       ├── ShowWorkTimeline.tsx     # Collapsible live backend step timeline & stopwatch
│       ├── InteractiveWidget.tsx    # Error boundary, registry dispatch & fallback card for all 13 widgets
│       ├── WidgetCreatorModal.tsx   # Preserved internal module (removed from primary navigation/composer surfaces)
│       ├── builder/                 # Preserved Visual Tool Builder modules
│       └── widgets/                 # Shared WidgetShell + 13 modular interactive widget components
└── tests/
    ├── smoke.test.ts                # Automated unit/integration/static tests across chat, models, widgets & File Expert
    └── mcp.test.ts                  # Isolated mocked unit tests for MCP endpoint security, factory & connection manager
```

---

## 2. System Architecture Overview

```mermaid
flowchart TB
    subgraph Browser["Browser (React 19 SPA)"]
        App["App.tsx + AuthContext.tsx"]
        Landing["LandingPage.tsx"]
        Workspace["ChatWorkspace.tsx"]
        UI["Navbar / Sidebar / ChatComposer / MessageItem"]
        Widgets["InteractiveWidget.tsx + safeFormula.ts + WidgetCreatorModal.tsx"]
        Storage["chatStorage.ts"]
        LocalCache[("localStorage")]

        App -->|"!user"| Landing
        App -->|"user"| Workspace
        Workspace --> UI
        UI --> Widgets
        Workspace --> Storage
        Storage --> LocalCache
    end

    subgraph Firebase["Firebase Cloud"]
        FBAuth["Firebase Google Auth (Popup)"]
        Firestore[("Cloud Firestore\nusers/{uid}/conversations/{cid}/messages/{mid}")]
    end

    subgraph Backend["Express Server (server.ts :3000)"]
        API["REST & SSE Routes\n/api/health, /api/skills,\n/api/models/*, /api/chat"]
        Tester["modelTester.ts\n(20-model registry & cache)"]
        Search["search.ts\n(heuristics + scraper)"]
        Skills["skills/index.ts\n(7 widget system prompts)"]

        API --> Tester
        API --> Search
        API --> Skills
    end

    subgraph External["External Services"]
        NIM["NVIDIA NIM API\n(/v1/chat/completions)"]
        DDG["DuckDuckGo HTML\n(html.duckduckgo.com)"]
        Wiki["Wikipedia OpenSearch API"]
    end

    Landing -->|"loginWithGoogle()"| FBAuth
    Storage <-->|"setDoc / getDocs / deleteDoc"| Firestore
    Workspace <-->|"HTTP JSON & POST SSE"| API
    Tester -->|"Dry 2-token probes"| NIM
    API -->|"Streaming completions"| NIM
    Search --> DDG
    Search --> Wiki
```

---

## 3. Subsystem Deep Dives

### 3.1 Application Shell, Theme & Authentication
- **Files:** `src/main.tsx`, `src/App.tsx`, `src/context/AuthContext.tsx`, `src/lib/firebase.ts`, `src/components/LandingPage.tsx`, `src/index.css`
- **How it works:**
  - `src/main.tsx` mounts `<App />` and imports `src/index.css`.
  - `App` wraps `<MainRouter />` in `<AuthProvider>`.
  - `AuthProvider` (`src/context/AuthContext.tsx`) calls `testFirestoreConnection()` once on mount (`getDocFromServer(doc(db, 'test', 'connection'))` to warm/check connectivity; silently catches `'the client is offline'`) and subscribes to `onAuthStateChanged(auth, ...)`.
  - `MainRouter` reads/writes `localStorage.getItem('brahmastra_theme')` (falling back to `window.matchMedia('(prefers-color-scheme: dark)').matches`) and toggles the `dark` class on `document.documentElement`. Tailwind v4 respects `@custom-variant dark (&:where(.dark, .dark *));` in `src/index.css`.
  - Routing is purely state-based (no `react-router`):
    - `loading === true` → centered spinner screen.
    - `!user` → `<LandingPage />` with Google Sign-In (`loginWithGoogle()` using `signInWithPopup(auth, googleProvider)` with `{ prompt: 'select_account' }`) and an informational NVIDIA `.env` setup modal (`showKeyGuide`).
    - `user !== null` → `<ChatWorkspace />`.
- **Failure Behavior:** If Google sign-in popup is blocked or fails, `LandingPage.tsx` catches the error and displays an inline rose alert banner. If Firebase initialization credentials in `firebase-applet-config.json` were invalid, module import in `src/lib/firebase.ts` would throw immediately.

---

### 3.2 Express Server, Vite Middleware & Static Serving
- **Files:** `server.ts`, `vite.config.ts`, `.env.example`, `tsconfig.json`
- **How it works:**
  - Loads `.env` at startup via `dotenv.config()`.
  - Listens on `Number(process.env.PORT) || 3000`, host `'0.0.0.0'`.
  - Parses JSON bodies with `express.json({ limit: '5mb' })`.
  - **Environment mode:**
    - `NODE_ENV !== 'production'`: creates Vite dev server (`middlewareMode: true`, `appType: 'spa'`, `hmr: false`) and mounts `app.use(vite.middlewares)`.
    - `NODE_ENV === 'production'`: serves `dist/` via `express.static` and falls back `app.get('*')` to `dist/index.html`.
  - **Startup Side Effect:** After `app.listen`, launches a non-blocking `syncCatalogAvailabilityFromEndpoint(baseUrl)` against `GET /v1/models`; if `NVIDIA_API_KEY` is non-empty, also schedules `performLightweightStartupCheck(apiKey, baseUrl, defaultModel)` after 1000ms to probe the default model (`process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b'`).
- **Environment Variables Used (Verified across codebase):**
  - `NVIDIA_API_KEY` — Required for `/api/chat`, `/api/models/test`, and startup probe. Read only on server.
  - `NVIDIA_MODEL` — Optional override for default model (falls back to `nvidia/nemotron-3.5-lightning-30b-a3b`).
  - `NVIDIA_BASE_URL` — Optional override for NVIDIA API base URL (falls back to `https://integrate.api.nvidia.com/v1`).
  - `PORT` — Optional server port (falls back to `3000`).
  - `NODE_ENV` — Switches between Vite middleware dev mode and `dist/` static production mode.
  - `DISABLE_HMR` — Checked in `vite.config.ts` to disable file watching when `'true'`.
  - *Note:* `.env.example` lists `# SEARCH_API_KEY` and `APP_URL`, **neither of which is read anywhere in application code**.

---

### 3.3 AI Inference Proxy & SSE Streaming (`POST /api/chat`)
- **Files:** `server.ts` (lines 92–622), `src/components/ChatWorkspace.tsx` (`executeChatStream`, lines 388–757), `src/types/chat.ts`
- **Data In (`POST /api/chat` body):**
  - `{ messages: { role, content }[], effort: 'low' | 'mid' | 'high' | 'max', webSearch: boolean, model?: string }`
- **Server Pipeline (`server.ts`):**
  1. Validates `NVIDIA_API_KEY` is set (HTTP `401` JSON `{ error, code: 'MISSING_API_KEY' }` if absent).
  2. Validates `requestedModel` against `/^[a-zA-Z0-9_\-\.\/]+$/` and length `<= 120` (HTTP `400` if invalid), then normalizes aliases via `resolveModelEndpoint(userModel)`.
  3. Filters `messages` to entries with non-empty string `content` not starting with `'⚠️ Request failed'` (HTTP `400` if none remain).
  4. Switches response to SSE (`text/event-stream; charset=utf-8`) and attaches `res.on('close')` → `abortController.abort()` so client Stop/disconnect cancels the upstream NVIDIA fetch and stream reader.
  5. Emits `init` (`running`), parses `[Attached file: name (size)]` tokens from `lastUserMessage` to emit `file_inspect` events, completes `init`.
  6. Emits `model_select` activity (`completed`, hardcoded `durationMs: 5`).
  7. Runs web search if `shouldPerformWebSearch(lastUserMessage, webSearch)` is true (see §3.6).
  8. Compiles system prompt via `compileSkillsSystemPrompt(effort)` + optional `webSearchAddendum` containing search results and citation instructions.
  9. Truncates conversation context to the **last 12 messages** (`sanitizedMessages.slice(-12)`).
  10. Maps `effort` to NVIDIA parameters:
      - `low`: `{ temperature: 0.2, max_tokens: 3072 }`
      - `mid`: `{ temperature: 0.6, max_tokens: 4096 }`
      - `high`: `{ temperature: 0.8, max_tokens: 8192 }`
      - `max`: `{ temperature: 1.0, max_tokens: 8192 }`
  11. Sends `POST ${baseUrl}/chat/completions` (`stream: true`) with `Authorization: Bearer ${apiKey}` and a **45-second connection timeout** (`connectionController`).
  12. Reads upstream SSE stream with a **45-second per-chunk idle watchdog**:
      - Parses `choices[0].delta.content` and emits `event: chunk` `{ content }`.
      - Detects first occurrence of ```` ```widget ```` or ```` ```svg ```` in `accumulatedContent` to emit one `widget_prep` activity (`durationMs: 8`).
      - Captures `delta.reasoning_content` / `delta.reasoning` into `accumulatedReasoning`. If the upstream finishes with **zero** `delta.content` chunks (`!hasEmittedContent`) but has `accumulatedReasoning`, emits `accumulatedReasoning` as a fallback `chunk`.
      - Also supports legacy `choice.text`.
  13. Emits final `generation` activity (`completed`) and `event: done` `{ totalDurationMs }`.
- **SSE Event Protocol (Server → Client):**
  - `event: activity` → `{ event: ActivityEvent }`
  - `event: search_status` → `{ status: 'searching', query: string }`
  - `event: search_results` → `{ sources: SearchSource[] }`
  - `event: chunk` → `{ content: string }`
  - `event: error` → `{ error: string, details?: string }`
  - `event: done` → `{ totalDurationMs: number }`
- **Client Stream Consumer (`ChatWorkspace.tsx` `executeChatStream`):**
  - Appends an optimistic blank assistant `ChatMessage` into React state.
  - Enforces matching **45s first-token timeout** (until headers arrive) and **45s stream chunk watchdog**.
  - Splits incoming UTF-8 stream on `\n\n`, parses `event:` and `data:` lines, and incrementally updates `activities`, `sources`, `content`, `totalDurationMs`, and `thinkingDurationMs` (by detecting `<think>`/`<thought>` tags).
  - On stream completion, calls `persistConversation(userId, finalConversation)` inside a `try/catch` so DB errors warn without deleting the rendered message.
  - On abort by user (`handleStopGeneration`), marks running activities `failed` with `'Operation interrupted'` and preserves partial content. On network/API error, marks message `error: true` with `'⚠️ Request failed: ...'`.

---

### 3.4 Show Work Timeline & Reasoning Tag Parser
- **Files:** `src/components/ShowWorkTimeline.tsx`, `src/components/MessageItem.tsx`
- **How it works:**
  - **Global Toggle:** `ChatWorkspace` stores `showWork` in `localStorage` (`brahmastra_show_work`, default `true`), toggled from `Navbar.tsx` (desktop) or `Sidebar.tsx` profile menu (mobile + desktop).
  - **`ShowWorkTimeline.tsx`:**
    - Renders if `globalShowWork && activities.length > 0`.
    - Auto-opens while `isStreaming` or any activity is `running`/`pending`; defaults to collapsed once finished (unless user opened it).
    - Runs a 200ms client stopwatch against earliest `activity.startTime` (or `messageCreatedAt`) while working; after completion, computes duration via layered fallback: `totalDurationMs` → `(max(completedTime) - min(startTime))` → `lastElapsedSecRef` → `sum(durationMs)` → `1 second`.
    - Expandable `logs` drawer on steps with URLs (used for web search sources).
  - **Thinking Block (`MessageItem.tsx` lines 70–142, 205–245):**
    - Extracts `<think>...</think>` or `<thought>...</thought>` from `message.content` so raw chain-of-thought tags do not bleed into markdown output.
    - While unclosed during streaming (`isStreaming && !hasEndTag`), auto-expands `"Thinking… · Ns"` stopwatch and hides `displayContent`. Once closed, allows toggling `"Thought for · Ns"`.

---

### 3.5 Model Catalog, Health Diagnostics & Smart Fallback
- **Files:** `src/lib/models/catalog.ts`, `src/lib/models/presentation.ts`, `src/server/modelTester.ts`, `server.ts` (`/api/health`, `/api/models/health`, `/api/models/test`, `/api/models/probe`), `src/components/Navbar.tsx`, `src/components/ModelSelector.tsx`, `src/components/ModelInfoPopover.tsx`, `src/components/ChatWorkspace.tsx`
- **Curated Model Catalog (`MODEL_CATALOG` / `TARGET_MODELS`):**
  - **9 live-catalog-verified models** with accurate publisher attribution (`NVIDIA`, `Thinking Machines`, `Z.ai`, `MiniMax`, `Poolside`):
    - **Fast:** `nvidia/nemotron-3.5-lightning-30b-a3b` (Default · 1M ctx), `nvidia/nemotron-3.5-bolt-e4b` (Tools), `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` (Multimodal · Reasoning), `thinkingmachines/inkling-2-mini` (Compact)
    - **Balanced:** `z-ai/glm-5.3-flash` (Z.ai · Multimodal · alias `z-ai/glm-5-3-flash`), `minimaxai/minimax-m3.1-flash` (MiniMax · Multimodal · 1M ctx), `poolside/laguna-xs-2.1` (Poolside · Coding)
    - **Advanced:** `nvidia/nemotron-3.5-super-vl-120b-a12b` (Multimodal · 1M ctx), `nvidia/nemotron-3-ultra-550b-a55b` (1M ctx)
  - **Model-Aware Parameters (`getEffectiveRequestParams`):** Computes bounded `temperature`, `max_tokens`, and optional `top_p` per model and effort level (`low`, `mid`, `high`, `max`).
- **Probe Mechanics (`probeSingleModel`, `testAllModels`, `retrySingleModel`):**
  - Cold-start status is strictly `'unverified'` until checked (`syncCatalogAvailabilityFromEndpoint` verifies `/v1/models` presence via `catalogVerified` with a 3500ms timeout, while inference probes use `MODEL_PROBE_TIMEOUT_MS = 15000`).
  - `probeSingleModel` sends a dry `POST /chat/completions` probe (`max_tokens: 2`, `stream: true`) and waits for the first non-empty SSE `data:` event (or non-empty JSON payload) under the unified 15s AbortController deadline before recording `'online'` and time-to-first-event latency, canceling the stream reader safely afterward.
  - Classifies status codes accurately: `200 + event → online`, `400 → offline`, `401 → unauthorized`, `403 → forbidden`, `404 → not_found`, `410 → retired`, `429 → rate_limited` (parses numeric or HTTP-date `Retry-After`), `>=500 → server_error`, abort → `timeout`, network/empty stream → `offline`.
  - `testAllModels` runs a **worker pool of concurrency 3** with **50ms pacing** per probe and **single-flight deduplication** (`activeDiagnosticsPromise`). `retrySingleModel` (`POST /api/models/probe`) re-probes a single catalog model without disrupting sibling statuses.
- **Client Integration (`ChatWorkspace.tsx`, `ModelSelector.tsx`, `ModelInfoPopover.tsx`):**
  - `ModelSelector.tsx` separates tier badges (`fast` blue, `balanced` violet, `advanced` amber) from live availability status (`online` green, `checking` pulsing amber, `rate_limited`/`server_error` orange, `timeout` amber, `offline`/`retired`/`unauthorized` red, `unverified` neutral grey) via `src/lib/models/presentation.ts`.
  - Provides instant search (name, ID, publisher, capability), publisher/tier/capability filters, live diagnostics progress (`tested/total`, `remaining`, `currentModel`), inline single-model `Retry` actions, and a viewport-clamped portal `ModelInfoPopover` (hover preview on desktop, dedicated info toggle for touch/keyboard, copyable ID, exact catalog specs, and Escape dismissal).
  - User-triggered `"Test All"` / `"Retest All"` calls `POST /api/models/test`, then polls `GET /api/models/health` every 1.2s (up to 120 polls) until `data.isTesting === false`.
  - **Smart Fallback:** `ChatWorkspace` only auto-switches `selectedModel` to the fastest `online` model if the current model's health status is in `['retired', 'not_found', 'offline']`. Temporary states (`rate_limited`, `timeout`, `server_error`, `unauthorized`) do **not** hijack selection.
  - Selected model persists in `localStorage` under `brahmastra_last_model`.

---

### 3.6 Web Search & Real-Time Grounding (Tavily + NVIDIA `web` Tool)
- **Files:** `src/server/search.ts`, `src/server/nvidiaWebLoop.ts`, `src/server/tools.ts`, `server.ts`, `src/components/ChatComposer.tsx`, `src/components/ChatWorkspace.tsx`, `src/components/MessageItem.tsx`
- **Toggle Control:** Strictly governed by the composer **Search** toggle (`webSearch === true`). When `webSearch === false`, `runNvidiaChatWithWebTool` omits `tools` completely and never calls Tavily.
- **Native Tool-Calling Loop (`src/server/nvidiaWebLoop.ts`):**
  1. For models with `toolCallingSupport === true`, sends `NVIDIA_WEB_TOOL` (`name: "web"`, args: `query`, optional `max_results`, optional `recency` mapped to `day | week | month | year`) with `tool_choice: "auto"`.
  2. Executes validated Tavily requests (`POST https://api.tavily.com/search`, `Authorization: Bearer process.env.TAVILY_API_KEY`, `search_depth: "basic"`, `topic: "general"`, `max_results: 5`, `include_answer: false`, `include_raw_content: false`) up to `MAX_WEB_SEARCH_CALLS_PER_TURN = 3`, with per-turn `queryCache` deduplication, protocol/private-host filtering (`validateSafeWebUrl`), and structured error classification (`MISSING_API_KEY`, `INVALID_API_KEY`, `RATE_LIMITED`, `QUOTA_EXCEEDED`, `TIMEOUT`, `INVALID_REQUEST`, `SERVER_ERROR`).
  3. Returns untrusted structured snippet payloads to the **same selected NVIDIA model** via `role: "tool"` messages and streams the grounded final answer over SSE (`tool_choice: "none"` once the 3-call limit is reached).
  4. For non-tool-calling models (or runtime HTTP 400/422 `tools` rejection), executes 1 bounded direct Tavily fallback search and injects untrusted grounding snippets into the system addendum while keeping the exact selected NVIDIA model.
- **Frontend Status & Citations:** `ChatComposer` and `MessageItem` display compact `"Searching the web..."` activity while searching, completed search steps live inside `ShowWorkTimeline` (or a compact fallback drawer when `globalShowWork` is off), and clickable **Sources** cards (`title`, `domain`, clickable original `url`, optional `publishedDate`) render beneath the final assistant response. `MessageItem.extractThinkingAndDisplay()` strips and groups all multi-round `<think>`/`<thought>` blocks across tool and answer rounds.

---

### 3.7 Modular Widget Skills, Widget Pro Renderers & Safe Formula Engine
- **Files:**
  - Skill specs: `src/skills/types.ts`, `src/skills/index.ts`, `src/skills/{diagram_maker,question_builder,table_spreadsheet,task_checklist,progressive_explanation,calculator_tools,chart_visuals}.ts`
  - Schemas, Appearance & Validation: `src/lib/widgets/{types,appearance,chartHelpers,validator,helpers,persistence}.ts`, `src/lib/safeFormula.ts`, `src/lib/svgSanitizer.ts`
  - Renderers & Shell: `src/components/MessageItem.tsx`, `src/components/InteractiveWidget.tsx`, `src/components/widgets/{WidgetShell,registry,widgetProps}.tsx`, and the 13 modular renderers (`ChecklistWidget`, `DiagramWidget`, `ProgressiveWidget`, `TableWidget`, `SvgWidget`, `ChartWidget`, `CalculatorWidget`, `FormWidget`, `QuestionsWidget`, `QuizWidget`, `FlashcardWidget`, `KanbanWidget`, `DataExplorerWidget`).
- **How Skills & Validation Connect:**
  1. `src/skills/index.ts` registers **7** `SkillDefinition` objects in `ALL_SKILLS`.
  2. `compileSkillsSystemPrompt(effort, capability)` embeds all 7 skill instructions, additional Pro widget specs, Chart Pro display options, optional `appearance` configuration, and **AI Design Intelligence** rules into the NVIDIA NIM system prompt on `/api/chat`.
  3. In `MessageItem.tsx`, `ReactMarkdown`'s custom `code` renderer detects ```` ```svg ```` and ```` ```widget ```` (or JSON widget blocks), parses safely, and mounts `<InteractiveWidget />`.
  4. `InteractiveWidget.tsx` normalizes and validates every payload via `validateAndNormalizeWidget()` (`MAX_WIDGET_JSON_BYTES = 180 KB`, strict HEX/enum `appearance` sanitization via `normalizeWidgetAppearance()`, Chart Pro field clamping & alias normalization for `horizontal_bar` / string heights, legacy `diagram`/`calculator`/`question` compatibility normalization, safe formula validation, allowlist SVG sanitization), computes user+conversation scoped `localStorage` keys (`buildWidgetStorageKey`), and dispatches to `WIDGET_REGISTRY`.
- **Widget Pro Design System (`src/lib/widgets/appearance.ts` + `WidgetShell.tsx`):**
  - Supports optional safe `appearance`: `palette` (`warm | ocean | forest | sunset | violet | monochrome` with light `series` and dark `seriesDark` contrast arrays resolved reactively via `useDarkMode()`), validated 3/6-digit HEX `primaryColor`/`secondaryColor`/`accentColor` and `colors` arrays (up to 12 colors, with automatic WCAG contrast foreground text computation), `size` (`compact | standard | wide`), `density` (`compact | comfortable | spacious`), `preset` (`minimal | editorial | dashboard | playful | professional`), and `emphasis` (`subtle | balanced | bold`).
  - Rejects raw CSS, HTML, named colors, `rgb()`/`url()`/`expression()` strings cleanly without entering normalized output.
- **Chart Pro (`src/components/widgets/ChartWidget.tsx` + `src/lib/widgets/chartHelpers.ts`):**
  - Supports `bar`, `line`, `area`, `pie`, `donut`, and `comparison` charts with configurable `orientation` (`vertical` | `horizontal`), bounded `height` (`160..520` or `compact | standard | tall`), `showLegend`, `legendPosition` (`top` | `bottom` | `right`), `showGrid`, `showDataLabels`, `showAxisLabels`, `valueFormat` (`auto` | `compact` | `standard` | `currency` | `percent`), signed zero-baseline negative scaling (`computeChartBounds` / `computeChartTicks`), smooth cubic Bezier curves (`buildSmoothLinePath`), gradient area fills, dashed comparison curves & deltas (`computeComparisonDelta`), floating hover tooltips, `dashboard`/`professional` KPI summary strip, pie/donut percentage labels, smart dense X-axis label thinning/angling, and full light/dark CSS-variable surface parity.
- **Safe Formula Parser (`src/lib/safeFormula.ts`):**
  - Tokenizes numbers, identifiers (`Math.*`, `PI`, `E`, variables), operators (`+ - * / ^`), parentheses, and commas, then evaluates via recursive descent (`parseExpression` → `parseTerm` → `parsePower` → `parseUnary` → `parsePrimary`).
  - Only allows whitelisted functions (`pow`, `sqrt`, `round`, `floor`, `ceil`, `abs`, `min`, `max`, `log`) and declared variable keys; rejects arbitrary JS execution, unknown variables, or >500-char expressions by returning `null`.

---

### 3.8 Chat Composer, File Expert & Downloadable Artifacts
- **Files:** `src/components/ChatComposer.tsx`, `src/components/FileArtifactCard.tsx`, `src/components/MessageItem.tsx`, `src/lib/fileUpload.ts`, `src/lib/fileArtifacts.ts`, `src/server/fileExpert.ts`, `server.ts`
- **Composer Controls & Drag-and-Drop:**
  - Auto-resizing `<textarea>` (`text-base` 16px on mobile to avoid iOS Safari auto-zoom; `Enter` submits, `Shift+Enter` inserts newline), drag-and-drop overlay, Paperclip picker, `Search` toggle, `EffortSlider` popover, Voice dictation, and Send/Stop button.
- **File Expert Pipeline:**
  - Browser (`readAndValidateBrowserFile`) validates text/code/CSV/JSON locally (`<= 200 KB`) and verifies binary magic bytes (`%PDF-`, ZIP PK headers, rejecting legacy OLE2 `.doc/.xls/.ppt` and `MZ`/`ELF` binaries) for `.pdf`, `.docx`, `.xlsx`, and `.pptx` (`<= 5 MB`) before posting base64 to `POST /api/files/inspect` (protected by `requireFirebaseAuth` + `30 req/min` rate limiter).
  - Server (`src/server/fileExpert.ts`) enforces ZIP-bomb limits (`MAX_ZIP_ENTRIES = 500`, `MAX_ZIP_ENTRY_BYTES = 10 MB`, `MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 20 MB`, `MAX_ZIP_COMPRESSION_RATIO = 120`, path traversal blocking, passive VBA macro warning) and parses PDF pages (`pdfjs-dist`), Word headings/lists/tables, Excel sheets/dates/cached formulas/tabular stats, and PowerPoint slides/speaker notes with `file_inspect` Show Work events.
  - `selectRelevantFileContent` + `buildConversationContext` perform query-targeted chunk retrieval across up to 5 retained conversation files and emit honest `partialNote` disclosures when large documents exceed context limits.
- **Downloadable Artifacts (`FileArtifactCard.tsx` + `src/lib/fileArtifacts.ts`):**
  - Model ```` ```file ```` blocks are validated (`MAX_ARTIFACT_BYTES = 512 KB`, traversal/null/Windows-reserved/executable extension blocking, `_output` collision renaming vs. uploaded filenames, JSON syntax verification, SVG XSS sanitization, non-executed HTML preview-only mode) and rendered directly inside chat with Preview, Copy, and Download actions (`file_output` Show Work activity).
- **Voice Dictation:**
  - Uses browser `SpeechRecognition` / `webkitSpeechRecognition` (`continuous: true`, `interimResults: true`). Stores pre-session base text so interim hypotheses update cleanly without word duplication.

---

### 3.9 Conversation History, Dual Persistence & Firestore Rules
- **Files:** `src/lib/chatStorage.ts`, `src/components/Sidebar.tsx`, `firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json`
- **Firestore Schema & Rules (`firestore.rules`):**
  - Database ID configured in `firebase-applet-config.json` (`firestoreDatabaseId`: `ai-studio-ac75d96e-376d-488b-bd62-01fbb6c890b1`).
  - Default-deny rule at root: `match /{document=**} { allow read, write: if false; }`.
  - User-owned paths under `/users/{userId}` (`isOwner(userId)` requires `request.auth != null && request.auth.uid == userId`):
    - `/conversations/{conversationId}`: validates alphanumeric/underscore/hyphen ID (`<=128` chars) and required fields (`userId`, `title <= 150`, `createdAt`, `updatedAt`, optional `effort in ['low','mid','high','max']`). Enforces `userId` immutability on update.
    - `/messages/{messageId}`: validates ID, `conversationId` match on create, `role in ['user','assistant','system']`, `content <= 50000` chars, `createdAt`.
- **Dual Storage (`src/lib/chatStorage.ts`):**
  - `fetchUserConversations(userId)`: reads `localStorage` (`brahmastra_conversations_${userId}`), queries Firestore conversations ordered by `updatedAt desc`, fetches each conversation's `messages` subcollection ordered by `createdAt asc`, caches result in `localStorage`. Falls back to `localStorage` if Firestore is empty or fails.
  - `persistConversation(userId, conversation)`: synchronously updates `localStorage`, then writes the conversation doc and **sequentially `setDoc`s every message** in `conversation.messages`.
  - `deleteUserConversation(userId, conversationId)`: deletes from `localStorage` and deletes only the parent conversation document (`messages` subcollection docs remain orphaned in Firestore).
- **Sidebar (`src/components/Sidebar.tsx`):**
  - Time-grouped history (`Pinned`, `Today`, `Yesterday`, `Previous 7 days`, `Older`), title search filter, `Library` pinned filter tab, inline rename, pin/unpin, copy share link, delete, collapsible desktop rail (`brahmastra_sidebar_collapsed`), and bottom profile popover (theme, Show Work toggle, sign out).

---

### 3.10 MCP Client Foundation (Milestone 3.4.1)
- **Files:** `src/server/mcp/types.ts`, `src/server/mcp/endpointSecurity.ts`, `src/server/mcp/clientFactory.ts`, `src/server/mcp/connectionManager.ts`, `src/server/mcp/index.ts`
- **Architecture & Single Execution Engine Rule:**
  - Uses `@modelcontextprotocol/client` (`^2.5.0`) with `StreamableHTTPClientTransport` for remote MCP servers (`'stdio'` is modeled in `McpTransportType` for future stages and explicitly rejected with `UNSUPPORTED_TRANSPORT`).
  - `src/server/toolEngine.ts` remains Brahmāstra's sole tool execution engine; no parallel tool registry or UI/API routes were added in Milestone 3.4.1.
- **Security Hardening (`endpointSecurity.ts`, `clientFactory.ts`, `connectionManager.ts`):**
  - **HTTPS-only & SSRF Protection:** `validateRemoteEndpointUrl` and `isBlockedIpAddress` enforce `https:`, reject embedded URL credentials/fragments/control characters, and block localhost, `.local`/`.internal` suffixes, cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`), loopback, RFC 1918 private ranges, CGNAT, link-local, multicast, ULA, NAT64/6to4/Teredo, and IPv4-mapped IPv6 addresses.
  - **DNS Rebinding & Redirect Defenses:** `resolveAndValidateRemoteEndpoint` resolves DNS with timeout protection and fails closed if any returned address is restricted. `createSafeMcpFetch` and `defaultPinnedHttpsRequester` pin the verified public IP directly at `node:https` socket `lookup` (with TLS SNI `servername`), intercept 3xx redirects without automatic following, block unsafe/credential-leaking cross-origin redirects, and strip sensitive headers if redirected cross-origin.
  - **Secret Hygiene & User Isolation:** `validateCustomConfigHeaders` and `validateMcpConnectionConfig` forbid credential headers inside persistable configs (`McpRuntimeAuthCredentials` supplies ephemeral runtime tokens only at connect time), `redactSensitiveText` / `sanitizeHeadersForLog` scrub tokens from logs/errors, and `McpConnectionManager` (`InMemoryMcpConnectionStore`) enforces strict `userId`-scoped isolation, per-user connection limits (`DEFAULT_MAX_CONNECTIONS_PER_USER`), timeout bounds, and guaranteed cleanup on handshake errors or disconnects.

---

## 4. Complete Application Flows

### 4.1 Startup & Authentication Flow

```mermaid
sequenceDiagram
    actor User
    participant Browser as App.tsx / AuthContext
    participant FB as Firebase Auth & Firestore
    participant Server as Express (server.ts)

    User->>Browser: Open Brahmāstra URL
    Browser->>FB: testFirestoreConnection() & onAuthStateChanged()
    alt Not signed in
        FB-->>Browser: currentUser = null
        Browser-->>User: Render LandingPage
        User->>Browser: Click "Get Started with Google" / "Sign In"
        Browser->>FB: signInWithPopup(GoogleAuthProvider)
        FB-->>Browser: User credential
    end
    FB-->>Browser: currentUser != null
    Browser-->>User: Mount ChatWorkspace
    par Initial Workspace Hydration
        Browser->>FB: fetchUserConversations(uid)
        FB-->>Browser: Conversations + messages (or localStorage fallback)
    and Backend Status Polling (15s loop)
        Browser->>Server: GET /api/health & GET /api/models/health
        Server-->>Browser: hasApiKey, TARGET_MODELS, cached ModelStatus[]
    end
```

### 4.2 Chat Message → Web Search → NVIDIA NIM SSE → Persistence Flow

```mermaid
sequenceDiagram
    actor User
    participant Composer as ChatComposer
    participant WS as ChatWorkspace
    participant API as POST /api/chat (server.ts)
    participant Search as search.ts
    participant NIM as NVIDIA NIM API
    participant DB as chatStorage (Local + Firestore)

    User->>Composer: Type prompt (+ optional webSearch / effort) & Submit
    Composer->>WS: handleSendMessage(text, webSearch)
    WS->>WS: Append User Msg + empty Assistant Msg to state
    WS->>API: POST /api/chat {messages, effort, webSearch, model}
    API-->>WS: event: activity (init running -> file_inspect? -> init completed)
    API-->>WS: event: activity (model_select completed)
    opt shouldPerformWebSearch == true
        API-->>WS: event: activity (search running) + event: search_status
        API->>Search: performWebSearch(lastUserMessage)
        Search-->>API: SearchResult[] (DDG + Wikipedia, max 4)
        API-->>WS: event: activity (search completed) + event: search_results
    end
    API->>API: compileSkillsSystemPrompt(effort) + slice last 12 msgs
    API-->>WS: event: activity (generation running)
    API->>NIM: POST /chat/completions (stream: true)
    loop SSE Token Stream (45s chunk watchdog)
        NIM-->>API: delta.content / delta.reasoning_content
        opt First ```widget or ```svg seen
            API-->>WS: event: activity (widget_prep completed)
        end
        API-->>WS: event: chunk { content }
        WS->>WS: Update content + <think> timer in React state
    end
    API-->>WS: event: activity (generation completed) + event: done { totalDurationMs }
    WS->>DB: persistConversation(uid, finalConversation)
    DB->>DB: Save to localStorage, then setDoc conv + each msg to Firestore
```

### 4.3 Model Diagnostics & Smart Fallback Flow

```mermaid
sequenceDiagram
    participant UI as Navbar / ChatWorkspace
    participant API as server.ts
    participant Tester as modelTester.ts
    participant NIM as NVIDIA NIM API

    UI->>API: Click "Test all" -> POST /api/models/test
    API->>Tester: testAllModels(apiKey, baseUrl, concurrency=3)
    API-->>UI: { ok: true, isTesting: true }
    par Background Worker Pool (3 workers, 50ms pacing)
        loop 20 TARGET_MODELS
            Tester->>NIM: POST /chat/completions (max_tokens=2, timeout=5s)
            NIM-->>Tester: HTTP 200 / 401 / 403 / 404 / 410 / 429 / 5xx / timeout
            Tester->>Tester: Update modelHealthCache & progress
        end
    and Client Polling Loop (2s interval, max 45 polls)
        UI->>API: GET /api/models/health
        API-->>UI: { isTesting, models, progress }
    end
    Note over UI: Only auto-switches selectedModel if status is 'retired', 'not_found', or 'offline'
```

---

## 5. Current State Audit

### Complete Features
- **Firebase Google Authentication:** Sign-in via popup, session listener, sign-out, auth-gated workspace (`LandingPage` vs `ChatWorkspace`).
- **Dual Conversation Persistence & Management:** Create, load, search, pin (`Library`), inline rename, delete (local + parent Firestore doc), time-bucket grouping, and `localStorage` fallback/cache.
- **NVIDIA NIM Streaming Proxy (`/api/chat`):** Server-side API key isolation, SSE streaming, 45s connection + 45s per-chunk watchdogs, client abort propagation, `<think>`/`<thought>` tag extraction, and fallback emission when a model outputs only `reasoning_content`.
- **Model Diagnostics & Smart Fallback:** 20-model registry, alias resolution, single-model startup check, concurrency-3 background diagnostics probe (`5s` timeout), HTTP error classification, and terminal-only auto-fallback.
- **Show Work Activity Timeline:** Live streamed backend lifecycle events (`init`, `model_select`, `search`, `widget_prep`, `generation`) with stopwatch and global/per-message collapse controls.
- **Web Search Grounding:** Auto-detection heuristics, manual Search toggle, DuckDuckGo HTML + Wikipedia OpenSearch retrieval, system prompt injection, and clickable citation cards.
- **Interactive Widget Engine & Safe Formula Evaluator:** 7 registered widget skills compiled into system prompts; runtime rendering for 9 widget types + inline markdown GFM tables/checkboxes; AST/recursive-descent math parser (`safeFormula.ts`); `WidgetCreatorModal` live preview sandbox.
- **Responsive & Mobile Ergonomics:** `100dvh` layout, iOS `text-base` zoom prevention, notch safe-area CSS (`pt-safe`/`pb-safe`), mobile `+` Actions & Tools bottom sheet, dark/light theme persistence.

### Partially Implemented Features
- **File Uploads (`ChatComposer.tsx`, `server.ts`):** UI lets users pick any files and shows attachment chips, and `server.ts` emits `"Read <filename>"` / `"Verified <filename> structure"` Show Work events, **but file contents are never read, uploaded, or sent to the AI**—only `[Attached file: name (size)]` metadata text is sent. Vision models in `TARGET_MODELS` (`llama-3.2-90b-vision-instruct`, `llama-3.2-11b-vision-instruct`) cannot receive actual images.
- **Dynamic Skills Discovery API (`GET /api/skills`):** Implemented on the server (`server.ts` + `src/skills/index.ts`), **but unused by the frontend**; `WidgetCreatorModal.tsx` and `ChatWorkspace.tsx` maintain separate hardcoded `TEMPLATES` and `STARTER_PROMPTS` lists.
- **Model Metadata & Specialized Models (`src/server/modelTester.ts`, `Navbar.tsx`):** `TARGET_MODELS` defines `description` for all 20 models (never exposed in `/api/health` or UI). Furthermore, `Navbar.tsx` lets users chat with all 20 models—including the 5 specialized non-chat models (`nemotron-3-embed-1b`, `nemotron-3.5-content-safety`, `riva-translate-4b-instruct-v2`, `nemotron-voicechat`, `cosmos3-nano-reasoner`)—using standard `/chat/completions` chat payloads.
- **Calculator Variants (`InteractiveWidget.tsx`):** `BillSplitCalculator` and `FormulaCalculator` provide `"Send ... to chat"` callbacks; `LoanCalculator` and `CompoundInterestCalculator` omit `onSendMessage` export buttons.
- **Per-Message Feedback & Interactive Checkboxes (`MessageItem.tsx`):** Thumbs Up / Thumbs Down buttons and GFM `InteractiveCheckbox` work only in ephemeral component state—selections disappear on reload and are not persisted.

### Broken / Misleading Behaviors
1. **Misleading File Inspection Telemetry:** `server.ts` emits `"Verified <name> structure"` in Show Work for `[Attached file: ...]` tags even though no file bytes were ever inspected.
2. **Unhandled Async Failures on Sidebar / Effort Edits (`ChatWorkspace.tsx`):** `handleRenameConversation`, `handleTogglePinConversation`, and `handleEffortChange` call `persistConversation(...)` without `await` or `.catch()`. Because `handleFirestoreError` re-throws errors as `Error(JSON.stringify(...))`, a Firestore rule/network failure produces unhandled promise rejections.
3. **Regenerate Drops Web Search State (`ChatWorkspace.tsx` `handleRegenerate`):** Hardcodes `executeChatStream(targetConv, false)`, forcing `webSearch = false` even if the original user prompt had the Search toggle enabled.
4. **File-Only Submission Blocked (`ChatComposer.tsx` `handleSubmit`):** Returns early on `!content.trim()`, preventing submission if a user attaches files without typing prompt text.
5. **Interim Voice Transcript Duplication (`ChatComposer.tsx` lines 166–172):** `recognition.onresult` with `interimResults = true` iterates from `event.resultIndex` and appends every interim result onto `prev` content (`prev + ' ' + transcript`), duplicating words as recognition updates hypotheses.
6. **Legacy Stale Copy:** `.env.example` documents `# SEARCH_API_KEY`, and `InteractiveWidget.tsx` default diagram/table fallbacks reference `Serper/Brave`, `Moonshot AI Kimi K3`, and `Z-AI GLM 5.3 Flash` even though search uses DuckDuckGo/Wikipedia and the model catalog uses `kimi-k2.6` (with `GLM 5.3` removed).

### Missing Features
- **Server-Side Authentication & Authorization:** Express endpoints (`/api/chat`, `/api/models/test`, `/api/models/health`) do **not** verify Firebase ID tokens (`Authorization: Bearer <idToken>`). Any caller with network access to `:3000` can consume the server's `NVIDIA_API_KEY`.
- **API Rate Limiting:** No per-user or per-IP throttling on `/api/chat` or `/api/models/test`.
- **Real File / Image Parsing:** No `FileReader` / multipart upload / OCR / PDF extraction / multimodal `image_url` message formatting.
- **Full Subcollection Cleanup on Delete:** Deleting a conversation does not delete documents in `users/{uid}/conversations/{cid}/messages`.
- **Automated Frontend Component & HTTP Route Tests:** `tests/smoke.test.ts` tests utilities, schemas, regex rules, and static file strings—there is no live Express endpoint test or rendered React DOM/E2E test.

### Known Bugs, Technical Debt & Duplications
- **O(N) Firestore Write Amplification (`src/lib/chatStorage.ts`):** Every `persistConversation` call re-writes **all** messages in the conversation sequentially (`for (const msg of conversation.messages) await setDoc(...)`), instead of writing only changed/new messages.
- **N+1 Firestore Reads on Boot (`src/lib/chatStorage.ts`):** `fetchUserConversations` fetches every conversation's `messages` subcollection sequentially in a `for...of` loop on initial load.
- **50,000-Char Firestore Limit Risk (`firestore.rules`):** `isValidMessage` rejects `content.size() > 50000`; long AI responses or accumulated reasoning streams fail Firestore persistence silently/with warnings.
- **Stale Migration Check (`ChatWorkspace.tsx` line 96):** `if (stored && stored !== 'openai/gpt-oss-20b')` overrides `openai/gpt-oss-20b` back to `meta/llama-3.3-70b-instruct` on reload even though `openai/gpt-oss-20b` is an active model in `TARGET_MODELS`.
- **`ChatWorkspace.tsx` Polling Effect Dependency (`line 250`):** `useEffect(..., [selectedModel])` tears down and restarts `/api/health` + `/api/models/health` polling every time the user switches models, causing extra network requests.
- **Duplicate Effort Controls:** Effort selection exists in 3 places (`Navbar` dropdown, `ChatComposer` desktop dropdown, and `ChatComposer` mobile sheet).
- **Duplicate Prompt/Template Definitions:** `STARTER_PROMPTS` (`ChatWorkspace.tsx`), `TEMPLATES` (`WidgetCreatorModal.tsx`), and `ALL_SKILLS` (`src/skills/*.ts`) duplicate prompts and sample widget payloads.
- **Legacy Capability Flag (`metadata.json`):** Declares `"MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API"` despite using NVIDIA NIM (`dotenv` + `fetch`).
- **Dual Fallback `guest` User ID (`ChatWorkspace.tsx` line 90):** `user?.uid || 'guest'` is unreachable while `App.tsx` gates on `user`, and Firestore rules would reject `'guest'` writes.

### Security & Reliability Concerns
1. **Unauthenticated Backend Proxy (`/api/chat`, `/api/models/test`):** High risk if exposed publicly—external callers bypass Google Auth and use `NVIDIA_API_KEY`.
2. **Incomplete SVG Sanitization (`InteractiveWidget.tsx` `SvgWidget`, lines 803–806):** Uses two regexes (`<script>` and double-quoted `on\w+="..."`) before `dangerouslySetInnerHTML`. Single-quoted event handlers (`onload='...'`), unquoted handlers, `javascript:` URIs (`<a xlink:href="javascript:...">`), `<foreignObject>`, or `<animate onbegin=...>` could bypass sanitization if a model emits malicious SVG.
3. **DuckDuckGo HTML Scraping Fragility (`src/server/search.ts`):** Regex parsing over `html.duckduckgo.com/html/` is vulnerable to markup changes, CAPTCHAs, or IP rate-limiting in cloud environments.
4. **History Truncation (`server.ts` line 340):** Only the last 12 messages are sent to NVIDIA NIM (`sanitizedMessages.slice(-12)`), silently dropping earlier context in long chats without informing the user.

### Architectural Limitations
- **In-Memory Diagnostics State:** `modelHealthCache` and `currentProgress` (`src/server/modelTester.ts`) live in Node process memory—state resets on server restart and wouldn't share across multi-instance deployments.
- **Local-First Merge Conflict Risk:** `fetchUserConversations` prefers Firestore if non-empty, overwriting unsynced `localStorage` changes; if Firestore is empty, returns `localStorage` without syncing it back to Firestore.
- **Client-Side Widget State Not Persisted:** Interacting with checklists, forms, or calculators updates local React state only (unless the user explicitly clicks a `"Send ... to chat"` button).

---

## 6. Verification Snapshot (as of 2026-12-09)

Verified directly in `/app/applet`:
- `npx tsc --noEmit` (`npm run lint`) — **Passed (exit 0)**
- `npx tsc --noEmit --noUnusedLocals` — **Passed (exit 0)**
- `npm test` (`tsx --test tests/smoke.test.ts`) — **36 / 36 tests passed across 9 suites**
- Production build (`vite build` / `compile_applet`) — **Build succeeded**

*(Note: `smoke.test.ts` uses mocked HTTP `fetch` for model diagnostics and conditional assertions for live web search; React UI components and live Express routes were not executed end-to-end against a browser or live NVIDIA API key during this documentation pass.)*

---

## Development Diary

> Chronological project log. Earlier baseline milestones are reconstructed strictly from observed files in the workspace (git history is not present in this repository); dated entries below record verified actions and outcomes.

### Historical Baseline (Observed in Repository Prior to 2026-12-09)
- **Architecture Established:** React 19 + Vite 8 + Tailwind v4 SPA (`src/`) paired with an Express proxy (`server.ts`) on port `3000`.
- **Auth & Persistence:** Firebase Google Auth (`src/context/AuthContext.tsx`, `src/lib/firebase.ts`) and Firestore + `localStorage` dual persistence (`src/lib/chatStorage.ts`, `firestore.rules`, `firebase-blueprint.json`) configured for database `ai-studio-ac75d96e-376d-488b-bd62-01fbb6c890b1`.
- **AI & Grounding:** Added NVIDIA NIM SSE streaming (`server.ts`), 20-model registry and diagnostics (`src/server/modelTester.ts`), DuckDuckGo + Wikipedia search grounding (`src/server/search.ts`), Show Work timeline (`src/components/ShowWorkTimeline.tsx`), 7 modular widget skills (`src/skills/*`), `InteractiveWidget.tsx`, `WidgetCreatorModal.tsx`, and mobile responsiveness.

### 2026-12-09 — Codebase Cleanup & Core Skills Removal
- **Summary of Changes:**
  1. **Full Project Cleanup (Prior Cycle):**
     - Replaced `new Function()` dynamic formula evaluation with a custom recursive-descent math parser in `src/lib/safeFormula.ts` and added unit tests in `tests/smoke.test.ts`.
     - Fixed widget schema compatibility (`ChartWidget`, `TableDiagramWidget`, `ChecklistWidget`, `InteractiveDiagramWidget`) and `CodeBlock` independent copy state in `src/components/MessageItem.tsx`.
     - Consolidated duplicated `EFFORT_OPTIONS` into `src/types/chat.ts`, aligned `DEFAULT_MODEL` (`meta/llama-3.3-70b-instruct`), removed dead `EffortSlider.tsx` and unused dependencies (`@google/genai`, `motion`, `autoprefixer`, `esbuild`).
  2. **Removed Misplaced "Core AI Skills" (`NOTE`, `ARRANGE`, `CLEANUP`) Feature:**
     - Clarified that `NOTE`, `ARRANGE`, and `CLEANUP` were assistant instructions, not in-app features of Brahmāstra.
     - Deleted `src/skills/core_skills.ts`.
     - Removed Core AI Skills wiring, types, SSE `core_skills` event, prompt injection, and storage persistence from `src/skills/index.ts`, `src/types/chat.ts`, `server.ts`, and `src/lib/chatStorage.ts`.
     - Removed Core AI Skills UI selectors, refinement menus, and landing copy from `src/components/LandingPage.tsx`, `src/components/ChatComposer.tsx`, `src/components/MessageItem.tsx`, and `src/components/ChatWorkspace.tsx` (preserving `STARTER_PROMPTS` and the 7 interactive widget skills).
     - Updated `metadata.json`, `index.html`, `firebase-blueprint.json`, `README.md`, and `tests/smoke.test.ts`.
- **Verification:** `tsc --noEmit`, `tsc --noEmit --noUnusedLocals`, `vite build`, and `npm test` (36/36 passed).

### 2026-12-09 — Created Permanent Project Diary (`BRAHMASTRA_DIARY.md`)
- **What Changed:** Audited every file across root configs, `server.ts`, `src/**`, and `tests/smoke.test.ts`, and created `BRAHMASTRA_DIARY.md` as the central architecture guide and project diary.
- **Key Findings Logged During Audit:**
  - Discovered file attachments (`ChatComposer.tsx` / `server.ts`) only send `[Attached file: name (size)]` metadata text without reading file bytes or supporting multimodal image payloads.
  - Identified unauthenticated Express endpoints (`/api/chat`, `/api/models/test`), regex-only SVG sanitization gaps, `handleRegenerate` forcing `webSearch=false`, interim voice transcript duplication, O(N) Firestore message rewrites, orphaned `messages` subcollections on delete, and un-awaited `persistConversation` calls on rename/pin/effort changes.
- **Files Modified:** Created `/BRAHMASTRA_DIARY.md`. No application source files were modified.
- **Verification Status:** Read-only audit completed across all repository source files; previous build/lint/test snapshot (36/36 passing) remains valid since zero code files were altered.
- **Next Priorities for Future Cycles:**
  1. Add Firebase ID token verification (`firebase-admin`) and rate limiting to `/api/chat` and `/api/models/test`.
  2. Implement real file reading/image upload (`FileReader` / multimodal `image_url` for Vision models) or disable misleading `"Read <file>"` telemetry until implemented.
  3. Replace regex SVG sanitizer in `SvgWidget` with a proper DOM/allowlist sanitizer (e.g., DOMPurify).
  4. Optimize `chatStorage.ts` (batch/delta message writes, subcollection delete cleanup, error catching on rename/pin/effort) and fix `handleRegenerate` `webSearch` + `SpeechRecognition` interim results bugs.

### 2026-12-09 — Milestone L2: AI Assistant Upgrade
- **Summary of Changes:**
  1. **Backend Security & Authentication (`src/server/auth.ts`, `src/server/rateLimit.ts`, `server.ts`, `src/lib/firebase.ts`, `src/server/modelTester.ts`):**
     - Added Firebase ID token verification middleware (`requireFirebaseAuth` via `firebase-admin` initialized with `projectId` only—no IAM/service account keys required) protecting `/api/chat`, `/api/models/health`, and `/api/models/test`.
     - Updated `ChatWorkspace.tsx` to attach `Authorization: Bearer <idToken>` headers via `getAuthHeaders()`.
     - Added sliding-window per-user/IP rate limiters (`20 req/min` chat, `4 req/min` diagnostics), strict `TARGET_MODELS` allowlist validation (`isSupportedModelId`), and client `'system'` role injection blocking.
     - Extracted `sanitizeSvgMarkup` (`src/lib/svgSanitizer.ts`) blocking `<script>`, `<foreignObject>`, `<iframe>`, double/single/unquoted `on*=` attributes, and `javascript:`/`vbscript:`/`data:text/html` URIs inside `SvgWidget`.
  2. **Unified 8-Capability Router & Bounded Tool Registry (`src/assistant/capabilities.ts`, `src/server/tools.ts`, `src/skills/index.ts`):**
     - Routed all 8 assistant capabilities (`general`, `coding`, `web_search`, `writing`, `explanation`, `notes_organization`, `calculations_tools`, `uploaded_files`) through the single unified `/api/chat` stream and prompt compiler (preserving the clean UI without re-adding removed `NOTE/ARRANGE/CLEANUP` buttons).
     - Created typed bounded backend tool registry (`web_search`, `safe_calculator`, `inspect_uploaded_files`) with input validation, timeouts, and genuine `capability_route` / `tool_call` / `file_inspect` Show Work events.
  3. **Upgraded Web Search & Context Retention (`src/server/search.ts`, `src/assistant/context.ts`):**
     - Refined `shouldPerformWebSearch` to skip greetings, basic explanations, and coding tasks unless explicitly requested/toggled, added HTML entity decoding, date extraction, URL deduplication, provider failure diagnostics (`performWebSearchDetailed`), and untrusted-data framing.
     - Built smart context windowing (`buildConversationContext`) preserving the opening topic anchor, compressed digest of earlier turns, and uploaded file context across follow-up messages.
  4. **Real UTF-8 File Uploads & UI Bug Fixes (`src/lib/fileUpload.ts`, `src/components/ChatComposer.tsx`, `src/components/MessageItem.tsx`, `src/components/ChatWorkspace.tsx`, `src/lib/chatStorage.ts`):**
     - Replaced metadata-only attachment stubs with real client+server UTF-8 validation (`TXT`, `MD`, `JSON`, `CSV`, `HTML`, `CSS`, `JS`, `TS`, `PY`, max 200 KB/file, max 5 files), binary/unsupported rejection notices, file-only submission support, attachment chips on user messages, and filename extraction in `CodeBlock`.
     - Fixed `handleRegenerate` dropping `usedWebSearch`, `SpeechRecognition` interim transcript duplication, unhandled `persistConversation` promises on rename/pin/effort, and stale `openai/gpt-oss-20b` migration check.
- **Verification:** Updated `tests/smoke.test.ts` with Milestone L2 unit/security/integration tests; ready for `npm run lint`, `npm test`, and `npm run build` verification.

### 2026-12-09 — Interactive Widgets Pro
- **Summary of Changes:**
  1. **Modular Widget Architecture (`src/lib/widgets/*`, `src/components/widgets/*`, `src/components/InteractiveWidget.tsx`):**
     - Replaced the monolithic 1,647-line `InteractiveWidget.tsx` with a typed, registry-backed modular system (`WIDGET_REGISTRY`) covering 13 widget types with `schemaVersion` support, runtime validation & bounds checking (`validator.ts`), `WidgetErrorBoundary`, loading skeletons during incomplete widget JSON streams, and readable error fallback cards.
     - Removed fabricated runtime sample fallback arrays so widgets display honest empty states when data is absent.
  2. **Upgraded All 9 Existing Widgets to Pro:**
     - `ChecklistWidget`: CRUD (add/inline edit/delete), priorities & categories, status/priority/search filtering, up/down reordering, Markdown copy, JSON export, scoped persistence, and `checklist_progress` emission.
     - `DiagramWidget`: Zoom/pan canvas, connected-node relationship highlights, latency/status inspector, step playback/pause/reset.
     - `ProgressiveWidget`: Clickable step progress indicator, optional autoplay with pause/resume, expandable deeper explanation, key takeaways, restart.
     - `TableWidget`: Column sorting, live search, value filtering, pagination, column visibility picker, row checkboxes + copy selected rows, CSV formula-safe export.
     - `SvgWidget`: Replaced regex-only SVG sanitization with a lexical allowlist XML/SVG tokenizer and serializer (`src/lib/svgSanitizer.ts`), plus zoom/pan/fit-to-screen, Copy SVG, and `.svg` download.
     - `ChartWidget`: Added `line`, `area`, `pie`, `donut`, and `comparison` charts alongside `bar`, with interactive hover tooltips, legend series filtering, label toggles, formatted ticks, and zero fabricated sample series.
     - `CalculatorWidget`: Paired sliders and numeric inputs, multi-output formula evaluation with `validateSafeFormula` (`src/lib/safeFormula.ts`), reset, persistence, and `calculator_result` emission across `custom`, `split_bill`, `loan`, and `compound_interest`.
     - `FormWidget`: Supports `text`, `number`, `select`, `checkbox`, `radio`, and `range` fields with required/min/max validation, inline errors, non-sensitive scoped persistence, and `form_submit` events.
     - `QuestionsWidget`: Single-select, multi-select, quiz check mode with explanations, reset, and `question_answer` events.
  3. **Added 4 New Widgets (`QuizWidget`, `FlashcardWidget`, `KanbanWidget`, `DataExplorerWidget`):**
     - `quiz`: Multi-question assessments with single/multi-select answers, instant/submit feedback, score calculation, shuffle & retry, and `quiz_result` callback.
     - `flashcard`: Front/back card flip, hints, shuffle, learned vs needs-review tracking & filters, persistence, and reset.
     - `kanban`: Multi-column board with card CRUD, priority/tags, accessible left/right + drag-drop movement, column counts, persistence, and `kanban_summary`.
     - `data_explorer`: Toggleable table/chart explorer over supplied datasets with live search, sorting, grounded numeric statistics (`count`, `min`, `max`, `avg`, `sum`), CSV export, and `data_explorer_analyze`.
  4. **Widget Studio, Chat Wiring & Skills Prompt (`WidgetCreatorModal.tsx`, `MessageItem.tsx`, `ChatWorkspace.tsx`, `src/skills/index.ts`):**
     - Upgraded `WidgetCreatorModal` into **Widget Studio** across all 13 templates with category tabs, search, **Sample Preview Data** labeling, live interactive previews, and custom widget prompt builder.
     - Wired deterministic `widgetId`, `userId`, `conversationId`, and validated `WidgetActionEvent` callbacks from `ChatWorkspace` through `MessageItem` to `InteractiveWidget`.
     - Added Pro widget schemas and non-fabrication rules into `compileSkillsSystemPrompt()`.
- **Verification:** Updated `tests/smoke.test.ts` with Interactive Widgets Pro tests covering all 13 schemas, validation/fallbacks, scoped persistence, formula safety, CSV escaping, quiz scoring, allowlist SVG sanitization, and prompt directives.

### 2026-12-09 — Complete UI, Interactive Widget & AI Model Upgrade
- **Summary of Changes:**
  1. **Design System & Responsive Workspace (`index.html`, `src/index.css`, `Navbar.tsx`, `Sidebar.tsx`, `ChatComposer.tsx`, `ChatWorkspace.tsx`, `MessageItem.tsx`, `ShowWorkTimeline.tsx`, `LandingPage.tsx`, `WidgetCreatorModal.tsx`):**
     - Defined structured surface/border/accent CSS design tokens (`bm-*`) preserving the obsidian dark aesthetic and gold accent while eliminating clipped `h-full` scroll containers (`min-h-0`) and giving long messages/widgets generous bottom clearance above the composer.
     - Reserved monospace strictly for code blocks, model identifiers, formulas, and tabular numeric metrics; added consistent keyboard `focus-visible` outlines across interactive controls.
  2. **Shared Widget Design System & 13 Widget Upgrades (`src/components/widgets/WidgetShell.tsx` + all 13 `src/components/widgets/*.tsx`):**
     - Added shared `WIDGET_INPUT_CLASS` and refined `.bm-card` / `.bm-popover` rendering so header/footer controls and dropdowns (such as `TableWidget` column picker) never clip inside card bounds.
     - Removed nested `max-h-96 overflow-y-auto` scroll traps in `ChecklistWidget`, unified metadata tokens (`·`-separated unboxed labels), added `KanbanWidget` drag-over highlight (`dragOverColId`), and aligned segmented tabs in `DataExplorerWidget`.
  3. **Curated Live-Catalog-Verified Model Upgrade (`src/lib/models/catalog.ts`, `src/components/ModelSelector.tsx`, `src/server/modelTester.ts`, `server.ts`, `src/types/chat.ts`):**
     - Audited candidate models directly against `https://integrate.api.nvidia.com/v1/models` and curated 12 verified models (`DEFAULT_MODEL_ID = 'nvidia/nemotron-3.5-lightning-30b-a3b'`, `nvidia/nemotron-3.5-super-vl-120b-a12b`, `nvidia/nemotron-3-ultra-550b-a55b`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`, `nvidia/nemotron-3.5-bolt-e4b`, `minimaxai/minimax-m3.1-flash`, `z-ai/glm-5.3-flash`, `moonshotai/kimi-k3.1-pro`, `mistralai/mistral-large-4-1t-a52b`, `poolside/laguna-xs-2.1`, `google/gemma-3-12b-it`, `google/gemma-3-4b-it`).
     - Replaced fake initial `'online'` / `'checking'` states with honest `'unverified'` cold-start status, added non-blocking `GET /v1/models` `catalogVerified` sync, and wired `getEffectiveRequestParams(model, effort)` into `/api/chat`.
- **Verification Snapshot:** Verified model catalog against live `GET https://integrate.api.nvidia.com/v1/models`; live `/chat/completions` streaming inference requires `NVIDIA_API_KEY` at runtime. Updated `tests/smoke.test.ts`, `README.md`, and `.env.example`.

### 2026-12-14 — Widget Studio 2.0: Visual Tool Builder
- **Summary of Changes:**
  1. **Typed Tool Architecture & Deterministic Runtime Engine (`src/lib/builder/*`):**
     - Defined versioned `ToolDocument` (`schemaVersion: '1'`), 28 component types across 5 categories (`basic`, `inputs`, `actions`, `data`, `widgets`), bindings, visibility conditions, and actions in `types.ts`.
     - Built 28-item component catalog, 3 functional starter templates (`tpl_pricing_calculator`, `tpl_launch_gate`, `tpl_monthly_budget`), and `convertWidgetTemplateToToolDocument` (converting all 13 existing widget templates into editable builder tools) in `catalog.ts`.
     - Implemented bounded validation (`MAX_COMPONENTS = 60`, `MAX_TOOL_BYTES = 220 KB`), safe image URL validation, `safeFormula.ts` verification, and sensitive-field default exclusion in `validator.ts`.
     - Implemented 3-pass reactive runtime evaluation (`evaluateToolRuntime`: chained `stat_card` formulas, checkbox-driven/formula `progress`, dynamic `chartData[].valueBinding` formulas, conditional visibility) and action execution (`executeToolAction`: `reset_all`, `set_value`, `increment`, `toggle_bool`, `submit_tool`, `send_to_chat`) in `engine.ts`.
  2. **Firestore Persistence, Hardened Rules & AI Endpoint (`src/lib/builder/persistence.ts`, `firebase-blueprint.json`, `firestore.rules`, `src/lib/builder/aiPrompt.ts`, `server.ts`):**
     - Added `/users/{userId}/tools/{toolId}` to `firebase-blueprint.json` and Eight-Pillar security rules to `firestore.rules` (owner scoping, strict `hasAll`/`hasOnly`, immutable `ownerId`/`createdAt`, `request.time` timestamp enforcement, list ownership filter, bounded array sizes) and deployed via `DeployRules`.
     - Added owner-scoped local draft recovery (`saveToolDraft`, `loadToolDraft`, `clearToolDraft`) and Firestore CRUD (`listUserTools`, `saveUserTool`, `duplicateUserTool`, `renameUserTool`, `deleteUserTool`).
     - Added `POST /api/tools/generate` in `server.ts` (auth-gated via `requireFirebaseAuth` + rate-limited) validating AI-generated or targeted-modified tools via `resolveAiToolResponse`.
  3. **Three-Panel Visual Tool Studio & Chat Integration (`src/components/builder/*`, `WidgetCreatorModal.tsx`, `Sidebar.tsx`, `ChatWorkspace.tsx`):**
     - Built `ToolBuilderModal`, `ComponentLibraryPanel` (drag-and-drop + `+ Add`), `CanvasPanel` (Desktop/Mobile preview, reorder, duplicate, delete, width resize, conditional preview badges), `CanvasComponentRenderer`, `PropertiesInspectorPanel` (`Properties`, `Data & Logic`, `Style`), `AiToolAssistantBar`, and `SavedToolsDrawer`.
     - Integrated Studio access from `Sidebar`, `ChatWorkspace` empty state, `ChatComposer`, and `WidgetCreatorModal` (preserving all 13 Quick Widget templates with one-click **Customize in Tool Builder**).
- **Verification:** Added Widget Studio 2.0 test suite in `tests/smoke.test.ts` and ran lint, tests, and build verification.

### 2026-12-14 — Model Diagnostics & Model Selector 2.0
- **Summary of Changes:**
  1. **Extended 15s SSE Probe & Single-Model Retry (`src/server/modelTester.ts`, `server.ts`):**
     - Introduced centralized `MODEL_PROBE_TIMEOUT_MS = 15000` across `probeSingleModel`, `testAllModels`, and `performLightweightStartupCheck`, preserving the separate `3500ms` `/v1/models` `syncCatalogAvailabilityFromEndpoint` lookup.
     - Updated `probeSingleModel` to await the first non-empty SSE `data:` event (or non-empty JSON body) under the unified timeout before reporting `'online'` and measuring time-to-first-event latency, canceling stream readers cleanly and classifying hung streams as `'timeout'` (distinct from `'offline'`).
     - Added `retrySingleModel` and protected, rate-limited `POST /api/models/probe` (`15 req/min`) for individual model retries without resetting sibling diagnostics.
  2. **Diagnostics Progress Polling & Presentation Helpers (`src/lib/models/presentation.ts`, `src/components/ChatWorkspace.tsx`, `src/components/Navbar.tsx`):**
     - Created pure `presentation.ts` helpers separating semantic tier palettes (`fast` blue, `balanced` violet, `advanced` amber) from live availability status colors, formatting `lastChecked` timestamps, sorting online models stably, and mapping verified catalog + diagnostic fields for inspection.
     - Wired `diagnosticsProgress` and `handleRetrySingleModel` through `ChatWorkspace` and `Navbar` into `ModelSelector`, extending polling ceiling (`120 * 1200ms = 144s`) for 15s probe runs.
  3. **Model Selector 2.0 & Floating Info Popover (`src/components/ModelSelector.tsx`, `src/components/ModelInfoPopover.tsx`):**
     - Redesigned `ModelSelector` with live progress tracking (`Tested X/Y · Z remaining · Testing: <model>`), semantic tier & availability status badges, inline `Retry` buttons for failed/timed-out rows, and dedicated accessible Info inspection triggers.
     - Built portaled, viewport-clamped `ModelInfoPopover` (hover preview on desktop, click-pinned & bottom-sheet fallback on mobile/touch, Escape closes popover first, one-click Copy ID, exact catalog specifications, live diagnostics, and single-model retry).
- **Verification:** Added Model Diagnostics & Model Selector 2.0 tests in `tests/smoke.test.ts` and verified lint, test suite, and build.

### 2026-12-14 — Complete Chat Experience Redesign & Segmented Effort Selector
- **Summary of Changes:**
  1. **Design Tokens & Typography (`src/index.css`, `index.html`, `src/App.tsx`, `src/components/LandingPage.tsx`, `src/components/BrandMark.tsx`):**
     - Replaced legacy surface tones with a restrained warm-dark / warm-paper design palette (Dark `#141416` canvas, `#191A1D` sidebar, `#1D1F22` primary cards/composer, `#24262A` elevated surfaces, `#F3F3F0`/`#A4A4A0`/`#777A80` typography; Light `#FAF9F6` canvas, `#F2F1EC` sidebar, `#FFFFFF` primary surface, `#F6F5F0` elevated surfaces, `#18181A`/`#5C5C57`/`#8A8A84` typography; warm gold accent `#F5B82E` + `rgba(255,255,255,0.08)` / `rgba(24,24,26,0.08)` hairline borders).
     - Created geometric `BrandMark.tsx` and synced `index.html`, `App.tsx`, and `LandingPage.tsx` seamlessly.
  2. **Segmented Effort Slider (`src/components/EffortSlider.tsx`, `src/components/ModelSelector.tsx`, `src/components/ChatComposer.tsx`):**
     - Built a 4-stop horizontal capsule track slider (`Low`, `Balanced`, `High`, `Max`) featuring `#F5B82E` active segment fill, subtle stop dots, elevated circular thumb, pointer drag scrubbing, direct stop label clicks, and accessible `role="slider"` keyboard navigation.
     - Integrated `EffortSlider` inside both the composer Effort popover and compactly inside `ModelSelector`.
  3. **Chat-First Navigation & Calm Empty State (`src/components/Sidebar.tsx`, `src/components/Navbar.tsx`, `src/components/ChatComposer.tsx`, `src/components/ChatWorkspace.tsx`):**
     - Decluttered `Sidebar` (`md:w-[250px]` / `md:w-[58px]`, `New chat`, `Search chats`, `Pinned library`, grouped `Pinned` / `Today` / `Previous 7 days` / `Older` history, bottom profile settings) and removed `Tool Builder` navigation links.
     - Quiet `56px` `Navbar` keeps sidebar toggle + `ModelSelector` on the left, conditional `Show Work` and `Share` (only when `hasActiveConversation`), theme switch, and interactive profile dropdown on the right — removing duplicate `New Chat`.
     - Rebuilt the empty chat screen around `BrandMark`, `"What can I help with?"`, a single concise line, and the `max-w-[800px]`, `rounded-[22px]` composer (`Attach`, `Search`, `Effort`, `Voice`, `Send`/`Stop`), removing all 6 starter cards, `Widgets` button, `Widget Studio` button, and repeated model subtitle.
  4. **Conversation Stream, Interactive Documents & Conversational Tool Prompts (`src/components/MessageItem.tsx`, `src/components/ShowWorkTimeline.tsx`, `src/components/widgets/WidgetShell.tsx`, `src/skills/index.ts`):**
     - Widened thread measure to `max-w-[800px]` with unboxed `15.5px`/`1.7` assistant prose, hairline tables, dark `#191A1D` code blocks, and document-like interactive widget containers (`WidgetShell.tsx`).
     - Added conversational widget creation/iteration and prose-first restraint rules in `compileSkillsSystemPrompt()`.
- **Verification:** Updated `tests/smoke.test.ts` with Complete Chat Experience Redesign & Effort Slider checks and verified `npm run lint`, `npm test`, and `npm run build`.

### 2026-12-14 — Streaming Token Timeout Fix (`server.ts`, `src/lib/streamConfig.ts`, `src/components/ChatWorkspace.tsx`)
- **Root Cause Fixed:** Slow-starting or heavy reasoning NVIDIA NIM requests could fail with `Chat error: Streaming token timeout (no tokens received for >45s)` because: (1) `server.ts` accumulated `delta.reasoning_content` / `delta.reasoning` silently without writing any SSE bytes until completion, (2) `server.ts` dropped upstream `: keepalive` comments without emitting periodic SSE heartbeats to reset client/proxy idle timers, (3) client & server used 45s timers even while NVIDIA NIM cold-starts/prefill were actively pending, and (4) explicit `controller.abort()` calls without a reason string caused Chromium `signal.reason` checks to treat user-initiated stops identically to timeouts.
- **Summary of Changes:**
  - Created `src/lib/streamConfig.ts` exporting shared `CHAT_CONNECTION_TIMEOUT_MS` (`90_000ms`), `CHAT_STREAM_IDLE_TIMEOUT_MS` (`90_000ms`), `SSE_KEEPALIVE_INTERVAL_MS` (`10_000ms`), `processUpstreamDelta()`, and `finalizeReasoningStream()`.
  - Updated `server.ts` `/api/chat` to emit `: keepalive\n\n` SSE heartbeats every 10s, stream `delta.reasoning_content`/`delta.reasoning` tokens live inside `<think>...</think>` blocks, flush trailing EOF buffer chunks, and raise an explicit error when `streamTimedOut` fires.
  - Updated `src/components/ChatWorkspace.tsx` to align timeouts with `streamConfig.ts`, handle `\r?\n\r?\n` SSE frames + keepalive comments cleanly, flush trailing EOF bytes, and tag intentional Stop/switch aborts with `USER_CANCELLED_REASON`.
- **Verification:** Added `Chat Stream Keepalive, Live Reasoning & Timeout Reliability` tests in `tests/smoke.test.ts` and ran `npm test`, `npm run lint`, and `npm run build`.

### 2026-12-14 — Final NVIDIA Model Catalog Verification & Curation (`src/lib/models/catalog.ts`)
- **Live `/v1/models` Verification Results:**
  - Verified all candidate models directly against `https://integrate.api.nvidia.com/v1/models` and `GET /v1/models/{id}`:
    - **Live (HTTP 200) & Included (9 models):** `nvidia/nemotron-3.5-lightning-30b-a3b` (Default · Fast), `nvidia/nemotron-3.5-bolt-e4b` (Fast), `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` (Fast · Multimodal), `thinkingmachines/inkling-2-mini` (Fast · newly added), `z-ai/glm-5.3-flash` (Balanced · Multimodal, with `aliases: ['z-ai/glm-5-3-flash']` since hyphenated `z-ai/glm-5-3-flash` returns HTTP 404), `minimaxai/minimax-m3.1-flash` (Balanced · Multimodal), `poolside/laguna-xs-2.1` (Balanced · Coding), `nvidia/nemotron-3.5-super-vl-120b-a12b` (Advanced · Multimodal), `nvidia/nemotron-3-ultra-550b-a55b` (Advanced).
    - **Unavailable / Excluded:** `deepseek-ai/deepseek-v4.1-flash` returned HTTP 410 Gone (EOL on `2026-11-16T08:00:00Z`) and is absent from `/v1/models`.
    - **Removed / Kept Excluded:** Removed `moonshotai/kimi-k3.1-pro`, `mistralai/mistral-large-4-1t-a52b`, `google/gemma-3-12b-it`, and `google/gemma-3-4b-it`; kept `deepseek-ai/deepseek-v4-flash`, `minimaxai/minimax-m2.7`, `qwen/qwen3-next-80b-a3b-instruct`, `openai/gpt-oss-120b`, and `qwen/qwen3-next-80b-a3b-thinking` excluded.
- **Verification:** Updated catalog assertions in `tests/smoke.test.ts` and verified tests, lint, and production build.

### 2026-12-14 — Native Tavily Web Search & NVIDIA Tool-Calling Integration (`src/server/search.ts`, `src/server/nvidiaWebLoop.ts`, `server.ts`, `src/components/*`)
- **Summary of Changes:**
  - Replaced DuckDuckGo HTML/Wikipedia scraping with the official server-side **Tavily Search API** (`POST https://api.tavily.com/search`) authenticated via `process.env.TAVILY_API_KEY` (documented in `.env.example` and `README.md`, never exposed to browser clients).
  - Created `src/server/nvidiaWebLoop.ts` implementing multi-round NVIDIA NIM inference with the native `web` tool (`tool_choice: 'auto'`), capped at 3 unique searches per turn with query deduplication, strict `validateWebToolArguments` + `validateSafeWebUrl` filtering, and bounded direct Tavily fallback for models with `toolCallingSupport: false` or HTTP 400 tool rejection.
  - Updated `server.ts`, `src/server/tools.ts`, `src/assistant/capabilities.ts`, and `src/types/chat.ts` (`SearchSource` extended with `domain`, `score`, `publishedDate`).
  - Updated `ChatWorkspace.tsx`, `ChatComposer.tsx`, and `MessageItem.tsx`: compact `"Searching the web..."` live status, expandable search steps, multi-round `<think>`/`<thought>` block extraction (`extractThinkingAndDisplay`), and validated clickable **Sources** citations placed beneath the final assistant response.
- **Verification:** Added `Tavily Native Web Search & NVIDIA Tool-Calling Integration` suite in `tests/smoke.test.ts` and verified `npm test`, `npm run lint`, and `npm run build`.

### 2026-12-15 — Brahmāstra Widget Pro Upgrade (`src/lib/widgets/*`, `src/components/widgets/*`, `src/skills/*`)
- **Summary of Changes:**
  1. **Safe Design Configuration System (`src/lib/widgets/types.ts`, `src/lib/widgets/appearance.ts`, `src/lib/widgets/validator.ts`):**
     - Added optional `appearance` configuration (`palette`: `warm | ocean | forest | sunset | violet | monochrome` with `series` + dark-mode `seriesDark` arrays; validated 3/6-digit HEX `primaryColor`, `secondaryColor`, `accentColor`, and `colors` arrays up to 12 colors; `size`: `compact | standard | wide`; `density`: `compact | comfortable | spacious`; `preset`: `minimal | editorial | dashboard | playful | professional`; `emphasis`: `subtle | balanced | bold`) across all 13 widget types with backward-compatible omission defaults.
     - Enforced strict HEX & enum validation (`isValidHexColor`, `normalizeHexColor`, `normalizeWidgetAppearance`) so arbitrary CSS/HTML/functions/named colors are rejected with warnings, computed WCAG-compliant foreground contrast (`getContrastTextColor`), and preserved legacy compatibility for `diagram` node/edge `steps`, `calculator` (`name`/`default`/`outputPrefix`/`outputSuffix`), `question`/`quiz` (`detail`), `horizontal_bar` / `horizontal_bar_chart` aliases, semantic string `height` values, and `valueFormat: 'number'`.
  2. **Chart Pro Upgrade (`src/lib/widgets/chartHelpers.ts`, `src/components/widgets/ChartWidget.tsx`):**
     - Added horizontal and vertical bar orientation (with live toggle and dynamic left-label margin), bounded `height` (`160–520px`), `showLegend`, `legendPosition` (`top | bottom | right`), `showGrid`, `showDataLabels`, `showAxisLabels`, `valueFormat` (`auto | compact | standard | currency | percent`) with signed negative formatting, negative zero-baseline domain scaling (`computeChartBounds` / `computeChartTicks`), smooth cubic Bezier curves (`buildSmoothLinePath`), gradient area fills, dashed secondary comparison overlays & deltas (`computeComparisonDelta`), pie/donut slice percentages, `dashboard`/`professional` KPI summary strip, floating plot-anchored hover tooltips, smart dense X-axis label thinning/angling, and reactive light/dark SVG styling via `useDarkMode()`.
  3. **Unified Shell & All 13 Widget Renderers (`src/components/widgets/WidgetShell.tsx`, `src/components/widgets/*.tsx`):**
     - Added `useDarkMode()` (`MutationObserver` on `document.documentElement`), `WidgetCard`, `WidgetFooter`, and `WidgetPrimaryButton` alongside theme-aware `WidgetHeader`, upgrading `ChartWidget`, `DiagramWidget`, `TableWidget`, `DataExplorerWidget`, `CalculatorWidget`, `ChecklistWidget`, `SvgWidget`, `QuizWidget`, `FlashcardWidget`, `FormWidget`, `ProgressiveWidget`, `KanbanWidget`, and `QuestionsWidget` to honor appearance presets, density spacing, palette accents, and light/dark contrast while keeping `WIDGET_REGISTRY`, `InteractiveWidget.tsx` streaming/error-fallback flow, widget actions, and scoped persistence intact.
  4. **AI Design Intelligence (`src/skills/index.ts`, `src/skills/*.ts`):**
     - Updated compiled skill instructions (`WIDGET PRO DESIGN CONFIGURATION` and `AI DESIGN INTELLIGENCE RULES`) and all 7 skill modules (`chart_visuals`, `diagram_maker`, `table_spreadsheet`, `calculator_tools`, `progressive_explanation`, `question_builder`, `task_checklist`) with `appearance` and Chart Pro schemas plus domain-appropriate preset/palette/chart-type heuristics, explicit user styling fidelity, prose-first restraint, and strict non-fabrication guarantees.
- **Verification:** Added Widget Pro unit & regression tests in `tests/smoke.test.ts` (including dark-mode contrast, `colors` sanitization, chart helpers, `ALL_SKILLS` schema validation, and legacy widget backward compatibility) and ran `npm run lint` (`tsc --noEmit`, exit 0), `npm test` (69/69 passed across 17 suites), and `npm run build` (`vite build`, 1,984 modules, exit 0).

### 2026-12-15 — Milestone 3.1: File Expert (`src/server/fileExpert.ts`, `src/lib/fileUpload.ts`, `src/lib/fileArtifacts.ts`, `src/components/FileArtifactCard.tsx`)
- **Summary of Changes:**
  1. **Real Multi-Format Document, Spreadsheet & Presentation Parsing (`src/server/fileExpert.ts`, `src/lib/fileUpload.ts`, `server.ts`):**
     - Added zero-vulnerability open-source parsing via `pdfjs-dist`, `jszip`, and `fast-xml-parser` (`exceljs` was evaluated and removed after `npm audit --omit=dev` flagged transitive Zip Slip advisories in `unzipper`).
     - Added protected/rate-limited `POST /api/files/inspect` (`requireFirebaseAuth`, `30 req/min`, `10mb` JSON limit) and inline `/api/chat` fallback parsing supporting `.pdf` (`Page N` chunks via Y-coordinate line reconstruction), `.docx` (headings `Heading1–6`/`Title`/`outlineLvl`, bullets, Markdown pipe tables), `.xlsx` (multi-sheet `Sheet: Name` chunks, `sharedStrings.xml`, serial dates, cached `<v>` formula values without evaluation, duplicates/missing-cell/numeric statistics via `computeTabularStats`), and `.pptx` (`Slide N` + `Speaker Notes`), alongside existing 1-based line-numbered code, CSV, JSON, and Markdown formats.
     - Enforced strict binary & security validation (`inspectBinarySignature` catching `MZ`/`ELF`/legacy OLE2 spoofs, `MAX_ZIP_ENTRIES = 500`, `MAX_ZIP_ENTRY_BYTES = 10 MB`, `MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 20 MB`, `MAX_ZIP_COMPRESSION_RATIO = 120`, path traversal blocking, passive VBA `vbaProject.bin` warning without macro execution, and 12s parse timeouts).
  2. **File Intelligence, Source References, Chunk Retrieval & Multi-Turn Persistence (`src/lib/fileUpload.ts`, `src/assistant/context.ts`, `src/assistant/capabilities.ts`, `src/server/tools.ts`, `src/lib/chatStorage.ts`, `firebase-blueprint.json`):**
     - Implemented `selectRelevantFileContent()` with explicit `Page N`, `Slide N`, `Lines A–B`, and keyword scoring plus honest `partialNote` coverage disclosures when documents exceed budget.
     - Extended `buildConversationContext()` to preserve up to 5 distinct uploaded files across conversation turns (`activeFiles`, `hasHistoricalAttachments`) for follow-up Q&A and cross-file comparisons, and upgraded `uploaded_files` into the File Expert Directive enforcing untrusted-data boundaries, exact citations, and zero fabrication.
     - Added `compactAttachmentsForFirestore()` in `src/lib/chatStorage.ts` and documented optional `attachments` / `usedWebSearch` fields in `firebase-blueprint.json` so reloaded Firestore threads remain well under the 1 MiB document cap.
  3. **Downloadable File Artifacts & Chat UI Integration (`src/lib/fileArtifacts.ts`, `src/components/FileArtifactCard.tsx`, `src/components/ChatComposer.tsx`, `src/components/MessageItem.tsx`, `src/components/ChatWorkspace.tsx`, `src/skills/index.ts`, `src/server/nvidiaWebLoop.ts`):**
     - Added ```` ```file ```` output schema guidance in `compileSkillsSystemPrompt()`, `file_output` Show Work detection in `nvidiaWebLoop.ts`, and `FileArtifactCard.tsx` with `validateAndNormalizeFileArtifact()` (512 KB cap, path-traversal/null-byte/Windows-reserved/executable extension blocking, `_output` collision renaming against conversation uploads, JSON syntax validation, SVG `<script>` scrubbing, and non-executed plain-text preview for HTML/code).
     - Enhanced `ChatComposer.tsx` (drag-and-drop overlay, parsing status, auth-backed binary extraction, category icons, partial/truncation warnings) and `MessageItem.tsx` (rich user attachment badges + inline `FileArtifactCard` rendering).
  4. **Known Limitations:**
     - Scanned image-only PDFs without embedded selectable text return a clear unsupported/no-text message (no OCR engine bundled).
     - Legacy binary Office formats (`.doc`, `.xls`, `.ppt`) are rejected with a clear prompt to save as OpenXML (`.docx`, `.xlsx`, `.pptx`).
- **Verification:** Added `File Expert Milestone 3.1 Suite` to `tests/smoke.test.ts` covering synthetic PDF, DOCX, XLSX, PPTX, spoofed/corrupted/oversized/OLE/ZIP-bomb/traversal/macro inputs, line numbering, large-file chunk retrieval, multi-file comparison, multi-turn retention, and downloadable artifact validation. Verified `npm run lint`, `npm test`, and `npm run build` (`vite build`).

### 2026-12-15 — Milestone 3.2: Universal Tool Engine (`src/server/toolEngine.ts`, `src/server/tools.ts`, `src/server/codeExecutor.ts`, `src/server/nvidiaWebLoop.ts`, `src/components/ShowWorkTimeline.tsx`)
- **Summary of Changes:**
  1. **Universal Tool Engine Core (`src/server/toolEngine.ts`):**
     - Implemented extensible `UniversalToolRegistry` supporting `register()`, JSON Schema export (`toOpenAiTools()`), unified custom JSON prompt generation (`describeCustomJsonTools()`), input validation, permission policy evaluation (`read_only`, `sandbox_compute`, `external_network`, `sensitive`), `Promise.race` timeouts + `AbortSignal` propagation, controlled retries for transient `TIMEOUT`/`NETWORK_ERROR`/`SERVER_ERROR` failures, audit logging, and sequential or bounded-concurrency parallel `executeBatch()` with per-call error isolation.
     - Implemented `parseCustomToolCallsFromText()` supporting ```` ```tool_call ````, ```` ```tool ````, and matching ```` ```json ```` blocks (single object or batch `tool_calls`), safely normalizing harmless trailing commas while **never executing malformed JSON** and feeding structured errors back for model self-correction.
  2. **Exactly Three Registered Tools (`src/server/tools.ts`, `src/server/codeExecutor.ts`):**
     - Consolidated `UNIVERSAL_TOOL_REGISTRY` to strictly `['web', 'file', 'code_executor']`:
       - `web`: Tavily search (`action: "search"`) + SSRF-hardened webpage extraction (`action: "open_page"` with `validateSafeWebUrl`, manual redirect re-validation, 512 KB cap, HTML tag stripping, and `webSearchEnabled === false` permission enforcement).
       - `file`: Unified File Expert tool (`list`, `read`, `search`, `compare`, `transform`, `create`) operating against multi-turn `activeFiles` with exact `sourceRef` citations and collision-protected downloadable ```` ```file ```` artifact generation.
       - `code_executor`: Isolated child-process execution sandbox (`python3 -I -B` with `sys.addaudithook` + `resource.setrlimit`; `node --permission --disallow-code-generation-from-strings --max-old-space-size=64` with stripped `env`, blocked `fs`/`child_process`/`net`/`fetch`) plus static HTML/CSS preview sanitizer (`html_css`). Never executes inside Express and never auto-runs uploaded code.
  3. **Unified Orchestration & Show Work Inspection (`src/server/nvidiaWebLoop.ts`, `server.ts`, `src/assistant/capabilities.ts`, `src/skills/index.ts`, `src/types/chat.ts`, `src/components/ShowWorkTimeline.tsx`):**
     - Upgraded `runNvidiaChatWithWebTool()` to support dual native + custom JSON tool execution across rounds, parallel call batching with in-flight web query coalescing, turn limits (`MAX_WEB_SEARCH_CALLS_PER_TURN = 3`, `maxTotalToolCalls = 8`), loop guards, and live suppression of ```` ```tool_call ```` blocks from streamed prose.
     - Extended `ActivityEvent` (`toolName`, `callId`, `technicalDetails`) and upgraded `ShowWorkTimeline.tsx` with clean monospace tool identifiers and an expandable **Technical details** drawer collapsed by default.
  4. **How to Add Future Tools Safely:**
     - Define a `UniversalToolDefinition<TInput, TOutput>` (with strict `inputSchema`, `validateInput`, `permissionLevel`, `timeoutMs`, and `execute`) and register it via `registry.register(toolDef)`. No orchestration or Show Work UI changes are required.
- **Verification:** Added `Milestone 3.2 — Universal Tool Engine, Sandbox & Unified Orchestration` tests to `tests/smoke.test.ts`; verified `npm run lint`, `npm test` (81/81 passed across 19 suites), and `npm run build`.

### 2026-12-16 — Milestone 3.4.1: MCP Foundation & Client Architecture (`src/server/mcp/*`, `tests/mcp.test.ts`)
- **Summary of Changes:**
  1. **Added Official MCP v2 Client SDK (`package.json`):**
     - Installed `@modelcontextprotocol/client@^2.5.0` (`2.5.0`) and audited production dependencies cleanly (`npm audit --omit=dev` reported zero advisories for the new package).
     - Verified SDK v2 `StreamableHTTPClientTransport` supports `fetch` (`FetchLike`), `redirectPolicy: 'same-origin'`, `authProvider`, `onInsufficientScope`, `sessionId`, `close()`, and `terminateSession()` before implementing security wrappers.
  2. **Created Isolated Backend MCP Module (`src/server/mcp/*`):**
     - `types.ts`: Defined `McpTransportType` (`'streamable_http' | 'stdio'`), `McpAuthMethod` (`'none' | 'oauth' | 'bearer'`), secret-free `McpConnectionConfig` & `McpConnectionMetadata`, transient `McpRuntimeAuthCredentials`, `McpConnectionStore`, `McpServerInfo`, `McpServerCapabilities`, future `McpToolMetadata`, and DI client/transport interfaces.
     - `endpointSecurity.ts`: Implemented `validateRemoteEndpointUrl`, `isBlockedIpAddress`, `resolveAndValidateRemoteEndpoint`, `validateCustomConfigHeaders`, `createSafeMcpFetch`, `defaultPinnedHttpsRequester` (IP-pinned `node:https` requests with TLS SNI, manual 3xx interception/re-validation, bounded per-request timeouts), `McpSecurityError`, `redactSensitiveText`, and `sanitizeHeadersForLog`.
     - `clientFactory.ts`: Implemented `DefaultMcpClientFactory` and `DEFAULT_MCP_CLIENT_INFO` creating `StreamableHTTPClientTransport` + `Client` instances with fail-closed `safeFetch`, `redirectPolicy: 'same-origin'`, `stdio` rejection, and transient `McpRuntimeAuthCredentials` handling.
     - `connectionManager.ts`: Implemented `validateMcpConnectionConfig`, `InMemoryMcpConnectionStore`, `McpConnectionError`, and `McpConnectionManager` managing strict `userId`-scoped registration, per-user connection quotas (`DEFAULT_MAX_CONNECTIONS_PER_USER`), `client.connect()` handshake with explicit timeout race protection, `serverInfo` / `capabilities` / `protocolVersion` / `sessionId` capture, graceful `disconnect()`, `cleanupDisconnected()`, automatic cleanup on failure/timeout, and external `onclose`/`onerror` tracking.
     - `index.ts`: Barrel export for `src/server/mcp/`. Existing `src/server/toolEngine.ts`, `src/server/tools.ts`, chat SSE flows, and frontend UI were intentionally left untouched.
- **Verification:** Added mocked unit test suite `tests/mcp.test.ts` (wired into `npm test`) covering HTTPS/SSRF rules, DNS rebinding, redirect SSRF & auth stripping, token redaction, SDK custom-fetch routing, handshake & disconnect lifecycle, user-scoped isolation, OAuth fail-closed behavior, Universal Tool Engine invariance, and failure/timeout cleanup. Verified `npm run lint` (`tsc --noEmit`, exit 0), `npm test` (101/101 passed across 23 suites: 90 smoke + 11 MCP), and `npm run build` (`vite build`). Remaining for **Milestone 3.4.2**: tool discovery/caching, MCP OAuth/token vaulting, persistence schema/rules, Universal Tool Engine integration, and UI setup/store surfaces.

### 2026-12-16 — Reasoning vs. User Message Separation (`src/skills/index.ts`, `src/lib/streamConfig.ts`, `src/assistant/context.ts`, `src/server/toolEngine.ts`, `src/server/nvidiaWebLoop.ts`, `src/server/taskExecutor.ts`, `src/components/MessageItem.tsx`)
- **Summary of Changes:**
  1. **System & Tool Prompts (`src/skills/index.ts`, `src/server/toolEngine.ts`, `src/server/nvidiaWebLoop.ts`, `src/server/taskExecutor.ts`):**
     - Added the explicit `REASONING VS. SENDING A MESSAGE TO THE USER` contract inside `compileSkillsSystemPrompt()` across all effort levels, teaching models that internal reasoning (`reasoning_content` / `<think>...</think>`) is private thinking and never a user-delivered reply, while external `content` is strictly user-facing without leaked scratchpad self-talk or pre-tool narration.
     - Reinforced silent tool invocation and post-reasoning message delivery in `describeCustomJsonTools()`, `buildToolInstructions()`, `[TOOL_RESULTS]` continuations, and `synthesizeFinalAnswer()`.
  2. **History Sanitization & Runtime Guards (`src/lib/streamConfig.ts`, `src/assistant/context.ts`, `src/server/nvidiaWebLoop.ts`, `src/components/MessageItem.tsx`):**
     - Added `stripReasoningBlocks()` in `src/lib/streamConfig.ts` and updated `buildConversationContext()` to strip historical `<think>` / `<thought>` blocks from prior `assistant` messages and conversation digests so past internal reasoning is never re-injected as user-facing speech.
     - Updated `readNvidiaRoundStream()` to suppress late `delta.content` once native `tool_calls` start in a round, added one-shot bounded recovery in `runNvidiaChatWithWebTool()` when a model emits internal reasoning without any user-facing message, and updated `MessageItem.tsx` Copy/Share actions to copy `displayContent` instead of raw `<think>` blocks.
- **Verification:** Added `Reasoning vs. Sending a Message Separation Suite` to `tests/smoke.test.ts` and ran `npm test`, `npm run lint`, and `npm run build`.





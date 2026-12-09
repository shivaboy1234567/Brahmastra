# BRAHMĀSTRA — Project Architecture & Development Diary (`BRAHMASTRA_DIARY.md`)

> **Permanent Project Memory & Engineering Reference**
> **Last Updated:** 2026-12-09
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
| **Backend Server** | Node.js, Express `4.21.2`, `dotenv` `17.2.3` |
| **Auth & Database** | Firebase Client SDK `13.0.0` (Firebase Auth + Cloud Firestore named database) |
| **Testing** | Node native test runner via `tsx --test tests/smoke.test.ts` |

### Scripts (`package.json`)

- `npm run dev` → `tsx server.ts` (Express server on port `3000` with Vite middleware in dev mode, HMR disabled)
- `npm run build` → `vite build` (outputs static bundle to `dist/`)
- `npm run start` → `tsx server.ts` (serves `dist/` when `NODE_ENV=production`)
- `npm run lint` → `tsc --noEmit`
- `npm test` → `tsx --test tests/smoke.test.ts`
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
│   │   ├── chatStorage.ts           # Dual localStorage + Firestore persistence & title generation
│   │   └── safeFormula.ts           # Recursive-descent math expression evaluator (no eval/Function)
│   ├── types/
│   │   └── chat.ts                  # Shared TypeScript models & EFFORT_OPTIONS
│   ├── server/
│   │   ├── modelTester.ts           # 20-model NVIDIA NIM catalog, endpoint alias resolver, probe & health cache
│   │   └── search.ts                # Search trigger heuristic, query extractor, DuckDuckGo + Wikipedia scraper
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
│       ├── ChatWorkspace.tsx        # Main authenticated layout, SSE stream client, health polling & state hub
│       ├── Navbar.tsx               # Top bar, NVIDIA NIM model selector dropdown, Show Work / theme / new chat
│       ├── Sidebar.tsx              # Collapsible history rail, search, pinned Library, inline rename, profile menu
│       ├── ChatComposer.tsx         # Auto-resizing input, effort picker, web search toggle, mobile '+' sheet, voice, file chips
│       ├── MessageItem.tsx          # User/assistant renderer, <think>/<thought> parser, Show Work, markdown & widget mount
│       ├── ShowWorkTimeline.tsx     # Collapsible live backend step timeline & stopwatch
│       ├── InteractiveWidget.tsx    # Runtime renderer for 9 widget types (checklist, diagram, progressive, table, svg, chart, calculator, form, buttons)
│       └── WidgetCreatorModal.tsx   # Modal with 9 hardcoded template previews & prompt insertion
└── tests/
    └── smoke.test.ts                # 36 automated unit/integration/static tests across 9 suites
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
  - **Startup Side Effect:** After `app.listen`, if `NVIDIA_API_KEY` is non-empty, schedules `performLightweightStartupCheck(apiKey, baseUrl, defaultModel)` after 1000ms to probe **only** the default model (`process.env.NVIDIA_MODEL || 'meta/llama-3.3-70b-instruct'`) rather than all 20 models.
- **Environment Variables Used (Verified across codebase):**
  - `NVIDIA_API_KEY` — Required for `/api/chat`, `/api/models/test`, and startup probe. Read only on server.
  - `NVIDIA_MODEL` — Optional override for default model (falls back to `meta/llama-3.3-70b-instruct`).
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
- **Files:** `src/server/modelTester.ts`, `server.ts` (`/api/health`, `/api/models/health`, `/api/models/test`), `src/components/Navbar.tsx`, `src/components/ChatWorkspace.tsx`
- **Model Registry (`NVIDIA_NIM_FREE_MODELS` / `TARGET_MODELS`):**
  - Exactly **20 models** (verified by `tests/smoke.test.ts`):
    - **15 Chat models:** `meta/llama-3.3-70b-instruct` (default), `moonshotai/kimi-k2.6`, `deepseek-ai/deepseek-v4.1-flash`, `nvidia/nemotron-3.5-lightning-30b-a3b`, `google/gemma-4-31b-it`, `meta/muse-glimmer-30b`, `nvidia/nemotron-3-super-120b-a12b`, `nvidia/nemotron-3-ultra-550b-a55b`, `openai/gpt-oss-20b`, `poolside/laguna-xs-2.1`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`, `meta/llama-3.2-90b-vision-instruct`, `meta/llama-3.2-11b-vision-instruct`, `google/diffusiongemma-26b-a4b-it`, `nvidia/nemotron-3-nano-30b-a3b`.
    - **5 Specialized models:** `nvidia/nemotron-voicechat`, `nvidia/nemotron-3-embed-1b`, `nvidia/nemotron-3.5-content-safety`, `nvidia/riva-translate-4b-instruct-v2`, `nvidia/cosmos3-nano-reasoner`.
  - **Alias Mapping (`resolveModelEndpoint`):**
    - `moonshotai/kimi-k3` → `moonshotai/kimi-k2.6`
    - `deepseek-ai/deepseek-v4-flash` → `deepseek-ai/deepseek-v4.1-flash`
- **Probe Mechanics (`probeSingleModel` & `testAllModels`):**
  - Sends a dry `POST /chat/completions` probe (`content: '1'`, `max_tokens: 2`, `stream: true`, `timeoutMs = 5000`), immediately cancels response body after reading status/headers.
  - Classifies status codes accurately: `200 → online`, `400 → offline`, `401 → unauthorized`, `403 → forbidden`, `404 → not_found`, `410 → retired`, `429 → rate_limited` (parses `Retry-After`), `>=500 → server_error`, abort → `timeout`, network error → `offline`.
  - `testAllModels` runs a **worker pool of concurrency 3** with **50ms pacing** per probe and **single-flight deduplication** (`activeDiagnosticsPromise`) so concurrent calls to `POST /api/models/test` share the active scan.
- **Client Integration (`ChatWorkspace.tsx` + `Navbar.tsx`):**
  - Polls `GET /api/health` and `GET /api/models/health` every 15 seconds (and on `selectedModel` change).
  - User-triggered `"Test all"` in `Navbar` calls `POST /api/models/test`, then polls `GET /api/models/health` every 2s up to 45 times (90s max) until `data.isTesting === false`.
  - `Navbar` sorts `online` models first by lowest `latencyMs`.
  - **Smart Fallback:** `ChatWorkspace` only auto-switches `selectedModel` to the fastest `online` model if the current model's health status is in `['retired', 'not_found', 'offline']`. Temporary states (`rate_limited`, `timeout`, `server_error`, `unauthorized`) do **not** hijack the user's model selection; `rate_limited` renders an informative banner with a manual switch link.
  - Selected model persists in `localStorage` under `brahmastra_last_model`.

---

### 3.6 Web Search & Real-Time Grounding
- **Files:** `src/server/search.ts`, `server.ts`, `src/components/MessageItem.tsx`
- **Trigger Logic (`shouldPerformWebSearch`):**
  1. Manual toggle (`webSearch === true`) → always `true`.
  2. Query `< 4` chars or basic greeting (`hi`, `hello`, `test`, `ping`, etc.) → `false`.
  3. Coding/refactoring/math commands (`^(write|build|create|fix|refactor|update|debug|explain) ... (code|function|component|...)` or `^(solve|convert|calculate|compute) \d+`) → `false`.
  4. Real-world fact triggers (`who is`, `latest news`, `today`, `current price`, `stock price`, `weather in`, `2025`, `2026`, `http://`, `https://`, etc.) or questions ending in `?` containing `latest`/`recent`/`announced` → `true`.
- **Retrieval (`performWebSearch`):**
  1. Cleans query via `extractSearchQuery` (strips preambles, trims to ~120 chars).
  2. Fetches `https://html.duckduckgo.com/html/?q=...` (4s timeout), splits HTML by `class="result__body"`, extracts title/snippet/URL via regex, decodes `uddg=` redirects.
  3. If `< 2` results found, queries Wikipedia OpenSearch (`en.wikipedia.org/w/api.php?action=opensearch`, 3s timeout) and deduplicates URLs.
  4. Returns at most **4** `SearchResult` items.
- **Injection & Rendering:** Server injects results into the `system` prompt and streams `event: search_results` to the client. `MessageItem` renders clickable citation cards (`Grounding Sources (N)`) above the thinking block/markdown body.

---

### 3.7 Modular Widget Skills, Renderers & Safe Formula Engine
- **Files:**
  - Skill specs: `src/skills/types.ts`, `src/skills/index.ts`, `src/skills/{diagram_maker,question_builder,table_spreadsheet,task_checklist,progressive_explanation,calculator_tools,chart_visuals}.ts`
  - UI & Parser: `src/components/MessageItem.tsx`, `src/components/InteractiveWidget.tsx`, `src/components/WidgetCreatorModal.tsx`, `src/lib/safeFormula.ts`
- **How Skills Connect:**
  1. `src/skills/index.ts` registers **7** `SkillDefinition` objects in `ALL_SKILLS`.
  2. `compileSkillsSystemPrompt(effort)` embeds all 7 skill instructions and JSON ```` ```widget ```` rules into the LLM system prompt on every `/api/chat` call.
  3. `GET /api/skills` exposes `getSkillsCatalog()` (currently **not fetched** by the frontend; `WidgetCreatorModal` uses its own hardcoded `TEMPLATES` array).
  4. In `MessageItem.tsx`, `ReactMarkdown`'s custom `code` renderer detects:
     - `lang === 'svg'` or code containing `<svg` + `</svg>` → `<InteractiveWidget data={{ type: 'svg', content }} />`.
     - `lang === 'widget'`, `lang === 'interactive'`, or JSON blocks starting with `{` and containing `"type"`/`"steps"`/`"items"` → `JSON.parse` → `<InteractiveWidget data={parsedWidget} onSendMessage={onSendMessage} />`. (Falls back to `CodeBlock` while streaming incomplete JSON.)
- **9 Supported Runtime Widgets (`InteractiveWidget.tsx`):**
  1. `ChecklistWidget` (`checklist`, `tasks`, `todo`): toggle items, add items, filter `all`/`pending`/`completed`, progress bar, `Send Status` callback.
  2. `InteractiveDiagramWidget` (`diagram`, `architecture`, `lifecycle`, `request_lifecycle`): 4-col node grid, step inspector, Prev/Next + Auto Play.
  3. `ProgressiveResponseWidget` (`progressive`, `how_it_works`, `live_explanation`, `stepper`): step scrubber, Play Simulation, key takeaway banner.
  4. `TableDiagramWidget` (`table`, `table_diagram`, `grid`): supports string or `{ key, label }` columns and array or object rows; live search, column sorting, CSV copy.
  5. `SvgWidget` (`svg`, `architecture_sketch`): zoom (60%–200%), copy SVG, basic regex `<script>` and `on*="..."` stripping, `dangerouslySetInnerHTML`.
  6. `ChartWidget` (`chart`): supports `bar` or `donut`/`pie` via `variant`/`chartType` and `items`/`data` arrays with hover tooltips.
  7. `CalculatorWidget` (`calculator`):
     - If `formula` string + `inputs[]` exist → `FormulaCalculator` using `evaluateSafeFormula` (`src/lib/safeFormula.ts`).
     - Otherwise dispatches by `variant`: `loan`, `compound_interest`, or default `split_bill`.
  8. `FormWidget` (`form`): renders `text`, `select`, `range` fields and submits summary via `onSendMessage`.
  9. `ButtonsWidget` (`buttons`, `question`, `choice`): single-click prompt dispatch or `isMultiSelect` checkbox chips.
- **Safe Formula Parser (`src/lib/safeFormula.ts`):**
  - Tokenizes numbers, identifiers (`Math.*`, `PI`, `E`, variables), operators (`+ - * / ^`), parentheses, and commas, then evaluates via recursive descent (`parseExpression` → `parseTerm` → `parsePower` → `parseUnary` → `parsePrimary`).
  - Only allows whitelisted functions (`pow`, `sqrt`, `round`, `floor`, `ceil`, `abs`, `min`, `max`, `log`) and declared variable keys; rejects `process.exit(1)`, unknown variables, or >500-char expressions by returning `null`.

---

### 3.8 Chat Composer, File Handling & Voice Dictation
- **Files:** `src/components/ChatComposer.tsx`, `server.ts`
- **Composer Controls:**
  - Auto-resizing `<textarea>` (`text-base` 16px on mobile to avoid iOS Safari auto-zoom; `Enter` submits, `Shift+Enter` inserts newline).
  - **Desktop strip:** Attach (`+`), `Search` toggle pill, `Effort` dropdown (`EFFORT_OPTIONS`), and `Creator` launcher (`WidgetCreatorModal`).
  - **Mobile (`<640px`):** Single `+` trigger opens a fixed bottom sheet (`Actions & Tools`) containing `Web Search`, `Attach File`, `Interactive Skills & Creator`, and 4-column `Reasoning Effort` grid.
- **File Handling (Actual Implementation):**
  - `handleFileSelect` only extracts `{ name: f.name, size: ... }` into `attachedFiles` state. **File contents are never read or uploaded.**
  - `handleSubmit` prepends `[Attached file: name (size)]` text lines before `content.trim()`.
  - `server.ts` matches `/\[Attached file: ([^\(\]]+) \(([^\)\]]+)\)\]/g` and emits `file_inspect` Show Work steps claiming `"Read <name>"` / `"Verified <name> structure"`, even though no file bytes exist on the server.
- **Voice Dictation:**
  - Uses browser `SpeechRecognition` / `webkitSpeechRecognition` (`continuous: true`, `interimResults: true`). Appends `event.results[i][0].transcript` directly to `content`.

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


# Brahmāstra — Reliable AI Assistant with Show Work

Brahmāstra is an AI assistant built with React 19, TypeScript, Express, Firebase Authentication & Firestore, and streaming inference via the **NVIDIA NIM API**. It unifies 8 core assistant capabilities, **File Expert** document/spreadsheet/code parsing & downloadable output generation, bounded backend tools, real-time web grounding, interactive UI widgets, and a live **Show Work** activity timeline.

---

## Quick Start

### 1. Environment Configuration

Create a `.env` file in the project root directory (copied from `.env.example`):

```bash
cp .env.example .env
```

Ensure your `.env` contains:

```env
# Required: NVIDIA NIM API key from build.nvidia.com
NVIDIA_API_KEY=nvapi-your-key-here

# Required for live Web Search: Tavily Search API key (kept strictly server-side)
TAVILY_API_KEY=tvly-your-key-here

# Optional: Default model (defaults to nvidia/nemotron-3.5-lightning-30b-a3b if unspecified)
NVIDIA_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b

# Optional: NVIDIA NIM API base URL (defaults to https://integrate.api.nvidia.com/v1)
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1

# Optional: Server port (defaults to 3000)
PORT=3000
```

> **Authentication & Config**:
> - Backend routes (`/api/chat`, `/api/models/health`, `/api/models/test`) verify Firebase ID tokens using `firebase-admin` initialized with `projectId` from `firebase-applet-config.json` (or `FIREBASE_PROJECT_ID`). No committed service account secrets are required.
> - All inference and web search calls are strictly proxied through `server.ts`; `NVIDIA_API_KEY` and `TAVILY_API_KEY` are never exposed to client code.

### 2. Install Dependencies, Test & Build

```bash
npm install
npm run lint
npm test
npm run build
```

### 3. Run Development Server

```bash
npm run dev
```

The application runs on `http://localhost:3000`.

---

## Assistant Capabilities & Tools

All requests flow through one unified assistant pipeline (`POST /api/chat`) using the active conversation context, selected model, and SSE stream:

- **Chat-First Workspace & Segmented Effort Control (`src/components/Sidebar.tsx`, `src/components/Navbar.tsx`, `src/components/ChatComposer.tsx`, `src/components/EffortSlider.tsx`, `src/components/ChatWorkspace.tsx`)**: Distraction-free interface with dark (`#141416` / `#1D1F22`) and warm-paper light (`#FAF9F6` / `#FFFFFF`) palettes, warm gold (`#F5B82E`) accents, collapsible `250px` sidebar with date-grouped history and pinned library, quiet `56px` header bar, centered `800px` composer with Attachment, Web Search, interactive 4-stop segmented `EffortSlider` (`Low`, `Balanced`, `High`, `Max`), Voice dictation, and conditional header Share/Show Work controls.
- **Curated NVIDIA NIM Model Catalog & Diagnostics (`src/lib/models/catalog.ts`, `src/lib/models/presentation.ts`, `src/components/ModelSelector.tsx`, `src/components/ModelInfoPopover.tsx`)**: 9 live-verified models across NVIDIA, Z.ai, MiniMax, Poolside, and Thinking Machines (`nvidia/nemotron-3.5-lightning-30b-a3b`, `nvidia/nemotron-3.5-bolt-e4b`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`, `thinkingmachines/inkling-2-mini`, `z-ai/glm-5.3-flash`, `minimaxai/minimax-m3.1-flash`, `poolside/laguna-xs-2.1`, `nvidia/nemotron-3.5-super-vl-120b-a12b`, `nvidia/nemotron-3-ultra-550b-a55b`) with searchable/filterable selection, restrained semantic tier and availability badges, hover/touch specification popover, honest publisher attribution, model-aware effort parameters, `/v1/models` catalog verification, 15-second SSE diagnostics (`POST /api/models/test`), and single-model retry (`POST /api/models/probe`).
- **8 Unified Capabilities (`src/assistant/capabilities.ts`)**: General assistance, Coding & debugging, Web research, Writing & editing, Explanation & learning, Notes & information organization, Calculations & interactive tools, and Uploaded file analysis.
- **Universal Tool Engine & Unified JSON Protocol (`src/server/toolEngine.ts`, `src/server/tools.ts`, `src/server/codeExecutor.ts`, `src/server/nvidiaWebLoop.ts`)**:
  - Extensible central registry (`UniversalToolRegistry`) with typed JSON schemas, strict argument validation, permission policy evaluation (`read_only`, `sandbox_compute`, `external_network`, `sensitive`), bounded execution timeouts, transient network retries, sequential & bounded-concurrency parallel batch execution, duplicate/loop protection, and structured audit logging.
  - Supports **both** native OpenAI/NVIDIA `tool_calls` and the unified custom JSON ```` ```tool_call ```` protocol (with malformed-JSON rejection without execution) so both tool-capable and non-tool-calling models in `MODEL_CATALOG` can chain tools seamlessly inside `/api/chat`.
  - Milestone 3.2 registers **exactly three unified tools**:
    1. **`web`** (`src/server/tools.ts`, `src/server/search.ts`): Internet research reusing Tavily Search API (`action: "search"`) plus SSRF-hardened public webpage reading & text extraction (`action: "open_page"` with private-IP, loopback, and redirect-target blocking). Respects the composer Web Search toggle strictly.
    2. **`file`** (`src/server/tools.ts`, `src/server/fileExpert.ts`, `src/lib/fileUpload.ts`, `src/lib/fileArtifacts.ts`): Complete File Expert tool supporting `list`, `read` (by page, sheet, slide, or line range), `search` (targeted chunks with exact `sourceRef`), `compare` (multi-file summaries & diffs), and `transform`/`create` (validated downloadable ```` ```file ```` output cards that never overwrite uploaded files).
    3. **`code_executor`** (`src/server/codeExecutor.ts`): Isolated child-process sandbox supporting **Python** (`python3 -I -B` with `sys.addaudithook` & `resource.setrlimit`), **JavaScript** (`node --permission --disallow-code-generation-from-strings --max-old-space-size=64`), and sanitized **HTML/CSS preview** validation (`html_css`). Strictly blocks host filesystem access, network access, subprocess spawning, and server `process.env` secrets, with tight time, memory, and output caps.
- **File Expert Document, Spreadsheet & Code Pipeline (`src/lib/fileUpload.ts`, `src/server/fileExpert.ts`, `src/lib/fileArtifacts.ts`, `POST /api/files/inspect`)**: Real client + server file validation, magic-byte verification, ZIP-bomb & path-traversal defenses, and structured extraction across `.pdf` (`Page N`), `.docx` (headings, lists, Markdown tables), `.xlsx` (sheets, dates, cached formula values, duplicates, missing cells, numeric stats), `.pptx` (`Slide N` & speaker notes), `.csv`, `.json`, `.md`, `.html`, `.css`, `.js`, `.jsx`, `.mjs`, `.ts`, `.tsx`, and `.py` (1-based line numbers). Supports up to 5 files per message (`200 KB` per text/code file, `5 MB` per PDF/OpenXML document), query-targeted chunk retrieval, multi-turn retention, and downloadable ```` ```file ```` artifact cards (`FileArtifactCard.tsx`).
- **Smart Context Window (`src/assistant/context.ts`)**: Preserves the initial conversation anchor, a compact digest of compressed middle turns, and uploaded file context across follow-up messages (up to 5 historical files retained across turns).
- **Conversational Interactive Widgets Pro (`src/components/widgets/*`, `src/lib/widgets/*`, `src/skills/*`)**: Modular typed widget architecture rendered cleanly inside conversations when structured tools are helpful, with shared `WidgetShell` document styling, runtime validation, central `WIDGET_REGISTRY`, scoped persistence (`userId`/`conversationId`/`widgetId`), typed `WidgetActionEvent` callbacks, and allowlist XML/SVG sanitization (`src/lib/svgSanitizer.ts`). Supports 13 interactive mini-apps: Checklist Pro, Interactive Diagram, Progressive Guide, Table Pro, SVG Viewer Pro, Chart Pro (`bar`, `line`, `area`, `pie`, `donut`, `comparison`), Calculator Pro (multi-output formulas + presets), Dynamic Form Pro, Question & Choice, Quiz Engine (`quiz`), Flashcard Deck (`flashcard`), Kanban Board (`kanban`), and Data Explorer (`data_explorer`).

---

## Show Work — Live AI Activity

Brahmāstra streams genuine backend execution steps (`event: activity`) over SSE and renders them inside `ShowWorkTimeline.tsx`:

- Request understanding & context preparation (`init`)
- Assistant capability routing (`capability_route`)
- Uploaded file validation & extraction (`file_inspect`)
- Unified Universal Tool Engine steps (`tool_call`, `search`, `file_inspect`, `file_output`, `code_verify`) displaying tool name, status, summary, errors, and an expandable **Technical details** drawer (arguments, metrics, stdout/preview, and source logs)
- Model selection & response streaming (`model_select`, `generation`)

---

## Testing

```bash
npm test
```

Tests verify:
- Curated 9-model live-verified catalog integrity, publisher attribution, effort parameters, `/v1/models` sync, and honest cold-start `unverified` state
- Capability routing across all 8 modes without unintended web search on coding/explanation prompts
- Native Tavily web search & NVIDIA tool-calling loop (toggle OFF suppression, model no-search choice, `POST https://api.tavily.com/search` defaults, 3-call turn cap & query deduplication, empty results, non-tool-calling fallback, argument & URL validation, `401`/`429`/quota/timeout error handling, and beneath-answer citations)
- **File Expert (Milestone 3.1)**: multi-page PDF (`Page N`), structured DOCX (`Heading: ...`, lists, tables), multi-sheet XLSX (`Sheet: ...`, dates, cached formula values, duplicate/missing/numeric stats), PPTX slides + speaker notes, 1-based line-numbered code, targeted chunk retrieval & partial coverage disclosure, multi-file comparisons, multi-turn follow-up preservation, spoofed-extension/corrupted/oversized/OLE2/ZIP-bomb/path-traversal security defenses, and validated downloadable ```` ```file ```` output artifacts
- **Universal Tool Engine (Milestone 3.2)**: exact 3-tool registry (`web`, `file`, `code_executor`) with extensible `UniversalToolRegistry`, custom JSON ```` ```tool_call ```` parser & malformed-JSON rejection without execution, permission tiers, parallel batch execution & error isolation, `web` `open_page` SSRF/redirect defense, `file` File Expert operations, and `code_executor` sandbox isolation verifying Python/JavaScript/HTML-CSS execution and blocking `process.env` secrets, host filesystem reads, subprocesses, and network calls
- Smart context compression and multi-turn attachment retention
- Firebase ID token middleware (`401`/`503`/authorized pass), rate limiting, model catalog allowlist, and allowlist SVG sanitization
- Interactive Widgets Pro schemas across all 13 widget types, scoped persistence, CSV export escaping, calculator formula validation, quiz scoring, and action event contracts
- Model diagnostics error classification (`200` SSE first-event readiness, `401`, `403`, `404`, `410`, `429`, `5xx`, 15s timeouts, single-model retry), semantic tier/status presentation mapping, popover specification integrity, segmented `EffortSlider` state mapping, and chat-first UI layout tokens & mobile ergonomics




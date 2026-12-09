# Brahmāstra — Minimal AI Chatbot with Live AI Activity (Show Work)

Brahmāstra is a fast, minimalist AI chatbot application engineered with React 19, TypeScript, Express, and high-performance inference via the **NVIDIA NIM API**. It features real-time web search grounding, interactive UI components (diagrams, tables, calculators, SVG graphics, checklists), and a live **Show Work** timeline that exposes genuine backend execution steps without exposing private chain-of-thought.

---

## ⚡ Quick Start

### 1. Environment Configuration

Create a `.env` file in the project root directory (copied from `.env.example`):

```bash
cp .env.example .env
```

Ensure your `.env` contains:

```env
# Required: NVIDIA NIM API key from build.nvidia.com
NVIDIA_API_KEY=nvapi-your-key-here

# Optional: Default model (defaults to meta/llama-3.3-70b-instruct if unspecified)
NVIDIA_MODEL=meta/llama-3.3-70b-instruct

# Optional: NVIDIA NIM API base URL (defaults to https://integrate.api.nvidia.com/v1)
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1

# Optional: Server port (defaults to 3000)
PORT=3000
```

> **Important**:
> - The application loads environment variables from `.env` in the workspace root via `dotenv.config()`. Do not use `.env.local` for backend variables.
> - The primary API credential is **`NVIDIA_API_KEY`**. Never commit keys or expose them in client-side code; all inference calls are strictly proxied through `server.ts`.

### 2. Install Dependencies & Build

```bash
npm install
npm run build
```

### 3. Run Development Server

```bash
npm run dev
```

The application runs on `http://localhost:3000`.

---

## 🔍 Show Work — Live AI Activity

Brahmāstra provides a live **Show Work** activity timeline above assistant responses:

- **Live Activity Streaming**: Actions are streamed via Server-Sent Events (`event: activity`) in real time as the backend processes the request.
- **Genuine Execution Tracking**:
  - Request acceptance and context validation
  - Uploaded file and project inspection (`Reading <filename>`)
  - Model selection with reasoning effort configuration
  - Grounding web search dispatches and verified source counts
  - Interactive UI component construction (charts, calculators, SVG diagrams, checklists)
  - Accurate elapsed times, duration metrics, and completion statuses (`pending`, `running`, `completed`, `failed`)
- **Safe & Sanitized**: Raw private reasoning traces, internal chain-of-thought, system prompts, and secret tokens are never exposed. Long technical source logs are collapsed by default in an expandable sub-box.
- **Global & Per-Response Control**: A global "Show Work" toggle in the top bar allows users to enable or disable the activity timeline application-wide, and individual message timelines can be expanded or collapsed at will.

---

## 🛡️ Model Availability & Diagnostics

Brahmāstra includes an audited, robust model diagnostics subsystem:

- **Accurate Error Classification**:
  - `HTTP 200`: Online with verified latency.
  - `HTTP 400`: Invalid request parameters or unsupported model.
  - `HTTP 401`: Reports invalid or missing `NVIDIA_API_KEY` without marking healthy models offline.
  - `HTTP 403`: Access restricted for the specific API key / tier.
  - `HTTP 404`: Model not found in NVIDIA NIM catalog.
  - `HTTP 410`: Model retired by NVIDIA (End of Life).
  - `HTTP 429`: Rate limited (temporary quota). Distinct from offline; respects `Retry-After`.
  - `HTTP 5xx`: Temporary NVIDIA server/cluster load.
  - `Timeout`: Distinct per-probe timeout (>8s).
- **Rate-Limit Resilient**: Controlled concurrency (max 3 probes simultaneously) and 50ms pacing between dispatches prevent gateway flood.
- **Lightweight Startup**: Startup only performs a quick single-model check on the primary default model instead of blocking server startup with a full scan.
- **Smart Fallback**: The UI never automatically switches models on temporary rate limits or timeouts. Automatic fallback is only engaged when a model is confirmed unavailable (`retired`, `not_found`, or `offline`).

---

## 🧠 Brahmāstra Core AI Skills & Interactive Widgets

Brahmāstra includes three Core AI Skills (`src/skills/core_skills.ts`) exposed via `GET /api/skills` and selectable per prompt or response:

- **NOTE**: Captures and preserves every meaningful fact, name, date, number, decision, and constraint without loss.
- **ARRANGE**: Organizes scattered information into logical headings, sequences, and priorities without changing meaning.
- **CLEANUP**: Removes duplicates, filler, and clutter while flagging uncertain items.
- **Combinations**: Supports `NOTE + ARRANGE`, `NOTE + CLEANUP`, `ARRANGE + CLEANUP`, and `NOTE + ARRANGE + CLEANUP`.

---

## 🧪 Testing

Run the automated smoke test suite:

```bash
npm test
```

Tests validate:
- Web search auto-detection and query extraction
- Model registry canonical IDs and alias resolution
- Error classification for HTTP 200, 401, 403, 404, 410, 429, and 5xx responses
- Timeout and connection error handling
- Diagnostic concurrency and non-overlapping execution
- Core AI Skills & interactive widget schema/formula safety
- Zero exposure of private API credentials

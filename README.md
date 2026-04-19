# PhiaBuy - Voice Shopping Assistant

A Chrome Extension (Manifest V3) that lets you say **"Phia buy"** to activate an AI-powered voice shopping agent. The agent navigates shopping sites, finds items, adds them to your cart, and brings you to checkout — but **never completes a purchase without your explicit confirmation**.

## Tech Stack

- **TypeScript + Svelte 4** with Vite + CRXJS
- **Google Gemini** (multimodal LLM) for page understanding and action planning
- **Zo**  hosting Agents
-**PlayWright** browser automation
- **Web Speech API** text-to-speech

## Setup

### Prerequisites

- Node.js 18+
- Chrome browser
- API keys for [Google Gemini](https://aistudio.google.com/app/apikey) and [AssemblyAI](https://www.assemblyai.com/app/account)

### Install & Build

```bash
npm install
npm run build
```

### Load in Chrome

1. Open `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `dist/` folder
5. The PhiaBuy icon appears in the toolbar
6. Click the icon → enter your Gemini and AssemblyAI API keys in Settings

### Development (HMR)

```bash
npm run dev
```

Then load the `dist/` folder in Chrome. Vite + CRXJS provides hot module replacement during development.

## How It Works

1. **Click the floating mic icon** on any webpage to start listening
2. **Say "Phia buy"** followed by what you want (e.g., "Phia buy AirPods Pro from Amazon")
3. The AI agent will:
   - Navigate to the shopping site
   - Search for your item
   - Select the best match
   - Ask you to **confirm** the item and price
   - Add to cart and navigate to checkout
4. **You complete the final payment** — PhiaBuy never clicks "Place Order"

## Architecture

**3 Execution Contexts:**

1. **Service Worker** (`src/background/`) — The brain. Runs the agent loop, manages session state, calls Gemini API.
2. **Content Script** (`src/content/`) — Injected into every page. Handles DOM extraction, action execution (click/type/scroll), and the floating overlay widget.
3. **Options Page** (`src/options/`) — Svelte-based settings page for API key configuration.

**Agent System (ReAct Loop)** — `src/background/agent.ts`

The agent uses a Reason-Act-Observe loop:
1. Observes current page via DOM snapshots from the content script
2. Sends snapshot + goal + history to Gemini, which returns a JSON action
3. Executes the action via the content script, then loops

Key agent modules in `src/background/agents/`:
- `tool-registry.ts` — Defines allowed agent actions and safety flags
- `structured-data-extractor.ts` — Extracts product data from page structured data
- `product-identifier.ts` — Visual product identification using Gemini multimodal

**Voice Pipeline**

- `assemblyai.ts` — Real-time STT via AssemblyAI WebSocket (primary)
- `webspeech.ts` — Fallback STT using Web Speech API
- `wake-detector.ts` — Detects "Phia buy" wake phrase
- `tts.ts` / `audio.ts` — Text-to-speech and audio capture

**Safety System**

- Hardcoded blocklist in `src/shared/safety.ts` prevents clicking "Place Order" / "Buy Now" buttons
- `confirm_purchase` is the only "dangerous" tool — all add-to-cart actions require user confirmation
- The agent **never auto-purchases**
- Every action is logged in the floating widget so you can see what the agent is doing
- Say **"stop"** or **"cancel"** at any time to halt the agent
- Confirmation timeout: if you don't respond within 30 seconds, the agent auto-cancels

## Project Structure

```
src/
├── background/         # Service worker: agent loop, Gemini client, state machine
│   ├── agents/         # Agent modules (tool registry, structured data, product ID)
│   ├── agent.ts        # Main agent orchestration and ReAct loop
│   ├── gemini-client.ts# LLM integration with rate limiting
│   ├── state.ts        # Session state management
│   ├── messages.ts     # Message handling
│   └── zo-client.ts    # Additional AI client (Zo/backup)
├── content/            # Content script: DOM extraction, action execution
│   ├── action-executor.ts
│   ├── dom-extractor.ts
│   ├── overlay.ts      # Floating widget UI injection
│   ├── uniqlo-flow.ts  # Site-specific handler
│   └── screenshot.ts   # Page screenshot capture
├── widget/             # Svelte floating widget component (Widget.svelte)
├── voice/              # Speech processing
│   ├── assemblyai.ts   # Real-time STT
│   ├── webspeech.ts    # Fallback Web Speech API
│   ├── wake-detector.ts# "Phia buy" wake phrase detection
│   ├── tts.ts          # Text-to-speech
│   └── audio.ts        # Audio capture utilities
├── options/            # Settings page for API keys (Options.svelte)
├── shared/             # Types, constants, message types, safety guards
└── lib/                # Utility helpers (DOM, retry)

scripts/
└── generate-icons.js   # Icon generation script
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server with HMR |
| `npm run build` | Production build to `dist/` |
| `npm run check` | Run svelte-check type checking |
| `npm run preview` | Preview production build |

## Privacy

- API keys are stored locally in Chrome storage — never sent to any server besides the respective API providers.
- Audio is streamed to AssemblyAI for real-time transcription only — not recorded or stored.
- Page content (DOM snapshots) is sent to Google Gemini for shopping assistance.
- No telemetry, analytics, or personal data collection.

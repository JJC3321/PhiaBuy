# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

PhiaBuy is a Chrome Extension (Manifest V3) — a voice-activated AI shopping assistant. Users say "Phia buy" to trigger an agent that navigates shopping sites, finds items, adds to cart, and stops at checkout. It **never completes a purchase** without explicit user confirmation.

## Build & Development Commands

```bash
npm install          # Install dependencies
npm run build        # Production build → dist/
npm run dev          # Vite dev server with HMR (load dist/ in Chrome)
npm run check        # TypeScript/Svelte type checking via svelte-check
```

After building, load the `dist/` folder as an unpacked extension in `chrome://extensions/` with Developer mode enabled.

## Architecture

**Chrome Extension with 3 execution contexts:**

1. **Service Worker** (`src/background/`) — The brain. Runs the agent loop, manages session state, calls Gemini API. Entry: `src/background/index.ts`.
2. **Content Script** (`src/content/`) — Injected into every page. Handles DOM extraction, action execution (click/type/scroll), and the floating overlay widget. Entry: `src/content/index.ts`.
3. **Options Page** (`src/options/`) — Svelte-based settings page for API key configuration.

**Message passing** between contexts uses Chrome's `chrome.runtime.onMessage` / `sendMessage`. All message types are defined as discriminated unions in `src/shared/message-types.ts` (`SWToCSMessage` and `CSToSWMessage`).

### Agent System (`src/background/agents/`)

The agent uses a **ReAct (Reason-Act-Observe) loop** (`react-loop.ts`):
- Observes current page via DOM snapshots from the content script
- Sends snapshot + goal + history to Gemini, which returns a JSON action
- Executes the action via the content script, then loops

Key agent modules:
- `planner.ts` — Generates a TaskPlan with steps for the shopping goal
- `navigator.ts` — Executes individual navigation actions
- `comparator.ts` — Multi-site price comparison
- `site-discovery.ts` — Finds shopping sites via Gemini Search grounding
- `site-checker.ts` — Checks product availability/price on a specific site
- `product-identifier.ts` — Visual product identification using Gemini multimodal
- `tool-registry.ts` — Defines allowed agent actions and safety flags
- `context-loader.ts` — Assembles system prompts from `src/config/*.md` files

### LLM Integration (`src/background/gemini-client.ts`)

Three Gemini call variants: text-only, multimodal (with screenshot), and search-grounded. All share a rate limiter (13s between calls for free tier) and 429-aware retry logic.

### Safety Layer (`src/shared/safety.ts`)

Hardcoded blocklist of selectors and button text patterns that the agent must never click (e.g., "Place Order", "Buy Now"). The `tool-registry.ts` marks `confirm_purchase` as the only "dangerous" tool — it gates all add-to-cart actions behind user confirmation.

### Voice Pipeline (`src/voice/`)

- `assemblyai.ts` — Real-time STT via AssemblyAI WebSocket (Universal-3 Pro)
- `webspeech.ts` — Fallback STT using Web Speech API
- `wake-detector.ts` — Detects "Phia buy" wake phrase (with fuzzy variants in `constants.ts`)
- `tts.ts` / `audio.ts` — Text-to-speech and audio capture

### State Management (`src/background/state.ts`)

In-memory `SessionState` with persistence to `chrome.storage.session` (fallback to `chrome.storage.local`). State machine statuses: `idle → listening → processing → acting → confirming → done | error`.

## Key Conventions

- Path alias: `@/` maps to `src/` (configured in `vite.config.ts` and `tsconfig.json`)
- Agent prompts live in `src/config/` as markdown files: `SOUL.md` (personality), `AGENTS.md` (rules), `USER.md` (user preferences)
- DOM elements are referenced by integer `index` (ref ID) assigned during extraction, not CSS selectors
- The service worker uses a keepalive alarm (~24s interval) to survive MV3's 30s inactivity timeout
- All Gemini responses are requested as `application/json` MIME type (except search-grounded calls)

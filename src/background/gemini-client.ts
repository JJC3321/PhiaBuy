import type { AgentAction, DOMSnapshot } from '../shared/types';

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

// Rate limiting: wait at least 4 seconds between calls (free tier: 15 RPM)
let lastCallTime = 0;
const MIN_INTERVAL_MS = 4000;

interface GeminiResponse {
  action: AgentAction;
  reasoning?: string;
}

export interface VisualDetectionResult {
  found: boolean;
  x?: number;
  y?: number;
  confidence?: number;
  description?: string;
}

/**
 * Get the Gemini API key from storage.
 */
async function getApiKey(): Promise<string | null> {
  try {
    const result = await chrome.storage.local.get('phiabuy_api_keys');
    const apiKeys = result.phiabuy_api_keys as { gemini?: string } | undefined;
    return apiKeys?.gemini || null;
  } catch {
    return null;
  }
}

/**
 * Wait for rate limit.
 */
async function rateLimit(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastCallTime;
  if (elapsed < MIN_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_INTERVAL_MS - elapsed));
  }
  lastCallTime = Date.now();
}

/**
 * Call Gemini API to get the next action for shopping on Uniqlo.
 */
export async function getShoppingAction(
  snapshot: DOMSnapshot,
  goal: string,
  actionHistory: string[] = [],
  maxRetries = 3
): Promise<AgentAction> {
  const apiKey = await getApiKey();
  if (!apiKey) {
    throw new Error('Gemini API key not configured. Please add it in the extension options.');
  }

  await rateLimit();

  const systemPrompt = `You are a browser automation assistant helping users shop on Uniqlo (uniqlo.com).
Your job is to decide the next action to take based on the current page state.

GOAL: ${goal}

Available actions:
- navigate: Go to a URL
- click: Click an element by its index
- type: Type text into an input field
- scroll: Scroll up or down
- screenshot: Request a screenshot (use when visual info needed)
- done: Shopping task is complete
- wait: Wait briefly for page to load

RULES:
1. You will be started directly on a Uniqlo product page URL provided by Zo
2. Select size/color if required before adding to cart
3. Click "Add to Cart" button
4. Navigate to checkout when ready
5. NEVER click "Place Order", "Buy Now", or "Complete Purchase" buttons - stop at checkout review
6. Return ONLY valid JSON in this format: {"action": {"type": "click", "selector": "123"}}

DOM nodes are referenced by their "index" number. Look for the index in the node data.`;

  const historyContext = actionHistory.length > 0
    ? `\nPrevious actions:\n${actionHistory.slice(-10).join('\n')}`
    : '';

  const userPrompt = `Current page: ${snapshot.title} (${snapshot.url})

DOM Snapshot:
${JSON.stringify(snapshot.nodes, null, 2)}${historyContext}

What action should I take next? Return JSON only.`;

  const requestBody = {
    contents: [
      { role: 'user', parts: [{ text: systemPrompt }] },
      { role: 'model', parts: [{ text: 'Understood. I will help with Uniqlo shopping automation.' }] },
      { role: 'user', parts: [{ text: userPrompt }] },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 500,
      responseMimeType: 'application/json',
    },
  };

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      if (response.status === 429) {
        // Rate limited - wait longer and retry
        await new Promise((resolve) => setTimeout(resolve, 10000));
        continue;
      }

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Gemini API error ${response.status}: ${errorText}`);
      }

      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!text) {
        throw new Error('Empty response from Gemini API');
      }

      // Parse the JSON response
      let parsed: GeminiResponse;
      try {
        parsed = JSON.parse(text);
      } catch {
        // Try to extract JSON from markdown code blocks
        const match = text.match(/```json\n?([\s\S]*?)\n?```/);
        if (match) {
          parsed = JSON.parse(match[1]);
        } else {
          throw new Error('Invalid JSON response');
        }
      }

      if (!parsed.action || !parsed.action.type) {
        throw new Error('Invalid action format in response');
      }

      return parsed.action;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxRetries - 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
      }
    }
  }

  throw lastError || new Error('Failed to get action from Gemini');
}

/**
 * Use Gemini Vision API to find element coordinates from a screenshot.
 */
export async function findCoordinatesWithVision(
  screenshotDataUrl: string,
  targetDescription: string,
  maxRetries = 3
): Promise<VisualDetectionResult> {
  const apiKey = await getApiKey();
  if (!apiKey) {
    throw new Error('Gemini API key not configured. Please add it in the extension options.');
  }

  await rateLimit();

  const systemPrompt = `You are a browser automation assistant that can analyze screenshots to find UI elements.
Your task is to locate a specific element and return its center coordinates in pixels.

TARGET: ${targetDescription}

RULES:
1. Analyze the screenshot carefully
2. Find the center of the target element
3. Return coordinates relative to the top-left corner of the image
4. Coordinates should be in the format: {"found": true, "x": 123, "y": 456, "confidence": 0.95}
5. If the element is not found, return: {"found": false}
6. Confidence should be between 0.0 and 1.0
7. Return ONLY valid JSON`;

  // Convert data URL to base64 content for Gemini
  const base64Data = screenshotDataUrl.split(',')[1];

  const requestBody = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: systemPrompt },
          {
            inline_data: {
              mime_type: 'image/jpeg',
              data: base64Data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 500,
      responseMimeType: 'application/json',
    },
  };

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      if (response.status === 429) {
        await new Promise((resolve) => setTimeout(resolve, 10000));
        continue;
      }

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Gemini API error ${response.status}: ${errorText}`);
      }

      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!text) {
        throw new Error('Empty response from Gemini API');
      }

      // Parse the JSON response
      let parsed: VisualDetectionResult;
      try {
        parsed = JSON.parse(text);
      } catch {
        const match = text.match(/```json\n?([\s\S]*?)\n?```/);
        if (match) {
          parsed = JSON.parse(match[1]);
        } else {
          throw new Error('Invalid JSON response');
        }
      }

      return parsed;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxRetries - 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
      }
    }
  }

  throw lastError || new Error('Failed to get visual detection from Gemini');
}

/**
 * Request a DOM snapshot from the content script.
 */
export async function requestDOMSnapshot(tabId: number, frameId?: number): Promise<DOMSnapshot> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('DOM snapshot request timed out'));
    }, 15000);

    const options = frameId !== undefined ? { frameId } : {};
    chrome.tabs.sendMessage(tabId, { type: 'REQUEST_DOM_SNAPSHOT' }, options, (response) => {
      clearTimeout(timeout);
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (response?.type === 'DOM_SNAPSHOT' && response.snapshot) {
        resolve(response.snapshot);
      } else {
        reject(new Error('Invalid DOM snapshot response'));
      }
    });
  });
}

/**
 * Execute an action on the content script.
 */
export async function executeActionOnTab(tabId: number, action: AgentAction, frameId?: number): Promise<{ success: boolean; detail: string }> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('Action execution timed out'));
    }, 30000);

    const options = frameId !== undefined ? { frameId } : {};
    chrome.tabs.sendMessage(tabId, { type: 'EXECUTE_ACTION', action }, options, (response) => {
      clearTimeout(timeout);
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (response?.type === 'ACTION_RESULT') {
        resolve({ success: response.success, detail: response.detail });
      } else {
        reject(new Error('Invalid action result response'));
      }
    });
  });
}

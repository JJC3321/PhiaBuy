import {
  STORAGE_KEY_API_KEYS,
  ZO_API_BASE,
  ZO_CHECKOUT_URL_DEFAULT,
  ZO_CONFIRM_URL_DEFAULT,
  ZO_UNIQLO_SEARCH_URL_DEFAULT,
} from '../shared/constants';
import type { ZoAnalyzeResponse, ZoJobResult } from '../shared/types';

export interface ZoCheckoutResult {
  checkoutUrl: string | null;
  sessionId: string | null;
  screenshot: string | null; // data URL or https URL
}

export interface ZoConfirmResult {
  success: boolean;
  orderId?: string;
  message?: string;
}

// ── Session Abort Controller ──

let sessionAbort: AbortController | null = null;

export function createSessionAbort(): AbortController {
  sessionAbort = new AbortController();
  return sessionAbort;
}

export function abortSession(): void {
  if (sessionAbort) {
    sessionAbort.abort();
    sessionAbort = null;
  }
}

export function getSessionSignal(): AbortSignal | undefined {
  return sessionAbort?.signal;
}

// ── Health Check ──

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${ZO_API_BASE}/api/shop-agent/health`);
    return res.ok;
  } catch {
    return false;
  }
}

// ── Analyze (start a shopping job) ──

export async function analyzeProduct(
  imageUrl: string,
  context: string,
  storePreference = 'auto'
): Promise<ZoAnalyzeResponse> {
  const signal = getSessionSignal();

  const res = await fetch(`${ZO_API_BASE}/api/shop-agent/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image_url: imageUrl,
      context,
      store_preference: storePreference,
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Zo analyze error ${res.status}: ${errText}`);
  }

  return await res.json() as ZoAnalyzeResponse;
}

// ── Poll Job Status ──

export async function pollJobStatus(jobId: string): Promise<ZoJobResult> {
  const signal = getSessionSignal();

  const res = await fetch(
    `${ZO_API_BASE}/api/shop-agent/status?job_id=${encodeURIComponent(jobId)}`,
    { signal }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Zo status error ${res.status}: ${errText}`);
  }

  const text = await res.text();
  try {
    return JSON.parse(text) as ZoJobResult;
  } catch (parseErr) {
    throw new Error(`Zo status JSON parse error: ${parseErr instanceof Error ? parseErr.message : 'unknown error'}. Response: ${text.slice(0, 200)}`);
  }
}

/**
 * Poll until the job completes or fails.
 * Calls onStatusUpdate with each poll result for progress updates.
 */
export async function waitForJob(
  jobId: string,
  onStatusUpdate?: (job: ZoJobResult) => void,
  pollIntervalMs = 2000,
  maxWaitMs = 5 * 60 * 1000
): Promise<ZoJobResult> {
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitMs) {
    // Check if session was cancelled
    if (sessionAbort?.signal.aborted) {
      throw new Error('Session cancelled');
    }

    let job: ZoJobResult;
    try {
      job = await pollJobStatus(jobId);
    } catch (pollErr) {
      // Log but continue polling - transient errors (500s, JSON parse errors)
      // should not kill the entire job
      console.warn(`[PhiaBuy Agent] Poll error for job ${jobId}:`, pollErr);
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      continue;
    }
    onStatusUpdate?.(job);

    if (job.status === 'completed') {
      return job;
    }
    if (job.status === 'failed') {
      throw new Error(job.error || 'Zo shopping job failed');
    }

    // Still processing — wait and poll again
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error('Zo shopping job timed out');
}

// ── Uniqlo Prompt → Product URL (via jjc.zo.space) ──

async function getZoUniqloSearchUrl(): Promise<string> {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY_API_KEYS);
    const keys = result[STORAGE_KEY_API_KEYS] as { zoUniqloSearchUrl?: string } | undefined;
    const configured = keys?.zoUniqloSearchUrl?.trim();
    return configured || ZO_UNIQLO_SEARCH_URL_DEFAULT;
  } catch {
    return ZO_UNIQLO_SEARCH_URL_DEFAULT;
  }
}

function extractProductUrl(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const candidates = [
    obj.uniqlo_url,
    obj.iframe_url,
    obj.product_url,
    obj.productUrl,
    obj.url,
    (obj.product as Record<string, unknown> | undefined)?.url,
    (obj.result as Record<string, unknown> | undefined)?.product_url,
    (obj.data as Record<string, unknown> | undefined)?.product_url,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.startsWith('http')) return c;
  }
  return null;
}

/**
 * Send a voice-to-text prompt to the configured Zo uniqlo-search endpoint
 * and return the product URL it recommends.
 */
export async function uniqloSearchViaZo(prompt: string): Promise<string | null> {
  const endpoint = await getZoUniqloSearchUrl();
  const signal = getSessionSignal();

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Zo uniqlo-search error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const payload = await res.json();
  return extractProductUrl(payload);
}

// ── Checkout via Playwright on Zo ──

async function getZoCheckoutUrl(): Promise<string> {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY_API_KEYS);
    const keys = result[STORAGE_KEY_API_KEYS] as { zoCheckoutUrl?: string } | undefined;
    const configured = keys?.zoCheckoutUrl?.trim();
    return configured || ZO_CHECKOUT_URL_DEFAULT;
  } catch {
    return ZO_CHECKOUT_URL_DEFAULT;
  }
}

function pickString(obj: Record<string, unknown>, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.length > 0) return v;
  }
  return null;
}

function parseCheckoutResult(payload: unknown): ZoCheckoutResult {
  console.log('[PhiaBuy ZoClient] parseCheckoutResult raw payload:', JSON.stringify(payload, null, 2));
  if (!payload || typeof payload !== 'object') {
    console.log('[PhiaBuy ZoClient] Payload is null or not an object');
    return { checkoutUrl: null, sessionId: null, screenshot: null };
  }
  const obj = payload as Record<string, unknown>;
  const nested = (obj.result ?? obj.data) as Record<string, unknown> | undefined;
  console.log('[PhiaBuy ZoClient] Parsed nested:', nested);
  console.log('[PhiaBuy ZoClient] Looking for screenshot in fields:', Object.keys(obj));

  const checkoutUrl =
    pickString(obj, 'checkout_url', 'checkoutUrl', 'url') ??
    (nested ? pickString(nested, 'checkout_url', 'checkoutUrl', 'url') : null);
  const sessionId =
    pickString(obj, 'session_id', 'sessionId') ??
    (nested ? pickString(nested, 'session_id', 'sessionId') : null);
  const screenshot =
    pickString(obj, 'screenshot', 'screenshot_url', 'screenshotUrl', 'screenshot_b64', 'screenshotB64') ??
    (nested ? pickString(nested, 'screenshot', 'screenshot_url', 'screenshotUrl', 'screenshot_b64', 'screenshotB64') : null);

  // Convert raw base64 (no data-URL prefix) to a data URL so the <img> tag can render it
  const normalizedScreenshot = screenshot && !/^(https?:|data:)/i.test(screenshot)
    ? `data:image/png;base64,${screenshot}`
    : screenshot;

  const result = {
    checkoutUrl: checkoutUrl && /^https?:/i.test(checkoutUrl) ? checkoutUrl : null,
    sessionId,
    screenshot: normalizedScreenshot,
  };
  console.log('[PhiaBuy ZoClient] parseCheckoutResult result:', {
    checkoutUrl: result.checkoutUrl,
    sessionId: result.sessionId,
    hasScreenshot: !!result.screenshot,
    screenshotType: result.screenshot?.startsWith('data:') ? 'data-url' : result.screenshot?.startsWith('http') ? 'http-url' : 'other',
  });
  return result;
}

/**
 * Send a product URL to the Zo-hosted Playwright checkout endpoint.
 * Zo adds the item to cart server-side and returns:
 *  - checkoutUrl: the URL of the checkout review page (informational)
 *  - sessionId: opaque id needed to complete the order via confirmPurchaseViaZo
 *  - screenshot: data URL or https URL of the checkout page rendered by Playwright
 */
export async function checkoutViaZo(productUrl: string): Promise<ZoCheckoutResult> {
  const endpoint = await getZoCheckoutUrl();
  const signal = getSessionSignal();

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ product_url: productUrl }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Zo checkout error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const payload = await res.json();
  return parseCheckoutResult(payload);
}

// ── Final Confirmation (place order) ──

async function getZoConfirmUrl(): Promise<string> {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY_API_KEYS);
    const keys = result[STORAGE_KEY_API_KEYS] as { zoConfirmUrl?: string } | undefined;
    const configured = keys?.zoConfirmUrl?.trim();
    return configured || ZO_CONFIRM_URL_DEFAULT;
  } catch {
    return ZO_CONFIRM_URL_DEFAULT;
  }
}

/**
 * Tell Zo's Playwright session to place the order. The session_id comes from
 * the prior checkoutViaZo() call.
 *
 * DANGER: this triggers an actual purchase on Zo's side. Callers must only
 * invoke this after an explicit voice confirmation from the user.
 */
export async function confirmPurchaseViaZo(sessionId: string): Promise<ZoConfirmResult> {
  const endpoint = await getZoConfirmUrl();
  const signal = getSessionSignal();

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Zo confirm error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const payload = await res.json() as Record<string, unknown>;
  return {
    success: payload.success !== false,
    orderId: typeof payload.order_id === 'string' ? payload.order_id : undefined,
    message: typeof payload.message === 'string' ? payload.message : undefined,
  };
}

// ── Continue Checkout ──

export async function continueCheckout(jobId: string): Promise<unknown> {
  const signal = getSessionSignal();

  const res = await fetch(`${ZO_API_BASE}/api/shop-agent/continue-checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ job_id: jobId }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Zo checkout error ${res.status}: ${errText}`);
  }

  return await res.json();
}

import Widget from '../widget/Widget.svelte';
import type { SessionState } from '../shared/types';

let widgetInstance: Widget | null = null;
let shadowRoot: ShadowRoot | null = null;
let overlayVisible = false;
let hostElement: HTMLDivElement | null = null;
let isMounting = false;

/**
 * Check if running inside an iframe. Overlay should only be created in top frame.
 */
function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true; // Cross-origin iframe
  }
}

/**
 * Mount the PhiaBuy full-page glassmorphism overlay into the page via Shadow DOM.
 * Starts hidden — shown via toggleWidget().
 */
export function mountWidget(): void {
  // Guard: overlay only runs in top frame, never in iframes
  if (isInIframe()) {
    console.log('[PhiaBuy] mountWidget skipped: running inside iframe');
    return;
  }

  // Guard against concurrent mounting
  if (isMounting) return;

  // Remove stale element from previous extension context (e.g. after rebuild/reload)
  const existing = document.getElementById('phiabuy-widget-root');
  if (existing) {
    if (hostElement && existing === hostElement) return; // Already mounted in this context
    existing.remove(); // Stale element from previous context
  }

  isMounting = true;

  const host = document.createElement('div');
  host.id = 'phiabuy-widget-root';
  host.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: 2147483647; pointer-events: none; display: none; margin: 0; padding: 0; border: none; background: none; font-size: 14px;';
  document.body.appendChild(host);
  hostElement = host;

  shadowRoot = host.attachShadow({ mode: 'closed' });

  // Inject styles into shadow DOM
  const style = document.createElement('style');
  style.textContent = getWidgetStyles();
  shadowRoot.appendChild(style);

  // Mount container
  const container = document.createElement('div');
  container.id = 'phiabuy-container';
  shadowRoot.appendChild(container);

  widgetInstance = new Widget({
    target: container,
  });

  isMounting = false;
  console.log('[PhiaBuy] Overlay mounted');
}

/**
 * Toggle the overlay on/off.
 */
export function toggleWidget(): void {
  // Guard: overlay only runs in top frame
  if (isInIframe()) {
    return;
  }

  if (!hostElement || !widgetInstance) {
    mountWidget();
  }
  overlayVisible = !overlayVisible;
  console.log('[PhiaBuy] Toggle overlay:', overlayVisible);
  if (hostElement) {
    hostElement.style.display = overlayVisible ? 'block' : 'none';
    hostElement.style.pointerEvents = overlayVisible ? 'auto' : 'none';
  }
  if (widgetInstance) {
    widgetInstance.$set({ visible: overlayVisible });
  }
}

/**
 * Show the overlay without toggling (idempotent).
 */
export function showOverlay(): void {
  // Guard: overlay only runs in top frame
  if (isInIframe()) {
    console.log('[PhiaBuy] showOverlay skipped: running inside iframe');
    return;
  }

  // Already visible, nothing to do
  if (overlayVisible) return;

  // Mount if needed - but skip if currently mounting (it will be shown when mount completes)
  if (!hostElement || !widgetInstance) {
    if (isMounting) return; // Will be shown once mount completes
    mountWidget();
  }

  // Double-check after potential mount
  if (hostElement && widgetInstance) {
    overlayVisible = true;
    hostElement.style.display = 'block';
    hostElement.style.pointerEvents = 'auto';
    widgetInstance.$set({ visible: true });
  }
}

/**
 * Update the widget state.
 * Auto-shows the overlay when the session is active (non-idle status).
 */
export function updateWidget(state: Partial<SessionState>): void {
  // Guard: overlay only runs in top frame
  if (isInIframe()) {
    return;
  }

  if (widgetInstance) {
    widgetInstance.$set(state);
  }
  // Auto-show overlay if session is active after navigation
  if (state.status && state.status !== 'idle') {
    showOverlay();
  }
}

/**
 * Unmount the widget.
 */
export function unmountWidget(): void {
  if (widgetInstance) {
    widgetInstance.$destroy();
    widgetInstance = null;
  }
  const host = document.getElementById('phiabuy-widget-root');
  if (host) host.remove();
  shadowRoot = null;
  hostElement = null;
  overlayVisible = false;
}

function getWidgetStyles(): string {
  return `
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    /* ── Full-page overlay backdrop ── */
    #phiabuy-container {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 14px;
      line-height: 1.5;
      color: #fff;
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      z-index: 2147483647;
      pointer-events: auto;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(0, 0, 0, 0.1);
    }

    /* ── Glass panel (centered) ── */
    .phiabuy-overlay {
      position: relative;
      width: 520px;
      max-width: 92vw;
      max-height: 85vh;
      display: flex;
      flex-direction: column;
      background: rgba(255, 255, 255, 0.06);
      -webkit-backdrop-filter: blur(24px) saturate(1.2);
      backdrop-filter: blur(24px) saturate(1.2);
      border-radius: 24px;
      border: 1px solid rgba(255, 255, 255, 0.15);
      box-shadow:
        0 8px 32px rgba(0, 0, 0, 0.12),
        inset 0 1px 0 rgba(255, 255, 255, 0.08);
      animation: overlayIn 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      overflow: hidden;
      transition: width 0.3s ease, height 0.3s ease, max-width 0.3s ease, max-height 0.3s ease;
    }

    /* ── Expanded panel when iframe is active ── */
    .phiabuy-overlay.iframe-active {
      width: 95vw;
      max-width: 1400px;
      height: 92vh;
      max-height: 92vh;
      display: flex;
      flex-direction: column;
    }

    /* ── Iframe container ── */
    .iframe-container {
      flex: 1 1 auto;
      min-height: 0;
      height: 100%;
      border-radius: 12px;
      overflow: hidden;
      background: #fff;
      position: relative;
    }

    .store-iframe {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      border: none;
      display: block;
    }

    .checkout-screenshot {
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #fff;
      display: block;
    }

    .panel-body.has-iframe {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
      height: 100%;
      padding: 0;
      overflow: hidden;
      position: relative;
    }

    /* ── Status bar overlay when iframe is active ── */
    .iframe-status-bar {
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      padding: 10px 16px;
      background: rgba(0, 0, 0, 0.75);
      -webkit-backdrop-filter: blur(8px);
      backdrop-filter: blur(8px);
      color: #fff;
      font-size: 13px;
      display: flex;
      align-items: center;
      gap: 10px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      z-index: 10;
    }

    .iframe-status-bar .spinner {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      border-top-color: #fff;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    .iframe-status-bar .step-text {
      margin-left: auto;
      opacity: 0.85;
      font-size: 12px;
      max-width: 50%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .iframe-status-bar .error-text {
      color: #ff6b6b;
    }

    @keyframes overlayIn {
      from { opacity: 0; transform: scale(0.95) translateY(12px); }
      to   { opacity: 1; transform: scale(1) translateY(0); }
    }

    /* ── Header ── */
    .panel-header {
      padding: 16px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }

    .panel-header h3 {
      font-size: 16px;
      font-weight: 600;
      letter-spacing: 0.03em;
      color: rgba(255, 255, 255, 0.95);
    }

    .close-btn {
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.15);
      color: rgba(255, 255, 255, 0.7);
      cursor: pointer;
      padding: 6px;
      border-radius: 8px;
      transition: all 0.15s ease;
    }

    .close-btn:hover {
      background: rgba(255, 255, 255, 0.2);
      color: rgba(255, 255, 255, 0.95);
    }

    /* ── Body ── */
    .panel-body {
      padding: 20px;
      flex: 1;
      overflow-y: auto;
      min-height: 120px;
    }

    .status-text {
      font-size: 15px;
      color: rgba(255, 255, 255, 0.7);
      margin-bottom: 8px;
      display: flex;
      align-items: center;
    }

    .step-text {
      font-size: 15px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.9);
      margin-bottom: 16px;
    }

    /* ── Idle / prompt area ── */
    .idle-prompt {
      text-align: center;
      padding: 40px 20px;
    }

    .idle-prompt .prompt-icon {
      width: 48px;
      height: 48px;
      margin-bottom: 16px;
      color: rgba(255, 255, 255, 0.6);
    }

    .idle-prompt p {
      color: rgba(255, 255, 255, 0.6);
      font-size: 15px;
      margin-bottom: 20px;
    }

    .mic-button {
      width: 64px;
      height: 64px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.05);
      -webkit-backdrop-filter: blur(12px);
      backdrop-filter: blur(12px);
      color: rgba(255, 255, 255, 0.9);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s ease;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1);
    }

    .mic-button:hover {
      background: rgba(255, 255, 255, 0.25);
      transform: scale(1.05);
    }

    .mic-button.listening {
      animation: pulse 1.5s ease-in-out infinite;
      border-color: rgba(239, 68, 68, 0.5);
      box-shadow: 0 0 24px rgba(239, 68, 68, 0.2);
    }

    @keyframes pulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.06); }
    }

    .mic-icon {
      width: 28px;
      height: 28px;
    }

    /* ── Action log ── */
    .action-log {
      list-style: none;
      font-size: 13px;
      max-height: 200px;
      overflow-y: auto;
      margin-top: 12px;
    }

    .action-log li {
      padding: 6px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      color: rgba(255, 255, 255, 0.65);
    }

    .action-log li.failed {
      color: #fca5a5;
    }

    .action-log li .time {
      color: rgba(255, 255, 255, 0.4);
      font-size: 11px;
      margin-right: 6px;
    }

    /* ── Cart items ── */
    .cart-section {
      margin-top: 16px;
    }

    .cart-title {
      font-size: 12px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.5);
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin-bottom: 10px;
    }

    .cart-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      margin-bottom: 8px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 12px;
    }

    .cart-item-name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 14px;
      color: rgba(255, 255, 255, 0.9);
    }

    .cart-item-price {
      margin-left: 12px;
      font-weight: 600;
      font-size: 14px;
      color: rgba(255, 255, 255, 0.95);
      white-space: nowrap;
    }

    .cart-item-qty {
      margin-left: 8px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.5);
    }

    /* ── Comparison card ── */
    .comparison-card {
      margin-top: 16px;
      padding: 14px 16px;
      background: rgba(255, 255, 255, 0.05);
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.1);
    }

    .comparison-title {
      font-size: 12px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.5);
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin-bottom: 10px;
    }

    .comparison-list {
      list-style: none;
    }

    .comparison-item {
      display: flex;
      align-items: center;
      padding: 6px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 14px;
      color: rgba(255, 255, 255, 0.7);
    }

    .comparison-item:last-child {
      border-bottom: none;
    }

    .comparison-item.winner {
      color: #86efac;
      font-weight: 600;
    }

    .comparison-item.error-item {
      color: rgba(255, 255, 255, 0.35);
      text-decoration: line-through;
    }

    .site-name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .site-price {
      margin-left: 8px;
      font-weight: 500;
      white-space: nowrap;
    }

    .winner-badge {
      margin-left: 6px;
      background: rgba(134, 239, 172, 0.2);
      color: #86efac;
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 6px;
      white-space: nowrap;
      border: 1px solid rgba(134, 239, 172, 0.3);
    }

    /* ── Confirm / action footer ── */
    .confirm-section {
      padding: 16px 20px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }

    .confirm-section p {
      font-size: 14px;
      margin-bottom: 10px;
      color: rgba(255, 255, 255, 0.65);
    }

    .confirm-buttons {
      display: flex;
      gap: 10px;
    }

    .btn {
      padding: 10px 20px;
      border-radius: 12px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s ease;
      background: rgba(255, 255, 255, 0.08);
      color: rgba(255, 255, 255, 0.85);
    }

    .btn:hover {
      background: rgba(255, 255, 255, 0.2);
    }

    .btn-confirm {
      background: rgba(134, 239, 172, 0.1);
      border-color: rgba(134, 239, 172, 0.3);
      color: #86efac;
      flex: 1;
    }

    .btn-confirm:hover {
      background: rgba(134, 239, 172, 0.15);
    }

    .btn-cancel {
      flex: 1;
    }

    /* ── Spinner ── */
    .spinner {
      width: 20px;
      height: 20px;
      border: 2px solid rgba(255, 255, 255, 0.15);
      border-top-color: rgba(255, 255, 255, 0.7);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      display: inline-block;
      vertical-align: middle;
      margin-right: 8px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* ── Error ── */
    .error-text {
      color: #fca5a5;
      font-size: 14px;
      padding: 12px 16px;
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.15);
      border-radius: 12px;
    }
  `;
}

import type { SWToCSMessage } from '../shared/message-types';
import type { SessionState } from '../shared/types';
import { extractDOMSnapshot } from './dom-extractor';
import { executeAction } from './action-executor';
import { updateWidget, toggleWidget } from './overlay';
import { speak, stop as stopTTS } from '../voice/tts';
import {
  pickFirstProduct, selectFirstSize, addToCart, clickViewCart, clickCheckout,
} from './uniqlo-flow';

/**
 * Handle messages from the service worker.
 */
export function handleServiceWorkerMessage(
  message: SWToCSMessage,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
): boolean {
  switch (message.type) {
    case 'EXECUTE_ACTION': {
      executeAction(message.action).then((result) => {
        sendResponse(result);
      }).catch((error) => {
        sendResponse({
          success: false,
          detail: error instanceof Error ? error.message : 'Action failed',
        });
      });
      return true; // async response
    }

    case 'UPDATE_WIDGET': {
      updateWidget(message.state);
      sendResponse({ ok: true });
      return false;
    }

    case 'REQUEST_DOM_SNAPSHOT': {
      const snapshot = extractDOMSnapshot();
      sendResponse({ type: 'DOM_SNAPSHOT', snapshot });
      return false;
    }

    case 'REQUEST_SCREENSHOT': {
      // Screenshots must be taken by the service worker
      // Content script just acknowledges the request
      sendResponse({ ok: true });
      return false;
    }

    case 'SPEAK': {
      speak(message.text);
      sendResponse({ ok: true });
      return false;
    }

    case 'START_LISTENING': {
      // Dispatch a custom event that the widget listens for
      window.dispatchEvent(new CustomEvent('phiabuy-start-listening'));
      sendResponse({ ok: true });
      return false;
    }

    case 'STOP_LISTENING': {
      window.dispatchEvent(new CustomEvent('phiabuy-stop-listening'));
      sendResponse({ ok: true });
      return false;
    }

    case 'TOGGLE_OVERLAY': {
      toggleWidget();
      sendResponse({ ok: true });
      return false;
    }

    case 'LOAD_IFRAME': {
      updateWidget({ iframeUrl: message.url });
      sendResponse({ ok: true });
      return false;
    }

    case 'STOP_SESSION': {
      // Stop TTS and dispatch event so the widget cleans up voice resources
      stopTTS();
      window.dispatchEvent(new CustomEvent('phiabuy-stop-session'));
      sendResponse({ ok: true });
      return false;
    }

    case 'RUN_UNIQLO_STEP': {
      const run = async () => {
        switch (message.step) {
          case 'pick_product': return pickFirstProduct();
          case 'select_size': return selectFirstSize();
          case 'add_to_cart': return addToCart();
          case 'click_view_cart': return clickViewCart();
          case 'click_checkout': return clickCheckout();
          default: return { success: false, detail: `Unknown step: ${(message as { step: string }).step}` };
        }
      };
      run().then((r) => {
        sendResponse({ type: 'ACTION_RESULT', success: r.success, detail: r.detail });
      }).catch((err) => {
        sendResponse({
          type: 'ACTION_RESULT',
          success: false,
          detail: err instanceof Error ? err.message : 'Uniqlo step failed',
        });
      });
      return true; // async
    }

    default: {
      console.warn('[PhiaBuy CS] Unknown message:', (message as { type: string }).type);
      sendResponse({ ok: false });
      return false;
    }
  }
}

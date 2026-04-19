import type { SWToCSMessage } from '../shared/message-types';
import type { SessionState } from '../shared/types';
import { extractDOMSnapshot } from './dom-extractor';
import { executeAction } from './action-executor';
import { updateWidget, toggleWidget } from './overlay';
import { speak, stop as stopTTS } from '../voice/tts';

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
      console.log('[PhiaBuy CS] UPDATE_WIDGET received:', {
        status: message.state.status,
        hasExtensionImageUrl: !!message.state.extensionImageUrl,
        extensionImageUrl: message.state.extensionImageUrl,
      });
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


    case 'STOP_SESSION': {
      // Stop TTS and dispatch event so the widget cleans up voice resources
      stopTTS();
      window.dispatchEvent(new CustomEvent('phiabuy-stop-session'));
      sendResponse({ ok: true });
      return false;
    }

    default: {
      console.warn('[PhiaBuy CS] Unknown message:', (message as { type: string }).type);
      sendResponse({ ok: false });
      return false;
    }
  }
}

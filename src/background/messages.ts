import type { CSToSWMessage, VisualDetectionResponse } from '../shared/message-types';
import { startSession, handleConfirmation, cancelSession, setActiveTab } from './agent';
import { getState, setStatus, isSessionTimedOut, resetState } from './state';
import { findCoordinatesWithVision } from './gemini-client';

/**
 * Safely send a message to a tab, handling cases where the extension context
 * is invalidated or the tab is no longer available.
 */
function safeSendMessageTab(tabId: number, message: unknown): void {
  try {
    if (!chrome.runtime?.id) {
      console.warn('[PhiaBuy BG] Extension context invalidated, cannot send message to tab');
      return;
    }
    chrome.tabs.sendMessage(tabId, message, () => {
      if (chrome.runtime.lastError) {
        // Tab may not have content script loaded - this is expected in some cases
        console.log('[PhiaBuy BG] Tab message failed:', chrome.runtime.lastError.message);
      }
    });
  } catch (e) {
    console.warn('[PhiaBuy BG] Failed to send message to tab:', e);
  }
}

/**
 * Handle messages from content scripts.
 */
export function handleContentMessage(
  message: CSToSWMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
): boolean {
  const tabId = sender.tab?.id;
  if (tabId) setActiveTab(tabId);

  // Check for session timeout
  if (isSessionTimedOut() && getState().status !== 'idle') {
    resetState();
  }

  switch (message.type) {
    case 'WIDGET_READY': {
      sendResponse({ state: getState() });
      return false;
    }

    case 'MIC_ACTIVATED': {
      console.log('[PhiaBuy] Mic activated — ready for command');
      if (getState().status === 'idle') {
        setStatus('listening');
        if (tabId) {
          safeSendMessageTab(tabId, {
            type: 'UPDATE_WIDGET',
            state: getState(),
          });
        }
      }
      sendResponse({ ok: true });
      return false;
    }

    case 'USER_COMMAND': {
      console.log('[PhiaBuy] User command:', message.transcript);
      // Start the shopping session asynchronously
      startSession(message.transcript);
      sendResponse({ ok: true });
      return false;
    }

    case 'USER_CONFIRM': {
      console.log('[PhiaBuy] User confirm:', message.confirmed);
      handleConfirmation(message.confirmed);
      sendResponse({ ok: true });
      return false;
    }

    case 'USER_CANCEL': {
      console.log('[PhiaBuy] User cancel');
      cancelSession();
      sendResponse({ ok: true });
      return false;
    }

    case 'ACTION_RESULT': {
      // Handled inline in agent.ts via sendMessage callback
      sendResponse({ ok: true });
      return false;
    }

    case 'DOM_SNAPSHOT': {
      // Handled inline in agent.ts via sendMessage callback
      sendResponse({ ok: true });
      return false;
    }

    case 'SCREENSHOT': {
      // Handled inline in agent.ts via sendMessage callback
      sendResponse({ ok: true });
      return false;
    }

    case 'CAPTURE_SCREENSHOT': {
      // Capture the visible tab and return the data URL
      if (tabId) {
        chrome.tabs.captureVisibleTab({ format: 'jpeg', quality: 80 }, (dataUrl) => {
          if (chrome.runtime.lastError) {
            sendResponse({ success: false, error: chrome.runtime.lastError.message });
          } else {
            sendResponse({ success: true, dataUrl });
          }
        });
        return true; // Keep channel open for async response
      } else {
        sendResponse({ success: false, error: 'No active tab' });
        return false;
      }
    }

    case 'VISUAL_DETECTION': {
      // Handle visual detection request using Gemini Vision
      const visualMsg = message as { screenshot: string; target: string };
      (async () => {
        try {
          const result = await findCoordinatesWithVision(visualMsg.screenshot, visualMsg.target);
          const response: VisualDetectionResponse = {
            success: true,
            found: result.found,
            x: result.x,
            y: result.y,
            confidence: result.confidence,
          };
          sendResponse(response);
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          console.error('[PhiaBuy BG] Visual detection error:', errorMsg);
          const response: VisualDetectionResponse = {
            success: false,
            error: errorMsg,
          };
          sendResponse(response);
        }
      })();
      return true; // Keep channel open for async response
    }

    default: {
      console.warn('[PhiaBuy] Unknown message type:', (message as { type: string }).type);
      sendResponse({ ok: false });
      return false;
    }
  }
}

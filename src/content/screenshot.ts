/**
 * Request a screenshot via the service worker (only SW has chrome.tabs.captureVisibleTab).
 */
export async function requestScreenshot(): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'REQUEST_SCREENSHOT' }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (response?.dataUrl) {
        resolve(response.dataUrl);
      } else {
        reject(new Error('Failed to capture screenshot'));
      }
    });
  });
}

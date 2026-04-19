<script lang="ts">
  import { onMount } from 'svelte';

  const DEFAULT_ZO_UNIQLO_SEARCH_URL = 'https://jjc.zo.space/api/shop-agent/uniqlo-search';

  let geminiKey = '';
  let zoUniqloSearchUrl = DEFAULT_ZO_UNIQLO_SEARCH_URL;
  let saveStatus: 'idle' | 'saved' | 'error' = 'idle';
  let zoSaveStatus: 'idle' | 'saved' | 'error' = 'idle';

  const STORAGE_KEY = 'phiabuy_api_keys';

  onMount(async () => {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      const keys = result[STORAGE_KEY] as
        | { gemini?: string; zoUniqloSearchUrl?: string }
        | undefined;
      if (keys?.gemini) {
        geminiKey = keys.gemini;
      }
      if (keys?.zoUniqloSearchUrl) {
        zoUniqloSearchUrl = keys.zoUniqloSearchUrl;
      }
    } catch (e) {
      console.error('Failed to load settings:', e);
    }
  });

  async function updateKeys(patch: Record<string, string>) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const existing = (result[STORAGE_KEY] as Record<string, string> | undefined) ?? {};
    await chrome.storage.local.set({
      [STORAGE_KEY]: { ...existing, ...patch },
    });
  }

  async function saveKey() {
    try {
      await updateKeys({ gemini: geminiKey.trim() });
      saveStatus = 'saved';
      setTimeout(() => saveStatus = 'idle', 2000);
    } catch (e) {
      console.error('Failed to save API key:', e);
      saveStatus = 'error';
    }
  }

  async function saveZoUrl() {
    try {
      const trimmed = zoUniqloSearchUrl.trim() || DEFAULT_ZO_UNIQLO_SEARCH_URL;
      zoUniqloSearchUrl = trimmed;
      await updateKeys({ zoUniqloSearchUrl: trimmed });
      zoSaveStatus = 'saved';
      setTimeout(() => zoSaveStatus = 'idle', 2000);
    } catch (e) {
      console.error('Failed to save Zo URL:', e);
      zoSaveStatus = 'error';
    }
  }
</script>

<main>
  <div class="container">
    <div class="header">
      <h1>PhiaBuy Settings</h1>
      <p class="subtitle">Voice-powered AI shopping assistant</p>
    </div>

    <div class="api-section">
      <h2>Gemini API Key</h2>
      <p>PhiaBuy uses Google's Gemini AI to automate shopping on Uniqlo.</p>
      <div class="input-group">
        <input
          type="password"
          placeholder="Enter your Gemini API key"
          bind:value={geminiKey}
          class="api-input"
        />
        <button on:click={saveKey} class="save-btn">
          {saveStatus === 'saved' ? 'Saved!' : saveStatus === 'error' ? 'Error' : 'Save'}
        </button>
      </div>
      <p class="hint">
        Get your API key from <a href="https://aistudio.google.com/app/apikey" target="_blank">Google AI Studio</a>
      </p>
    </div>

    <div class="api-section">
      <h2>Zo Uniqlo Search API</h2>
      <p>Endpoint that turns your voice prompt into a Uniqlo product URL.</p>
      <div class="input-group">
        <input
          type="text"
          placeholder={DEFAULT_ZO_UNIQLO_SEARCH_URL}
          bind:value={zoUniqloSearchUrl}
          class="api-input"
        />
        <button on:click={saveZoUrl} class="save-btn">
          {zoSaveStatus === 'saved' ? 'Saved!' : zoSaveStatus === 'error' ? 'Error' : 'Save'}
        </button>
      </div>
      <p class="hint">
        POST <code>{'{ prompt }'}</code> → receives <code>{'{ product_url }'}</code>. Leave blank to use the default.
      </p>
    </div>

    <div class="info-section">
      <h2>How to use PhiaBuy</h2>
      <ol>
        <li>Click the PhiaBuy mic icon on any webpage</li>
        <li>Say <strong>"Phia buy"</strong> followed by what you want to purchase</li>
        <li>PhiaBuy navigates to Uniqlo, searches for your item, and adds it to cart</li>
        <li>Review and confirm before proceeding to checkout</li>
        <li>Complete the final payment yourself — PhiaBuy never auto-purchases</li>
      </ol>
    </div>

    <div class="privacy-section">
      <h2>Privacy</h2>
      <ul>
        <li>Page data is sent to Gemini AI for browser automation decisions</li>
        <li>Shopping happens on Uniqlo's website directly in your browser</li>
        <li>No personal data is collected or stored on external servers</li>
      </ul>
    </div>
  </div>
</main>

<style>
  :global(body) {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: linear-gradient(160deg, #e8eaef 0%, #dde0e6 35%, #e2e4ea 65%, #eceef2 100%);
    background-attachment: fixed;
    color: #1a1a2e;
    min-height: 100vh;
  }

  main {
    min-height: 100vh;
    display: flex;
    justify-content: center;
    padding: 40px 20px;
  }

  .container {
    max-width: 560px;
    width: 100%;
  }

  .header {
    margin-bottom: 32px;
  }

  h1 {
    font-size: 28px;
    font-weight: 700;
    color: #1a1a2e;
    margin-bottom: 4px;
    letter-spacing: -0.01em;
  }

  .subtitle {
    color: #64748b;
    font-size: 15px;
  }

  h2 {
    font-size: 18px;
    font-weight: 600;
    margin-bottom: 12px;
    color: #334155;
  }

  .hint {
    font-size: 12px;
    color: #94a3b8;
    margin-top: 4px;
  }

  .api-section, .info-section, .privacy-section {
    margin-bottom: 24px;
    padding: 20px;
    background: rgba(255, 255, 255, 0.6);
    -webkit-backdrop-filter: blur(24px) saturate(1.2);
    backdrop-filter: blur(24px) saturate(1.2);
    border-radius: 20px;
    border: 1px solid rgba(255, 255, 255, 0.6);
    box-shadow:
      8px 8px 20px rgba(174, 174, 192, 0.25),
      -4px -4px 12px rgba(255, 255, 255, 0.7),
      inset 0 1px 0 rgba(255, 255, 255, 0.6);
  }

  .input-group {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }

  .api-input {
    flex: 1;
    padding: 10px 14px;
    border: 1px solid rgba(0, 0, 0, 0.1);
    border-radius: 10px;
    font-size: 14px;
    background: rgba(255, 255, 255, 0.8);
    outline: none;
    transition: border-color 0.2s;
  }

  .api-input:focus {
    border-color: #6366f1;
  }

  .save-btn {
    padding: 10px 20px;
    background: #6366f1;
    color: white;
    border: none;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.2s;
    min-width: 80px;
  }

  .save-btn:hover {
    background: #4f46e5;
  }

  a {
    color: #6366f1;
    text-decoration: none;
  }

  a:hover {
    text-decoration: underline;
  }

  ol, ul {
    padding-left: 20px;
  }

  li {
    margin-bottom: 6px;
    font-size: 14px;
    color: #475569;
    line-height: 1.5;
  }
</style>

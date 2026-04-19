<script lang="ts">
  import type { SessionStatus, ActionLogEntry, ComparisonResult, CartItem } from '../shared/types';
  import { connectWebSpeech, disconnectWebSpeech, isWebSpeechAvailable } from '../voice/webspeech';
  import { disconnectAssemblyAI } from '../voice/assemblyai';
  import { speak, stop as stopTTS } from '../voice/tts';
  import { ensureCorrectWakePhrase } from '../voice/wake-detector';
  import { SILENCE_TIMEOUT_MS, COMMAND_TIMEOUT_MS, CONFIRM_TIMEOUT_MS } from '../shared/constants';

  /**
   * Guard against sending messages after the extension context is invalidated
   * (e.g. after extension reload). Prevents 'Could not establish connection'
   * and 'Extension context invalidated' errors.
   */
  function safeSendMessage(message: unknown, callback?: (response: any) => void): void {
    try {
      if (!chrome.runtime?.id) {
        console.warn('[PhiaBuy Widget] Extension context invalidated, cannot send message');
        return;
      }
      chrome.runtime.sendMessage(message as any, (response) => {
        if (chrome.runtime.lastError) {
          console.warn('[PhiaBuy Widget] Message failed:', chrome.runtime.lastError.message);
          return;
        }
        callback?.(response);
      });
    } catch (e) {
      console.warn('[PhiaBuy Widget] Extension context error:', e);
    }
  }

  // Props / state from service worker
  export let status: SessionStatus = 'idle';
  export let intent: string | null = null;
  export let currentStep: string | null = null;
  export let actionLog: ActionLogEntry[] = [];
  export let error: string | null = null;
  export let comparisonResult: ComparisonResult | null = null;
  export let visible: boolean = false;
  export let cartItems: CartItem[] = [];
  export let iframeUrl: string | null = null;
  export let checkoutScreenshot: string | null = null;

  // Local UI state
  let partialTranscript = '';
  let isListening = false;
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let commandTimer: ReturnType<typeof setTimeout> | null = null;
  let confirmTimer: ReturnType<typeof setTimeout> | null = null;

  // Reactive: start confirm timeout
  $: if (status === 'confirming') {
    startConfirmTimeout();
  } else {
    clearConfirmTimeout();
  }

  function formatTime(ts: number): string {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  // ── Web Speech API Voice Recognition ──

  async function toggleListening() {
    if (isListening) {
      stopAllAudio();
      return;
    }
    await startListening();
  }

  /**
   * Mic-button press: immediately start speech recognition and enter
   * the 'listening' state so the very first utterance is treated as
   * the shopping command — no wake phrase required.
   */
  async function startListening() {
    try {
      if (!isWebSpeechAvailable()) {
        throw new Error('Web Speech API not available. Please use Chrome.');
      }

      isListening = true;

      // Transition to listening right away
      safeSendMessage({ type: 'MIC_ACTIVATED' });

      await connectWebSpeech(
        (text, isFinal) => handleTranscript(text, isFinal),
        (err) => {
          console.error('[PhiaBuy Widget] Error:', err.message);
          error = err.message;
          if (isListening) stopAllAudio();
        }
      );

      resetSilenceTimer();

    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to start listening';
      isListening = false;
    }
  }

  function handleTranscript(text: string, isFinal: boolean) {
    console.log(`[PhiaBuy Widget] Transcript (${isFinal ? 'FINAL' : 'interim'}): "${text}" [status=${status}]`);

    if (!isFinal) {
      partialTranscript = text;
      return;
    }

    partialTranscript = '';

    if (status === 'listening') {
      // First final transcript after mic press = the shopping command
      resetSilenceTimer();

      if (text.trim().length > 0) {
        // Ensure the command starts with correct "Phia Buy" wake phrase
        const correctedCommand = ensureCorrectWakePhrase(text);
        safeSendMessage({ type: 'USER_COMMAND', transcript: correctedCommand });
        clearSilenceTimer();
      }
    } else if (status === 'confirming') {
      // Listen for confirm / cancel
      const lower = text.toLowerCase();
      if (lower.includes('confirm') || lower.includes('yes') || lower.includes('proceed')) {
        safeSendMessage({ type: 'USER_CONFIRM', confirmed: true });
      } else if (lower.includes('cancel') || lower.includes('no') || lower.includes('stop')) {
        safeSendMessage({ type: 'USER_CONFIRM', confirmed: false });
      }
    } else if (text.toLowerCase().includes('stop') || text.toLowerCase().includes('cancel')) {
      // Global stop command
      safeSendMessage({ type: 'USER_CANCEL' });
    }
  }

  function stopAllAudio() {
    disconnectWebSpeech();
    disconnectAssemblyAI();
    stopTTS();
    isListening = false;
    partialTranscript = '';
    clearSilenceTimer();
    clearCommandTimer();
  }

  // ── Timers ──

  function resetSilenceTimer() {
    clearSilenceTimer();
    silenceTimer = setTimeout(() => {
      // No speech detected for a while during listening
      if (status === 'listening') {
        speak('I didn\'t hear anything. Say a command or click the mic to try again.');
      }
    }, SILENCE_TIMEOUT_MS);
  }

  function clearSilenceTimer() {
    if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
  }

  function clearCommandTimer() {
    if (commandTimer) { clearTimeout(commandTimer); commandTimer = null; }
  }

  function startConfirmTimeout() {
    clearConfirmTimeout();
    confirmTimer = setTimeout(() => {
      safeSendMessage({ type: 'USER_CONFIRM', confirmed: false });
      speak('Confirmation timed out. Cancelling.');
    }, CONFIRM_TIMEOUT_MS);
  }

  function clearConfirmTimeout() {
    if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null; }
  }

  // ── Button Handlers ──

  function handleConfirm() {
    safeSendMessage({ type: 'USER_CONFIRM', confirmed: true });
  }

  function handleCancel() {
    stopAllAudio();
    if (status === 'confirming') {
      safeSendMessage({ type: 'USER_CONFIRM', confirmed: false });
    } else {
      safeSendMessage({ type: 'USER_CANCEL' });
    }
    window.dispatchEvent(new CustomEvent('phiabuy-close-overlay'));
  }

  function handleClose() {
    stopAllAudio();
    safeSendMessage({ type: 'USER_CANCEL' });
    // Hide the overlay
    window.dispatchEvent(new CustomEvent('phiabuy-close-overlay'));
  }

  // ── Lifecycle ──

  // Listen for external start-listening events
  function onStartListening() {
    if (!isListening) startListening();
  }

  function onStopListening() {
    stopAllAudio();
  }

  function onStopSession() {
    stopAllAudio();
  }

  // Register on mount
  window.addEventListener('phiabuy-start-listening', onStartListening);
  window.addEventListener('phiabuy-stop-listening', onStopListening);
  window.addEventListener('phiabuy-stop-session', onStopSession);

  // Notify service worker that widget is ready
  safeSendMessage({ type: 'WIDGET_READY' }, (response) => {
    if (response?.state) {
      status = response.state.status || 'idle';
      intent = response.state.intent || null;
      currentStep = response.state.currentStep || null;
      actionLog = response.state.actionLog || [];
      error = response.state.error || null;
      comparisonResult = response.state.comparisonResult || null;
      cartItems = response.state.cartItems || [];
      iframeUrl = response.state.iframeUrl || null;
      checkoutScreenshot = response.state.checkoutScreenshot || null;

      // If session is active, tell the overlay to show itself
      if (status !== 'idle') {
        window.dispatchEvent(new CustomEvent('phiabuy-show-overlay'));
      }
    }
  });
</script>

<div class="phiabuy-overlay" class:iframe-active={!!iframeUrl || !!checkoutScreenshot}>
  <!-- Header -->
  <div class="panel-header">
    <h3>PhiaBuy</h3>
    <button class="close-btn" on:click={handleClose} title="Close">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
      </svg>
    </button>
  </div>

  <div class="panel-body" class:has-iframe={!!iframeUrl || !!checkoutScreenshot}>
    <!-- Zo-rendered checkout screenshot - shown while awaiting final confirm -->
    {#if checkoutScreenshot}
      <div class="iframe-container">
        <img class="checkout-screenshot" src={checkoutScreenshot} alt="Checkout preview" />
      </div>
      {#if status !== 'idle'}
        <div class="iframe-status-bar">
          {#if status === 'acting'}
            <span class="spinner"></span> Working...
            {#if currentStep}
              <span class="step-text">{currentStep}</span>
            {/if}
          {:else if status === 'confirming'}
            Say "confirm" to place the order or "cancel" to stop.
            {#if currentStep}
              <span class="step-text">{currentStep}</span>
            {/if}
          {:else if status === 'done'}
            {currentStep || 'Order placed.'}
          {:else if status === 'error'}
            <span class="error-text">Error: {error || 'Unknown error'}</span>
          {/if}
        </div>
      {/if}
    {:else if iframeUrl}
      <div class="iframe-container">
        <iframe
          src={iframeUrl}
          title="Store page"
          sandbox="allow-scripts allow-forms allow-same-origin allow-top-navigation-by-user-activation"
          allow="payment"
          class="store-iframe"
        ></iframe>
      </div>
      <!-- Status overlay bar when iframe is active -->
      {#if status !== 'idle'}
        <div class="iframe-status-bar">
          {#if status === 'listening'}
            <span class="spinner"></span> Listening...
          {:else if status === 'processing'}
            <span class="spinner"></span> Thinking...
          {:else if status === 'acting'}
            <span class="spinner"></span> Working...
            {#if currentStep}
              <span class="step-text">{currentStep}</span>
            {/if}
          {:else if status === 'confirming'}
            Waiting for confirmation...
            {#if currentStep}
              <span class="step-text">{currentStep}</span>
            {/if}
          {:else if status === 'error'}
            <span class="error-text">Error: {error || 'Unknown error'}</span>
          {/if}
        </div>
      {/if}
    {:else}
    <!-- Idle: mic prompt -->
    {#if status === 'idle'}
      <div class="idle-prompt">
        <svg class="prompt-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
          <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
          <line x1="12" y1="19" x2="12" y2="23"/>
          <line x1="8" y1="23" x2="16" y2="23"/>
        </svg>
        <p>Tap the mic and say what you'd like to buy</p>
        <button
          class="mic-button"
          class:listening={isListening}
          on:click={toggleListening}
          title={isListening ? 'Listening...' : 'Start listening'}
        >
          <svg class="mic-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
            <line x1="12" y1="19" x2="12" y2="23"/>
            <line x1="8" y1="23" x2="16" y2="23"/>
          </svg>
        </button>
      </div>

    <!-- Listening -->
    {:else if status === 'listening'}
      <p class="status-text">
        <span class="spinner"></span>
        Listening for your command...
      </p>

    <!-- Processing -->
    {:else if status === 'processing'}
      <p class="status-text">
        <span class="spinner"></span>
        Thinking...
      </p>

    <!-- Acting / searching -->
    {:else if status === 'acting'}
      <p class="status-text">
        <span class="spinner"></span>
        Working...
      </p>
      {#if currentStep}
        <p class="step-text">{currentStep}</p>
      {/if}

    <!-- Confirming -->
    {:else if status === 'confirming'}
      <p class="status-text">Waiting for your confirmation...</p>
      {#if currentStep}
        <p class="step-text">{currentStep}</p>
      {/if}

    <!-- Done -->
    {:else if status === 'done'}
      <p class="status-text">Item added to cart on Uniqlo!</p>
      {#if currentStep}
        <p class="step-text">{currentStep}</p>
      {:else}
        <p class="step-text">Complete your purchase in the checkout below</p>
      {/if}

    <!-- Error -->
    {:else if status === 'error'}
      <p class="error-text">{error || 'Something went wrong.'}</p>
    {/if}

    <!-- Cart items (only when no iframe) -->
    {#if cartItems.length > 0}
      <div class="cart-section">
        <p class="cart-title">Cart</p>
        {#each cartItems as item}
          <div class="cart-item">
            <span class="cart-item-name">{item.name}</span>
            <span class="cart-item-price">{item.price}</span>
            {#if item.quantity > 1}
              <span class="cart-item-qty">×{item.quantity}</span>
            {/if}
          </div>
        {/each}
      </div>
    {/if}

    <!-- Comparison results -->
    {#if comparisonResult}
      <div class="comparison-card">
        <p class="comparison-title">Price Comparison</p>
        <ul class="comparison-list">
          {#each comparisonResult.allResults as result}
            <li class="comparison-item" class:winner={result === comparisonResult.winner} class:error-item={result.availability === 'error'}>
              <span class="site-name">{result.site.siteName}</span>
              <span class="site-price">
                {#if result.availability === 'error'}
                  Error
                {:else if result.availability === 'out_of_stock'}
                  Out of stock
                {:else if result.price}
                  {result.price}
                {:else}
                  N/A
                {/if}
              </span>
              {#if result === comparisonResult.winner}
                <span class="winner-badge">Best</span>
              {/if}
            </li>
          {/each}
        </ul>
      </div>
    {/if}

    <!-- Action log -->
    {#if actionLog.length > 0}
      <ul class="action-log">
        {#each actionLog.slice(-8) as entry}
          <li class:failed={!entry.success}>
            <span class="time">{formatTime(entry.timestamp)}</span>
            {entry.detail}
          </li>
        {/each}
      </ul>
    {/if}
    {/if}
  </div>

  <!-- Confirm buttons -->
  {#if status === 'confirming'}
    <div class="confirm-section">
      <p>Say "confirm" or click below:</p>
      <div class="confirm-buttons">
        <button class="btn btn-confirm" on:click={handleConfirm}>Confirm</button>
        <button class="btn btn-cancel" on:click={handleCancel}>Cancel</button>
      </div>
    </div>
  {/if}

  <!-- Cancel button for other active states -->
  {#if status === 'acting' || status === 'processing'}
    <div class="confirm-section">
      <div class="confirm-buttons">
        <button class="btn btn-cancel" on:click={handleCancel} style="flex:1">Stop</button>
      </div>
    </div>
  {/if}
</div>

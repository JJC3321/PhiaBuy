/**
 * Web Speech API speech-to-text provider.
 * Free, built into Chrome, no API key required.
 */

// Type declarations for Web Speech API (not in standard TypeScript lib)
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onaudioend: ((this: SpeechRecognition, ev: Event) => void) | null;
  onaudiostart: ((this: SpeechRecognition, ev: Event) => void) | null;
  onend: ((this: SpeechRecognition, ev: Event) => void) | null;
  onerror: ((this: SpeechRecognition, ev: SpeechRecognitionErrorEvent) => void) | null;
  onnomatch: ((this: SpeechRecognition, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => void) | null;
  onsoundend: ((this: SpeechRecognition, ev: Event) => void) | null;
  onsoundstart: ((this: SpeechRecognition, ev: Event) => void) | null;
  onspeechend: ((this: SpeechRecognition, ev: Event) => void) | null;
  onspeechstart: ((this: SpeechRecognition, ev: Event) => void) | null;
  onstart: ((this: SpeechRecognition, ev: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognition;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message: string;
}

declare global {
  interface Window {
    SpeechRecognition: SpeechRecognitionConstructor;
    webkitSpeechRecognition: SpeechRecognitionConstructor;
  }
}

export type TranscriptCallback = (text: string, isFinal: boolean) => void;
export type ErrorCallback = (error: Error) => void;

let recognition: SpeechRecognition | null = null;
let isListening = false;
let wantsToListen = false;

/**
 * Check if Web Speech API is available.
 */
export function isWebSpeechAvailable(): boolean {
  return 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
}

/**
 * Connect to Web Speech API and start continuous listening.
 */
export function connectWebSpeech(
  onTranscript: TranscriptCallback,
  onError: ErrorCallback
): Promise<void> {
  return new Promise((resolve, reject) => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      reject(new Error('Web Speech API not supported in this browser'));
      return;
    }

    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      console.log('[PhiaBuy WebSpeech] Recognition started');
      isListening = true;
      resolve();
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0].transcript;
        const isFinal = result.isFinal;
        onTranscript(transcript, isFinal);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      console.error('[PhiaBuy WebSpeech] Error:', event.error);
      
      // Don't treat 'no-speech' as fatal error
      if (event.error === 'no-speech') {
        return;
      }
      
      // 'aborted' is expected when we stop manually
      if (event.error === 'aborted') {
        isListening = false;
        return;
      }

      onError(new Error(`Speech recognition error: ${event.error}`));
    };

    recognition.onend = () => {
      console.log('[PhiaBuy WebSpeech] Recognition ended, wantsToListen =', wantsToListen);
      isListening = false;
      
      // Restart if still supposed to be listening (auto-reconnect)
      if (recognition && wantsToListen) {
        // Delay restart to avoid InvalidStateError from Chrome
        setTimeout(() => {
          if (!recognition || !wantsToListen) return;
          try {
            recognition.start();
            console.log('[PhiaBuy WebSpeech] Auto-reconnected');
          } catch (e) {
            console.error('[PhiaBuy WebSpeech] Auto-reconnect failed:', e);
          }
        }, 200);
      }
    };

    wantsToListen = true;

    try {
      recognition.start();
    } catch (e) {
      wantsToListen = false;
      reject(new Error(`Failed to start speech recognition: ${e}`));
    }
  });
}

/**
 * Disconnect from Web Speech API.
 */
export function disconnectWebSpeech(): void {
  wantsToListen = false;
  isListening = false;
  if (recognition) {
    try {
      recognition.stop();
    } catch {
      // Ignore stop errors
    }
    recognition = null;
  }
  console.log('[PhiaBuy WebSpeech] Disconnected');
}

/**
 * Check if currently listening.
 */
export function isConnected(): boolean {
  return isListening;
}

/**
 * Send audio data - no-op for Web Speech API since it handles audio internally.
 */
export function sendAudioData(_pcm16Buffer: ArrayBuffer): void {
  // Web Speech API handles microphone access internally
}

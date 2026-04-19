/**
 * Text-to-Speech wrapper using the Web Speech API.
 */

let currentUtterance: SpeechSynthesisUtterance | null = null;

/**
 * Speak text aloud to the user.
 */
export function speak(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Cancel any ongoing speech
    stop();

    if (!('speechSynthesis' in window)) {
      console.warn('[PhiaBuy TTS] Speech synthesis not available');
      resolve();
      return;
    }

    currentUtterance = new SpeechSynthesisUtterance(text);
    currentUtterance.rate = 1.1; // Slightly faster for responsiveness
    currentUtterance.pitch = 1.0;
    currentUtterance.volume = 1.0;

    // Try to find a good English voice
    const voices = speechSynthesis.getVoices();
    const preferredVoice = voices.find(
      (v) => v.lang.startsWith('en') && v.name.includes('Google')
    ) || voices.find(
      (v) => v.lang.startsWith('en') && !v.localService
    ) || voices.find(
      (v) => v.lang.startsWith('en')
    );

    if (preferredVoice) {
      currentUtterance.voice = preferredVoice;
    }

    currentUtterance.onend = () => {
      currentUtterance = null;
      resolve();
    };

    currentUtterance.onerror = (event) => {
      currentUtterance = null;
      // Don't reject on 'interrupted' — that's normal when we cancel
      if (event.error === 'interrupted' || event.error === 'canceled') {
        resolve();
      } else {
        reject(new Error(`TTS error: ${event.error}`));
      }
    };

    speechSynthesis.speak(currentUtterance);
  });
}

/**
 * Stop any ongoing speech.
 */
export function stop(): void {
  if (speechSynthesis.speaking) {
    speechSynthesis.cancel();
  }
  currentUtterance = null;
}

/**
 * Check if TTS is currently speaking.
 */
export function isSpeaking(): boolean {
  return speechSynthesis.speaking;
}

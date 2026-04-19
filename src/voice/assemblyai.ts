// AssemblyAI integration is disabled - voice functionality removed
// This file is kept as a stub to maintain imports during transition

export type TranscriptCallback = (text: string, isFinal: boolean) => void;
export type ErrorCallback = (error: Error) => void;

/**
 * Connect to AssemblyAI - DISABLED
 */
export async function connectAssemblyAI(
  _onTranscript: TranscriptCallback,
  _onError: ErrorCallback
): Promise<void> {
  throw new Error('Voice functionality is disabled. Please use text input instead.');
}

/**
 * Disconnect from AssemblyAI - DISABLED
 */
export function disconnectAssemblyAI(): void {
  // No-op
}

/**
 * Send audio data - DISABLED
 */
export function sendAudioData(_pcm16Buffer: ArrayBuffer): void {
  // No-op
}

/**
 * Check if connected - always returns false
 */
export function isConnected(): boolean {
  return false;
}

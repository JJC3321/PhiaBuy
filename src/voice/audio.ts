import { ASSEMBLYAI_SAMPLE_RATE } from '../shared/constants';

let mediaStream: MediaStream | null = null;
let audioContext: AudioContext | null = null;
let processor: ScriptProcessorNode | null = null;
let source: MediaStreamAudioSourceNode | null = null;

export type AudioDataCallback = (pcm16: ArrayBuffer) => void;

/**
 * Request microphone access and start streaming PCM16 audio data.
 */
export async function startMicrophone(onAudioData: AudioDataCallback): Promise<void> {
  if (mediaStream) {
    console.warn('[PhiaBuy Audio] Microphone already active');
    return;
  }

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: ASSEMBLYAI_SAMPLE_RATE,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
  } catch (error) {
    throw new Error(
      `Microphone access denied. Please allow microphone permissions for PhiaBuy. ${error}`
    );
  }

  audioContext = new AudioContext({ sampleRate: ASSEMBLYAI_SAMPLE_RATE });
  source = audioContext.createMediaStreamSource(mediaStream);

  // Use ScriptProcessorNode for PCM access (AudioWorklet is better but more complex for MVP)
  processor = audioContext.createScriptProcessor(4096, 1, 1);

  processor.onaudioprocess = (event) => {
    const float32 = event.inputBuffer.getChannelData(0);
    const pcm16 = float32ToPcm16(float32);
    onAudioData(pcm16.buffer as ArrayBuffer);
  };

  source.connect(processor);
  processor.connect(audioContext.destination);

  console.log('[PhiaBuy Audio] Microphone started');
}

/**
 * Stop the microphone stream.
 */
export function stopMicrophone(): void {
  if (processor) {
    processor.disconnect();
    processor = null;
  }
  if (source) {
    source.disconnect();
    source = null;
  }
  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }
  console.log('[PhiaBuy Audio] Microphone stopped');
}

/**
 * Check if microphone is currently active.
 */
export function isMicrophoneActive(): boolean {
  return mediaStream !== null;
}

/**
 * Convert Float32 audio samples to PCM16 (Int16) format.
 */
function float32ToPcm16(float32: Float32Array): Int16Array {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return pcm16;
}

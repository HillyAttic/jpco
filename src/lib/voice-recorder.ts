'use client';

const TARGET_SAMPLE_RATE = 16000;
// 100 ms of 16 kHz mono PCM16 = 3200 bytes
const CHUNK_BYTES = 3200;

function floatToPcm16(samples: Float32Array): Uint8Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i] || 0));
    out[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }
  return new Uint8Array(out.buffer);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function resampleTo16k(samples: Float32Array, fromRate: number): Float32Array {
  if (fromRate === TARGET_SAMPLE_RATE) return samples;
  const ratio = fromRate / TARGET_SAMPLE_RATE;
  const length = Math.floor(samples.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio;
    const index = Math.floor(position);
    const fraction = position - index;
    const current = samples[index] || 0;
    const next = samples[index + 1] ?? current;
    out[i] = current + (next - current) * fraction;
  }
  return out;
}

/**
 * Streams microphone audio as base64 16 kHz mono PCM16 chunks while recording.
 * Each emitted chunk is roughly 100 ms of audio, ready for the Inworld realtime
 * STT protocol (LINEAR16, 16000 Hz, 1 channel).
 */
export class PcmStreamRecorder {
  private context: AudioContext;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private onChunk: (base64Pcm16: string) => void;
  private pending: number[] = [];
  private sampleRate: number;
  private stopped = false;

  constructor(context: AudioContext, onChunk: (base64Pcm16: string) => void) {
    this.context = context;
    this.sampleRate = context.sampleRate;
    this.onChunk = onChunk;
  }

  start(stream: MediaStream) {
    const source = this.context.createMediaStreamSource(stream);
    const processor = this.context.createScriptProcessor(4096, 1, 1);
    const sink = this.context.createGain();
    sink.gain.value = 0;

    processor.onaudioprocess = (event) => {
      if (this.stopped) return;
      this.pushSamples(new Float32Array(event.inputBuffer.getChannelData(0)));
    };

    source.connect(processor);
    processor.connect(sink);
    sink.connect(this.context.destination);

    this.source = source;
    this.processor = processor;
    this.sink = sink;
    this.context.resume().catch(() => {});
  }

  private pushSamples(samples: Float32Array) {
    if (this.stopped) return;
    const resampled = resampleTo16k(samples, this.sampleRate);
    const bytes = floatToPcm16(resampled);
    for (let i = 0; i < bytes.length; i += 1) this.pending.push(bytes[i]);

    while (this.pending.length >= CHUNK_BYTES) {
      const chunk = Uint8Array.from(this.pending.splice(0, CHUNK_BYTES));
      this.onChunk(toBase64(chunk));
    }
  }

  /** Stops capture, flushes any remaining audio as a final chunk, and releases the stream. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    try {
      this.processor?.disconnect();
      this.source?.disconnect();
      this.sink?.disconnect();
    } catch {
      // ignore — context may already be closed
    }
    if (this.processor) this.processor.onaudioprocess = null;
    this.processor = null;
    this.source = null;
    this.sink = null;

    if (this.pending.length > 0) {
      // PCM16 is 2 bytes per sample — keep the tail even, pad with zero if needed.
      if (this.pending.length % 2 !== 0) this.pending.push(0);
      const tail = Uint8Array.from(this.pending);
      this.pending = [];
      this.onChunk(toBase64(tail));
    }
  }
}

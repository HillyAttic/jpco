'use client';

import { authenticatedFetch } from '@/lib/api-client';

export interface TranscriptionStreamEvent {
  type: 'ready' | 'interim' | 'final' | 'done' | 'error';
  text?: string;
  message?: string;
}

export interface TranscriptionSession {
  /** Sends one ~100 ms base64 PCM16 audio chunk (queued in order). */
  sendAudio: (base64Pcm16: string) => void;
  /** Ends the turn; resolves once the final audio has been handed off. */
  end: () => Promise<void>;
  /** Resolves with the final transcript once the stream completes. */
  finished: Promise<string>;
  /** Cancels the session (e.g. modal closed mid-recording). */
  cancel: () => void;
}

function newSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Opens a live transcription session. The GET response is an NDJSON event
 * stream (`interim`, `final`, `done`, `error`); audio is uploaded with plain
 * POST requests so it works over HTTP/1.1 without streaming request bodies.
 */
export async function openTranscriptionStream(
  onEvent: (event: TranscriptionStreamEvent) => void
): Promise<TranscriptionSession> {
  const id = newSessionId();
  const query = `id=${encodeURIComponent(id)}`;

  const response = await authenticatedFetch(`/api/voice/stream?${query}`, {
    method: 'GET',
  });

  if (!response.ok || !response.body) {
    let message = `Transcription failed (${response.status}).`;
    try {
      const payload = await response.json();
      if (payload?.error) message = payload.error;
    } catch {
      // non-JSON error body
    }
    throw new Error(message);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalText = '';
  let interimText = '';
  let streamError: string | null = null;
  let cancelled = false;
  let lastSend: Promise<unknown> = Promise.resolve();

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let event: TranscriptionStreamEvent;
    try {
      event = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (event.type === 'interim') {
      interimText = event.text || '';
    }
    if (event.type === 'final' && event.text) {
      finalText = `${finalText} ${event.text}`.trim();
      interimText = '';
    }
    if (event.type === 'done') {
      finalText = (finalText || event.text || interimText).trim();
    }
    if (event.type === 'error') {
      streamError = event.message || 'Transcription failed. Please try again.';
    }
    onEvent(event);
  };

  const finished = (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline = buffer.indexOf('\n');
        while (newline >= 0) {
          handleLine(buffer.slice(0, newline));
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');
        }
      }
      if (buffer) handleLine(buffer);
    } catch (error) {
      if (!streamError) {
        streamError = error instanceof Error ? error.message : 'Transcription failed.';
      }
    }
    if (cancelled) throw new Error('Transcription cancelled.');
    if (streamError) throw new Error(streamError);
    if (!finalText) {
      throw new Error('I did not catch that. Hold the mic and speak, then release.');
    }
    return finalText;
  })();

  // Prevent unhandled rejection warnings while the caller hasn't attached yet.
  finished.catch(() => {});

  const sendAudio = (base64Pcm16: string) => {
    if (cancelled) return;
    lastSend = lastSend
      .then(() =>
        authenticatedFetch(`/api/voice/stream?${query}`, {
          method: 'POST',
          body: JSON.stringify({ action: 'audio', audio: base64Pcm16 }),
        })
      )
      .catch(() => {});
  };

  const end = async () => {
    await lastSend;
    if (cancelled) return;
    await authenticatedFetch(`/api/voice/stream?${query}`, {
      method: 'POST',
      body: JSON.stringify({ action: 'end' }),
    }).catch(() => {});
  };

  const cancel = () => {
    cancelled = true;
    reader.cancel().catch(() => {});
    authenticatedFetch(`/api/voice/stream?${query}`, { method: 'DELETE' }).catch(() => {});
  };

  return { sendAudio, end, finished, cancel };
}

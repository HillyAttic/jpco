'use client';

import { authenticatedFetch } from '@/lib/api-client';

/**
 * Uploads a recorded 16 kHz mono PCM16 clip (base64) and resolves with its
 * transcript. One request per recording so the server-side transcription
 * session stays on a single serverless invocation.
 */
export async function transcribeRecording(base64Pcm16: string): Promise<string> {
  const response = await authenticatedFetch('/api/voice/transcribe', {
    method: 'POST',
    body: JSON.stringify({ audio: base64Pcm16 }),
  });

  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    // non-JSON response body
  }

  if (!response.ok) {
    const message =
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Transcription failed (${response.status}).`;
    throw new Error(message);
  }

  const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
  if (!text) {
    throw new Error('I did not catch that. Hold the mic and speak, then release.');
  }
  return text;
}

import { NextRequest } from 'next/server';
import WebSocket from 'ws';
import { verifyAuthToken } from '@/lib/server-auth';
import { ErrorResponses } from '@/lib/api-error-handler';

export const runtime = 'nodejs';
// Hobby plan allows at most 60 seconds per serverless function.
export const maxDuration = 60;

const OPENROUTER_URL =
  'wss://openrouter.ai/api/alpha/realtime?model=inworld%2Finworld-stt-1.5-realtime%3Afree';

const TARGET_SAMPLE_RATE = 16000;
// 100 ms of 16 kHz mono PCM16 = 3200 bytes; 6400 base64 chars.
const CHUNK_BYTES = 3200;
const CHUNK_INTERVAL_MS = 10;
// A 4.5 MB request body carries at most ~3.4 MB of base64 PCM -> ~106 s of audio.
const MAX_AUDIO_BYTES = 3_400_000;
const TRANSCRIBE_TIMEOUT_MS = 45_000;

interface TranscribeResult {
  text: string;
}

function transcribeAudio(apiKey: string, pcm: Buffer): Promise<TranscribeResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let finalText = '';
    let interimText = '';
    let timer: ReturnType<typeof setTimeout> | null = null;
    let sendTimer: ReturnType<typeof setInterval> | null = null;

    const socket = new WebSocket(OPENROUTER_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      handshakeTimeout: 10_000,
    });

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (sendTimer) clearInterval(sendTimer);
      try {
        socket.terminate();
      } catch {
        // ignore
      }
    };

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    const succeed = () => {
      if (settled) return;
      const text = (finalText || interimText).trim();
      if (!text) {
        fail('I did not catch that. Hold the mic and speak, then release.');
        return;
      }
      settled = true;
      cleanup();
      resolve({ text });
    };

    timer = setTimeout(() => fail('Transcription timed out. Please try again.'), TRANSCRIBE_TIMEOUT_MS);

    socket.once('open', () => {
      socket.send(
        JSON.stringify({
          audioProtocol: 'JSON',
          transcribeConfig: {
            audioEncoding: 'LINEAR16',
            sampleRateHertz: TARGET_SAMPLE_RATE,
            numberOfChannels: 1,
          },
        })
      );

      let offset = 0;
      const sendNext = () => {
        if (settled) return;
        if (offset >= pcm.length) {
          if (sendTimer) clearInterval(sendTimer);
          sendTimer = null;
          try {
            socket.send(JSON.stringify({ endTurn: {} }));
            socket.send(JSON.stringify({ closeStream: {} }));
          } catch {
            // socket closed — close handler will settle
          }
          return;
        }
        const chunk = pcm.subarray(offset, Math.min(offset + CHUNK_BYTES, pcm.length));
        offset += CHUNK_BYTES;
        try {
          socket.send(JSON.stringify({ audioChunk: { content: chunk.toString('base64') } }));
        } catch {
          fail('Could not send audio to the transcription service. Please try again.');
        }
      };

      sendTimer = setInterval(sendNext, CHUNK_INTERVAL_MS);
      sendNext();
    });

    socket.on('message', (data) => {
      let event: any;
      try {
        event = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (event?.error) {
        fail(
          event.error.message || 'Transcription service rejected the request. Please try again.'
        );
        return;
      }

      const result = event?.result;
      const transcription = result?.transcription;
      if (transcription && typeof transcription.transcript === 'string') {
        const text = transcription.transcript.trim();
        if (transcription.isFinal) {
          if (text) finalText = `${finalText} ${text}`.trim();
          interimText = '';
        } else {
          interimText = text;
        }
      }

      // `result.usage` is the last event once the provider has billed the audio.
      if (result?.usage) succeed();
    });

    socket.once('error', () => {
      fail('Could not reach the transcription service. Please try again.');
    });

    socket.once('close', () => succeed());
  });
}

/**
 * POST /api/voice/transcribe
 *
 * Body: `{ "audio": "<base64 pcm16, 16 kHz mono>" }`
 *
 * Opens one OpenRouter realtime Inworld STT session on this invocation,
 * streams the recording, and returns `{ text }`.
 */
export async function POST(request: NextRequest) {
  const authResult = await verifyAuthToken(request);
  if (!authResult.success || !authResult.user) return ErrorResponses.unauthorized();

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: 'Voice transcription is not configured on the server.' },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const audio = typeof body?.audio === 'string' ? body.audio : '';
  if (!audio) return ErrorResponses.badRequest('Audio is required');

  let pcm: Buffer;
  try {
    pcm = Buffer.from(audio, 'base64');
  } catch {
    return ErrorResponses.badRequest('Invalid audio encoding');
  }
  if (pcm.length === 0) return ErrorResponses.badRequest('Audio is empty');
  if (pcm.length > MAX_AUDIO_BYTES) {
    return Response.json(
      { error: 'Recording is too long. Please keep each voice note under 90 seconds.' },
      { status: 413 }
    );
  }

  try {
    const { text } = await transcribeAudio(apiKey, pcm);
    return Response.json({ success: true, text });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error && error.message
            ? error.message
            : 'Transcription failed. Please try again.',
      },
      { status: 502 }
    );
  }
}

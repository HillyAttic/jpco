import { NextRequest } from 'next/server';
import WebSocket from 'ws';
import { verifyAuthToken } from '@/lib/server-auth';
import { ErrorResponses } from '@/lib/api-error-handler';

export const runtime = 'nodejs';
// Hobby plan allows at most 60 seconds per serverless function.
export const maxDuration = 60;

const OPENROUTER_URL =
  'wss://openrouter.ai/api/alpha/realtime?model=inworld%2Finworld-stt-1.5-realtime%3Afree';

interface Session {
  id: string;
  socket: WebSocket;
  pending: string[];
  closed: boolean;
  done: boolean;
  error: string | null;
  lastActivity: number;
  controller: ReadableStreamDefaultController<Uint8Array> | null;
  encoder: TextEncoder;
  finalText: string;
  interimText: string;
}

interface SessionStore {
  sessions: Map<string, Session>;
  sweep: ReturnType<typeof setInterval> | null;
}

const globalStore = globalThis as unknown as { __voiceSessions?: SessionStore };
const store: SessionStore =
  globalStore.__voiceSessions ?? (globalStore.__voiceSessions = { sessions: new Map(), sweep: null });

const SESSION_TTL_MS = 2 * 60 * 1000;
const MAX_SESSIONS = 200;

function emit(session: Session, event: Record<string, unknown>) {
  session.lastActivity = Date.now();
  if (!session.controller) return;
  try {
    session.controller.enqueue(session.encoder.encode(`${JSON.stringify(event)}\n`));
  } catch {
    session.controller = null;
  }
}

function closeSession(session: Session) {
  if (session.closed) return;
  session.closed = true;
  session.done = true;
  store.sessions.delete(session.id);
  try {
    session.socket.terminate();
  } catch {
    // ignore
  }
  if (session.controller) {
    try {
      session.controller.close();
    } catch {
      // already closed
    }
    session.controller = null;
  }
}

function finishSession(session: Session) {
  if (session.closed) return;
  if (session.error) {
    // error event was already emitted
  } else {
    const text = (session.finalText || session.interimText).trim();
    if (text) {
      emit(session, { type: 'done', text });
    }
  }
  closeSession(session);
}

function ensureSweeper() {
  if (store.sweep) return;
  store.sweep = setInterval(() => {
    const now = Date.now();
    for (const session of store.sessions.values()) {
      if (now - session.lastActivity > SESSION_TTL_MS) closeSession(session);
    }
    if (store.sessions.size === 0 && store.sweep) {
      clearInterval(store.sweep);
      store.sweep = null;
    }
  }, 30_000);
  if (typeof store.sweep.unref === 'function') store.sweep.unref();
}

function sendAudio(session: Session, audio: string) {
  if (session.closed) return;
  if (session.socket.readyState !== WebSocket.OPEN) {
    session.pending.push(audio);
    return;
  }
  session.socket.send(JSON.stringify({ audioChunk: { content: audio } }));
}

function endTurn(session: Session) {
  if (session.closed) return;
  const flush = () => {
    if (session.closed) return;
    if (session.socket.readyState !== WebSocket.OPEN) {
      setTimeout(flush, 50);
      return;
    }
    for (const audio of session.pending.splice(0)) {
      session.socket.send(JSON.stringify({ audioChunk: { content: audio } }));
    }
    session.socket.send(JSON.stringify({ closeStream: {} }));
  };
  flush();
}

function createSession(id: string, apiKey: string, controller: ReadableStreamDefaultController<Uint8Array>): Session {
  const session: Session = {
    id,
    socket: null as unknown as WebSocket,
    pending: [],
    closed: false,
    done: false,
    error: null,
    lastActivity: Date.now(),
    controller,
    encoder: new TextEncoder(),
    finalText: '',
    interimText: '',
  };

  const socket = new WebSocket(OPENROUTER_URL, {
    headers: { Authorization: `Bearer ${apiKey}` },
    handshakeTimeout: 10_000,
  });
  session.socket = socket;

  socket.once('open', () => {
    socket.send(
      JSON.stringify({
        transcribeConfig: {
          modelId: 'inworld/inworld-stt-1.5',
          audioEncoding: 'LINEAR16',
          sampleRateHertz: 16000,
          numberOfChannels: 1,
        },
        audioProtocol: 'JSON',
      })
    );
    for (const audio of session.pending.splice(0)) {
      socket.send(JSON.stringify({ audioChunk: { content: audio } }));
    }
  });

  socket.on('message', (data) => {
    let event: any;
    try {
      event = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (event?.error) {
      session.error =
        event.error.message || 'Transcription service rejected the request. Please try again.';
      emit(session, { type: 'error', message: session.error });
      finishSession(session);
      return;
    }

    const result = event?.result;
    const transcription = result?.transcription;
    if (transcription && typeof transcription.transcript === 'string') {
      const text = transcription.transcript.trim();
      if (transcription.isFinal) {
        if (text) session.finalText = `${session.finalText} ${text}`.trim();
        session.interimText = '';
        if (text) emit(session, { type: 'final', text });
      } else {
        session.interimText = text;
        emit(session, { type: 'interim', text });
      }
    }

    if (result?.usage) finishSession(session);
  });

  socket.once('error', (error) => {
    session.error = error?.message || 'Could not reach the transcription service.';
    emit(session, { type: 'error', message: session.error });
    finishSession(session);
  });

  socket.once('close', () => finishSession(session));

  store.sessions.set(id, session);
  ensureSweeper();
  return session;
}

/**
 * GET /api/voice/stream?id=<sessionId> — opens the streaming transcription
 * session: verifies the Firebase token, connects to OpenRouter's realtime
 * Inworld STT model, and returns an NDJSON event stream (`interim`, `final`,
 * `done`, `error`).
 */
export async function GET(request: NextRequest) {
  const authResult = await verifyAuthToken(request);
  if (!authResult.success || !authResult.user) return ErrorResponses.unauthorized();

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: 'Voice transcription is not configured on the server.' },
      { status: 503 }
    );
  }

  const id = request.nextUrl.searchParams.get('id');
  if (!id) return ErrorResponses.badRequest('Missing session id');

  if (store.sessions.size >= MAX_SESSIONS) {
    return Response.json(
      { error: 'Too many active voice sessions. Please try again in a minute.' },
      { status: 429 }
    );
  }

  let sessionRef: Session | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      // Emit an immediate event so response headers flush and the client's
      // fetch resolves before the first audio chunk is sent.
      controller.enqueue(new TextEncoder().encode(`${JSON.stringify({ type: 'ready' })}\n`));
      sessionRef = createSession(id, apiKey, controller);
    },
    cancel() {
      if (sessionRef) closeSession(sessionRef);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

/**
 * POST /api/voice/stream?id=<sessionId>
 *
 * JSON actions (regular request, no streaming body needed):
 *  - `{ "action": "audio", "audio": "<base64 pcm16>" }` — send ~100 ms of audio
 *  - `{ "action": "end" }` — finish the turn (closes the upstream stream)
 */
export async function POST(request: NextRequest) {
  const authResult = await verifyAuthToken(request);
  if (!authResult.success || !authResult.user) return ErrorResponses.unauthorized();

  const id = request.nextUrl.searchParams.get('id');
  const session = id ? store.sessions.get(id) : null;
  if (!id || !session) {
    return Response.json({ error: 'Voice session not found or expired.' }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const action = typeof body?.action === 'string' ? body.action : '';

  if (action === 'audio') {
    const audio = typeof body?.audio === 'string' ? body.audio : '';
    if (!audio) return ErrorResponses.badRequest('Audio is required');
    sendAudio(session, audio);
    return Response.json({ success: true });
  }

  if (action === 'end') {
    endTurn(session);
    return Response.json({ success: true });
  }

  return ErrorResponses.badRequest('Unknown action');
}

/** DELETE /api/voice/stream?id=<sessionId> — cancels an in-progress session. */
export async function DELETE(request: NextRequest) {
  const authResult = await verifyAuthToken(request);
  if (!authResult.success || !authResult.user) return ErrorResponses.unauthorized();

  const id = request.nextUrl.searchParams.get('id');
  const session = id ? store.sessions.get(id) : null;
  if (session) closeSession(session);
  return Response.json({ success: true });
}

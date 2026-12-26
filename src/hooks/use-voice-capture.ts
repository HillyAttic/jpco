'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PcmCaptureRecorder } from '@/lib/voice-recorder';
import { transcribeRecording } from '@/lib/voice-transcribe';

const LEVEL_BARS = 24;

function microphoneErrorMessage(
  mediaError: any,
  permission: PermissionState | 'unknown'
): string {
  if (mediaError?.name === 'NotAllowedError' || mediaError?.name === 'SecurityError') {
    if (permission === 'denied') {
      return 'Chrome has blocked the microphone for this site. Click the mic/sliders icon in the address bar → Microphone → Allow, then reload and try again. If it is not listed there, open chrome://settings/content/microphone.';
    }
    if (permission === 'granted') {
      return 'The site is allowed, but Windows is blocking the microphone for Chrome. Open Windows Settings → Privacy & security → Microphone, turn on microphone access and “Let desktop apps access your microphone”, then restart Chrome.';
    }
    return 'Microphone permission was dismissed or blocked. Click Allow when Chrome asks, then hold the mic again.';
  }
  if (mediaError?.name === 'NotFoundError') {
    return 'No microphone was found. Connect or enable a microphone in Windows Settings → Privacy & security → Microphone.';
  }
  if (mediaError?.name === 'NotReadableError') {
    return 'The microphone is being used by another app. Close it and try again.';
  }
  return `Could not access the microphone: ${mediaError?.message || mediaError?.name || 'unknown error'}`;
}

function createAudioContext(): AudioContext | null {
  try {
    const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextCtor) return null;
    const context = new AudioContextCtor();
    context.resume().catch(() => {});
    return context;
  } catch {
    return null;
  }
}

/**
 * Hold-to-talk voice capture. Audio is recorded locally as 16 kHz PCM16 while
 * held, then uploaded once on release for server-side transcription.
 */
export function useVoiceCapture() {
  const [listening, setListening] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [supported, setSupported] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>(() => Array(LEVEL_BARS).fill(0));

  const holdingRef = useRef(false);
  const startingRef = useRef(false);
  const activeRef = useRef(false);
  const abortedRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<PcmCaptureRecorder | null>(null);
  const levelRafRef = useRef<number>(0);

  useEffect(() => {
    setSupported(
      Boolean(navigator.mediaDevices?.getUserMedia) &&
        Boolean((window as any).AudioContext || (window as any).webkitAudioContext)
    );
  }, []);

  const stopLevelMeter = useCallback(() => {
    if (levelRafRef.current) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = 0;
    }
    setLevels(Array(LEVEL_BARS).fill(0));
  }, []);

  const startLevelMeter = (context: AudioContext, stream: MediaStream) => {
    try {
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      context.createMediaStreamSource(stream).connect(analyser);

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const bandSize = Math.max(1, Math.floor(bins.length / LEVEL_BARS));
      let lastPaint = 0;

      const paint = (timestamp: number) => {
        levelRafRef.current = requestAnimationFrame(paint);
        if (timestamp - lastPaint < 50) return;
        lastPaint = timestamp;

        analyser.getByteFrequencyData(bins);
        const next = Array.from({ length: LEVEL_BARS }, (_, band) => {
          let sum = 0;
          for (let i = 0; i < bandSize; i += 1) {
            sum += bins[band * bandSize + i] || 0;
          }
          return Math.min(1, sum / bandSize / 150);
        });
        setLevels(next);
      };

      levelRafRef.current = requestAnimationFrame(paint);
    } catch (meterError) {
      console.warn('Could not start microphone level meter:', meterError);
      stopLevelMeter();
    }
  };

  const releaseResources = useCallback(() => {
    stopLevelMeter();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  }, [stopLevelMeter]);

  const requestMicrophone = async (): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        window.isSecureContext
          ? 'Microphone access is unavailable in this browser. Use Chrome or Edge.'
          : 'Microphone access requires https:// or http://localhost. Open the app through localhost.'
      );
      return null;
    }

    let permission: PermissionState | 'unknown' = 'unknown';
    try {
      permission = (await navigator.permissions.query({ name: 'microphone' as any })).state;
    } catch {
      // Firefox/Safari do not expose the microphone permission name.
    }

    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (mediaError: any) {
      if (!abortedRef.current) setError(microphoneErrorMessage(mediaError, permission));
      return null;
    }
  };

  const start = useCallback(async () => {
    if (startingRef.current || activeRef.current) return;

    startingRef.current = true;
    holdingRef.current = true;
    abortedRef.current = false;
    stopLevelMeter();
    setError(null);
    setRequesting(true);

    // Create the AudioContext synchronously inside the pointer event so
    // Chrome does not leave it suspended by its autoplay policy.
    const context = createAudioContext();
    if (!context) {
      startingRef.current = false;
      setRequesting(false);
      setError('Voice recording is not supported in this browser. Use Chrome or Edge.');
      return;
    }
    audioContextRef.current = context;

    // Ask for the microphone first: the permission prompt must come
    // immediately on press, before any network round-trip.
    const stream = await requestMicrophone();
    if (!stream || !holdingRef.current || abortedRef.current) {
      setRequesting(false);
      stream?.getTracks().forEach((track) => track.stop());
      releaseResources();
      startingRef.current = false;
      return;
    }
    streamRef.current = stream;

    if (!holdingRef.current || abortedRef.current) {
      releaseResources();
      startingRef.current = false;
      return;
    }

    activeRef.current = true;

    try {
      const recorder = new PcmCaptureRecorder(context);
      recorder.start(stream);
      recorderRef.current = recorder;
      startLevelMeter(context, stream);
    } catch (startError) {
      console.warn('Could not start voice recording:', startError);
      recorderRef.current = null;
      activeRef.current = false;
      releaseResources();
      startingRef.current = false;
      setError('Could not start voice recording. Try again.');
      return;
    }

    startingRef.current = false;
    setRequesting(false);
    setListening(true);
  }, [releaseResources, stopLevelMeter]);

  const stop = useCallback(async (): Promise<string | null> => {
    holdingRef.current = false;
    if (!activeRef.current) {
      // Released before the mic finished starting — abort the pending start.
      if (startingRef.current) {
        abortedRef.current = true;
        setRequesting(false);
        startingRef.current = false;
        releaseResources();
      }
      return null;
    }
    activeRef.current = false;
    setListening(false);
    stopLevelMeter();

    const recorder = recorderRef.current;
    recorderRef.current = null;
    let audio = '';
    try {
      audio = recorder ? recorder.stop() : '';
    } catch (stopError) {
      console.warn('Could not finish recording:', stopError);
    }
    releaseResources();

    if (abortedRef.current || !audio) return null;

    setTranscribing(true);
    try {
      const text = await transcribeRecording(audio);
      if (abortedRef.current) return null;
      return text;
    } catch (transcribeError) {
      if (!abortedRef.current) {
        setError(
          transcribeError instanceof Error && transcribeError.message
            ? transcribeError.message
            : 'Could not transcribe the recording. Please try again.'
        );
      }
      return null;
    } finally {
      if (!abortedRef.current) setTranscribing(false);
    }
  }, [releaseResources, stopLevelMeter]);

  const cancel = useCallback(() => {
    abortedRef.current = true;
    holdingRef.current = false;
    startingRef.current = false;
    activeRef.current = false;
    const recorder = recorderRef.current;
    recorderRef.current = null;
    try {
      recorder?.stop();
    } catch {
      // ignore
    }
    releaseResources();
    setListening(false);
    setRequesting(false);
    setTranscribing(false);
  }, [releaseResources]);

  useEffect(() => cancel, [cancel]);

  const clearError = useCallback(() => setError(null), []);

  return {
    listening,
    requesting,
    transcribing,
    supported,
    error,
    levels,
    start,
    stop,
    cancel,
    clearError,
  };
}

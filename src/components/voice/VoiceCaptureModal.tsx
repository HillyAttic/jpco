'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { MicrophoneIcon, StopIcon } from '@heroicons/react/24/outline';

interface VoiceCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTranscript: (transcript: string) => void;
  title?: string;
  intro?: string;
  example?: string;
}

const LEVEL_BARS = 24;

/**
 * Hold-to-talk capture with a live transcript and input level meter.
 * The transcript is handed back to the caller, which owns the editable form.
 */
export function VoiceCaptureModal({
  isOpen,
  onClose,
  onTranscript,
  title = 'Add by Voice',
  intro = 'Press and hold the microphone and describe what you need. Release it when you are done.',
  example,
}: VoiceCaptureModalProps) {
  const [listening, setListening] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [supported, setSupported] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>(() => Array(LEVEL_BARS).fill(0));

  const recognitionRef = useRef<any>(null);
  const transcriptRef = useRef('');
  const interimRef = useRef('');
  const holdingRef = useRef(false);
  const startingRef = useRef(false);
  const abortedRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const levelStreamRef = useRef<MediaStream | null>(null);
  const levelRafRef = useRef<number>(0);

  useEffect(() => {
    const speechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setSupported(Boolean(speechRecognition));
  }, []);

  const stopLevelMeter = () => {
    if (levelRafRef.current) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = 0;
    }
    levelStreamRef.current?.getTracks().forEach((track) => track.stop());
    levelStreamRef.current = null;
    setLevels(Array(LEVEL_BARS).fill(0));
  };

  // Create the AudioContext during the pointer event so Chrome does not
  // leave it suspended by its autoplay policy.
  const ensureAudioContext = (): AudioContext | null => {
    if (audioContextRef.current) return audioContextRef.current;
    try {
      const AudioContextCtor =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextCtor) return null;
      const context = new AudioContextCtor();
      context.resume().catch(() => {});
      audioContextRef.current = context;
      return context;
    } catch {
      return null;
    }
  };

  const startLevelMeter = (stream: MediaStream) => {
    try {
      const context = ensureAudioContext();
      if (!context) return;
      context.resume().catch(() => {});

      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      context.createMediaStreamSource(stream).connect(analyser);

      levelStreamRef.current = stream;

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
          const average = sum / bandSize;
          return Math.min(1, average / 150);
        });
        setLevels(next);
      };

      levelRafRef.current = requestAnimationFrame(paint);
    } catch (meterError) {
      console.warn('Could not start microphone level meter:', meterError);
      stopLevelMeter();
    }
  };

  const stopRecognition = () => {
    holdingRef.current = false;
    startingRef.current = false;
    abortedRef.current = true;
    try {
      recognitionRef.current?.abort?.();
    } catch {
      // ignore — already stopped
    }
    recognitionRef.current = null;
    stopLevelMeter();
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  };

  useEffect(() => stopRecognition, []);

  const reset = () => {
    stopRecognition();
    setListening(false);
    setRequesting(false);
    setTranscript('');
    setInterim('');
    transcriptRef.current = '';
    interimRef.current = '';
    setError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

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
      if (mediaError?.name === 'NotAllowedError' || mediaError?.name === 'SecurityError') {
        if (permission === 'denied') {
          setError(
            'Chrome has blocked the microphone for this site. Click the mic/sliders icon in the address bar → Microphone → Allow, then reload and try again.'
          );
        } else if (permission === 'granted') {
          setError(
            'The site is allowed, but Windows is blocking the microphone for Chrome. Open Windows Settings → Privacy & security → Microphone, turn on microphone access and “Let desktop apps access your microphone”, then restart Chrome.'
          );
        } else {
          setError('Microphone permission was dismissed or blocked. Click Allow when Chrome asks, then hold the mic again.');
        }
      } else if (mediaError?.name === 'NotFoundError') {
        setError('No microphone was found. Connect or enable a microphone in Windows Settings → Privacy & security → Microphone.');
      } else if (mediaError?.name === 'NotReadableError') {
        setError('The microphone is being used by another app. Close it and try again.');
      } else {
        setError(
          `Could not access the microphone: ${mediaError?.message || mediaError?.name || 'unknown error'}`
        );
      }
      return null;
    }
  };

  const startListening = async () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSupported(false);
      setError('Voice input is not supported in this browser. Use Chrome or Edge.');
      return;
    }
    if (startingRef.current || recognitionRef.current) return;

    startingRef.current = true;
    abortedRef.current = false;
    stopLevelMeter();
    ensureAudioContext();
    setError(null);
    setListening(true);
    setRequesting(true);

    const stream = await requestMicrophone();
    setRequesting(false);

    if (!stream || !holdingRef.current) {
      stream?.getTracks().forEach((track) => track.stop());
      startingRef.current = false;
      setListening(false);
      return;
    }

    startLevelMeter(stream);
    setTranscript('');
    setInterim('');
    transcriptRef.current = '';
    interimRef.current = '';

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let failed = false;

    recognition.onresult = (event: any) => {
      let finalText = '';
      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) finalText += result[0].transcript;
        else interimText += result[0].transcript;
      }
      if (finalText) {
        transcriptRef.current = `${transcriptRef.current} ${finalText}`.trim();
        setTranscript(transcriptRef.current);
      }
      interimRef.current = interimText;
      setInterim(interimText);
    };

    recognition.onerror = (event: any) => {
      failed = true;
      stopLevelMeter();
      setListening(false);
      setInterim('');
      interimRef.current = '';
      const messages: Record<string, string> = {
        'not-allowed':
          'Chrome blocked speech recognition for this site. Allow the microphone, then reload the page.',
        'service-not-allowed': 'Speech recognition is blocked by this browser or by a policy on this computer.',
        'no-speech': 'I did not catch that. Hold the mic and speak, then release.',
        'audio-capture': 'No microphone was found.',
        network: 'Speech recognition needs an internet connection.',
      };
      setError(messages[event.error] || `Speech recognition stopped: ${event.error}`);
    };

    recognition.onend = () => {
      const heard = (transcriptRef.current || interimRef.current).trim();
      recognitionRef.current = null;
      stopLevelMeter();
      setListening(false);
      setInterim('');
      interimRef.current = '';

      if (abortedRef.current || failed) return;

      if (heard) onTranscript(heard);
      else setError('I did not catch that. Hold the mic and speak, then release.');
    };

    recognitionRef.current = recognition;
    startingRef.current = false;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      stopLevelMeter();
      setListening(false);
      setError('Could not start voice input. Try again.');
    }
  };

  const stopListening = () => {
    holdingRef.current = false;
    setListening(false);
    stopLevelMeter();
    const recognition = recognitionRef.current;
    if (!recognition) return;
    try {
      recognition.stop();
    } catch {
      recognitionRef.current = null;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          <p className="text-sm text-gray-600 dark:text-gray-400">{intro}</p>

          {example && (
            <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-100">
              Try: &ldquo;{example}&rdquo;
            </div>
          )}

          {!supported && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
              Voice input needs Chrome or Edge.
            </div>
          )}

          <div className="flex flex-col items-center gap-3 py-2">
            <button
              type="button"
              onPointerDown={(event) => {
                event.preventDefault();
                if (!supported) return;
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  // pointer capture is best-effort
                }
                holdingRef.current = true;
                void startListening();
              }}
              onPointerUp={(event) => {
                event.preventDefault();
                stopListening();
              }}
              onPointerCancel={stopListening}
              onLostPointerCapture={stopListening}
              onContextMenu={(event) => event.preventDefault()}
              onKeyDown={(event) => {
                if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
                  event.preventDefault();
                  holdingRef.current = true;
                  void startListening();
                }
              }}
              onKeyUp={(event) => {
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault();
                  stopListening();
                }
              }}
              disabled={!supported}
              aria-label="Hold to record"
              className={`relative flex h-24 w-24 touch-none select-none items-center justify-center rounded-full text-white shadow-lg transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50 ${
                listening ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {listening && (
                <span className="absolute inset-0 animate-ping rounded-full bg-red-500/40" />
              )}
              {listening ? (
                <StopIcon className="h-10 w-10" />
              ) : (
                <MicrophoneIcon className="h-10 w-10" />
              )}
            </button>
            <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {requesting
                ? 'Waiting for microphone permission…'
                : listening
                ? 'Listening… release to transcribe'
                : 'Press and hold to speak'}
            </p>

            {listening && (
              <div
                className="flex h-14 w-full max-w-[280px] items-end justify-center gap-1"
                aria-hidden="true"
              >
                {levels.map((level, index) => (
                  <span
                    key={index}
                    className="w-1.5 rounded-full bg-blue-500/80 transition-[height] duration-100 ease-out dark:bg-blue-400"
                    style={{ height: `${Math.max(4, Math.round(level * 48))}px` }}
                  />
                ))}
              </div>
            )}
          </div>

          {listening && !transcript && !interim && (
            <div
              className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200"
              aria-live="polite"
            >
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-red-500" />
              <span>Listening… your words will appear here as you speak.</span>
            </div>
          )}

          {(transcript || interim) && (
            <div
              className="rounded-md border border-gray-300 bg-gray-50 p-3 dark:border-gray-600 dark:bg-gray-800"
              aria-live="polite"
            >
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Live transcript
              </p>
              <p className="text-sm text-gray-900 dark:text-white">
                {transcript}
                {interim && (
                  <span className="text-gray-500 dark:text-gray-400"> {interim}</span>
                )}
                {listening && (
                  <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-gray-500 align-text-bottom dark:bg-gray-300" />
                )}
              </p>
            </div>
          )}

          {error && (
            <p
              className="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300"
              role="alert"
            >
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              Cancel
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

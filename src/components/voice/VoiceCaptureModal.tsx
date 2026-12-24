'use client';

import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { MicrophoneIcon, StopIcon } from '@heroicons/react/24/outline';
import { useVoiceCapture } from '@/hooks/use-voice-capture';

interface VoiceCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTranscript: (transcript: string) => void;
  title?: string;
  intro?: string;
  example?: string;
}

/**
 * Hold-to-talk capture with a live input level meter and live streaming
 * transcript. Audio is streamed to the server (OpenRouter realtime Inworld
 * STT) while held; the final transcript is handed back to the caller, which
 * owns the editable form.
 */
export function VoiceCaptureModal({
  isOpen,
  onClose,
  onTranscript,
  title = 'Add by Voice',
  intro = 'Press and hold the microphone and describe what you need. Release it when you are done.',
  example,
}: VoiceCaptureModalProps) {
  const {
    listening,
    requesting,
    transcribing,
    supported,
    error,
    levels,
    transcript: liveTranscript,
    interim: liveInterim,
    start,
    stop,
    cancel,
    clearError,
  } = useVoiceCapture();

  const [lastHeard, setLastHeard] = useState('');

  useEffect(() => {
    if (!isOpen) {
      cancel();
      setLastHeard('');
      clearError();
    }
  }, [isOpen, cancel, clearError]);

  const handleClose = () => {
    cancel();
    setLastHeard('');
    clearError();
    onClose();
  };

  const handleRelease = async () => {
    const text = await stop();
    if (text) {
      setLastHeard(text);
      onTranscript(text);
    }
  };

  const busy = listening || requesting || transcribing;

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
                if (!supported || transcribing) return;
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  // pointer capture is best-effort
                }
                void start();
              }}
              onPointerUp={(event) => {
                event.preventDefault();
                void handleRelease();
              }}
              onPointerCancel={() => void handleRelease()}
              onLostPointerCapture={() => void handleRelease()}
              onContextMenu={(event) => event.preventDefault()}
              onKeyDown={(event) => {
                if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
                  event.preventDefault();
                  if (!supported || transcribing) return;
                  void start();
                }
              }}
              onKeyUp={(event) => {
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault();
                  void handleRelease();
                }
              }}
              disabled={!supported || transcribing}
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
                ? 'Recording… release to transcribe'
                : transcribing
                ? 'Transcribing…'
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

            {transcribing && (
              <p className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400" aria-live="polite">
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-blue-500" />
                Transcribing your recording…
              </p>
            )}
          </div>

          {listening && !liveTranscript && !liveInterim && (
            <div
              className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200"
              aria-live="polite"
            >
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-red-500" />
              <span>Listening… your words will appear here as you speak.</span>
            </div>
          )}

          {(liveTranscript || liveInterim) && (
            <div
              className="rounded-md border border-gray-300 bg-gray-50 p-3 dark:border-gray-600 dark:bg-gray-800"
              aria-live="polite"
            >
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Live transcript
              </p>
              <p className="text-sm text-gray-900 dark:text-white">
                {liveTranscript}
                {liveInterim && (
                  <span className="text-gray-500 dark:text-gray-400"> {liveInterim}</span>
                )}
                {listening && (
                  <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-gray-500 align-text-bottom dark:bg-gray-300" />
                )}
              </p>
            </div>
          )}

          {lastHeard && !busy && (
            <div
              className="rounded-md border border-gray-300 bg-gray-50 p-3 dark:border-gray-600 dark:bg-gray-800"
              aria-live="polite"
            >
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Heard
              </p>
              <p className="text-sm text-gray-900 dark:text-white">{lastHeard}</p>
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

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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import Select from '@/components/ui/select';
import { useCategories } from '@/hooks/use-categories';
import { Employee } from '@/services/employee.service';
import { Client } from '@/services/client.service';
import {
  ParsedVoiceTask,
  VoiceTaskPriority,
  parseVoiceTask,
} from '@/lib/voice-task-parser';
import {
  MicrophoneIcon,
  StopIcon,
  ArrowPathIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

export interface VoiceTaskFormData {
  title: string;
  description: string;
  dueDate: string;
  priority: VoiceTaskPriority;
  status: 'pending';
  assignedTo: string;
  categoryId?: string;
  contactId?: string;
}

interface VoiceTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: VoiceTaskFormData) => Promise<void>;
  employees: Employee[];
  clients: Client[];
}

const emptyForm = {
  title: '',
  description: '',
  dueDate: '',
  priority: 'medium' as VoiceTaskPriority,
  categoryId: '',
};

const LEVEL_BARS = 24;

/**
 * Speak a task, review the parsed draft, then create it.
 * Speech recognition uses the browser's Web Speech API (Chrome / Edge);
 * parsing is local and every field stays editable.
 */
export function VoiceTaskModal({
  isOpen,
  onClose,
  onSubmit,
  employees,
  clients,
}: VoiceTaskModalProps) {
  const { categories } = useCategories();
  const activeCategories = categories.filter((category) => category.isActive !== false);

  const [stage, setStage] = useState<'capture' | 'preview'>('capture');
  const [listening, setListening] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [supported, setSupported] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [parsed, setParsed] = useState<ParsedVoiceTask | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [selectedEmployees, setSelectedEmployees] = useState<Employee[]>([]);
  const [selectedClients, setSelectedClients] = useState<Client[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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
  const dataRef = useRef({ employees, clients, activeCategories });
  dataRef.current = { employees, clients, activeCategories };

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
        if (timestamp - lastPaint < 50) return; // ~20 fps is plenty for a level meter
        lastPaint = timestamp;

        analyser.getByteFrequencyData(bins);
        const next = Array.from({ length: LEVEL_BARS }, (_, band) => {
          let sum = 0;
          for (let i = 0; i < bandSize; i += 1) {
            sum += bins[band * bandSize + i] || 0;
          }
          const average = sum / bandSize;
          // Speech usually peaks well below 255 — scale so normal speech fills the bars.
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
    setStage('capture');
    setListening(false);
    setRequesting(false);
    setTranscript('');
    setInterim('');
    transcriptRef.current = '';
    interimRef.current = '';
    setParsed(null);
    setForm(emptyForm);
    setSelectedEmployees([]);
    setSelectedClients([]);
    setError(null);
    setSaving(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const finishCapture = (text: string) => {
    const { employees: currentEmployees, clients: currentClients, activeCategories: currentCategories } =
      dataRef.current;
    const result = parseVoiceTask({
      transcript: text,
      employees: currentEmployees,
      clients: currentClients,
      categories: currentCategories.map((category) => ({
        id: category.id,
        name: category.name,
      })),
    });

    setParsed(result);
    setForm({
      title: result.title,
      description: result.description,
      dueDate: result.dueDate,
      priority: result.priority,
      categoryId: result.categoryId,
    });
    setSelectedEmployees(
      currentEmployees.filter((employee) => employee.id && result.assignedTo.includes(employee.id))
    );
    setSelectedClients(
      currentClients.filter((client) => client.id && result.clientIds.includes(client.id))
    );
    setStage('preview');
    setError(null);
  };

  // Ask for the mic explicitly first — Chromium only reliably prompts for
  // permission through getUserMedia, not through SpeechRecognition.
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
            'Chrome has blocked the microphone for this site. Click the mic/sliders icon in the address bar → Microphone → Allow, then reload and try again. If it is not listed there, open chrome://settings/content/microphone.'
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

    // Released before permission resolved (or permission refused).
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
          'Chrome blocked speech recognition for this site. Click the mic icon in the address bar (or open chrome://settings/content/microphone), allow the microphone, then reload the page.',
        'service-not-allowed': 'Speech recognition is blocked by this browser or by a policy on this computer.',
        'no-speech': 'I did not catch that. Hold the mic and speak, then release.',
        'audio-capture': 'No microphone was found.',
        network: 'Speech recognition needs an internet connection.',
      };
      setError(messages[event.error] || `Speech recognition stopped: ${event.error}`);
    };

    recognition.onend = () => {
      // Include any interim text in case the browser did not finalize before stop().
      const heard = (transcriptRef.current || interimRef.current).trim();
      recognitionRef.current = null;
      stopLevelMeter();
      setListening(false);
      setInterim('');
      interimRef.current = '';

      if (abortedRef.current || failed) return;

      if (heard) finishCapture(heard);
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

  const addEmployee = (id: string) => {
    const employee = employees.find((item) => item.id === id);
    if (!employee) return;
    setSelectedEmployees((prev) =>
      prev.some((item) => item.id === id) ? prev : [...prev, employee]
    );
  };

  const addClient = (id: string) => {
    const client = clients.find((item) => item.id === id);
    if (!client) return;
    setSelectedClients((prev) =>
      prev.some((item) => item.id === id) ? prev : [...prev, client]
    );
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const title = form.title.trim();
    if (!title) {
      setError('Task title is required.');
      return;
    }
    if (!form.dueDate) {
      setError('Due date is required.');
      return;
    }
    if (selectedEmployees.length === 0) {
      setError('Select at least one employee to assign this task to.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        title,
        description: form.description.trim(),
        dueDate: form.dueDate,
        priority: form.priority,
        status: 'pending',
        assignedTo: selectedEmployees.map((employee) => employee.id).join(', '),
        categoryId: form.categoryId || undefined,
        contactId: selectedClients.map((client) => client.id).join(', ') || undefined,
      });
      handleClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error && submitError.message
          ? submitError.message
          : 'Failed to create task. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {stage === 'capture' ? 'Add Task by Voice' : 'Review Spoken Task'}
          </DialogTitle>
        </DialogHeader>

        {stage === 'capture' ? (
          <div className="space-y-5">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Press and hold the microphone and describe the task in one sentence.
              Release it when you are done. You will be able to review and edit
              everything before it is created.
            </p>

            <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-100">
              Try: &ldquo;Prepare GST return for Acme Traders by Friday, high priority,
              assign to Priya.&rdquo;
            </div>

            {!supported && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
                Voice input needs Chrome or Edge. You can still create the task with the
                normal Add New Task button.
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
                  listening
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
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

            {listening && (
              <p className="text-center text-xs text-gray-500 dark:text-gray-400">
                Release the button when you are done — the speech is transcribed and the
                preview opens.
              </p>
            )}

            {error && (
              <p className="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300" role="alert">
                {error}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              {transcript && !listening && (
                <Button type="button" onClick={() => finishCapture(transcript)}>
                  Open preview
                </Button>
              )}
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {parsed && (
              <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
                <span className="font-medium text-gray-800 dark:text-gray-200">Heard: </span>
                {parsed.description}
              </div>
            )}

            <Input
              id="voice-title"
              label="Task Title"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              maxLength={200}
              required
              disabled={saving}
            />

            <div>
              <Label htmlFor="voice-description">Description</Label>
              <Textarea
                id="voice-description"
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                rows={3}
                maxLength={1000}
                className="mt-1"
                disabled={saving}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="voice-due-date">Due Date</Label>
                <input
                  id="voice-due-date"
                  type="date"
                  value={form.dueDate}
                  onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                  required
                  disabled={saving}
                />
              </div>

              <div>
                <Label htmlFor="voice-priority">Priority</Label>
                <Select
                  id="voice-priority"
                  value={form.priority}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      priority: event.target.value as VoiceTaskPriority,
                    })
                  }
                  className="mt-1"
                  disabled={saving}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="voice-employee">Assigned Users</Label>
              <Select
                id="voice-employee"
                value=""
                onChange={(event) => addEmployee(event.target.value)}
                className="mt-1"
                disabled={saving || employees.length === 0}
              >
                <option value="">
                  {employees.length === 0 ? 'No employees available' : 'Select an employee…'}
                </option>
                {employees
                  .filter(
                    (employee) =>
                      employee.id &&
                      !selectedEmployees.some((selected) => selected.id === employee.id)
                  )
                  .map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.name}
                      {employee.role ? ` — ${employee.role}` : ''}
                    </option>
                  ))}
              </Select>

              {selectedEmployees.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {selectedEmployees.map((employee) => (
                    <span
                      key={employee.id}
                      className="flex items-center gap-1 rounded-md border border-gray-300 bg-gray-50 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
                    >
                      {employee.name}
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedEmployees((prev) =>
                            prev.filter((item) => item.id !== employee.id)
                          )
                        }
                        className="rounded p-0.5 text-red-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-900/20"
                        aria-label={`Remove ${employee.name}`}
                        disabled={saving}
                      >
                        <XMarkIcon className="h-4 w-4" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <Label htmlFor="voice-client">Clients</Label>
              <Select
                id="voice-client"
                value=""
                onChange={(event) => addClient(event.target.value)}
                className="mt-1"
                disabled={saving || clients.length === 0}
              >
                <option value="">
                  {clients.length === 0 ? 'No clients available' : 'Select a client…'}
                </option>
                {clients
                  .filter(
                    (client) =>
                      client.id &&
                      !selectedClients.some((selected) => selected.id === client.id)
                  )
                  .map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.clientName}
                      {client.businessName ? ` — ${client.businessName}` : ''}
                    </option>
                  ))}
              </Select>

              {selectedClients.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {selectedClients.map((client) => (
                    <span
                      key={client.id}
                      className="flex items-center gap-1 rounded-md border border-gray-300 bg-gray-50 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
                    >
                      {client.clientName}
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedClients((prev) =>
                            prev.filter((item) => item.id !== client.id)
                          )
                        }
                        className="rounded p-0.5 text-red-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-900/20"
                        aria-label={`Remove ${client.clientName}`}
                        disabled={saving}
                      >
                        <XMarkIcon className="h-4 w-4" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <Label htmlFor="voice-category">Category</Label>
              <Select
                id="voice-category"
                value={form.categoryId}
                onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
                className="mt-1"
                disabled={saving}
              >
                <option value="">Select a category (optional)</option>
                {activeCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </div>

            {error && (
              <p className="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300" role="alert">
                {error}
              </p>
            )}

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setStage('capture');
                  setParsed(null);
                  setError(null);
                }}
                disabled={saving}
                className="flex items-center gap-2"
              >
                <ArrowPathIcon className="h-4 w-4" />
                Speak again
              </Button>
              <Button type="submit" loading={saving} disabled={saving} className="text-white">
                Create Task
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

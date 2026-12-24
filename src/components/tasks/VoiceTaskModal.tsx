'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useVoiceCapture } from '@/hooks/use-voice-capture';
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

/**
 * Speak a task, review the parsed draft, then create it.
 * Audio is streamed to the server (OpenRouter realtime Inworld STT) while
 * held, with live interim text; parsing is local and every field stays editable.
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
  const [parsed, setParsed] = useState<ParsedVoiceTask | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [selectedEmployees, setSelectedEmployees] = useState<Employee[]>([]);
  const [selectedClients, setSelectedClients] = useState<Client[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dataRef = useRef({ employees, clients, activeCategories });
  dataRef.current = { employees, clients, activeCategories };

  const {
    listening,
    requesting,
    transcribing,
    supported,
    error: voiceError,
    levels,
    transcript: liveTranscript,
    interim: liveInterim,
    start,
    stop,
    cancel,
    clearError,
  } = useVoiceCapture();

  const displayError = error || voiceError;

  const reset = () => {
    cancel();
    clearError();
    setStage('capture');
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

  // Ensure capture stops if the modal is closed from outside.
  useEffect(() => {
    if (!isOpen) cancel();
  }, [isOpen, cancel]);

  const handleRelease = async () => {
    const text = await stop();
    if (text) finishCapture(text);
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

            {transcribing && (
              <div
                className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200"
                aria-live="polite"
              >
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-blue-500" />
                <span>Transcribing your recording…</span>
              </div>
            )}

            {listening && (
              <p className="text-center text-xs text-gray-500 dark:text-gray-400">
                Release the button when you are done — the recording is transcribed and the
                preview opens.
              </p>
            )}

            {displayError && (
              <p className="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300" role="alert">
                {displayError}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleClose}>
                Cancel
              </Button>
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

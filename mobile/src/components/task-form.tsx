import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { Button, Input, Row, T } from '@/components/ui';
import { DatePickerModal, displayDate, PickerField } from '@/components/pickers';
import { api } from '@/lib/api';
import { loadEmployeeOptions } from '@/lib/options';
import { colors, fonts } from '@/lib/theme';
import type { FormOption } from '@/lib/access';
import type { Task } from '@/lib/types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const STATUSES = ['pending', 'in-progress', 'completed'];

export function TaskFormModal({
  visible,
  task,
  onClose,
  onSaved,
}: {
  visible: boolean;
  task: Task | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState('medium');
  const [status, setStatus] = useState('pending');
  const [assignedTo, setAssignedTo] = useState<string[]>([]);
  const [employees, setEmployees] = useState<FormOption[]>([]);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyboardUp, setKeyboardUp] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardUp(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    setTitle(task?.title ?? '');
    setDescription(task?.description ?? '');
    setDueDate(task?.dueDate ? String(task.dueDate).slice(0, 10) : '');
    setPriority(task?.priority ?? 'medium');
    setStatus(task?.status === 'todo' ? 'pending' : task?.status ?? 'pending');
    setAssignedTo(Array.isArray(task?.assignedTo) ? task.assignedTo : []);
    setQuery('');
    setKeyboardUp(false);
    setDatePickerOpen(false);
    setError(null);
    loadEmployeeOptions()
      .then(setEmployees)
      .catch(() => setEmployees([]));
  }, [visible, task]);

  const submit = async () => {
    if (!title.trim()) return setError('Title is required.');
    if (!DATE_RE.test(dueDate)) return setError('Due date must be YYYY-MM-DD.');

    setSaving(true);
    setError(null);
    try {
      const body = {
        title: title.trim(),
        description: description.trim() || undefined,
        dueDate: new Date(dueDate).toISOString(),
        priority,
        status,
        assignedTo,
      };
      if (task) await api.put(`/api/tasks/${task.id}`, body);
      else await api.post('/api/tasks', body);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save task');
    } finally {
      setSaving(false);
    }
  };

  const needle = query.trim().toLowerCase();
  const filteredEmployees = needle
    ? employees.filter((employee) => employee.label.toLowerCase().includes(needle))
    : employees;

  return (
    <>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, keyboardUp && styles.backdropKeyboard]}>
        <View style={[styles.sheet, keyboardUp && styles.sheetKeyboard]}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <T variant="h2">{task ? 'Edit task' : 'New task'}</T>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </Row>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={{ gap: 12 }}>
              <Input label="Title" value={title} onChangeText={setTitle} placeholder="Task title" />
              <Input
                label="Description"
                value={description}
                onChangeText={setDescription}
                placeholder="Optional details"
                multiline
              />
              <PickerField
                label="Due date"
                value={displayDate(dueDate)}
                placeholder="Pick a date"
                onPress={() => setDatePickerOpen(true)}
              />

              <ChipRow label="Priority" options={PRIORITIES} value={[priority]} onChange={(v) => setPriority(v[0])} />
              <ChipRow label="Status" options={STATUSES} value={[status]} onChange={(v) => setStatus(v[0])} />

              <View style={{ gap: 8 }}>
                <T variant="label">
                  Assignees{assignedTo.length > 0 ? ` · ${assignedTo.length} selected` : ''}
                </T>
                {employees.length === 0 ? (
                  <T variant="muted" style={{ fontSize: 12 }}>
                    Loading employees…
                  </T>
                ) : (
                  <>
                    <Input
                      value={query}
                      onChangeText={setQuery}
                      placeholder="Search people"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    {filteredEmployees.length === 0 ? (
                      <T variant="muted" style={{ fontSize: 12 }}>
                        No people match “{query.trim()}”.
                      </T>
                    ) : (
                      <View style={styles.chips}>
                        {filteredEmployees.map((employee) => {
                          const active = assignedTo.includes(employee.value);
                          return (
                            <Pressable
                              key={employee.value}
                              onPress={() =>
                                setAssignedTo((prev) =>
                                  active
                                    ? prev.filter((id) => id !== employee.value)
                                    : [...prev, employee.value]
                                )
                              }
                              style={[styles.chip, active && styles.chipActive]}>
                              <T
                                style={{
                                  fontSize: 12,
                                  fontFamily: fonts.medium,
                                  color: active ? colors.brand : colors.muted,
                                }}>
                                {employee.label}
                              </T>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </>
                )}
              </View>
            </View>
          </ScrollView>

          {error ? <T style={{ color: colors.danger, fontSize: 13 }}>{error}</T> : null}

          <Row style={{ gap: 8 }}>
            <Button title="Cancel" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Button title="Save" loading={saving} onPress={() => void submit()} style={{ flex: 1 }} />
          </Row>
        </View>
      </KeyboardAvoidingView>
      </Modal>

      <DatePickerModal
        visible={datePickerOpen}
        value={dueDate}
        onClose={() => setDatePickerOpen(false)}
        onSelect={setDueDate}
      />
    </>
  );
}

function ChipRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <T variant="label">{label}</T>
      <View style={styles.chips}>
        {options.map((option) => {
          const active = value.includes(option);
          return (
            <Pressable
              key={option}
              onPress={() => onChange([option])}
              style={[styles.chip, active && styles.chipActive]}>
              <T
                style={{
                  fontSize: 12,
                  fontFamily: fonts.medium,
                  color: active ? colors.brand : colors.muted,
                }}>
                {option}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 24, 40, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  // Keyboard open: use all space above the keyboard instead of a shrunken card.
  backdropKeyboard: { justifyContent: 'flex-end', paddingBottom: 8 },
  sheet: {
    width: '100%',
    maxHeight: '88%',
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  sheetKeyboard: { flex: 1, maxHeight: '100%' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brandSoft },
});

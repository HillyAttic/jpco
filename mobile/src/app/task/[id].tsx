import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Empty, Input, Loader, Row, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Task, TaskComment } from '@/lib/types';

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [task, setTask] = useState<Task | null>(null);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [t, c] = await Promise.all([
        api.get<Task>(`/api/tasks/${id}`),
        api.get<TaskComment[]>(`/api/tasks/${id}/comments`),
      ]);
      setTask(t);
      setComments(Array.isArray(c) ? c : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load task');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async () => {
    if (!task) return;
    setSaving(true);
    try {
      const updated = await api.patch<Task>(`/api/tasks/${task.id}/complete`);
      setTask(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update task');
    } finally {
      setSaving(false);
    }
  };

  const sendComment = async () => {
    if (!id || !draft.trim()) return;
    const content = draft.trim();
    setDraft('');
    setSaving(true);
    try {
      const created = await api.post<TaskComment>(`/api/tasks/${id}/comments`, { content });
      setComments((prev) => [...prev, created]);
    } catch (e) {
      setDraft(content);
      setError(e instanceof Error ? e.message : 'Could not post comment');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Screen>
        <Loader />
      </Screen>
    );
  }

  if (!task) {
    return (
      <Screen>
        <Empty message={error ?? 'Task not found.'} />
      </Screen>
    );
  }

  const done = task.status === 'completed';

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}>
      <Screen>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <T variant="title" style={[styles.title, done && styles.doneTitle]}>
            {task.title}
          </T>
          <Badge label={task.priority} tone={task.priority === 'urgent' ? 'danger' : 'brand'} />
        </Row>
        <T variant="muted">
          Status: {task.status} · Due {fmtDate(task.dueDate)}
        </T>

        {task.description ? (
          <Card>
            <T>{task.description}</T>
          </Card>
        ) : null}

        {error ? <T style={{ color: colors.danger }}>{error}</T> : null}

        <Button
          title={done ? 'Reopen task' : 'Mark complete'}
          variant={done ? 'secondary' : 'primary'}
          onPress={() => void toggle()}
          loading={saving}
        />

        <T variant="h2" style={{ marginTop: 8 }}>
          Comments ({comments.length})
        </T>
        {comments.length === 0 ? <Empty message="No comments yet." /> : null}
        {comments.map((comment) => (
          <Card key={comment.id} style={{ paddingVertical: 12 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T style={{ fontWeight: '600' }}>{comment.author}</T>
              <T variant="muted" style={{ fontSize: 12 }}>
                {fmtDate(comment.createdAt)} {fmtTime(comment.createdAt)}
              </T>
            </Row>
            <T variant="muted">{comment.content}</T>
          </Card>
        ))}

        <View style={{ gap: 8 }}>
          <Input
            value={draft}
            onChangeText={setDraft}
            placeholder="Add a comment…"
            multiline
          />
          <Button
            title="Send"
            onPress={() => void sendComment()}
            disabled={!draft.trim()}
            loading={saving}
          />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  title: { flex: 1 },
  doneTitle: { textDecorationLine: 'line-through', color: colors.muted },
});

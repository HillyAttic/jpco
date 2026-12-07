import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Empty, Input, Loader, Row, Screen, T } from '@/components/ui';
import { TaskFormModal } from '@/components/task-form';
import { useAccess } from '@/hooks/use-access';
import { api, peekCache } from '@/lib/api';
import { fmtDate, fmtTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Task, TaskComment } from '@/lib/types';

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { uid, isManager } = useAccess();
  const [task, setTask] = useState<Task | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const taskPath = `/api/tasks/${id}`;
    const commentsPath = `/api/tasks/${id}/comments`;
    const cachedTask = peekCache<Task>(taskPath);
    const cachedComments = peekCache<TaskComment[]>(commentsPath);
    if (cachedTask) {
      setTask(cachedTask);
      setLoading(false);
    }
    if (cachedComments) setComments(cachedComments);
    try {
      const [t, c, n] = await Promise.all([
        api.get<Task>(taskPath),
        api.get<TaskComment[]>(commentsPath),
        api.get<Record<string, string>>('/api/users/names').catch(() => ({})),
      ]);
      setTask(t);
      setComments(Array.isArray(c) ? c : []);
      setNames(n ?? {});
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

  const remove = () => {
    if (!task) return;
    Alert.alert('Delete task?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await api.del(`/api/tasks/${task.id}`);
              // Deep-link/notification opens have no history to go back to.
              if (router.canGoBack()) router.back();
              else router.replace('/tasks');
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not delete task');
            }
          })();
        },
      },
    ]);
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

        <Card style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between', gap: 12 }}>
            <T variant="muted">Assigned to</T>
            <T style={{ flex: 1, textAlign: 'right' }}>
              {task.assignedTo?.length
                ? task.assignedTo.map((assigneeId) => names[assigneeId] || 'Unknown user').join(', ')
                : 'No one'}
            </T>
          </Row>
          <Row style={{ justifyContent: 'space-between', gap: 12 }}>
            <T variant="muted">Assigned by</T>
            <T style={{ flex: 1, textAlign: 'right' }}>
              {task.createdBy ? names[task.createdBy] || 'Unknown user' : '—'}
            </T>
          </Row>
        </Card>

        {error ? <T style={{ color: colors.danger }}>{error}</T> : null}

        <Button
          title={done ? 'Reopen task' : 'Mark complete'}
          variant={done ? 'secondary' : 'primary'}
          onPress={() => void toggle()}
          loading={saving}
        />

        {isManager || (task.assignedTo ?? []).includes(uid) ? (
          <Row style={{ gap: 8 }}>
            <Button
              title="Edit"
              variant="secondary"
              onPress={() => setFormOpen(true)}
              style={{ flex: 1 }}
            />
            {isManager ? (
              <Button title="Delete" variant="danger" onPress={remove} style={{ flex: 1 }} />
            ) : null}
          </Row>
        ) : null}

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

        <TaskFormModal
          visible={formOpen}
          task={task}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            void load();
          }}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  title: { flex: 1 },
  doneTitle: { textDecorationLine: 'line-through', color: colors.muted },
});

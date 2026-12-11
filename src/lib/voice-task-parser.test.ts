import { parseVoiceTask } from '@/lib/voice-task-parser';

const now = new Date(2026, 11, 11); // 11 Dec 2026, local time

describe('parseVoiceTask', () => {
  it('extracts title, date, priority, assignee, client and category', () => {
    const result = parseVoiceTask({
      transcript:
        'Add task prepare GST return for Acme Traders by tomorrow, high priority, assign to Priya Sharma, category GST',
      now,
      employees: [
        { id: 'e1', name: 'Priya Sharma' },
        { id: 'e2', name: 'Rahul Verma' },
      ],
      clients: [{ id: 'c1', clientName: 'Acme Traders' }],
      categories: [{ id: 'cat1', name: 'GST' }],
    });

    expect(result.title).toBe('Prepare GST return');
    expect(result.dueDate).toBe('2026-12-12');
    expect(result.priority).toBe('high');
    expect(result.assignedTo).toEqual(['e1']);
    expect(result.clientIds).toEqual(['c1']);
    expect(result.categoryId).toBe('cat1');
  });

  it('keeps names in the title when no clause marker is spoken', () => {
    const result = parseVoiceTask({
      transcript: 'Remind me to call Rahul tomorrow low priority',
      now,
      employees: [{ id: 'e2', name: 'Rahul Verma' }],
      clients: [],
      categories: [],
    });

    expect(result.title).toBe('Call Rahul');
    expect(result.dueDate).toBe('2026-12-12');
    expect(result.priority).toBe('low');
    expect(result.assignedTo).toEqual(['e2']);
  });

  it('defaults to tomorrow and medium priority when nothing is spoken', () => {
    const result = parseVoiceTask({
      transcript: 'Create a task to review the audit file',
      now,
    });

    expect(result.title).toBe('Review the audit file');
    expect(result.dueDate).toBe('2026-12-12');
    expect(result.priority).toBe('medium');
    expect(result.assignedTo).toEqual([]);
  });
});

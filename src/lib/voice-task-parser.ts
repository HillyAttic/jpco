/**
 * Turns a spoken task sentence into draft task fields.
 * Everything here runs locally — the transcript never leaves the browser.
 */

export type VoiceTaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface VoiceEmployeeOption {
  id?: string;
  name: string;
}

export interface VoiceClientOption {
  id?: string;
  clientName: string;
  businessName?: string;
}

export interface VoiceCategoryOption {
  id: string;
  name: string;
}

export interface ParseVoiceTaskInput {
  transcript: string;
  employees?: VoiceEmployeeOption[];
  clients?: VoiceClientOption[];
  categories?: VoiceCategoryOption[];
  now?: Date;
}

export interface ParsedVoiceTask {
  title: string;
  description: string;
  dueDate: string;
  priority: VoiceTaskPriority;
  assignedTo: string[];
  clientIds: string[];
  categoryId: string;
}

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const MONTH_PATTERN =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t)?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalISODate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsPhrase(text: string, phrase: string): boolean {
  if (!phrase.trim()) return false;
  return new RegExp(`(^|\\W)${escapeRegExp(phrase.trim())}(\\W|$)`, 'i').test(text);
}

function monthIndex(token: string): number {
  const normalized = token.toLowerCase();
  const index = MONTHS.findIndex(
    (month) => month === normalized || month.startsWith(normalized.slice(0, 3))
  );
  return index;
}

function resolveYearMonthDay(day: number, month: number, year: number | undefined, today: Date): Date {
  const target = new Date(year ?? today.getFullYear(), month, day);
  // A bare "15 December" in the past almost always means next year.
  if (!year && target < today) {
    target.setFullYear(target.getFullYear() + 1);
  }
  return target;
}

function extractDueDate(
  text: string,
  today: Date
): { date: string; phrase: string } | null {
  // Explicit ISO date first.
  let match = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (match) {
    return {
      date: toLocalISODate(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))),
      phrase: match[0],
    };
  }

  match = text.match(/\b(?:(?:due|by|on|before)\s+)?(day after tomorrow)\b/i);
  if (match) return { date: toLocalISODate(addDays(today, 2)), phrase: match[0] };

  match = text.match(/\b(?:(?:due|by|on|before)\s+)?(tomorrow)\b/i);
  if (match) return { date: toLocalISODate(addDays(today, 1)), phrase: match[0] };

  match = text.match(/\b(?:(?:due|by|on|before)\s+)?(today)\b/i);
  if (match) return { date: toLocalISODate(today), phrase: match[0] };

  match = text.match(/\bin\s+(\d{1,2})\s+days?\b/i);
  if (match) return { date: toLocalISODate(addDays(today, Number(match[1]))), phrase: match[0] };

  match = text.match(/\bin\s+(\d{1,2})\s+weeks?\b/i);
  if (match) return { date: toLocalISODate(addDays(today, Number(match[1]) * 7)), phrase: match[0] };

  match = text.match(/\bnext\s+week\b/i);
  if (match) return { date: toLocalISODate(addDays(today, 7)), phrase: match[0] };

  // "15 December", "15th of Dec", "December 15"
  match = text.match(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_PATTERN}\\b`, 'i')
  );
  if (match) {
    const target = resolveYearMonthDay(Number(match[1]), monthIndex(match[2]), undefined, today);
    return { date: toLocalISODate(target), phrase: match[0] };
  }

  match = text.match(
    new RegExp(`\\b${MONTH_PATTERN}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i')
  );
  if (match) {
    const target = resolveYearMonthDay(Number(match[2]), monthIndex(match[1]), undefined, today);
    return { date: toLocalISODate(target), phrase: match[0] };
  }

  // dd/mm or dd/mm/yyyy (Indian order).
  match = text.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]) - 1;
    if (day >= 1 && day <= 31 && month >= 0 && month <= 11) {
      const rawYear = match[3] ? Number(match[3]) : undefined;
      const year = rawYear === undefined ? undefined : rawYear < 100 ? 2000 + rawYear : rawYear;
      const target = resolveYearMonthDay(day, month, year, today);
      return { date: toLocalISODate(target), phrase: match[0] };
    }
  }

  match = text.match(
    new RegExp(`\\b(?:(?:due|by|on|before|this|next|coming)\\s+)?(${WEEKDAYS.join('|')})\\b`, 'i')
  );
  if (match) {
    const targetDay = WEEKDAYS.indexOf(match[1].toLowerCase());
    let diff = (targetDay - today.getDay() + 7) % 7;
    if (diff === 0) diff = 7; // "Friday" said on a Friday means the coming one.
    return { date: toLocalISODate(addDays(today, diff)), phrase: match[0] };
  }

  return null;
}

/** Extract the first spoken calendar date (tomorrow, Friday, 15 December, …). */
export function parseSpokenDate(
  text: string,
  now: Date = new Date()
): { date: string; phrase: string } | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return extractDueDate(text, today);
}

function extractPriority(text: string): { priority: VoiceTaskPriority; phrase: string | null } {
  const patterns: Array<[RegExp, VoiceTaskPriority]> = [
    [/\b(urgent|asap|as soon as possible|immediately)\b/i, 'urgent'],
    [/\b(high[\s-]priority|important)\b/i, 'high'],
    [/\b(medium[\s-]priority|normal priority)\b/i, 'medium'],
    [/\b(low[\s-]priority)\b/i, 'low'],
  ];

  for (const [pattern, priority] of patterns) {
    const match = text.match(pattern);
    if (match) return { priority, phrase: match[0] };
  }

  const explicit = text.match(/\bpriority\s*(?:is\s*)?(low|medium|high|urgent)\b/i);
  if (explicit) {
    return { priority: explicit[1].toLowerCase() as VoiceTaskPriority, phrase: explicit[0] };
  }

  return { priority: 'medium', phrase: null };
}

function matchEmployees(text: string, employees: VoiceEmployeeOption[]) {
  const counts = new Map<string, number>();
  employees.forEach((employee) => {
    const first = (employee.name || '').trim().split(/\s+/)[0]?.toLowerCase();
    if (first) counts.set(first, (counts.get(first) || 0) + 1);
  });

  const ids: string[] = [];
  const phrases: string[] = [];

  employees.forEach((employee) => {
    if (!employee.id) return;
    const name = (employee.name || '').trim();
    if (!name) return;
    const first = name.split(/\s+/)[0];
    const uniqueFirst = first && first.length >= 3 && counts.get(first.toLowerCase()) === 1;

    if (containsPhrase(text, name)) {
      ids.push(employee.id);
      phrases.push(name);
    } else if (uniqueFirst && containsPhrase(text, first)) {
      ids.push(employee.id);
      phrases.push(first);
    }
  });

  return { ids, phrases };
}

function matchClients(text: string, clients: VoiceClientOption[]) {
  const counts = new Map<string, number>();
  clients.forEach((client) => {
    [client.clientName, client.businessName].forEach((candidate) => {
      const first = (candidate || '').trim().split(/\s+/)[0]?.toLowerCase();
      if (first) counts.set(first, (counts.get(first) || 0) + 1);
    });
  });

  const ids: string[] = [];
  const phrases: string[] = [];

  clients.forEach((client) => {
    if (!client.id) return;
    const names = [client.clientName, client.businessName]
      .map((name) => (name || '').trim())
      .filter(Boolean);

    let matchedName: string | null = null;
    for (const name of names) {
      if (containsPhrase(text, name)) {
        matchedName = name;
        break;
      }
    }

    if (!matchedName) {
      for (const name of names) {
        const first = name.split(/\s+/)[0];
        if (first.length >= 3 && counts.get(first.toLowerCase()) === 1 && containsPhrase(text, first)) {
          matchedName = first;
          break;
        }
      }
    }

    if (matchedName) {
      ids.push(client.id);
      phrases.push(matchedName);
    }
  });

  return { ids, phrases };
}

function matchCategory(text: string, categories: VoiceCategoryOption[]) {
  // Longer names first so "GST Return" wins over "GST".
  const sorted = [...categories].sort((a, b) => b.name.length - a.name.length);
  const match = sorted.find((category) => category.name && containsPhrase(text, category.name));
  return match || null;
}

function removePhrases(text: string, phrases: Array<string | null | undefined>): string {
  return phrases.reduce<string>((current, phrase) => {
    if (!phrase) return current;
    return current.replace(new RegExp(escapeRegExp(phrase), 'ig'), ' ');
  }, text);
}

function buildTitle(
  transcript: string,
  stripEarly: Array<string | null | undefined>,
  cutMarkers: string[]
): string {
  let title = transcript;
  title = title.replace(
    /^\s*(?:hey|hi|ok(?:ay)?|please|kindly)?[\s,]*/i,
    ''
  );
  title = title.replace(/^(?:can|could|would)\s+you\s+/i, '');
  title = title.replace(/^(?:i\s+(?:want|need)\s+(?:you\s+)?to)\s+/i, '');
  title = title.replace(
    /^(?:add|create|make|schedule|set\s+up|log|remind\s+me\s+to)\s+/i,
    ''
  );
  title = title.replace(/^(?:a\s+)?(?:new\s+)?task\s+(?:to|for|that)?\s*/i, '');
  title = title.replace(/^(?:to\s+|for\s+)/i, '');

  title = removePhrases(title, stripEarly);

  // Cut a trailing "for <client>", "assign to <person>", "category <x>", "priority <x>" clause
  // while the matched names are still in the text.
  let cutAt = title.length;
  for (const marker of cutMarkers) {
    if (!marker) continue;
    const match = title.match(new RegExp(`\\s+(?:and\\s+)?${marker}`, 'i'));
    if (match && match.index !== undefined) {
      cutAt = Math.min(cutAt, match.index);
    }
  }
  title = title.slice(0, cutAt);

  title = title
    .replace(/[\s,;:.-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) title = 'New task';
  title = title.charAt(0).toUpperCase() + title.slice(1);
  return title.slice(0, 200);
}

export function parseVoiceTask(input: ParseVoiceTaskInput): ParsedVoiceTask {
  const transcript = (input.transcript || '').replace(/\s+/g, ' ').trim();
  const now = input.now || new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const due = extractDueDate(transcript, today);
  const priority = extractPriority(transcript);
  const employees = matchEmployees(transcript, input.employees || []);
  const clients = matchClients(transcript, input.clients || []);
  const category = matchCategory(transcript, input.categories || []);

  const cutMarkers = [
    'assign(?:ed)?\\s+(?:it\\s+)?to',
    'category(?:\\s+is)?',
    ...clients.phrases.map((phrase) => `for\\s+${escapeRegExp(phrase)}\\b`),
    ...employees.phrases.map(
      (phrase) => `(?:assign(?:ed)?\\s+(?:it\\s+)?to|to)\\s+${escapeRegExp(phrase)}\\b`
    ),
  ];

  const title = buildTitle(
    transcript,
    [due?.phrase, priority.phrase],
    cutMarkers
  );

  return {
    title,
    description: transcript.slice(0, 1000),
    dueDate: due?.date || toLocalISODate(addDays(today, 1)),
    priority: priority.priority,
    assignedTo: employees.ids,
    clientIds: clients.ids,
    categoryId: category?.id || '',
  };
}

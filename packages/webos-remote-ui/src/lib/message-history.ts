import { SCREEN_TEXT_LIMIT } from 'app/contract';

const key = 'webos-remote-ui:message-history';
const historyLimit = 5;
let recent: string[] = [];
let storageWritable = true;

export function loadMessageHistory(): string[] {
  if (!storageWritable) return recent;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(saved)) {
      const messages = saved.filter((text): text is string =>
        typeof text === 'string' && !!text.trim() && text.length <= SCREEN_TEXT_LIMIT
      );
      recent = [...new Set(messages)].slice(0, historyLimit);
    }
  } catch {
    // The sheet remains usable when storage is disabled or unreadable.
  }
  return recent;
}

export function rememberMessage(text: string) {
  recent = [text, ...loadMessageHistory().filter((saved) => saved !== text)].slice(0, historyLimit);
  try {
    localStorage.setItem(key, JSON.stringify(recent));
  } catch {
    storageWritable = false;
  }
}

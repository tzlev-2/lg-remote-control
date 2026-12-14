export const SCREEN_TEXT_LIMIT = 500;
export const SCREEN_TITLE_LIMIT = 80;
export const SCREEN_MESSAGE_PARAMETER = 'message';

export interface ScreenMessage {
  text: string;
  title?: string;
}

// JSON can use up to six ASCII bytes per UTF-16 code unit, plus field names.
const encodedLimit = Math.ceil(((SCREEN_TEXT_LIMIT + SCREEN_TITLE_LIMIT) * 6 + 40) * 4 / 3);

export function encodeScreenMessage({ text, title }: ScreenMessage): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(JSON.stringify({ text, title }))) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeScreenMessage(encoded: string): ScreenMessage | null {
  if (!encoded || encoded.length > encodedLimit || /[^A-Za-z0-9_-]/.test(encoded)) return null;
  const padding = (4 - encoded.length % 4) % 4;
  if (padding === 3) return null;
  try {
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padding));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!value || typeof value.text !== 'string' || (value.title !== undefined && typeof value.title !== 'string')) return null;
    return { text: value.text, title: value.title };
  } catch {
    return null;
  }
}

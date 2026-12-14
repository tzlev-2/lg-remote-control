import { encodeScreenMessage, SCREEN_MESSAGE_PARAMETER, type ScreenMessage } from 'app/contract';
import { resolveProxyPath } from '$lib/env';
import { t } from '$lib/texts';

export async function screenMessageUrl(tv: string, message: ScreenMessage, signal: AbortSignal): Promise<string> {
  const query = new URLSearchParams({ tv });
  const response = await fetch(resolveProxyPath(`/api/screen?${query}`), { cache: 'no-store', signal }).catch(() => null);
  if (!response) throw new Error(t.messageScreenFailed);
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.base !== 'string') {
    throw new Error(typeof result?.error === 'string' ? result.error : t.messageScreenFailed);
  }
  if (!URL.canParse(result.base)) throw new Error(t.messageScreenFailed);
  const url = new URL(result.base);
  url.pathname = `${url.pathname.replace(/\/$/, '')}/screen`;
  // Some TV browsers decode the full target URL before parsing its query.
  url.searchParams.set(SCREEN_MESSAGE_PARAMETER, encodeScreenMessage(message));
  return url.href;
}

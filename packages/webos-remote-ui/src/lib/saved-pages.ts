import type { SavedPage } from 'app/contract';
import { resolveProxyPath } from './env';

export async function fetchSavedPages(signal: AbortSignal): Promise<SavedPage[]> {
  const response = await fetch(resolveProxyPath('/api/pages'), { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`pages ${response.status}`);
  return response.json();
}

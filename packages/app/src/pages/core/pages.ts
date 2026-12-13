import { pageUrl, type SavedPage } from '../../contract/index.ts';

export function parsePages(value: unknown): SavedPage[] {
  if (!Array.isArray(value)) throw new Error('Expected an array of saved pages');
  return value.map((page: unknown) => {
    if (page === null || typeof page !== 'object' || !('name' in page) || !('url' in page)) {
      throw new Error('Expected a saved page with a name and URL');
    }
    const { name, url } = page;
    const target = typeof url === 'string' ? pageUrl(url) : null;
    if (typeof name !== 'string' || !name.trim() || !target) {
      throw new Error('Expected a non-empty name and an HTTP or HTTPS URL');
    }
    return { name: name.trim(), url: target };
  });
}

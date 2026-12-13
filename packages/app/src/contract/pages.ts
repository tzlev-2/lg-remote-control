export interface SavedPage {
  name: string;
  url: string;
}

export function pageUrl(value: string): string | null {
  const url = value.trim();
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

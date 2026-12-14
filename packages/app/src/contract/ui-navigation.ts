export const fallbackDocument = '200.html';

export const remoteActivities = ['screen', 'keyboard', 'message', 'page'] as const;
export type RemoteActivity = (typeof remoteActivities)[number];

export const tvTabs = ['remote', 'apps', 'music', 'queue'] as const;
export type TvTab = (typeof tvTabs)[number];

/** Paths that can be bootstrapped by the static fallback document. */
export function isUiNavigation(path: string) {
  return path === '/' ||
    /^\/settings(?:\/[^/]+)?\/?$/.test(path) ||
    /^\/tv\/[^/]+\/(?:apps|queue)\/?$/.test(path) ||
    /^\/tv\/[^/]+\/remote(?:\/(?:screen|keyboard|message|page))?\/?$/.test(path) ||
    /^\/tv\/[^/]+\/music(?:\/[^/]+)*\/?$/.test(path);
}

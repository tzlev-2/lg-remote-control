/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
/// <reference types="@sveltejs/kit" />
import { base, build, files, prerendered, version } from '$service-worker';
import { fallbackDocument, isUiNavigation } from 'app/contract';

const worker = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `remote-${version}`;
const HOME = `${base}/`;
const FALLBACK = `${base}/${fallbackDocument}`;
const assets = new Set([...build, ...files, ...prerendered, HOME, FALLBACK]);

worker.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([...assets])).then(() => worker.skipWaiting()));
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('remote-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => worker.clients.claim())
  );
});

worker.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') {
    // קודם מהרשת, כדי לקבל גרסה חדשה ולהגיע לדף כניסה כשהוא נדרש.
    if (url.pathname.startsWith(HOME) && isUiNavigation(url.pathname.slice(base.length))) {
      const document = url.pathname === HOME ? HOME : FALLBACK;
      event.respondWith(fetch(request).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(document)) ?? Response.error();
      }));
    }
  } else if (assets.has(url.pathname)) {
    // כל השאר, כולל פקודות למסך, עובר ישר לרשת.
    event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(url.pathname)) ?? fetch(request)));
  }
});

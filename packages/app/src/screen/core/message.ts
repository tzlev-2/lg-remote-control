import { SCREEN_TEXT_LIMIT, SCREEN_TITLE_LIMIT } from '../../contract/index.ts';

interface ScreenMessage {
  text: string;
  title?: string;
}

export function validScreenMessage({ text, title }: ScreenMessage): boolean {
  return text.length <= SCREEN_TEXT_LIMIT && !!text.trim() && (title?.length ?? 0) <= SCREEN_TITLE_LIMIT;
}

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => entities[character]!);
}

export function renderScreenMessage({ text, title }: ScreenMessage): string {
  const heading = title?.trim() ? escapeHtml(title) : '';
  return `<!doctype html>
<html dir="auto">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading || 'Screen message'}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      padding: 5vh 6vw;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #101318;
      color: #f9fafb;
      font: 700 4.5vw/1.3 system-ui, sans-serif;
      font-size: clamp(2rem, 4.5vw, 8rem);
      text-align: center;
    }
    main { width: 100%; }
    h1, p {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: break-word;
      overflow-wrap: anywhere;
      unicode-bidi: plaintext;
    }
    h1 { font-size: 0.65em; color: #cbd5e1; margin-bottom: 0.6em; }
  </style>
</head>
<body>
  <main>
    ${heading ? `<h1 dir="auto">${heading}</h1>` : ''}
    <p dir="auto">${escapeHtml(text)}</p>
  </main>
</body>
</html>`;
}

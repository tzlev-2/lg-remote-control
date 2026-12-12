import { expect, test } from 'bun:test';
import { isWebosUrl } from './index';

test('recognizes webOS URLs by WebSocket scheme and port', () => {
    for (const protocol of ['ws', 'wss']) {
        for (const port of [3000, 3001]) {
            expect(isWebosUrl(new URL(`${protocol}://example.test:${port}`))).toBe(true);
        }
    }
    for (const url of ['ws://example.test', 'ws://example.test:3002', 'https://example.test:3001']) {
        expect(isWebosUrl(new URL(url))).toBe(false);
    }
});

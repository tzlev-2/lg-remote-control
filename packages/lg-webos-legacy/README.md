# lg-webos-legacy

The original in-repo webOS client, kept for `proxy-server`. New code uses [`lg-webos-remote`](https://www.npmjs.com/package/lg-webos-remote) from npm.

To install dependencies:

```bash
bun install
```

To run:

```bash
bun run src/index.ts
```

This project was created using `bun init` in bun v1.2.15. [Bun](https://bun.sh) is a fast all-in-one JavaScript runtime.

## webOS WebSocket URLs

`isWebosUrl(url: URL)` checks whether a parsed URL uses `ws:` or `wss:` and port `3000` or `3001`. Callers apply their own policy for which hosts they allow.

# Getting started

What this server does, how to find the TVs, and which guide to read for each task. Read this first.

The server controls LG webOS TVs on its local network and plays music from DLNA media servers on them. Everything the web remote does is available over HTTP with JSON. The commands act on real TVs that people may be watching: change the volume, power or apps only when you were asked to.

## The address

Every example uses `BASE`, the address of the server, for example:

```bash
BASE=http://192.0.2.10:3006
```

The port is whatever the server was started with (`PORT`; the default is 3006). Ask for the address if you do not have it.

## Find the TVs

```bash
curl -s "$BASE/api/tvs"
```

```json
{
  "tvs": [{ "id": "Example-TV", "name": "Example-TV", "label": "Example TV", "ip": "192.0.2.41", "mac-address": "AA:BB:CC:DD:EE:FF", "wol_broadcast": "192.0.2.255" }],
  "found": [],
  "music": true,
  "remote": true
}
```

- Saved TVs include `power` with `state`, `since` and `paired`. `GET /api/tvs/events` streams initial and changed states as `power` events. `paired: false` means the state comes from the network port only.
- Use the `id` when a route asks for a TV ID. URL-encode it in paths and queries because it may contain spaces or colons.
- `music: true` means the playback routes are on; `remote: true` means the remote-control routes are on. A feature that is off answers 404.
- An entry with `dlnaOnly: true` is a DLNA player that is not saved: it can play music, but it has no remote control.
- `found` lists LG TVs on the network that are not saved yet. They need pairing from the web remote, by a person next to the TV.

## Rules that apply everywhere

- **Request bodies use JSON.** Send `content-type: application/json` with every body. The API reference lists the response content type of each route.
- **Errors** are `{"error": "…"}` with a status code. The messages are in Hebrew, so decide by the status code. `POST /api/wake` is the exception: it answers `{"status": "error", "message": "…"}`.
- **No authentication.** The server trusts whoever reaches it.
- **One request at a time per TV.** Wait for each answer before sending the next command; the TV carries them out in the order they arrive.

## Which guide

| Task | Guide |
|---|---|
| Press buttons, type text, open apps, change the volume | [Remote-control sessions](remote-sessions.md) |
| Move the pointer and click | [The pointer](pointer.md) |
| See what is on the screen | [Screenshots](screenshots.md) |
| Turn a TV on, play music, follow what is playing | [Playing music](playback.md) |
| Something failed | [Troubleshooting](troubleshooting.md) |

## All routes

With the `ui` module enabled, `GET /api/pages` lists the saved `{ name, url }` entries for the web remote. Edit `PAGES_FILE` (default `data/pages.json`) to configure them. A missing file gives an empty list.

For a full-screen message in the TV browser, see [Show a full-screen message](remote-sessions.md#show-a-full-screen-message).

<!-- generated:endpoints -->
| Request | What it does |
|---|---|
| `GET /api/openapi.json` | The OpenAPI description of this API. |
| `GET /llms.txt` | Index of the guides, for agents. |
| `GET /api/docs` | List the guides. |
| `GET /api/docs/{name}` | Read one guide. |
| `GET /api/tvs` | List the TVs. |
| `POST /api/tvs` | Add a TV by its IP address. |
| `GET /api/tvs/events` | Follow TV power as Server-Sent Events. |
| `PATCH /api/tvs/{id}` | Rename a TV or move it in the list. |
| `DELETE /api/tvs/{id}` | Remove a TV from the list. |
| `GET /api/sessions` | List open sessions. |
| `POST /api/tvs/{id}/sessions` | Open a remote-control session to a TV. |
| `POST /api/sessions/{sid}` | Send one command to the TV. |
| `DELETE /api/sessions/{sid}` | Close a session. |
| `POST /api/wake` | Turn a TV on and wait until it answers. |
| `GET /api/media` | List the media servers. |
| `GET /api/media/{id}/items` | List what is inside a folder. |
| `POST /api/players/{id}` | Play, queue or control music on a TV. |
| `GET /api/players/{id}/events` | Follow the player state as Server-Sent Events. |
| `GET /api/presets` | List the preset names. |
| `GET /api/play-preset/{name}` | Toggle a preset: play it, or stop what is playing on its TV. |
| `GET /api/pages` | List the saved pages available in the web remote. |
| `GET /api/screen` | Get the base URL the TV can use to load a message page. |
| `GET /screen` | Render a standalone HTML message page. |
| `GET /proxy` | Fetch a picture from a known device. |
<!-- /generated -->

## The exact reference

`GET /api/openapi.json` is the OpenAPI 3.1 description of every route that is on in this server, with every field, limit, answer and status code. `GET /llms.txt` lists these guides, and `GET /api/docs/<name>` serves each one as Markdown.

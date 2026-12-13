---
name: lg-tv-remote
description: Control LG webOS TVs and play music on them through the lg-remote-control server's HTTP API. Use when asked to press remote buttons, type on the TV, open apps, change volume, move the pointer and click, take a screenshot of a TV, turn a TV on or off, or play music from a DLNA media server on a TV.
---

# LG TV remote through the lg-remote-control server

The server exposes everything its web remote does as HTTP with JSON. This skill gives the workflow; the server itself serves the full guides and the exact reference.

## Before you start

1. **Get the server address** (`BASE`, for example `http://<host>:3005`) from the user or the project notes. Do not guess it.
2. **Read the index:** `curl -s "$BASE/llms.txt"`. It links the guides (`GET /api/docs/<name>`, Markdown) and the OpenAPI document (`GET /api/openapi.json`). The guides are also in the repository, in `packages/app/docs/agents/`.
3. **Find the TV:** `curl -s "$BASE/api/tvs"`. Use the `id` of the TV in every other route, URL-encoded.

## Safety

The commands act on real TVs that people may be watching.

- Change volume, power, apps or playback only when the user asked for it.
- Do not try to pair a TV. Pairing needs a person next to the TV; if opening a session answers 409, tell the user.
- Close every session you open (`DELETE /api/sessions/{sid}`).

## Remote control in short

```bash
S=$(curl -s -X POST "$BASE/api/tvs/$TV/sessions" | jq -r .session)        # 201; 504 means the TV is off
cmd() { curl -s -X POST "$BASE/api/sessions/$S" -H 'content-type: application/json' -d "$1"; echo; }
cmd '{"action":"press","name":"HOME"}'
URL=$(cmd '{"action":"screenshot"}' | jq -r .url); curl -s "$BASE$URL" -o screen.jpg
curl -s -X DELETE "$BASE/api/sessions/$S"
```

Send one command at a time and wait for each answer. A session closes after 5 minutes without commands (410); open a new one. Up to 4 sessions per TV.

<!-- generated:actions:runCommand -->
| `action` | Fields | Answer adds | What it does |
|---|---|---|---|
| `press` | `name` (string, up to 40 characters) |  | Press one remote-control button. The web remote uses `HOME`, `BACK`, `ENTER`, `UP`, `DOWN`, `LEFT` and `RIGHT`. Other webOS button names, such as `EXIT`, `MENU`, `INFO`, `RED`, `GREEN`, `YELLOW`, `BLUE` or the digits `0`–`9`, are sent the same way. The server does not check the name. According to LG, an arrow key switches the TV from pointer mode to focus navigation, which hides the pointer. |
| `move` | `dx` (number, -64 to 64)<br>`dy` (number, -64 to 64) |  | Move the pointer by one relative step. The TV silently ignores a step larger than 64 on either axis, so the server rejects it with 400. Split a long move into several requests. One unit is roughly one screen pixel on a 1920-wide screen (measured once). After a few seconds without movement the TV hides the pointer, and the next move seems to start again from the centre of the screen. A move also turns the picture back on when the TV screen is off. The pointer shows on the TV but never in screenshots. |
| `scroll` | `dx` (number, -64 to 64)<br>`dy` (number, -64 to 64) |  | Scroll under the pointer, like a mouse wheel. Same limit as `move`: at most 64 on each axis per request. |
| `click` |  |  | Click where the pointer is. Send the `move` steps first, and wait for each answer before sending `click`. |
| `volume` |  | `volume`, `muted` | Read the volume. |
| `setVolume` | `volume` (number, 0 to 100) |  | Set the volume. |
| `volumeUp` |  |  | Raise the volume by one step. |
| `volumeDown` |  |  | Lower the volume by one step. |
| `mute` | `mute` (boolean) |  | Mute or unmute. |
| `media` | `media` (one of `play`, `pause`, `stop`, `rewind`, `fastForward`) |  | Control the media playing on the TV. This controls the app on the TV. For music sent by this server, use `POST /api/players/{id}`. |
| `launch` | `id` (string, up to 200 characters)<br>`contentId` (string, optional)<br>`params` (object, optional) |  | Open an app. |
| `closeApp` | `id` (string, up to 200 characters) |  | Close an app. |
| `foregroundApp` |  | `payload` | Find out which app is open. |
| `listApps` |  | `apps` | List the installed apps. |
| `text` | `text` (string, up to 1000 characters) |  | Type text into the text field that is open on the TV. |
| `enter` |  |  | Press Enter in the open text field. |
| `delete` |  |  | Delete one character in the open text field. |
| `toast` | `message` (string, up to 500 characters) |  | Show a short message on the screen. |
| `screenshot` |  | `imageUri`, `url` | Capture the screen. The image does not show the pointer that `move` controls, even while the pointer is on the screen. On webOS 7 a camera pointed at the TV saw the pointer move, while screenshots taken at the same moments did not show it. Research on other LG models found that the pointer is drawn on a layer that screen capture leaves out. |
| `turnOff` |  |  | Turn the TV off. The session closes. To turn the TV on again, use `POST /api/wake`, then open a new session. |
| `call` | `uri` (string, up to 300 characters, matches `^ssap://`)<br>`payload` (object, optional) | `payload` | Send any SSAP request to the TV. A low-level escape hatch for requests that have no action of their own. The TV may refuse (502). |
<!-- /generated -->

## The pointer

`move` takes at most 64 on each axis per request; split longer moves and send `click` only after the last step answered. The pointer shows on the TV but never in screenshots, and it hides after a few seconds idle, so prefer `press` with the arrow keys and `ENTER` when the app supports them. Details: `GET /api/docs/pointer`.

## Music

`POST /api/players/{id}` with `{"action":"play","server":…,"folder":…}` plays a folder from a media server (`GET /api/media`, `GET /api/media/{id}/items`) and turns the TV on when it can. It answers at once; follow the progress with `GET /api/players/{id}/events` (Server-Sent Events). Details: `GET /api/docs/playback`.

## When something fails

Decide by the status code; error messages are in Hebrew. `GET /api/docs/troubleshooting` maps every status and symptom to the next step.

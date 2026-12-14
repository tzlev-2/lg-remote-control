# Remote-control sessions

Open a session to a TV, send commands with its id, and close it. Covers every command, the limits, and what each failure means.

A session is one connection from the server to one TV. Opening it takes a few seconds; after that each command is quick.

## The whole flow

```bash
TV=Example-TV
S=$(curl -s -X POST "$BASE/api/tvs/$TV/sessions" | jq -r .session)

cmd() { curl -s -X POST "$BASE/api/sessions/$S" -H 'content-type: application/json' -d "$1"; echo; }
cmd '{"action":"toast","message":"Hello"}'
cmd '{"action":"press","name":"HOME"}'
cmd '{"action":"volume"}'          # {"ok":true,"volume":12,"muted":false}

curl -s -X DELETE "$BASE/api/sessions/$S"
```

Opening answers 201:

```json
{ "session": "5f0c2e1a-7d4b-4a52-9a3e-0c6f1b2d3e4f", "tv": "Example-TV", "expiresIn": 300 }
```

## Rules

- **Close the session when you are done.** A session that gets no command for 5 minutes closes by itself; every command restarts the 5 minutes.
- **Up to 4 sessions per TV.** A fifth answers 429. `GET /api/sessions` lists the open ones, with `idleSeconds` for each.
- **One command at a time.** Wait for the answer before sending the next one. Commands that read something (`volume`, `listApps`, `foregroundApp`, `screenshot`, `call`) add their fields to `{"ok": true}`.
- **The TV must be on.** Opening a session to a TV that is off fails with 504. Turn it on first; see [Playing music](playback.md#turn-a-tv-on).
- **The TV must be paired.** Pairing happens once, from the web remote, by a person next to the TV who approves the prompt on screen. If the saved key stops working, opening answers 409 and the TV may show a pairing prompt; an agent cannot approve it.

## Show a full-screen message

1. With the `ui` module enabled, call `GET /api/screen?tv=<id>` with the URL-encoded TV ID from `GET /api/tvs`. The response contains `{ "base": "http://192.0.2.10:3006" }`. The server uses `SCREEN_BASE_URL` when configured. Otherwise it selects a local IPv4 interface on the TV's subnet and uses `PORT`. A 503 response means the server could not provide a usable base.
2. Append `/screen` to the base. For a TV browser, encode a JSON object with `text` (up to 500 UTF-16 code units) and optional `title` (up to 80) as UTF-8 bytes and then unpadded Base64URL. Pass the result as the `message` query parameter. This preserves punctuation and line breaks if the TV decodes the target URL before parsing the query. The route also accepts plain URL-encoded `text` and `title` when `message` is absent. The TV loads the URL directly, and the message may appear in browser history or access logs.
3. Use `listApps` to verify that `com.webos.app.browser` is available. Send `launch` with that ID and the message URL as `params.target`. To remove the message, send `closeApp` with the same ID.

## Commands

The body of `POST /api/sessions/{sid}` is one of these. Fields not marked optional are required.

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

### Buttons and text

- `press` sends one button. Navigating with `UP`, `DOWN`, `LEFT`, `RIGHT` and `ENTER` is often easier than the pointer: the pointer never shows in a screenshot, while the item that has focus usually does.
- `text`, `enter` and `delete` type into a text field that is already open on the TV, such as a search box. Open the field first (for example by pressing `ENTER` on it).

### Apps

```bash
cmd '{"action":"listApps"}'                                   # ids and titles
cmd '{"action":"foregroundApp"}'                              # payload.appId is the open app
cmd '{"action":"launch","id":"youtube.leanback.v4"}'
cmd '{"action":"closeApp","id":"youtube.leanback.v4"}'
```

### Anything else

`call` sends any SSAP request (`ssap://…`) and returns the TV's answer in `payload`. Use it only for what has no command of its own; the TV answers 502 when it refuses.

## When opening fails

<!-- generated:errors:openSession -->
| Status | When |
|---|---|
| 201 | Session opened. |
| 404 | No TV with this id. |
| 409 | The TV is not paired, or it did not accept the saved key and asked for approval on screen. Pair it once from the web remote, next to the TV. |
| 429 | 4 sessions are already open for this TV. Close one. |
| 502 | The TV refused the connection. |
| 504 | The TV did not answer. It is usually off: turn it on with `POST /api/wake` and try again. |
<!-- /generated -->

## When a command fails

<!-- generated:errors:runCommand -->
| Status | When |
|---|---|
| 200 | The command was carried out. Some commands add fields; see `CommandResult`. |
| 400 | The body is not a valid command. `error` says what is wrong. |
| 404 | No such session. |
| 410 | The session is closed: it was idle for 5 minutes, the TV closed the connection, or `turnOff` was sent. Open a new one. |
| 502 | The TV refused the command. |
| 504 | The TV did not answer. |
<!-- /generated -->

After 410, open a new session and send the command again. After 504 in the middle of a session, the TV may have turned off or left the network; check with `POST /api/wake` and `dryRun: true`.

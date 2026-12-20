# Playing music

Turn a TV on, choose music from a media server, play it with a queue, and follow what is playing.

These routes exist when `GET /api/tvs` says `music: true`. They work on saved TVs and on DLNA players that are not saved (`dlnaOnly: true`). No session is needed.

## Turn a TV on

```bash
curl -s -X POST "$BASE/api/wake" -H 'content-type: application/json' \
  -d '{"ipAddress":"192.168.1.41","macAddress":"AA:BB:CC:DD:EE:FF","broadcast":"192.168.1.255"}'
# {"status":"awake"}   or   {"status":"offline"}
```

Take `ip`, `mac-address` and `wol_broadcast` from `GET /api/tvs`. The request waits until the TV answers, up to 45 seconds by default, so expect it to be slow. With `"dryRun": true` it only checks whether the TV answers, without sending the wake packet.

You rarely need this for music: `play` turns the TV on by itself when it can. It is the way to turn a TV on before opening a remote-control session.

<!-- generated:errors:wake -->
| Status | When |
|---|---|
| 200 | `awake` when the TV answered in time, otherwise `offline`. |
| 400 | Invalid IP, MAC or broadcast address. |
| 500 | The packet could not be sent. |
<!-- /generated -->

## Choose what to play

```bash
curl -s "$BASE/api/media"                                    # [{"id":"uuid:…","name":"NAS"}]
curl -s "$BASE/api/media/$SERVER/items"                      # the root folder
curl -s "$BASE/api/media/$SERVER/items?folder=$FOLDER"       # inside a folder
```

URL-encode the server id and the folder id; folder ids often contain `$`. Each entry has:

<!-- generated:fields:MediaItem -->
| Field | Type | Description |
|---|---|---|
| `id` | string | Use as `folder` for a folder, or as `item` in `POST /api/players/{id}`. |
| `title` | string |  |
| `kind` | one of `folder`, `audio`, `video`, `image`, `other` |  |
| `artist` | string, optional |  |
| `album` | string, optional |  |
| `art` | string, optional | Picture address. Fetch it through `/proxy?url=…`. |
| `duration` | number, optional | Seconds. |
| `count` | number, optional | Number of things in a folder, when the server says. |
| `subtitles` | string, optional | Subtitles address. |
| `playable` | boolean | The item can be sent to a TV. |
<!-- /generated -->

## Play

```bash
P() { curl -s -X POST "$BASE/api/players/$TV" -H 'content-type: application/json' -d "$1"; echo; }
P '{"action":"play","server":"'"$SERVER"'","folder":"'"$FOLDER"'"}'
```

`play` answers at once with `{"ok": true}`. Turning the TV on and starting can take up to a minute; the progress is in the events (below). The other actions:

<!-- generated:actions:playerAction -->
| `action` | Fields | Answer adds | What it does |
|---|---|---|---|
| `play` | `server` (string)<br>`folder` (string)<br>`item` (string, optional)<br>`items` (array of string, optional)<br>`expectedKeys` (array of integer, optional) |  | Play a folder on the TV, replacing the queue. With `item`, playback starts from that item and the rest of the folder follows. Answers at once; turning the TV on and starting can take a minute, so follow the progress in the player events. The server turns the TV on by itself when it can. |
| `add` | `server` (string)<br>`folder` (string)<br>`item` (string, optional)<br>`next` (boolean, optional) |  | Add a folder, or one item, to the queue. With `item`, only that item is added. When nothing is playing, this starts playback like `play`. |
| `enqueue` | `server` (string)<br>`folder` (string)<br>`item` (string, optional)<br>`items` (array of string, optional) | `token`, `position` | Append without waking the TV or starting playback, even with no renderer connected. Use item for a single entry or items for a filtered selection. The position is one-based. The queue lives in the server session. |
| `undo` | `token` (string) |  | Undo the latest enqueue or remove on this TV within 30 seconds. Restores queue order, without restarting playback. |
| `cancel` |  |  | Stop a start that is still in progress (turning on, finding the player). |
| `pause` |  |  | Pause. |
| `resume` |  |  | Resume after pause. |
| `stop` |  |  | Stop playback. The queue stays. |
| `next` |  |  | Skip to the next entry. |
| `previous` |  |  | Go back to the previous entry. |
| `clear` | `expectedKeys` (array of integer, optional) |  | Stop playback and empty the queue. |
| `seek` | `seconds` (number, at least 0) |  | Jump to a time in the current entry. |
| `jump` | `key` (number) |  | Play a queue entry now. |
| `remove` | `key` (number) | `token` | Remove an entry from the queue. |
| `move` | `key` (number)<br>`to` (number) |  | Move a queue entry to another position. |
<!-- /generated -->

Use `enqueue` to build or edit a stopped queue without switching on the display. Start it with `jump` and an entry key. Use `items` on `play` or `enqueue` to restrict the action to the matching IDs. Refresh the queue before retrying a conflict (409).

<!-- generated:errors:playerAction -->
| Status | When |
|---|---|
| 200 | Accepted. Follow the events for playback progress. |
| 400 | Unknown action or a missing field. |
| 404 | No TV with this id, or nothing playable in the folder or item. |
| 409 | No applicable player, playback is starting, or the queue or undo token is stale. |
| 500 | The media server or the player on the TV failed. |
<!-- /generated -->

## Follow what is playing

`GET /api/players/{id}/events` is a Server-Sent Events stream. The first event is the current state; a new one comes on every change.

```bash
curl -sN "$BASE/api/players/$TV/events"
# data: {"stage":"done","phase":"playing","current":0,"position":12,"duration":215,"entries":[…]}
```

To read the state once, take the first `data:` line and close the connection. Each event is a whole `PlayerView`:

<!-- generated:fields:PlayerView -->
| Field | Type | Description |
|---|---|---|
| `stage` | one of `idle`, `checking`, `waking`, `finding`, `starting`, `done`, `failed`, `cancelled` | Progress of the last `play` or `add` that started playback. `checking`, `waking`, `finding` and `starting` mean it is still going. |
| `failure` | one of `cannotWake`, `noWake`, `noPlayer`, `refused`, optional | Why the start failed: `cannotWake` the TV is off and the server cannot turn it on (no MAC address saved, or Wake-on-LAN is off); `noWake` it did not come on; `noPlayer` the DLNA player was not found; `refused` the player refused to play. |
| `error` | string, optional | Message of the last player error. |
| `phase` | one of `idle`, `starting`, `playing`, `paused` |  |
| `current` | number or null | The `key` of the entry that is playing. |
| `position` | number | Seconds into the current entry. |
| `duration` | number, optional | Length of the current entry in seconds. |
| `entries` | array of object | The queue, in order. |
<!-- /generated -->

A start is done when `stage` is `done`, `failed` or `cancelled`. On `failed`, `failure` says why.

## Presets

A preset is a saved shortcut on the server: one folder on one TV. `GET /api/presets` lists their names. `GET /api/play-preset/{name}` toggles: if that TV is playing or starting, it stops it and answers 409 with `{"stopped": true}`; otherwise it plays the folder and answers 200 once playback started.

<!-- generated:errors:playPreset -->
| Status | When |
|---|---|
| 200 | Playback started. |
| 404 | No such preset, the preset is incomplete, or its TV is not in the list. |
| 409 | Something was playing or starting, and it was stopped. |
| 500 | The media server is not available, the folder is empty, or the start failed (`error` names the failure). |
<!-- /generated -->

# Troubleshooting

What each status code and symptom means, and what to do next.

## By symptom

| Symptom | Cause | What to do |
|---|---|---|
| Opening a session answers 504 | The TV is off or not on the network | `POST /api/wake` with the values from `GET /api/tvs`, then open again |
| Opening a session answers 409 | The TV was never paired, or it did not accept the saved key | A person pairs it once from the web remote, next to the TV. An agent cannot approve the prompt |
| Opening a session answers 429 | 4 sessions are open for that TV | `GET /api/sessions`, then `DELETE /api/sessions/{sid}` the ones you opened |
| A command answers 410 | The session closed: 5 minutes idle, the TV closed the connection, or `turnOff` | Open a new session and send the command again |
| A command answers 404 | The session id is unknown | Check the id; open a new session |
| A command answers 502 | The TV refused the command | Read `error`; the app or the TV state may not allow it |
| `move` answers 400 | A step above 64 on an axis, or a missing `dx`/`dy` | Split the move into steps of at most 64 |
| The pointer is not in the screenshot | Expected: screen capture leaves it out | See [The pointer](pointer.md#working-without-seeing-it) |
| A player action answers 409 | Nothing is playing | `play` first |
| `stage` ends as `failed` | `failure` says why: `cannotWake`, `noWake`, `noPlayer` or `refused` | `cannotWake`: the TV is off and the server cannot turn it on (no MAC address saved, or Wake-on-LAN is off). `noWake`: it did not come on; try `POST /api/wake`. `noPlayer`: its DLNA player was not found; wait and retry |
| A whole route answers 404 | That feature is off on this server | `GET /api/tvs` (`music`, `remote`) or `GET /api/openapi.json` shows what is on |
| A POST answers 403 `forbidden` | The request came from a web page on another site | Call the API directly, not from another site's page |

## By status code

| Status | Meaning |
|---|---|
| 400 | The body or a parameter is invalid; `error` says which |
| 403 | A cross-site browser request was refused, or `/proxy` was asked for an unknown device |
| 404 | No such TV, session, media server, preset or guide, or the feature is off |
| 409 | The TV is not paired (sessions), nothing is playing (players), or a preset stopped playback |
| 410 | The session closed |
| 429 | Too many sessions for one TV |
| 500 | A media server, player or device failed |
| 502 | The TV refused |
| 504 | The TV did not answer |

Error messages are in Hebrew. Decide by the status code, and show the message to a person when you report the failure.

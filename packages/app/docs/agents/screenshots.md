# Screenshots

Capture what is on a TV screen and download the picture through the server.

## Capture and download

The `screenshot` command of a session ([Remote-control sessions](remote-sessions.md)) asks the TV to capture the screen. The TV keeps the picture and answers with its address; the server adds `url`, a path on the server that fetches it.

```bash
cmd '{"action":"screenshot"}'
# {"ok":true,"imageUri":"http://192.168.1.41:3000/resources/…/capture.jpg","url":"/proxy?url=http%3A%2F%2F192.168.1.41%3A3000%2F…"}

URL=$(cmd '{"action":"screenshot"}' | jq -r .url)
curl -s "$BASE$URL" -o screen.jpg
```

Always download through `url`: the TV address is usually not reachable from where the agent runs, and the server only fetches pictures from devices it knows.

## What the picture shows

- The apps and menus on the screen, at the TV's capture resolution.
- **Not the pointer** that `move` controls. See [The pointer](pointer.md#what-you-cannot-see).

## Tips

- Capture after an action has had time to show: a key press or a click can take a moment before the screen changes.
- Wait for the answer before sending another command to the same session.
- `/proxy` answers in plain text, not JSON, when it fails:

<!-- generated:errors:proxyImage -->
| Status | When |
|---|---|
| 200 | The picture. |
| 400 | The address is not valid. |
| 403 | The address is not on a known device. |
| 500 | The device did not answer, or did not send an image. |
<!-- /generated -->

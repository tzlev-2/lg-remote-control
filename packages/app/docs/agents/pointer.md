# The pointer

Move the TV's pointer and click with it: the step limit, why the pointer is not visible in screenshots, and how to work without seeing it.

The pointer is the arrow that a Magic Remote moves on webOS. A session moves it with relative steps, the way a mouse does: there is no command that puts it at a given spot, and no way to read where it is.

## Commands

All three go to `POST /api/sessions/{sid}` of an open session ([Remote-control sessions](remote-sessions.md)).

| Body | Effect |
|---|---|
| `{"action":"move","dx":40,"dy":-12}` | Moves the pointer 40 right and 12 up |
| `{"action":"scroll","dx":0,"dy":20}` | Scrolls under the pointer, like a mouse wheel |
| `{"action":"click"}` | Clicks where the pointer is |

- `dx` is positive to the right, `dy` is positive downwards.
- **At most 64 on each axis per request.** The TV silently ignores a larger step (measured on webOS 7: 65 still moved, 66 did nothing), so the server rejects it with 400 instead of passing on a step that would be lost. For a longer move, send several requests.
- One unit is roughly one screen pixel on a 1920-pixel-wide screen. This was measured once and may differ between models.
- **Wait for each answer.** Send the steps one after the other, and send `click` only after the last step answered; otherwise the click may land before the pointer arrives.

```bash
# 300 to the right, then click
for i in 1 2 3 4; do cmd '{"action":"move","dx":64,"dy":0}'; done
cmd '{"action":"move","dx":44,"dy":0}'
cmd '{"action":"click"}'
```

## What you cannot see

- **The pointer is on the TV, but not in screenshots.** The TV draws it on the screen, and the `screenshot` command captures the picture without it. On webOS 7 a camera pointed at the TV saw the pointer follow `move` steps, while screenshots taken at the same moments did not show it. Research on other LG models found that the pointer is drawn on a separate layer that screen capture leaves out. Do not expect to find it in the image.
- **It hides when idle.** After a few seconds without movement the TV hides the pointer, and the next move seems to start again from the centre of the screen. A camera check agreed with this, but the centre itself was not in view.
- **A move wakes the screen.** When the TV is on with its screen turned off, a `move` turns the picture back on.
- **Arrow keys switch modes.** According to LG, pressing an arrow switches the TV from pointer mode to focus navigation and hides the pointer. The next `move` brings it back.

## Working without seeing it

1. **Prefer keys when the app supports them.** `press` with `UP`, `DOWN`, `LEFT`, `RIGHT` and `ENTER` moves a focus highlight, and the highlight usually shows in a screenshot. Use the pointer for what keys cannot reach, such as a web page in the browser.
2. **Judge by the effect.** Take a screenshot after the click, not before it: a page that changed, a menu that opened or an item that lit up on hover tells you where the pointer was.
3. **Keep moves short and in one burst.** Each pause long enough for the pointer to hide may send it back to the centre, so plan the whole move from there.

## Errors

A step out of range or a missing `dx`/`dy` answers 400. Everything else is the same as for any command; see [Remote-control sessions](remote-sessions.md#when-a-command-fails).

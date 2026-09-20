# Open notification destinations directly

## Change
- Route every game notification click to its matching game, whether the app is closed, backgrounded, or already open.
- Mark chat-message notifications so they open that game's chat automatically at the latest message.
- Handle both browser notifications and notification-click messages from the iOS/Android wrapper.
- Keep invites and friend notifications directed to the dashboard.

## Verification
- Check notification payload URLs and run the existing tests.

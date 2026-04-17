
## Add visible alert when the realtime WebSocket dies

### Goal
Surface a user-visible warning when the Supabase Realtime connection drops so affected players know their board may be stale, instead of silently sitting on a dead socket.

### Approach
In `src/hooks/useGameRealtime.ts`, the channel subscription callback already receives status events (`SUBSCRIBED`, `CHANNEL_ERROR`, `TIMED_OUT`, `CLOSED`). Today those only trigger a silent reconnect. We'll add a user-facing toast and a small persistent banner for as long as the connection is unhealthy.

### Changes

**1. `src/hooks/useGameRealtime.ts`**
- Track a new `connectionHealthy` boolean ref + expose via a setter passed in (or return value).
- On `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED`: set unhealthy, show a sonner toast: *"Connection lost — trying to reconnect…"* (use `toast.error` with `id: 'realtime-down'` so it doesn't stack on repeated failures).
- On `SUBSCRIBED` after a previous failure: set healthy, show `toast.success("Reconnected")` with the same id so it replaces the error toast.
- Also fire the error toast if reconnect attempts exceed a threshold (e.g. 3 consecutive failures) with text like *"Still offline — pull down to refresh or re-open the game."*

**2. `src/pages/Game.tsx`** (optional, lightweight banner)
- Read connection state from the hook and render a thin red pill above the toolbar: *"Offline — board may be out of date"* while unhealthy. Auto-hides on reconnect.

### Why this is safe
- Uses the existing sonner toast system (per memory: toasts are for critical errors — a dead connection qualifies).
- Single toast id prevents spam on flapping connections.
- No new network calls; purely reacts to events the channel already emits.
- No change to reconnect logic itself — just makes the existing silent behavior visible.

### Files to modify
- `src/hooks/useGameRealtime.ts` — emit toasts on status transitions, track health
- `src/pages/Game.tsx` — (optional) thin offline banner bound to hook state

### Open question
Do you want **just the toast**, or **toast + persistent banner** above the toolbar while offline? Toast-only is the minimal fix; banner is more noticeable for users who miss a transient toast.

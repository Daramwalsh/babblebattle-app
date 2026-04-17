
## Remove the connection-lost toast entirely

The board self-heals via push-triggered resync, visibility resync, and silent `forceResubscribe` on channel errors. The toast was crying wolf — removing it.

### Changes to `src/hooks/useGameRealtime.ts`
- Delete the `offlineToastTimeout` setup and the `setTimeout` that fires `toast.error('Connection lost — trying to reconnect…')`.
- Delete the `toast.dismiss(REALTIME_TOAST_ID)` call on `SUBSCRIBED` (nothing to dismiss).
- Delete the `REALTIME_TOAST_ID` and `OFFLINE_TOAST_DELAY_MS` constants if no longer used.
- Remove the `toast` import if it becomes unused.
- Keep all silent self-healing intact: `forceResubscribe` on `CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED`, push-message resync, visibility resync, cleanup of any stray timers.

### Out of scope
- No changes to resubscribe logic, push handling, or sync behavior.
- No new watchdog or heartbeat.
- No SW or backend changes.



## Fix: Emoji Rain Double-Trigger and Stale Replay

### Problems

1. **Double emoji rain**: Sending a reaction does a DB insert + broadcast. The receiver listens on both channels with incompatible dedup keys (broadcast uses `senderId:emoji:timestamp`, DB INSERT uses `reaction.id`), so both fire.

2. **Stale replay**: `checkUnseenReactions` fetches unseen reactions on every game load, tab switch, and reconnect. Old reactions replay as rain even if they're minutes/hours old.

### Fix

**src/hooks/useGameRealtime.ts**
- In the DB INSERT handler for `emoji_reactions` (lines 383-398): skip triggering `onEmojiRain` since the broadcast handler already covers live delivery. Only mark the reaction as `seen`. The DB INSERT handler becomes a "mark seen" path, not a "play animation" path.
- This way broadcast handles live delivery, and `checkUnseenReactions` handles offline/missed delivery — no overlap.

**src/pages/Game.tsx**
- In `checkUnseenReactions` (lines 190-205): add a staleness check — only play emoji rain for reactions created within the last 2 minutes. Mark older ones as `seen` silently without triggering animation.
- This prevents old reactions from replaying on every game load.

### Files to modify
- `src/hooks/useGameRealtime.ts` — remove emoji rain trigger from DB INSERT handler (keep mark-seen only)
- `src/pages/Game.tsx` — add recency filter in `checkUnseenReactions`




## Profile Picture Flickering Fix

**Problem**: The `profiles` prop passed to `WordSearchGrid` and `GameToolbar` is computed inline on every render (lines 854 and 896 in Game.tsx), creating a new object reference each time the user types. This causes those components (and their avatar images) to re-render and flicker. A memoized version (`participantProfiles`) already exists at line 659 but isn't being used in these locations.

**Plan**: Replace the three inline `Object.fromEntries(game.game_participants.map(...))` expressions on lines 854, 896, and any others with the existing memoized `participantProfiles` variable. This ensures stable object references across re-renders triggered by typing.

**Changes** (single file):
- **src/pages/Game.tsx** lines ~854, ~896: Replace `game ? Object.fromEntries(game.game_participants.map(p => [p.user_id, { displayName: p.profiles.display_name, avatarUrl: p.profiles.avatar_url }])) : undefined` with `participantProfiles`


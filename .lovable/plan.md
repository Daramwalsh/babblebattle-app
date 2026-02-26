

## Expand PWA Install Prompt: Full Browser/OS Coverage

### Goal
Add accurate, version-aware install instructions and pointer positions for iPadOS Safari, Edge, Opera, and DuckDuckGo browsers across iOS and Android.

### Detection Changes (`detectBrowserEnv`)

**iPadOS Detection:**
- iPadOS 13+ reports as desktop Safari (no "iPad" in UA). Detect via `navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1`.
- Treat iPadOS identically to iOS Safari for install steps, but use `pointerPosition: "top-right"` since iPad Safari shows the share/menu in the toolbar (top), not bottom.

**New browser detections (added to the UA-sniffing chain):**

| Browser | UA string match | OS | Pointer Position |
|---|---|---|---|
| Edge iOS | `EdgiOS` | ios | `top-right` (menu button) |
| Edge Android | `EdgA` | android | `top-right` |
| Opera iOS | `OPT/` | ios | `top-right` (menu) |
| Opera Android | `OPR/` | android | `top-right` |
| DuckDuckGo iOS | `DuckDuckGo/` | ios | `bottom-right` (fire menu) |
| DuckDuckGo Android | `DuckDuckGo/` | android | `top-right` |

**Detection order matters** -- more specific UA strings (Edge, Opera, DuckDuckGo) must be checked before generic Chrome/Firefox/Safari fallbacks since these browsers often include "Chrome" or "Safari" in their UA strings.

### New Install Step Instructions

**iPadOS Safari (18+):**
- Same steps as iOS Safari 18+ but pointer at `top-right`
- `⋯ Tap > Share > More > Add to Home Screen`

**iPadOS Safari (older):**
- `Tap Share > Add to Home Screen` with pointer at `top-right`

**Edge (iOS):**
- `⋯ Tap > Share > Add to Home Screen`

**Edge (Android):**
- `⋯ Tap > Add to phone` (Edge Android uses "Add to phone" label)

**Opera (iOS):**
- `⋯ Tap > Add to Home Screen`

**Opera (Android):**
- `⋯ Tap > Add to Home Screen`

**DuckDuckGo (iOS):**
- Fire icon `Tap > Add to Home Screen` (DuckDuckGo uses a fire icon menu at bottom-right)
- Will use `☰ Tap` as label since we can't render the fire icon exactly

**DuckDuckGo (Android):**
- `⋮ Tap > Add to Home Screen`

### Technical Changes

1. **Update `detectBrowserEnv()`:**
   - Add iPadOS detection at the top (before iOS check) using `maxTouchPoints`
   - Add Edge, Opera, DuckDuckGo UA checks before Chrome/Firefox/Safari for both iOS and Android
   - Add a new `os` value consideration: treat iPadOS as `"ios"` but store a flag for pointer positioning

2. **Rename/expand `getIosInstallSteps()` to `getInstallSteps()`:**
   - Accept the full `BrowserEnv` object
   - Add cases for `edge`, `opera`, `duckduckgo` on iOS
   - Add Android-specific step text for Edge, Opera, DuckDuckGo (shown when `beforeinstallprompt` is not available as fallback)

3. **Add `isIpad` to `BrowserEnv` interface:**
   - New boolean field to differentiate pointer position (top vs bottom on iPad vs iPhone)

4. **Update the render logic:**
   - Use the install steps function for Android browsers too as a fallback when `beforeinstallprompt` doesn't fire (e.g., Firefox Android, DuckDuckGo Android)
   - Keep the "Install" button for browsers that support `beforeinstallprompt`

### Files Modified
- `src/components/PwaInstallPrompt.tsx` (single file, all changes)


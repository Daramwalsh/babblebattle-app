
## PWA Install Banner Overhaul

### Changes Overview

1. **Show only after login/signup** -- Move the banner from `App.tsx` (where it shows globally) into the `Dashboard` page component, so it only appears for authenticated users.

2. **Max 2 dismissals per session** -- Use `sessionStorage` with a counter. After 2 dismissals in one session, stop showing. On next session (new tab/refresh), counter resets.

3. **Updated copy** -- Main text becomes: **"Install to get notified when it's your turn!"**

4. **iOS-specific button and instructions** -- On iOS, the install button shows a share icon inline: `[Share icon] Tap Share > Add to Home Screen`. No separate two-step expanded guide -- keep it concise on one line within the banner.

5. **Speech-bubble pointer/callout** -- Add a CSS triangle "tail" on the banner that points toward the share/menu button location based on detected browser and OS:

| Browser | OS | Share/menu button location | Pointer position |
|---|---|---|---|
| Safari | iOS | Bottom-center (share icon) | Bottom-center, pointing down |
| Chrome | iOS | Top-right (three dots) | Top-right, pointing up |
| Chrome | Android | Top-right (three dots) | Top-right, pointing up |
| Firefox | Android | Top-right (three dots) | Top-right, pointing up |
| Brave | Android | Bottom-right (three dots) | Bottom-right, pointing down |
| Samsung Internet | Android | Bottom-center (hamburger) | Bottom-center, pointing down |
| Other/fallback | Any | No pointer shown | No callout |

The banner will reposition itself accordingly -- when the pointer points up, the banner sits near the top of the screen; when it points down, it stays at the bottom.

---

### Technical Details

**File: `src/components/PwaInstallPrompt.tsx`**

- Add browser detection logic using `navigator.userAgent` to identify Safari, Chrome, Firefox, Brave, Samsung Internet, and the OS (iOS vs Android).
- New state: `pointerPosition` -- one of `"top-right" | "top-left" | "bottom-center" | "bottom-right" | "none"`.
- Conditional positioning: when pointer is `top-*`, the banner renders at the top of the screen with a CSS triangle pointing upward; when `bottom-*`, it renders at the bottom with a triangle pointing down.
- The CSS triangle will be created using a pseudo-element-style approach with a small `div` absolutely positioned on the banner container.
- Dismissal logic: `sessionStorage.getItem("pwa-dismiss-count")` -- parse as number, if >= 2 don't show. On dismiss, increment and store.
- Remove `localStorage` 24-hour cooldown entirely.
- Add Supabase auth listener to only set `show(true)` when a user session exists (import `supabase` client, check `getSession()`).
- On iOS: the install button text changes to include `<Share size={14} />` icon inline with "Tap Share > Add to Home Screen". Remove the separate `showIosGuide` expanded state -- keep it as a single-line instruction within the banner itself.

**File: `src/App.tsx`**

- No changes needed -- keep `PwaInstallPrompt` in App.tsx since the component itself will now check for auth state internally.

**Browser detection helper** (inside the component file):

```text
function detectBrowserEnv() -> { browser, os, pointerPosition }
  - Check iOS first (Safari vs Chrome on iOS)
  - Then Android: Chrome, Firefox, Brave (navigator.brave), Samsung Internet
  - Map to pointer position
```

**Banner layout structure:**

```text
+-- Fixed container (top or bottom based on pointer) --+
|  [CSS triangle pointing to share button]              |
|  +-- Rounded card with speech-bubble style ----------+|
|  | [App icon] "Install to get notified when it's     ||
|  |             your turn!"                           ||
|  |        [Install / Tap Share > Add to Home] [X]    ||
|  +---------------------------------------------------+|
+-------------------------------------------------------+
```

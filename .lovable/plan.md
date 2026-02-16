

## CSS Loading Issues - Analysis and Fixes

### Issues Found

**1. Missing ThemeProvider (Primary Cause of Patchiness)**
The Sonner toast component (`src/components/ui/sonner.tsx`) calls `useTheme()` from `next-themes`, but there is no `<ThemeProvider>` wrapping the app. This means the theme defaults to `"system"`, which can cause a flash/mismatch as the browser evaluates the system preference against your always-dark design. This is the most likely cause of the "patchy" CSS loading.

**Fix:** Wrap the app in `next-themes` `ThemeProvider` with `defaultTheme="dark"` and `forcedTheme="dark"` (since your design is always dark anyway).

**2. Stale `App.css` File (Minor)**
`src/App.css` contains leftover Vite boilerplate styles (e.g., `#root { max-width: 1280px; padding: 2rem; text-align: center; }` and a `.card { padding: 2em }` rule). While it is not currently imported anywhere, it's dead code that could accidentally be imported and cause layout conflicts. It should be deleted.

**3. Duplicate Toast Systems (Minor)**
The app renders both a Radix-based `<Toaster />` and a Sonner-based `<Toaster />` simultaneously. While not directly causing CSS patchiness, it adds unnecessary DOM elements on every page. Consider removing the one you are not actively using.

---

### Implementation Steps

1. **Add ThemeProvider to `src/App.tsx`**
   - Import `ThemeProvider` from `next-themes`
   - Wrap the app content with `<ThemeProvider defaultTheme="dark" forcedTheme="dark" attribute="class">`
   - This ensures the dark class is applied immediately on mount, preventing any theme flash

2. **Delete `src/App.css`**
   - Remove the unused boilerplate file entirely

3. **Optionally consolidate toast systems**
   - The codebase uses `sonner`'s `toast()` for actual toasts — the Radix `<Toaster />` can likely be removed from `App.tsx` if it's unused

---

### Technical Details

The root cause is that `useTheme()` without a provider returns `"system"`, which Sonner interprets dynamically. On page load, the browser must evaluate `prefers-color-scheme`, potentially rendering light-themed toast styles momentarily before CSS variables resolve to your dark palette. Forcing the theme to `"dark"` eliminates this race condition entirely.


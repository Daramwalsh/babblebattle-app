
# Plan: PWA Compatibility and Browser Support Reassurance

## Browser Compatibility Confirmation
To answer your question directly: **Yes, it will work exactly as normal in the browser.**

A Progressive Web App (PWA) is essentially a website with a "Manifest" file and a "Service Worker" that tells mobile devices (iOS/Android) and desktop browsers that the site is installable. 
- **Regular Visitors**: They see the standard website exactly as it is now. They may notice it loads slightly faster because the PWA will cache some files (like images and the dictionary) in the background.
- **Installing as an App**: When a user selects "Add to Home Screen" on their phone, the device uses the manifest to create an app icon and launch the site without the browser address bar, making it look and feel like a native app.

## Updated Technical Plan

### 1. Dependency Management
- Add `vite-plugin-pwa` to `package.json`.
- This is the standard tool for Vite projects to handle manifest generation and service worker management.

### 2. Service Worker Migration (`src/sw.ts`)
We currently have a manual `public/sw.js` for push notifications. I will:
- Move the push notification logic into a new source file: `src/sw.ts`.
- Add **Workbox** logic to `src/sw.ts` so it handles both push notifications and the PWA "offline-first" caching.
- This ensures that your existing feature (getting notifications when it's your turn) continues to work perfectly inside the PWA.

### 3. PWA Configuration (`vite.config.ts`)
- Configure the `VitePWA` plugin:
  - **Strategy**: `injectManifest` (to allow our custom push logic).
  - **Manifest**: Define app name, theme color (`#1a1d2e` to match your background), and icons.
  - **Workbox**: Configure which files to cache (JS, CSS, HTML, and the dictionary text files).

### 4. App Icons & Assets
- I will create/update the necessary icons in the `public/` folder:
  - `pwa-192x192.png`
  - `pwa-512x512.png`
  - `apple-touch-icon.png` (specifically for iOS).

### 5. Mobile Meta Tags (`index.html`)
- Add specific tags for iOS to ensure it hides the Safari toolbar and uses the correct status bar style when installed:
```html
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
```

### 6. Service Worker Registration (`src/hooks/usePushNotifications.ts`)
- Update the registration path from `/sw.js` to whatever the final PWA output is (usually still `/sw.js` but we'll ensure consistency).

## Expected Outcome
- The website remains a standard website for all browser users.
- On iOS/Android, a "Add to Home Screen" prompt (or manual option) becomes available.
- Once "installed", the app launches full-screen without the browser URL bar.
- Push notifications continue to work seamlessly.




# Fix: Chat Window Hidden Behind Mobile Keyboard

## Problem

The chat panel uses `fixed inset-0` with `max-h-[70vh]` and `flex items-end`. On mobile, when the software keyboard opens (triggered by focusing the chat input), the viewport doesn't always resize (especially in PWA mode / iOS Safari). The chat window stays positioned relative to the full viewport, so the input and bottom portion get hidden behind the keyboard.

## Solution

Use the `visualViewport` API to dynamically adjust the chat panel's position when the keyboard opens. The `window.visualViewport` reports the actual visible area excluding the keyboard. Listen to its `resize` event and set the chat container's height/bottom offset accordingly.

## Changes

**`src/components/game/GameChat.tsx`**:

1. Add a `useEffect` that listens to `window.visualViewport.resize` when the chat is open
2. Track a `keyboardOffset` state — the difference between `window.innerHeight` and `visualViewport.height`
3. Apply `bottom: {keyboardOffset}px` and reduce `max-height` by the offset on the chat window container
4. On cleanup (chat closes), remove the listener and reset

This approach works across iOS Safari, Chrome Android, and PWA modes where `resize` events on `window` are unreliable.


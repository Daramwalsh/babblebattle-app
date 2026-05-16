## Replace strikethrough with diagonal line on exhausted keys

In `src/components/game/Keyboard.tsx`, swap the `line-through` Tailwind class on exhausted keys for a diagonal line that spans the full tile.

### Approach
- Remove `line-through` from the exhausted button className (keep `opacity-40 cursor-not-allowed`).
- Add an absolutely-positioned overlay `<span>` inside the button when `isExhausted`, rendered as a thick diagonal line corner-to-corner using a CSS `linear-gradient` so it scales with the tile:
  ```
  background: linear-gradient(to top right, transparent calc(50% - 2px), currentColor calc(50% - 2px), currentColor calc(50% + 2px), transparent calc(50% + 2px));
  ```
- Wrap it with `absolute inset-0 pointer-events-none` and inherit the key's text color so it reads on any key state (correct/present/absent/default).
- Line thickness ~3-4px; tweak for visibility at small key sizes.

No other files touched.
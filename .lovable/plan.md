

## Fix Missing Color Tokens on the Homepage

The homepage references several color tokens -- `success`, `warning`, `success-foreground`, and `warning-foreground` -- that were never defined in the Tailwind config or CSS variables. This means:

- The "Score Points" and "Async Gaming" cards have invisible borders, icons, and background tints
- The step circles for steps 3 and 4 in "How to Play" have no visible background color

This was **not caused by the migration** (which only touched an RLS policy). These tokens were simply never added when the homepage was first built.

### What will change

1. **Add CSS variables** in `src/index.css` for both light and dark themes:
   - `--success` (a green tone, e.g. `142 71% 45%`)
   - `--success-foreground` (white text)
   - `--warning` (an amber/orange tone, e.g. `38 92% 50%`)
   - `--warning-foreground` (dark text)

2. **Register colors in `tailwind.config.ts`** so Tailwind generates the utility classes:
   - `success.DEFAULT` and `success.foreground`
   - `warning.DEFAULT` and `warning.foreground`

No changes to the homepage component itself -- the classes are already correct, they just need the underlying tokens to exist.




## Plan: Update Premium Square Colors to Option 2

**One file to edit:** `src/components/game/WordSearchGrid.tsx`

### New Color Palette

| Square | Color | Board Background | Board Label | Tile Border | Tile Label |
|--------|-------|-----------------|-------------|-------------|------------|
| **3W** | Coral | `rose-400/50` → `rose-500/50` | `rose-200/60` | `rose-400/70` | `rose-500/80` |
| **2W** | Mint | `emerald-400/50` → `emerald-500/50` | `emerald-200/60` | `emerald-400/70` | `emerald-500/80` |
| **3L** | Cyan | `cyan-400/50` → `cyan-500/50` | `cyan-200/60` | `cyan-400/70` | `cyan-500/80` |
| **2L** | Yellow | `yellow-400/50` → `yellow-500/50` | `yellow-200/60` | `yellow-400/70` | `yellow-500/80` |

### Changes

Two switch blocks (~lines 391–414 and ~lines 428–452):

1. **Board backgrounds** — Replace red/amber/blue/rose gradients with coral/mint/cyan/yellow at ~50% opacity for vibrant pastel feel
2. **Board labels** — Use lighter shades (200) at 60% opacity for subtle labeling
3. **Tile borders & labels** — Update to matching color families so premium indicators persist on tiles

Center square stays as-is (rose-800).


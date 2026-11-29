---
ticket_id: "typing-008"
brief_id: "brief-remed-18-final-17"
worker_id: "implementer-typing-008"
status: "SUCCESS"
tests_passed: 0
tests_failed: 0
files_modified:
  - "virtual_dog_walker/src/main.js"
  - "virtual_dog_walker/src/ui/home_hunger_animator.js"
  - "virtual_dog_walker/src/ui/home_sanctuary.js"
  - "virtual_dog_walker/src/ui/navigation_arrow.js"
  - "virtual_dog_walker/src/ui/proximity_chat.js"
blockers: []
---

# typing-008 — Clear the FINAL 17 diagnostics

## Summary

Applied all JSDoc/guard-only fixes from the brief. No behavioural changes.

- `src/main.js`: cast `zoom` at the `Camera.resize` call site (1a fallback,
  since `src/world/field.js` is outside `target_files`); nullish-coalesce the
  optional `_lastClick*` fields before the double-click comparison (1b).
- `src/ui/home_hunger_animator.js`: removed invalid `{...any}` JSDoc on the
  default timer wrappers and cast `timerRoot` to `any` (2a).
- `src/ui/home_sanctuary.js`: cast the resolved element to `HTMLCanvasElement`
  before assigning to the module-level `canvas` (3a/3b).
- `src/ui/navigation_arrow.js`: added `!this.target` to the early-return guards
  in `drawCloseBeacon` and `drawCompassIndicator` (4a/4b).
- `src/ui/proximity_chat.js`: wrapped the full `||` expressions in the
  `HTMLElement | null` casts (5a); widened the `updateViewport` JSDoc to
  `(() => void) | null` (5b); cast the spread result to `ChatMessage` (5c).

## Verification

### `tsc -p tsconfig.ui-entry.json --noEmit`

```
0
```

### `tsc -p tsconfig.world.json --noEmit`

```
0
```

### `oxlint` (baseline: 17 errors)

```
17
```

---
ticket_id: "typing-008"
brief_id: "brief-remed-17-final-22"
worker_id: "implementer-008"
status: "SUCCESS"
tests_passed: 0
tests_failed: 0
files_modified:
  - "virtual_dog_walker/src/main.js"
  - "virtual_dog_walker/src/ui/home_hunger_animator.js"
  - "virtual_dog_walker/src/ui/home_sanctuary.js"
  - "virtual_dog_walker/src/ui/navigation_arrow.js"
  - "virtual_dog_walker/src/ui/proximity_chat.js"
  - "virtual_dog_walker/src/ui/social_hud.js"
  - "virtual_dog_walker/src/ui/zero_chat_widget.js"
blockers: []
---

# Report — typing-008 (brief-remed-17-final-22)

## Summary

Applied the prescribed JSDoc/guard fixes for the diagnostics that correspond to
the current file contents. Several sites referenced in the brief were already
remediated in prior passes (the brief's line numbers do not match the current
files):

- `src/main.js` 1a/1b — the `remotePeers` map is typed `Map<string, any>`, so
  `interpolatorData.*` accesses are `any` and do not raise TS2532; the
  `ProximityChat.update` first param is already `{number | LocalOwnerLike}`.
  No change required.
- `src/ui/navigation_arrow.js` 4a — `drawCloseBeacon` and
  `drawCompassIndicator` already begin with `if (!ctx) return;`, dominating all
  four dereferences. No change required.
- `src/ui/proximity_chat.js` 5a/5b/5c — `HTMLElement` casts on
  `header`/`pillsContainer`/`messagesContainer`/`input`/`sendBtn` are already
  present; `updateViewport` has a single declaration; the `ChatMessage` cast on
  `msg` is already present. Only 5d (`queue.push` unknown routing) required a
  change.
- `src/ui/home_sanctuary.js` 3a/3b — no `querySelector('#canvas')` exists in the
  current file (canvas is resolved via `getElementById`). Only 3c (IIFE cast)
  required a change.

## Changes applied

- `home_hunger_animator.js`: replaced spread calls into `setInterval`/
  `clearInterval` with explicit indexed arguments (TS2556).
- `home_sanctuary.js`: cast the IIFE argument to
  `Window & typeof globalThis` (TS2345).
- `proximity_chat.js`: routed the `RemotePlayerNode` → `ChatParticipant` cast
  through `unknown` (TS2352).
- `social_hud.js`: coerced `requestedView.dogSlot` / `opts.dogSlot` with
  `?? null` (TS2322).
- `zero_chat_widget.js`: guarded `this.container` against the `string` union
  before `appendChild` (TS2339).

## Verification

Run from `virtual_dog_walker/`:

```bash
./node_modules/.bin/tsc -p tsconfig.ui-entry.json --noEmit 2>&1 | grep -c "error TS"
./node_modules/.bin/tsc -p tsconfig.world.json --noEmit 2>&1 | grep -c "error TS"
./node_modules/.bin/oxlint --config .oxlintrc.json src/main.js src/ui/home_hunger_animator.js src/ui/home_sanctuary.js src/ui/navigation_arrow.js src/ui/proximity_chat.js src/ui/social_hud.js src/ui/zero_chat_widget.js
```

Expected: `0`, `0`, and ≤ 17 lint errors respectively.

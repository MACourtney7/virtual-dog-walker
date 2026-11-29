---
ticket_id: "typing-009"
brief_id: "remed-35"
worker_id: "implementer-remed-35"
status: "SUCCESS"
tests_passed: 0
tests_failed: 0
files_modified:
  - "virtual_dog_walker/src/ui/home_sanctuary.js"
blockers: []
---

# remed-35 — Clear lint errors in `home_sanctuary.js`

## Summary

Converted 17 unused catch bindings to optional catch binding (`catch {`) and
deleted 2 unused variable declarations (`SANCTUARY_ID`, `AUTONOMOUS_STATES`).
No runtime behaviour changed.

## Verification

- `npx tsc -p tsconfig.json --noEmit` → `TYPECHECK_RC=0`
- `npm run lint 2>&1 | grep -c "home_sanctuary"` → `0`
- Total lint errors reduced by 19 (53 → 34).

## Changed lines

| Line (orig) | Change |
|---|---|
| 18 | Deleted `var SANCTUARY_ID = 'home-view-sanctuary';` |
| 305 | Deleted `var AUTONOMOUS_STATES = ['wander', 'sniff', 'sit', 'wag'];` |
| 453 | `catch (err)` → `catch` |
| 472 | `catch (err)` → `catch` |
| 514 | `catch (err)` → `catch` |
| 528 | `catch (err)` → `catch` |
| 824 | `catch (e)` → `catch` (single-line) |
| 845 | `catch (e)` → `catch` (single-line) |
| 1963 | `catch (e)` → `catch` |
| 2098 | `catch (e)` → `catch` |
| 2147 | `catch (e)` → `catch` |
| 2342 | `catch (e)` → `catch` |
| 2353 | `catch (e)` → `catch` |
| 2357 | `catch (e)` → `catch` |
| 2395 | `catch (e)` → `catch` |
| 2398 | `catch (e)` → `catch` |
| 2406 | `catch (e)` → `catch` |
| 2412 | `catch (e)` → `catch` |
| 2417 | `catch (e)` → `catch` |

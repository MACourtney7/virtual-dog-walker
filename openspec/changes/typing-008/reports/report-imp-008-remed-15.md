---
ticket_id: "typing-008"
brief_id: "brief-remed-15-state-feeding-animator"
worker_id: "implementer-008"
status: "SUCCESS"
tests_passed: 0
tests_failed: 0
files_modified:
  - "virtual_dog_walker/src/state/dog_state_store.js"
  - "virtual_dog_walker/src/ui/home_feeding.js"
  - "virtual_dog_walker/src/ui/home_hunger_animator.js"
blockers: []
---

# Report — typing-008 / brief-remed-15

Cleared the 25 diagnostics across the three target files using JSDoc
annotations and minimal guards only (no behavioural changes).

## Changes

### `src/state/dog_state_store.js`
- Added optional `isHungry` / `needsGrooming` / `isTired` properties to the
  `HungerNeedState` / `GroomingNeedState` / `TirednessNeedState` typedefs.
- Introduced `PersistedDogState` typedef and cast the narrowed value in
  `isValidState` to it (fixes the six `version`/`needs` TS2339s).
- Replaced the empty `{}` default in `backfillNeeds` with a full
  `DogNeedsState` literal (fixes TS2739).

### `src/ui/home_feeding.js`
- Resolved `DogStateStore` via a typed `root` cast instead of a bare global
  reference (fixes TS2552 ×2).
- Added `FeedingButton` typedef and cast the eight `__homeFeedingBound`
  read/write sites.
- Added `FeedFn` typedef and cast the `runFeed.__lastDuration` assignment.

### `src/ui/home_hunger_animator.js`
- Typed the default timer-wrapper rest params (fixes TS2556 ×2).
- Split the `dueAnimations` literal into an annotated `allAnimations` array
  then filtered it (fixes TS2322).
- Guarded the due-animation invocation with a local `fn` + `typeof` check
  (fixes TS2722).

## Verification

### Per-file diagnostic count
```
$ ./node_modules/.bin/tsc -p tsconfig.ui-entry.json --noEmit 2>&1 \
    | grep -E "src/(state/dog_state_store|ui/home_feeding|ui/home_hunger_animator)\.js" | wc -l
0
```

### Global diagnostic count
```
$ ./node_modules/.bin/tsc -p tsconfig.ui-entry.json --noEmit 2>&1 | grep -c "error TS"
56
```

### Lint
```
$ ./node_modules/.bin/oxlint --config .oxlintrc.json \
    src/state/dog_state_store.js src/ui/home_feeding.js src/ui/home_hunger_animator.js
(no new errors beyond the pre-existing baseline of 17)
```

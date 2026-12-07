# Virtual Dog Walker (The Downs)

An open-world, 2D decentralized peer-to-peer (P2P) social dog-walking simulation set in **The Downs**. Powered by a pure, strictly typed JavaScript simulation engine (`tsc` with `checkJs: true, strict: true`) and the serverless `zero_network` WebAssembly P2P protocol stack (`zero_mesh`).

- **Multi-Zone Exploration**: Seamless warp gates connecting **The Downs**, **The Beach**, and **The Woodland**, plus private meadows via `?room=<id>`.
- **P2P Multiplayer & NPCs**: `ZeroMeshNetworkManager` backed by `zero_mesh` WASM for WebRTC DataChannel replication and deterministic NPC spawning.
- **Proximity Encrypted Chat**: Embedded `ZeroChatWidget` with spatial hysteresis and ephemeral message burn.
- **Home Sanctuary & Kennel**: Single-slot dog adoption, persistent care timers (Feed, Groom, Rest), and autonomous sanctuary animations.

**Live Client:** [https://virtual-dog-walker.pages.dev](https://virtual-dog-walker.pages.dev)

---

## 1. Architecture & The `zero_network` Polyrepo Stack

Virtual Dog Walker operates as a member of the unified 4-repository `zero_network` ecosystem:

1. **`zero_protocol`**: Shared core Rust workspace containing cryptographic and network protocols:
   - Synchronous cryptographic primitives (X25519, Ed25519, ChaCha20-Poly1305, HMAC-SHA256).
   - Envelope serialization and blind dead-drop signaling protocols.
   - `zero_mesh`: Pure Rust WebRTC DataChannel full-mesh coordinator compiled to WebAssembly (`wasm32-unknown-unknown`).
2. **`zero_network`**: Cloudflare Worker edge signaling infrastructure using WebSocket Hibernation:
   - `DeadDropRoom` Durable Object providing blind, zero-trust rendezvous matchmaking (`GET /match/:room`, `POST /stage/:room`, `POST /drop/:room/:uuid`).
   - Dynamic ephemeral STUN/TURN credential provisioning (`GET /ice`).
3. **`zero_chat`**: Serverless, zero-footprint ephemeral encrypted messaging client:
   - Provider of the canonical, reusable `ZeroChatWidget` (`zero_chat_widget.js` & `zero_chat_widget.css`).
4. **`virtual_dog_walker`**: The frontend game application:
   - **Physics & Simulation Engine**: Pure, strictly typed JavaScript (`src/`).
   - **P2P Multiplayer Mesh**: `ZeroMeshNetworkManager` backed by `zero_mesh` Wasm.
   - **Deterministic NPC Simulation**: P2P coordinator election with pre-warmed ambient path traversal and nocturnal streetlight visibility cutouts.
   - **Proximity Chat**: Embedded `ZeroChatWidget` with spatial hysteresis (160px join / 200px leave), immediate leave-and-burn when peers walk away or disconnect, and distributed per-message flame burn (`PROXIMITY_BURN_MSG`) & session wipe (`PROXIMITY_BURN_ALL`).

---

## 2. Directory Structure

```text
virtual_dog_walker/
├── src/
│   ├── engine/               # Pure JS simulation helpers
│   ├── entities/             # Owner, Companion Dog, Tennis Ball, NPC entities
│   ├── input/                # Pointer click priority handling
│   ├── net/                  # ZeroMeshNetworkManager P2P WebRTC networking
│   ├── state/                # DogStateStore & localStorage persistence (10m/20m/30m care timers)
│   ├── systems/              # Spatial audio, weather, coastal water, particles
│   ├── types/                # Shared TypeScript declaration contracts
│   ├── ui/                   # Social HUD, HomeSanctuary, HomeFeeding, NavigationArrow, TouchControls, ZeroChatWidget
│   ├── wasm/                 # zero_mesh compiled Wasm bundle
│   └── world/                # Field map, zones.js, zone_biomes.js, npc_paths.js, leash, lighting
├── scripts/
│   ├── build_wasm.sh         # Compiles zero_mesh Wasm bundle & syncs ZeroChatWidget
│   ├── build_pages.sh        # Assembles static Cloudflare Pages distribution bundle in dist/
│   └── prune_dist.sh         # Prunes non-runtime files from dist/
├── test/                     # Python unit/integration, Node contract/invariant, and Playwright E2E tests (test_multiplayer_e2e.mjs)
├── index.html                # Main game canvas & UI mount points
└── wrangler.jsonc            # Cloudflare Pages configuration
```

---

## 2b. Controls & Gameplay

- **Movement & Pacing**: Click/tap-to-direct, keyboard/touch controls, and gait pacing (`STAND`, `STROLL`, `WALK`, `JOG`, `WANDER` autopilot).
- **Dog & Care Mechanics**: Toggle leash, whistle recall, tennis-ball fetch, waste pickup/bin disposal, and Home Sanctuary care actions (Feed, Groom, Rest).

---

## 3. Development & Build Commands

### Prerequisites
- [Rust](https://rustup.rs/) (with `wasm32-unknown-unknown` target: `rustup target add wasm32-unknown-unknown`)
- [Node.js & npm](https://nodejs.org/)
- [Python 3](https://python.org/)

### Building WebAssembly Bundles
Compiles `zero_mesh` into `src/wasm/` and synchronizes `ZeroChatWidget` from `../zero_chat`:
```bash
npm run build:wasm
```

### Static Pages Distribution Bundle
Assembles production distribution files in `dist/`:
```bash
npm run build
```

### Local Development Server
Builds assets and starts the Cloudflare Pages local development server:
```bash
npm run dev
```

### Manual Deploy
Builds distribution bundle and deploys to Cloudflare Pages:
```bash
npm run deploy
```

---

## 4. Testing

### Typecheck, Lint & Unit/Integration Suite
```bash
npm run typecheck
npm run lint
npm test
npm run test:multiplayer   # optional: WORKER_HTTP_ORIGIN=http://127.0.0.1:8787
```

---

## 5. Deployment & CI/CD

The production game client is hosted on **Cloudflare Pages** at [https://virtual-dog-walker.pages.dev](https://virtual-dog-walker.pages.dev).

### CI/CD Pipeline
Continuous integration and deployment are automated via GitHub Actions in `.github/workflows/ci.yml`:
1. **Test Job**: Runs on all pushes and pull requests. Installs the Rust toolchain with target `wasm32-unknown-unknown`, checks out sibling repositories (`zero_protocol`, `zero_chat`), and executes `npm run typecheck`, `npm run lint`, and `npm test`.
2. **Deploy Job**: Runs on `push` to `main` (deploying to `dev.virtual-dog-walker.pages.dev` via `--branch=dev`), `workflow_dispatch`, and `v*` tag pushes (deploying to production `virtual-dog-walker.pages.dev` via `--branch=main`). Assembles assets via `npm run build` and deploys `dist/` to Cloudflare Pages project `virtual-dog-walker`.

### Required GitHub Secrets
- `CLOUDFLARE_API_TOKEN`: Cloudflare API token with `Cloudflare Pages: Edit` permissions.
- `CLOUDFLARE_ACCOUNT_ID`: Cloudflare account identifier.

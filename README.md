# Virtual Dog Walker

An open-world 2D social dog-walking simulation where players explore a shared park, walk their dogs, and chat with other walkers in real time. It combines an HTML5 Canvas client, Rust/WebAssembly physics, and peer-to-peer networking for a decentralized multiplayer experience.

**Live Client:** [https://virtual-dog-walker.pages.dev](https://virtual-dog-walker.pages.dev)

## Architecture

- **Client (`src/`)** — HTML5 Canvas renderer and game loop driving the world, entities, and UI.
- **`dog_walker_core`** — Rust/WebAssembly crate providing deterministic physics and simulation stepping.
- **`zero_mesh`** — P2P WebRTC mesh powering real-time presence, movement sync, and the `ZeroChatWidget`.
- **`zero_network`** — Cloudflare Worker + Durable Object signaling layer that brokers peer connections.

## Controls

- **WASD / Arrow keys** — move your character
- **Space / click** — throw the ball
- **L** — toggle leash on/off
- **R** — recall whistle (call your dog back)
- **Chat & Emote** — open the chat widget to message or emote with nearby players

## Development

Prerequisites:

- [Rust](https://rustup.rs/) with the `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`)
- [Node.js & npm](https://nodejs.org/)
- [Python 3](https://python.org/)

Commands:

- `npm run build:wasm` — compile the Rust/Wasm bundles
- `npm run dev` — build and start the local Wrangler dev server
- `npm run build` — assemble the static Cloudflare Pages bundle in `dist/`

## Verification

- `npm test` — run the unit/integration test suite
- `npm run typecheck` — run the strict TypeScript JSDoc check
- `npm run lint` — run `oxlint`
- `node --test test/contracts/*.mjs` — run the contract tests
- `python3 test/e2e/run_e2e.py` — run the Playwright end-to-end suite

## Deployment

Deployments target Cloudflare Pages. Run `npm run deploy` for a manual release, or push a `v*` release tag to trigger the GitHub Actions deployment workflow.

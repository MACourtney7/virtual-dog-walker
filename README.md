# Virtual Dog Walker

An open-world 2D decentralized P2P social dog-walking simulation powered by HTML5 Canvas, Rust/WebAssembly physics, and `zero_network`.

**Live Client:** [https://virtual-dog-walker.pages.dev](https://virtual-dog-walker.pages.dev)

## Prerequisites

- [Rust](https://rustup.rs/) with the `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`)
- [Node.js & npm](https://nodejs.org/)
- [Python 3](https://python.org/)

## Commands

- `npm run build:wasm` — compile Rust/Wasm bundles
- `npm run build` — assemble static Cloudflare Pages bundle in `dist/`
- `npm run dev` — build and start local Wrangler dev server
- `npm test` — run unit/integration test suite
- `npm run typecheck` — run strict TypeScript JSDoc check
- `npm run lint` — run `oxlint`

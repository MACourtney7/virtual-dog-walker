/**
 * Shared domain type contracts for the Virtual Dog Walker simulation.
 *
 * Declaration-only module: these types describe the structural shape of
 * runtime objects exchanged between the JS engine, renderer, and UI layers.
 * No runtime code lives here.
 */

/** Stable identifier for any simulated entity. */
export type EntityId = string;

/** Two dimensional position/vector in world units. */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

/** Three dimensional vector; `Vec2` extended with an elevation component. */
export interface Vec3 extends Vec2 {
  readonly z: number;
}

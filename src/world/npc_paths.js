// @ts-check
// The Downs (The Downs & North Meadows) - Precomputed Obstacle-Free NPC Path Library
// Generated offline by tools/generate_npc_paths.py (Ticket-025, Ticket-030, Ticket-033)

/**
 * A single waypoint along an NPC path.
 * @typedef {import('../types/domain').Vec2} Vec2
 */

/**
 * Which NPC kinds may traverse a path.
 * @typedef {"walker" | "jogger" | "both"} NpcPathType
 */

/**
 * Precomputed obstacle-free NPC path descriptor.
 * @typedef {object} NpcPath
 * @property {string} id Stable path identifier.
 * @property {NpcPathType} type NPC kinds permitted to use this path.
 * @property {readonly Vec2[]} waypoints Ordered waypoints in world units.
 */

/** @type {readonly NpcPath[]} */
export const NPC_PATHS = [
  {
    "id": "grand-avenue-loop",
    "type": "both",
    "waypoints": [
      { "x": 100, "y": 1950 },
      { "x": 400, "y": 1950 },
      { "x": 656, "y": 1936 },
      { "x": 800, "y": 1776 },
      { "x": 780, "y": 1660 },
      { "x": 1072, "y": 1488 },
      { "x": 1150, "y": 1420 },
      { "x": 1280, "y": 1360 },
      { "x": 1472, "y": 1248 },
      { "x": 1480, "y": 1220 },
      { "x": 1568, "y": 1088 },
      { "x": 1776, "y": 944 },
      { "x": 1950, "y": 940 },
      { "x": 2016, "y": 912 },
      { "x": 2192, "y": 800 },
      { "x": 2300, "y": 720 },
      { "x": 2384, "y": 688 },
      { "x": 2512, "y": 496 },
      { "x": 2680, "y": 500 },
      { "x": 2900, "y": 530 },
      { "x": 3100, "y": 530 }
    ]
  },
  {
    "id": "cliffside-promenade",
    "type": "both",
    "waypoints": [
      { "x": 100, "y": 600 },
      { "x": 340, "y": 760 },
      { "x": 340, "y": 950 },
      { "x": 340, "y": 1200 },
      { "x": 340, "y": 1400 },
      { "x": 368, "y": 1488 },
      { "x": 340, "y": 1580 },
      { "x": 100, "y": 1850 }
    ]
  },
  {
    "id": "north-meadow-circuit",
    "type": "jogger",
    "waypoints": [
      { "x": 1750, "y": 100 },
      { "x": 1800, "y": 200 },
      { "x": 2050, "y": 380 },
      { "x": 2250, "y": 580 },
      { "x": 2352, "y": 576 },
      { "x": 2450, "y": 520 },
      { "x": 2544, "y": 416 },
      { "x": 2680, "y": 500 },
      { "x": 2900, "y": 650 },
      { "x": 3100, "y": 650 }
    ]
  },
  {
    "id": "woodland-trail-loop",
    "type": "walker",
    "waypoints": [
      { "x": 100, "y": 1680 },
      { "x": 400, "y": 1680 },
      { "x": 650, "y": 1800 },
      { "x": 800, "y": 1950 },
      { "x": 820, "y": 2150 },
      { "x": 1056, "y": 2176 },
      { "x": 1072, "y": 2176 },
      { "x": 1100, "y": 2150 },
      { "x": 1380, "y": 2100 },
      { "x": 1400, "y": 2280 }
    ]
  },
  {
    "id": "central-meadow-ramble",
    "type": "walker",
    "waypoints": [
      { "x": 1200, "y": 100 },
      { "x": 1200, "y": 950 },
      { "x": 1350, "y": 1000 },
      { "x": 1500, "y": 850 },
      { "x": 1850, "y": 800 },
      { "x": 1968, "y": 928 },
      { "x": 2096, "y": 944 },
      { "x": 2100, "y": 950 },
      { "x": 2100, "y": 1120 },
      { "x": 2400, "y": 1120 },
      { "x": 2800, "y": 1120 },
      { "x": 3100, "y": 1120 }
    ]
  },
  {
    "id": "trans-downs-express",
    "type": "jogger",
    "waypoints": [
      { "x": 100, "y": 2000 },
      { "x": 150, "y": 2000 },
      { "x": 400, "y": 1950 },
      { "x": 656, "y": 1936 },
      { "x": 800, "y": 1776 },
      { "x": 896, "y": 1632 },
      { "x": 1040, "y": 1488 },
      { "x": 1072, "y": 1488 },
      { "x": 1150, "y": 1420 },
      { "x": 1408, "y": 1360 },
      { "x": 1504, "y": 1360 },
      { "x": 1712, "y": 1232 },
      { "x": 1840, "y": 1040 },
      { "x": 1950, "y": 940 },
      { "x": 2016, "y": 912 },
      { "x": 2192, "y": 800 },
      { "x": 2280, "y": 700 },
      { "x": 2250, "y": 580 },
      { "x": 2352, "y": 576 },
      { "x": 2450, "y": 520 },
      { "x": 2544, "y": 416 },
      { "x": 2680, "y": 500 },
      { "x": 2850, "y": 200 },
      { "x": 2850, "y": 100 }
    ]
  },
  {
    "id": "ridge-to-water-tower",
    "type": "walker",
    "waypoints": [
      { "x": 100, "y": 950 },
      { "x": 272, "y": 992 },
      { "x": 340, "y": 1000 },
      { "x": 700, "y": 1050 },
      { "x": 1150, "y": 950 },
      { "x": 1350, "y": 1000 },
      { "x": 1650, "y": 800 },
      { "x": 2064, "y": 656 },
      { "x": 2100, "y": 650 },
      { "x": 2250, "y": 580 },
      { "x": 2352, "y": 576 },
      { "x": 2450, "y": 520 },
      { "x": 2544, "y": 416 },
      { "x": 2650, "y": 120 },
      { "x": 2650, "y": 100 }
    ]
  },
  {
    "id": "west-woodland-traverse",
    "type": "walker",
    "waypoints": [
      { "x": 1350, "y": 2280 },
      { "x": 1350, "y": 2260 },
      { "x": 1392, "y": 2176 },
      { "x": 1376, "y": 2128 },
      { "x": 1350, "y": 2100 },
      { "x": 1488, "y": 1952 },
      { "x": 1650, "y": 1950 },
      { "x": 1900, "y": 1600 },
      { "x": 2100, "y": 1420 },
      { "x": 2400, "y": 1420 },
      { "x": 2800, "y": 1420 },
      { "x": 3100, "y": 1300 }
    ]
  },
  {
    "id": "north-meadow-diagonal",
    "type": "both",
    "waypoints": [
      { "x": 1400, "y": 100 },
      { "x": 1400, "y": 300 },
      { "x": 1700, "y": 600 },
      { "x": 2000, "y": 1000 },
      { "x": 2080, "y": 1216 },
      { "x": 2350, "y": 1500 },
      { "x": 2650, "y": 1900 },
      { "x": 2800, "y": 2260 },
      { "x": 2800, "y": 2280 }
    ]
  },
  {
    "id": "perimeter-grand-loop",
    "type": "jogger",
    "waypoints": [
      { "x": 100, "y": 200 },
      { "x": 150, "y": 200 },
      { "x": 1400, "y": 150 },
      { "x": 2700, "y": 150 },
      { "x": 3080, "y": 250 },
      { "x": 3080, "y": 1200 },
      { "x": 3080, "y": 2100 },
      { "x": 2800, "y": 2280 },
      { "x": 1900, "y": 2280 },
      { "x": 1488, "y": 2256 },
      { "x": 1216, "y": 2224 },
      { "x": 1100, "y": 2250 },
      { "x": 864, "y": 2256 },
      { "x": 450, "y": 2200 },
      { "x": 100, "y": 2200 }
    ]
  }
];

export const NPC_PATH_IDS = NPC_PATHS.map(p => p.id);

/**
 * Zone-keyed NPC path descriptors.
 * @type {Record<string, readonly NpcPath[]>}
 */
export const NPC_PATHS_BY_ZONE = {
  'the-downs': NPC_PATHS,
  'the-beach': [
    {
      id: 'beach-shoreline-stroll',
      type: 'walker',
      waypoints: [
        { x: 350, y: 1620 },
        { x: 950, y: 1660 },
        { x: 1650, y: 1640 },
        { x: 2150, y: 1680 },
        { x: 2800, y: 1620 }
      ]
    },
    {
      id: 'beach-boardwalk-jog',
      type: 'jogger',
      waypoints: [
        { x: 400, y: 680 },
        { x: 1100, y: 720 },
        { x: 1850, y: 700 },
        { x: 2650, y: 740 }
      ]
    },
    {
      id: 'beach-mid-sand-loop',
      type: 'both',
      waypoints: [
        { x: 750, y: 980 },
        { x: 1550, y: 960 },
        { x: 1850, y: 1320 },
        { x: 1200, y: 1380 },
        { x: 700, y: 1240 }
      ]
    },
    {
      id: 'beach-east-dunes',
      type: 'walker',
      waypoints: [
        { x: 2600, y: 580 },
        { x: 2780, y: 980 },
        { x: 2720, y: 1380 },
        { x: 2680, y: 1680 }
      ]
    },
    {
      id: 'beach-west-cove',
      type: 'both',
      waypoints: [
        { x: 420, y: 520 },
        { x: 520, y: 940 },
        { x: 480, y: 1360 },
        { x: 640, y: 1660 }
      ]
    }
  ],
  'the-woodland': [
    {
      id: 'woodland-clearing-loop',
      type: 'both',
      waypoints: [
        { x: 1300, y: 920 },
        { x: 1800, y: 920 },
        { x: 1820, y: 1280 },
        { x: 1280, y: 1280 }
      ]
    },
    {
      id: 'woodland-north-trail',
      type: 'walker',
      waypoints: [
        { x: 450, y: 520 },
        { x: 1150, y: 480 },
        { x: 1950, y: 500 },
        { x: 2650, y: 540 }
      ]
    },
    {
      id: 'woodland-south-trail',
      type: 'jogger',
      waypoints: [
        { x: 480, y: 1680 },
        { x: 1200, y: 1720 },
        { x: 1980, y: 1690 },
        { x: 2680, y: 1650 }
      ]
    },
    {
      id: 'woodland-west-corridor',
      type: 'walker',
      waypoints: [
        { x: 560, y: 600 },
        { x: 620, y: 1100 },
        { x: 580, y: 1580 }
      ]
    },
    {
      id: 'woodland-east-corridor',
      type: 'both',
      waypoints: [
        { x: 2520, y: 600 },
        { x: 2480, y: 1100 },
        { x: 2540, y: 1580 }
      ]
    }
  ]
};

/**
 * Return NPC paths for the given zone, falling back to 'the-downs'.
 * @param {string} zoneId
 * @returns {readonly NpcPath[]}
 */
export function getNpcPathsForZone(zoneId) {
  return NPC_PATHS_BY_ZONE[zoneId] || NPC_PATHS;
}

/**
 * Look up an NPC path descriptor by its stable identifier across all zones.
 * @param {string} id
 * @returns {NpcPath | null}
 */
export function getNpcPath(id) {
  for (const paths of Object.values(NPC_PATHS_BY_ZONE)) {
    const found = paths.find(p => p.id === id);
    if (found) return found;
  }
  return null;
}

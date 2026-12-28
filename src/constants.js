// === 30-Minute K2 Abruzzi Spur Expedition Constants ===
// Real elevation gain: Camp II (6,700 m) -> K2 Summit (8,611 m) = 1,911 m!
export const ALT_START = 6700; // Camp II — Lower Snowfields
export const ALT_SUMMIT = 8611; // K2 Summit crest
export const ALT_RANGE = ALT_SUMMIT - ALT_START; // 1,911 m real elevation gain

// World vertical elevation: 1,400 world units (1.365 real m per world unit).
// Combined with ~5,400 world units of winding Abruzzi Spur switchbacks & ridges,
// the mountain towers with monumental Himalayan scale and ~30-minute meditative pacing!
export const SUMMIT_Y = 1400;
export const WORLD_TO_ALT = ALT_RANGE / SUMMIT_Y;

// Calm, meditative, realistic high-altitude pacing (world units / second)
export const WALK_SPEED_FLAT = 3.25; // Unhurried meditative stride (~30 min full climb!)
export const WALK_SPEED_RIDGE = 3.40; // Exact pace across final 55s Summit Ridge
export const WALK_SPEED_STEEP = 2.45; // Steep snow/rock approach
export const CLIMB_SPEED_AXE = 3.10; // Shift: steady rhythmic ice-axe ascent
export const CLIMB_SPEED_MANTLE = 3.65; // Space: silky ledge climb / mantle
export const BRISK_SPEED_FLAT = 4.45; // Shift on gentle snowfields

// Precision 0:55 Summit Ridge trigger for /warmth.mp3!
// 55.0 s * 3.40 u/s = 187.0 world units arc length from Bottleneck exit to 8,611 m cairn!
export const SUMMIT_RIDGE_DURATION_SEC = 55.0;
export const SUMMIT_RIDGE_LENGTH = SUMMIT_RIDGE_DURATION_SEC * WALK_SPEED_RIDGE; // 187 units

// Altitude milestones (real meters -> normalized world Y fraction)
export const altToWorldY = (alt) => ((alt - ALT_START) / ALT_RANGE) * SUMMIT_Y;
export const worldYToAlt = (y) => ALT_START + (y / SUMMIT_Y) * ALT_RANGE;

export const LANDMARK_ALTS = {
  camp2: 6700, // Start: Camp II snowfields
  blackPyramidStart: 7120, // Towering dark granite & ice buttress
  camp3: 7450, // Camp III exposed high ridge
  camp4: 7900, // Camp IV — The Shoulder
  bottleneckEntry: 8160, // Base of icy Bottleneck beneath massive seracs
  summitRidgeTrigger: 8540, // Exact start of 55s Summit Ridge & /warmth.mp3 (0:00)
  summit: 8611, // K2 Summit prayer flags & full sunrise (0:55 swell!)
};

// Broad massif extent + outer Karakoram horizon
export const MASSIF_SIZE = 7800;
export const WORLD_PLAY_RADIUS = 3200;
export const CLOUD_LEVEL_Y = -420; // Deep glowing cloud sea far beneath Camp II (y=0)!

// Key world landmarks for the sweeping ~5,400-unit Abruzzi Spur switchback route
// Winding gracefully upward from South-East Lower Snowfields (z ~ +2450)
// through Black Pyramid switchbacks, Camp III ridge, broad Shoulder (Camp IV),
// steep diagonal Bottleneck ice couloir, and final exposed 187-unit Summit Ridge to (0, 1400, 0).
export const ROUTE_CONTROL_POINTS = [
  // === Stage 1: Camp II & Lower Abruzzi Snowfields (6,700 -> 7,120 m, y: 0 -> 308) ===
  { x: 260, z: 2420, y: 0, width: 120, tag: 'camp2' },
  { x: 460, z: 2180, y: 62, width: 110, tag: 'lower_field_1' },
  { x: 240, z: 1940, y: 128, width: 105, tag: 'lower_field_2' },
  { x: 520, z: 1700, y: 196, width: 95, tag: 'lower_field_3' },
  { x: 340, z: 1470, y: 268, width: 88, tag: 'pyramid_approach' },

  // === Stage 2: The Black Pyramid (7,120 -> 7,450 m, y: 308 -> 550) ===
  { x: 180, z: 1320, y: 308, width: 78, tag: 'black_pyramid_base' },
  { x: 430, z: 1190, y: 368, width: 72, tag: 'pyramid_switch_1' },
  { x: 140, z: 1070, y: 428, width: 68, tag: 'pyramid_switch_2' },
  { x: 350, z: 950, y: 488, width: 66, tag: 'pyramid_switch_3' },
  { x: 165, z: 855, y: 550, width: 76, tag: 'camp3' }, // Camp III exposed high ridge!

  // === Stage 3: Upper Mixed Ridge -> Camp IV The Shoulder (7,450 -> 7,900 m, y: 550 -> 879) ===
  { x: -120, z: 785, y: 616, width: 74, tag: 'upper_ridge_1' },
  { x: 190, z: 680, y: 690, width: 78, tag: 'upper_ridge_2' },
  { x: -60, z: 575, y: 760, width: 82, tag: 'shoulder_ramp_1' },
  { x: 120, z: 485, y: 828, width: 88, tag: 'shoulder_ramp_2' },
  { x: 30, z: 405, y: 879, width: 105, tag: 'camp4' }, // Camp IV — The Shoulder!

  // === Stage 4: Approach & Towering Bottleneck Ice Couloir (7,900 -> 8,540 m, y: 879 -> 1,349) ===
  { x: 165, z: 335, y: 970, width: 72, tag: 'bn_approach_1' },
  { x: 55, z: 278, y: 1068, width: 64, tag: 'bottleneck_entry' }, // 8,160 m — Ice & fixed ropes!
  { x: -75, z: 248, y: 1152, width: 62, tag: 'bottleneck_lower' },
  { x: -135, z: 218, y: 1228, width: 62, tag: 'bottleneck_mid' }, // Sweeping icy traverse beneath seracs!
  { x: -72, z: 196, y: 1298, width: 60, tag: 'bottleneck_upper' },
  { x: -18, z: 180, y: 1349, width: 58, tag: 'summit_ridge_trigger' }, // Exact ~187m before summit!

  // === Stage 5: Final 55-Second Exposed Knife-Edge Summit Ridge (8,540 -> 8,611 m, y: 1,349 -> 1,400) ===
  { x: -12, z: 120, y: 1368, width: 50, tag: 'final_ridge_1' },
  { x: -5, z: 60, y: 1385, width: 46, tag: 'final_ridge_2' },
  { x: 0, z: 0, y: 1400, width: 50, tag: 'summit' }, // 8,611 m — Prayer flags & full sunrise!
];

export const CAMP_II_POS = { x: 260, z: 2420 };
export const BLACK_PYRAMID_POS = { x: 180, z: 1320 };
export const CAMP_III_POS = { x: 165, z: 855 };
export const CAMP_IV_POS = { x: 30, z: 405 };
export const BOTTLENECK_ENTRY_POS = { x: 55, z: 278 };
export const SUMMIT_POS = { x: 0, z: 0 };

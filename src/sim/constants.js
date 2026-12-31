/**
 * Constants - All magic numbers, action IDs, phases, and configuration values.
 *
 * DESIGN PHILOSOPHY:
 * - Single source of truth for all magic numbers
 * - Grouped by system (simulation, combat, AI, strategic, morale, threat, formations, archetypes)
 * - Per-second rates for time-based values (dt-scaled in code)
 * - No magic numbers in implementation files
 *
 * @module sim/constants
 */

// ============================================================================
// TEAMS
// ============================================================================
export const TEAM_RED = 0;
export const TEAM_BLUE = 1;

// ============================================================================
// SIMULATION TIMING
// ============================================================================
export const FIXED_DT = 1 / 60; // Fixed timestep (60 Hz)
export const MAX_FRAME_DT = 0.1; // Max frame delta (caps spiral of death)
export const MAX_STEPS_PER_FRAME = 6; // Max fixed steps per render frame

// ============================================================================
// SOLDIER PHYSICAL PROPERTIES
// ============================================================================
export const SOLDIER_RADIUS = 6;
export const SOLDIER_DIAMETER = SOLDIER_RADIUS * 2;
export const SOLDIER_DIAMETER_SQ = SOLDIER_DIAMETER * SOLDIER_DIAMETER;

// ============================================================================
// DEFAULT SOLDIER STATS (Infantry baseline)
// ============================================================================
export const DEFAULT_SPEED = 42;
export const DEFAULT_ACCEL = 120;
export const DEFAULT_TURN_SPEED = Math.PI * 1.8;
export const DEFAULT_HP = 100;
export const DEFAULT_STAMINA = 100;
export const DEFAULT_STAMINA_REGEN = 12;
export const DEFAULT_REACTION_INTERVAL = 0.22;
export const DEFAULT_PERCEPTION_RANGE = 180;
export const DEFAULT_FOV = Math.PI * 1.35;
export const DEFAULT_AGGRESSION = 0.5;

// ============================================================================
// SPATIAL HASH
// ============================================================================
export const SPATIAL_CELL_SIZE = 36;
export const MAX_SOLDIERS = 6000;

// ============================================================================
// STRATEGIC GRID (per-team, 200-unit cells)
// ============================================================================
export const STRATEGIC_CELL_SIZE = 200;
export const STRATEGIC_DECAY_PER_SEC = 0.02; // 2%/sec exponential decay (half-life ~34.7s)
export const STRATEGIC_CAPTURE_PER_SEC = 1.0; // Value per second on capture point
export const STRATEGIC_CASUALTY_PER_SEC = 0.5; // Value per death nearby
export const STRATEGIC_STEER_WEIGHT = 0.3; // Steering blend weight (vs separation 1.0)
export const STRATEGIC_OBJECTIVE_ARRIVAL_RADIUS = 50; // Slow near the central capture objective

// ============================================================================
// MORALE / SUPPRESSION
// ============================================================================
export const MORALE_BASE = 1.0; // Steady state morale
export const MORALE_MIN = 0.2; // Floor (never fully broken)
export const MORALE_CASUALTY_RATE_PER_SEC = 0.5; // Morale loss per nearby death/sec
export const MORALE_RECOVERY_RATE_PER_SEC = 0.3; // Recovery per second when safe
export const MORALE_NEARBY_RADIUS = 40; // Death tracking radius

// ============================================================================
// THREAT MAP (per-team enemy threat, 64-unit cells)
// ============================================================================
export const THREAT_CELL_SIZE = 64;
export const THREAT_DECAY_PER_SEC = 0.2; // 20%/sec decay (half-life ~3.47s)
export const THREAT_STRIKE = 1.0; // Threat value for Strike
export const THREAT_BARGE = 1.5; // Threat value for Barge
export const THREAT_KICK = 1.2; // Threat value for Kick
export const THREAT_BLOCK = 0.3; // Threat value for Block
export const THREAT_AVOID_WEIGHT = 0.4; // Steering penalty weight

// ============================================================================
// ARCHETYPES
// ============================================================================
export const ARCHETYPE_INFANTRY = 0;
export const ARCHETYPE_HEAVY = 1;
export const ARCHETYPE_SKIRMISHER = 2;

export const ARCHETYPES = [
  {
    // 0: Infantry - Balanced all-rounder
    name: 'Infantry',
    speed: 42,
    accel: 120,
    turnSpeed: Math.PI * 1.8,
    hp: 100,
    stamina: 100,
    staminaRegen: 12,
    reactionInterval: 0.22,
    perceptionRange: 180,
    fov: Math.PI * 1.35,
    aggression: 0.5,
    preferredRange: 16,
    formationRole: 'line',
    actions: [1, 2, 3, 4], // STRIKE, BLOCK, BARGE, KICK
  },
  {
    // 1: Heavy - Tanky line holder
    name: 'Heavy',
    speed: 28,
    accel: 80,
    turnSpeed: Math.PI * 1.2,
    hp: 200,
    stamina: 80,
    staminaRegen: 8,
    reactionInterval: 0.3,
    perceptionRange: 150,
    fov: Math.PI * 1.0,
    aggression: 0.4,
    preferredRange: 12,
    formationRole: 'line',
    actions: [1, 2, 3], // STRIKE, BLOCK, BARGE (no KICK)
  },
  {
    // 2: Skirmisher - Fast flanker
    name: 'Skirmisher',
    speed: 55,
    accel: 150,
    turnSpeed: Math.PI * 2.2,
    hp: 70,
    stamina: 120,
    staminaRegen: 18,
    reactionInterval: 0.18,
    perceptionRange: 220,
    fov: Math.PI * 1.5,
    aggression: 0.6,
    preferredRange: 28,
    formationRole: 'skirmish',
    actions: [1, 4], // STRIKE, KICK (no BLOCK, BARGE)
  },
];

// ============================================================================
// BATTLE PHASES
// ============================================================================
export const PHASE_DEPLOYMENT = 'deployment'; // Placement phase
export const PHASE_RUNNING = 'running'; // Active battle
export const PHASE_ENDED = 'ended'; // Battle concluded

// ============================================================================
// ACTION PHASES (state machine)
// ============================================================================
export const ACTION_PHASE_IDLE = 0;
export const ACTION_PHASE_WINDUP = 1; // Telegraphing
export const ACTION_PHASE_ACTIVE = 2; // Hit window
export const ACTION_PHASE_RECOVERY = 3; // Recovery

// ============================================================================
// ACTION IDs
// ============================================================================
export const ACTION_NONE = 0;
export const ACTION_STRIKE = 1;
export const ACTION_BLOCK = 2;
export const ACTION_BARGE = 3;
export const ACTION_KICK = 4;

// ============================================================================
// FORMATION (10-soldier squads)
// ============================================================================
export const FORMATION_SLOT_RADIUS = 14; // Spacing between slots
export const FORMATION_BIAS_WEIGHT = 0.4; // Formation steer weight (vs separation 1.0)
export const FORMATION_MAX_DIST = 60; // Max distance for bias
export const MAX_FORMATIONS_PER_TEAM = 600; // MAX_SOLDIERS / 10 per team

// ============================================================================
// COMPANY (100-soldier companies; five per side for a 500v500 battle)
// ============================================================================
export const COMPANY_SIZE = 100; // Maximum living/deployed members per company
export const COMPANY_SUBUNIT_SIZE = 10; // Stable ten-member company cohorts, independent of formations
export const COMPANIES_PER_SIDE = 5; // Standard 500-member side: 500 / 100
// MAX_SOLDIERS is a global capacity, and an uneven deployment may put all of
// it on one team. Reserve enough company leader slots for that valid case.
export const MAX_COMPANIES_PER_TEAM = Math.ceil(MAX_SOLDIERS / COMPANY_SIZE);
export const COMPANY_SLOT_RADIUS = 14; // Slot spacing within company line
export const COMPANY_VANGUARD_SIZE = 10; // First ten stable company slots form the leading cohort
export const COMPANY_LEADER_STEER_WEIGHT = 1.2; // Keep the commander near its station behind the vanguard
export const COMPANY_LEADER_ARRIVAL_RADIUS = 8; // Taper leader steering at its station

// Intellect bands change decision-evaluation depth, not the available command.
export const INTELLECT_LOW = 0;
export const INTELLECT_MID = 85;
export const INTELLECT_HIGH = 170;

// Primary company commands. Charge and Flank are subordinate movement behaviours.
export const COMPANY_COMMAND_NONE = 0;
export const COMPANY_COMMAND_ADVANCE = 1;
export const COMPANY_COMMAND_HOLD = 2;
export const COMPANY_COMMAND_REGROUP = 3;
export const COMPANY_COMMAND_REPOSITION = 4;

// Compatibility aliases for callers being migrated from the former three-mode API.
// They are not distinct primary command values.
export const COMPANY_COMMAND_CHARGE = COMPANY_COMMAND_ADVANCE;
export const COMPANY_COMMAND_FLANK = COMPANY_COMMAND_REPOSITION;
export const COMPANY_ENGAGEMENT_NONE = 0;
export const COMPANY_ENGAGEMENT_CHARGE = 1;

export const COMPANY_COMMAND_UPDATE_INTERVAL = 0.5; // Re-evaluate at 2 Hz unless leader changes
export const COMPANY_OBSERVATION_MAX_AGE = 0.75; // Unknown observations must not be treated as safe
export const COMPANY_FLANK_OFFSET = 80; // Abstract lateral route offset for Reposition
export const COMPANY_CHARGE_AGGRESSION_THRESHOLD = 0.55;
export const COMPANY_HOLD_MAX_VISIBLE_ENEMIES = 5;
export const COMPANY_HOLD_MAX_AGGRESSION = 0.45;
export const COMPANY_REGROUP_ENTER_DISPERSION = 55;
export const COMPANY_REGROUP_EXIT_DISPERSION = 34;
export const COMPANY_REPOSITION_NEAR_DISTANCE = 36;
export const COMPANY_REPOSITION_ARRIVAL_RADIUS = 28;
export const COMPANY_REGROUP_COLUMNS = 10;
export const COMPANY_REGROUP_SPACING = 14;
export const COMPANY_FLANKER_SLOT_PERIOD = 4; // One in four stable company slots is eligible
export const COMPANY_FLANKER_SLOT_PHASE = 2; // Select slots 2, 6, 10, ...
export const COMPANY_FLANKER_ROUTE_OFFSET = 48; // Offset parallel flank lanes from the company objective
export const COMPANY_STEER_WEIGHT = 0.9; // Additive influence compared with ally cohesion steering
export const COMPANY_OBJECTIVE_ARRIVAL_RADIUS = 40; // Smoothly taper command steering near its objective

// Sector coordination is a company-level pass, refreshed at the command cadence.
export const COMPANY_SECTOR_UPDATE_INTERVAL = COMPANY_COMMAND_UPDATE_INTERVAL;
export const COMPANY_SECTOR_MIN_VISIBLE_ENEMIES = 6;
export const COMPANY_SECTOR_UNDERSTRENGTH_RATIO = 0.75; // Aggregate friendly-strength warning threshold
export const COMPANY_SECTOR_NETWORK_LINK_DISTANCE = 220; // Maximum friendly-centre spacing for a network link
export const COMPANY_SECTOR_NETWORK_RECOVERY_DISTANCE = 180; // Smaller radius prevents link-state oscillation
export const COMPANY_SECTOR_OUTNUMBERED_RATIO = 0.4;
export const COMPANY_SECTOR_ENGAGED_RATIO = 0.25;
export const COMPANY_SECTOR_DONOR_ENGAGED_RATIO = 0.45;
export const COMPANY_SECTOR_LOW_MORALE = 0.65;
export const COMPANY_SECTOR_DONOR_MIN_MORALE = 0.65;
export const COMPANY_SECTOR_PROGRESS_EPSILON = 2;
export const COMPANY_SECTOR_RETREAT_DISTANCE = 10;
export const COMPANY_SECTOR_STAGNANT_INTERVALS = 3;
export const COMPANY_SECTOR_STABLE_INTERVALS_TO_RECALL = 3;
export const COMPANY_SECTOR_MAX_SUPPORT_TROOPS = 20;
export const COMPANY_SECTOR_MIN_DETACHMENT_SIZE = 5;
export const COMPANY_SECTOR_DONOR_MIN_REMAINING = 10;
export const COMPANY_SECTOR_DONOR_MIN_REMAINING_RATIO = 0.5;
export const COMPANY_SECTOR_DONOR_ENEMY_MULTIPLIER = 1.5;
export const COMPANY_SECTOR_STEER_WEIGHT = 0.45;
export const COMPANY_SECTOR_SUPPORT_STEER_WEIGHT = 0.9;
export const COMPANY_SECTOR_BOUNDARY_MARGIN = 10;
export const COMPANY_SECTOR_PATROL_INTERVAL = 6;
export const COMPANY_SECTOR_PATROL_LATERAL_FRACTION = 0.2;
export const COMPANY_SECTOR_PATROL_FORWARD_OFFSET = 48;

// Leader behavior
export const LEADER_DEATH_MORALE_HIT = 0.15; // Morale hit on leader death
export const LEADER_OFFSET_DIST = 20; // Distance behind vanguard

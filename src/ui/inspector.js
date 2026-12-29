import {
  TEAM_RED,
  TEAM_BLUE,
  ACTION_PHASE_IDLE,
  ACTION_PHASE_WINDUP,
  ACTION_PHASE_ACTIVE,
  ACTION_PHASE_RECOVERY,
} from '../sim/constants.js';
import { getAction } from '../sim/actions.js';

/**
 * @typedef {Object} WorldState
 * @property {number} count
 * @property {Float32Array} x
 * @property {Float32Array} y
 * @property {Float32Array} vx
 * @property {Float32Array} vy
 * @property {Float32Array} facing
 * @property {Float32Array} moveX
 * @property {Float32Array} moveY
 * @property {Uint8Array} team
 * @property {Uint8Array} alive
 * @property {Float32Array} hp
 * @property {Float32Array} stamina
 * @property {Float32Array} reactionTimer
 * @property {Int32Array} targetId
 * @property {Float32Array} targetCommit
 * @property {Uint8Array} actionId
 * @property {Uint8Array} actionPhase
 * @property {Float32Array} actionTimer
 * @property {Int32Array} actionTargetId
 * @property {Float32Array} hitFlash
 * @property {Function} configOf
 * @property {Function} stats
 */

/**
 * @typedef {Object} InspectorState
 * @property {Object} inspect
 */

/**
 * @typedef {Object} InspectorCallbacks
 * @property {Function} onClearSelection
 */

let lastInspectorId = -2;

/**
 * Builds the inspector DOM for a soldier
 * @param {HTMLElement} inspector
 * @param {number} id
 * @param {WorldState} state
 * @param {InspectorState} uiState
 * @param {InspectorCallbacks} callbacks
 */
export function buildInspector(inspector, id, state, uiState, callbacks) {
  lastInspectorId = id;
  const cfg = state.configOf(id);
  const teamColor = state.team[id] === TEAM_RED ? 'var(--red)' : 'var(--blue)';
  inspector.style.display = 'block';
  inspector.innerHTML = `
    <div class="insp-head">
      <div>
        <div class="title" style="margin-bottom:2px">UNIT INSPECTOR</div>
        <div class="stat"><strong style="color:${teamColor}" id="insp-team"></strong> <span id="insp-id"></span> <span id="insp-dead" style="color:#ff8080"></span></div>
      </div>
      <button id="insp-close" class="insp-close">×</button>
    </div>

    <div class="insp-section">
      <div class="insp-row"><span>HP</span><span id="insp-hp-text"></span></div>
      <div class="bar"><div class="bar-fill hp" id="insp-hp-bar"></div></div>
      <div class="insp-row"><span>Stamina</span><span id="insp-sta-text"></span></div>
      <div class="bar"><div class="bar-fill sta" id="insp-sta-bar"></div></div>
    </div>

    <div class="insp-section">
      <div class="insp-kv"><span>Speed</span><strong id="insp-speed"></strong></div>
      <div class="insp-kv"><span>Target</span><strong id="insp-target"></strong></div>
      <div class="insp-kv"><span>Action</span><strong id="insp-action"></strong></div>
      <div class="insp-kv"><span>Reaction</span><strong id="insp-reaction"></strong></div>
    </div>

    <div class="insp-section">
      <div class="label" style="margin-bottom:8px">Visual overlays</div>
      <label class="toggle"><input type="checkbox" data-inspect="target" ${uiState.inspect.target ? 'checked' : ''}><span>Target line</span></label>
      <label class="toggle"><input type="checkbox" data-inspect="move" ${uiState.inspect.move ? 'checked' : ''}><span>Move intent</span></label>
      <label class="toggle"><input type="checkbox" data-inspect="fov" ${uiState.inspect.fov ? 'checked' : ''}><span>FOV cone</span></label>
      <label class="toggle"><input type="checkbox" data-inspect="action" ${uiState.inspect.action ? 'checked' : ''}><span>Action arc highlight</span></label>
    </div>

    <div class="insp-section">
      <label class="toggle"><input type="checkbox" data-inspect="details" ${uiState.inspect.details ? 'checked' : ''}><span>Show detailed stats</span></label>
      <div id="insp-details" style="display:${uiState.inspect.details ? 'block' : 'none'}; margin-top:8px;">
        <div class="insp-kv"><span>Position</span><strong id="insp-pos"></strong></div>
        <div class="insp-kv"><span>Velocity</span><strong id="insp-vel"></strong></div>
        <div class="insp-kv"><span>Facing</span><strong id="insp-facing"></strong></div>
        <div class="insp-kv"><span>Move intent</span><strong id="insp-move"></strong></div>
        <div class="insp-kv"><span>Action target</span><strong id="insp-atarget"></strong></div>
        <div class="insp-kv"><span>Hit flash</span><strong id="insp-flash"></strong></div>
      </div>
    </div>

    <div class="insp-section" style="margin-bottom:0">
      <div class="label" style="margin-bottom:8px">Config</div>
      <div class="insp-kv"><span>Archetype</span><strong>${cfg.name}</strong></div>
      <div class="insp-kv"><span>Speed / Accel</span><strong>${fmt(cfg.speed, 0)} / ${fmt(cfg.accel, 0)}</strong></div>
      <div class="insp-kv"><span>Turn / Reaction</span><strong>${fmt(cfg.turnSpeed, 2)} / ${fmt(cfg.reactionInterval, 2)}s</strong></div>
      <div class="insp-kv"><span>Perception / FOV</span><strong>${fmt(cfg.perceptionRange, 0)} / ${fmt(cfg.fov, 2)}</strong></div>
      <div class="insp-kv"><span>Aggression</span><strong>${fmt(cfg.aggression, 2)}</strong></div>
    </div>
  `;

  const close = inspector.querySelector('#insp-close');
  if (close) close.addEventListener('click', () => callbacks.onClearSelection?.());

  // Attach checkbox listeners
  inspector.querySelectorAll('input[data-inspect]').forEach(input => {
    input.addEventListener('change', e => {
      const t = e.target;
      if (t && t.dataset && t.dataset.inspect) {
        uiState.inspect[t.dataset.inspect] = !!t.checked;
        if (t.dataset.inspect === 'details') {
          const d = inspector.querySelector('#insp-details');
          if (d) d.style.display = t.checked ? 'block' : 'none';
        }
      }
    });
  });
}

/**
 * Updates the inspector with current soldier state
 * @param {HTMLElement} inspector
 * @param {number} id
 * @param {WorldState} state
 */
export function updateInspector(inspector, id, state) {
  if (id < 0 || id >= state.count) return;
  const cfg = state.configOf(id);
  const action = getAction(cfg, state.actionId[id]);
  const target = state.targetId[id];
  const hpPct = Math.max(0, Math.min(1, state.hp[id] / cfg.hp));
  const staPct = Math.max(0, Math.min(1, state.stamina[id] / cfg.stamina));
  const speed = Math.hypot(state.vx[id], state.vy[id]);
  const teamName = state.team[id] === TEAM_RED ? 'Red' : 'Blue';
  const set = (sel, txt) => {
    const el = inspector.querySelector(sel);
    if (el) el.textContent = txt;
  };

  set('#insp-team', teamName);
  set('#insp-id', `soldier #${id}`);
  set('#insp-dead', state.alive[id] ? '' : '(dead)');
  set('#insp-hp-text', `${fmt(state.hp[id], 1)} / ${fmt(cfg.hp, 0)}`);
  set('#insp-sta-text', `${fmt(state.stamina[id], 1)} / ${fmt(cfg.stamina, 0)}`);
  set('#insp-speed', `${fmt(speed, 1)} (max ${fmt(cfg.speed, 0)})`);
  set(
    '#insp-target',
    target >= 0 ? `#${target} · ${fmt(state.targetCommit[id], 1)}s commit` : 'none'
  );
  set(
    '#insp-action',
    `${action ? action.name : 'None'} · ${phaseName(state.actionPhase[id])} ${fmt(state.actionTimer[id], 2)}s`
  );
  set('#insp-reaction', `${fmt(state.reactionTimer[id], 2)}s / ${fmt(cfg.reactionInterval, 2)}s`);

  // Detailed stats
  set('#insp-pos', `${fmt(state.x[id], 1)}, ${fmt(state.y[id], 1)}`);
  set('#insp-vel', `${fmt(state.vx[id], 1)}, ${fmt(state.vy[id], 1)}`);
  set('#insp-facing', `${fmt(state.facing[id], 2)} rad`);
  set('#insp-move', `${fmt(state.moveX[id], 2)}, ${fmt(state.moveY[id], 2)}`);
  set('#insp-atarget', state.actionTargetId[id] >= 0 ? `#${state.actionTargetId[id]}` : 'none');
  set('#insp-flash', `${fmt(state.hitFlash[id], 2)}`);

  const hpBar = inspector.querySelector('#insp-hp-bar');
  const staBar = inspector.querySelector('#insp-sta-bar');
  if (hpBar) hpBar.style.width = `${hpPct * 100}%`;
  if (staBar) staBar.style.width = `${staPct * 100}%`;
}

/**
 * @param {number} n
 * @param {number} d
 * @returns {string}
 */
function fmt(n, d = 1) {
  return Number(n).toFixed(d);
}

/**
 * @param {number} p
 * @returns {string}
 */
function phaseName(p) {
  if (p === ACTION_PHASE_WINDUP) return 'windup';
  if (p === ACTION_PHASE_ACTIVE) return 'active';
  if (p === ACTION_PHASE_RECOVERY) return 'recovery';
  return 'idle';
}

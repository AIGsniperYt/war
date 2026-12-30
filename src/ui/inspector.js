/**
 * Unit Inspector - Build and update the soldier inspector panel.
 *
 * @module ui/inspector
 */
import {
  TEAM_RED,
  ACTION_PHASE_IDLE,
  ACTION_PHASE_WINDUP,
  ACTION_PHASE_ACTIVE,
  ACTION_PHASE_RECOVERY,
} from '../sim/constants.js';
import { getAction } from '../sim/actions.js';

let lastInspectorId = -2;

/**
 * Build the inspector DOM for a soldier.
 *
 * @param {HTMLElement} inspector - Inspector container
 * @param {number} id - Soldier index
 * @param {WorldState} state
 * @param {Object} uiState - UI state (inspect flags)
 * @param {Object} callbacks - Callbacks (onClearSelection)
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
  if (close) {
    close.addEventListener('click', () => callbacks.onClearSelection?.());
  }

  // Attach checkbox handlers
  inspector.querySelectorAll('input[data-inspect]').forEach(input => {
    input.addEventListener('change', e => {
      const target = e.target;
      if (!(target instanceof HTMLInputElement)) {
        return;
      }
      const inspectKey = target.dataset.inspect;
      if (!inspectKey) {
        return;
      }
      uiState.inspect[inspectKey] = target.checked;
      if (inspectKey === 'details') {
        const details = inspector.querySelector('#insp-details');
        if (details instanceof HTMLElement) {
          details.style.display = target.checked ? 'block' : 'none';
        }
      }
    });
  });
}

/**
 * Update the inspector with current soldier state.
 *
 * @param {HTMLElement} inspector
 * @param {number} id
 * @param {WorldState} state
 */
export function updateInspector(inspector, id, state) {
  if (id < 0 || id >= state.count) {
    return;
  }
  const cfg = state.configOf(id);
  const action = getAction(cfg, state.actionId[id]);
  const target = state.targetId[id];
  const hpPct = Math.max(0, Math.min(1, state.hp[id] / cfg.hp));
  const staPct = Math.max(0, Math.min(1, state.stamina[id] / cfg.stamina));
  const speed = Math.hypot(state.vx[id], state.vy[id]);
  const teamName = state.team[id] === TEAM_RED ? 'Red' : 'Blue';
  const set = (sel, txt) => {
    const el = inspector.querySelector(sel);
    if (el) {
      el.textContent = txt;
    }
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
  if (hpBar instanceof HTMLElement) {
    hpBar.style.width = `${hpPct * 100}%`;
  }
  if (staBar instanceof HTMLElement) {
    staBar.style.width = `${staPct * 100}%`;
  }
}

/**
 * Format number with fixed decimal places.
 * @param {number} n
 * @param {number} d
 * @returns {string}
 */
function fmt(n, d = 1) {
  return Number(n).toFixed(d);
}

/**
 * Get phase name from numeric phase.
 * @param {number} p
 * @returns {string}
 */
function phaseName(p) {
  if (p === ACTION_PHASE_WINDUP) {
    return 'windup';
  }
  if (p === ACTION_PHASE_ACTIVE) {
    return 'active';
  }
  if (p === ACTION_PHASE_RECOVERY) {
    return 'recovery';
  }
  return 'idle';
}

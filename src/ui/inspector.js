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
import { getCompanyIdentity } from './companyIdentity.js';
import { getCompanySummary } from './companyStatus.js';
import { getArchetypeIcon } from './identityIcons.js';

/**
 * Build the inspector DOM for a soldier.
 *
 * @param {HTMLElement} inspector
 * @param {number} id
 * @param {WorldState} state
 * @param {Object} uiState
 * @param {Object} callbacks
 * @param {AbortSignal} signal
 */
export function buildInspector(inspector, id, state, uiState, callbacks, signal) {
  const cfg = state.configOf(id);
  const archetypeIcon = getArchetypeIcon(cfg.name);
  const teamColor = state.team[id] === TEAM_RED ? 'var(--red)' : 'var(--blue)';
  inspector.style.display = 'block';
  inspector.innerHTML = `
    <div class="insp-head">
      <div>
        <div class="title" style="margin-bottom:2px">UNIT INSPECTOR</div>
        <div class="stat"><strong style="color:${teamColor}" id="insp-team"></strong> <span id="insp-id"></span> <span id="insp-dead" style="color:#ff8080"></span></div>
      </div>
      <button id="insp-close" class="insp-close" type="button" aria-label="Close unit inspector">×</button>
    </div>

    <div class="insp-section" aria-label="Company identity">
      <div class="label" style="margin-bottom:8px">Company identity</div>
      <div class="insp-kv"><span>Company</span><strong id="insp-company"></strong></div>
      <div class="insp-kv"><span>Role</span><strong id="insp-company-role"></strong></div>
      <div class="insp-kv"><span>Leader</span><strong class="insp-value-with-icon"><span id="insp-company-leader-icon" class="insp-icon" aria-hidden="true"></span><span id="insp-company-leader"></span></strong></div>
    </div>

    <div class="insp-section" aria-label="Company summary">
      <div class="label" style="margin-bottom:8px">Company summary</div>
      <div class="insp-kv"><span>Assigned members</span><strong id="insp-company-assigned"></strong></div>
      <div class="insp-kv"><span>Alive members</span><strong id="insp-company-alive"></strong></div>
      <div class="insp-kv"><span>Leader status</span><strong id="insp-company-status"></strong></div>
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
      <div class="insp-kv"><span>Archetype</span><strong class="insp-value-with-icon"><span id="insp-archetype-icon" class="insp-icon" aria-hidden="true">${archetypeIcon}</span><span>${cfg.name}</span></strong></div>
      <div class="insp-kv"><span>Speed / Accel</span><strong>${fmt(cfg.speed, 0)} / ${fmt(cfg.accel, 0)}</strong></div>
      <div class="insp-kv"><span>Turn / Reaction</span><strong>${fmt(cfg.turnSpeed, 2)} / ${fmt(cfg.reactionInterval, 2)}s</strong></div>
      <div class="insp-kv"><span>Perception / FOV</span><strong>${fmt(cfg.perceptionRange, 0)} / ${fmt(cfg.fov, 2)}</strong></div>
      <div class="insp-kv"><span>Aggression</span><strong>${fmt(cfg.aggression, 2)}</strong></div>
    </div>
  `;

  const close = inspector.querySelector('#insp-close');
  if (close instanceof HTMLButtonElement) {
    close.addEventListener('click', () => callbacks.onClearSelection?.(), { signal });
  }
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
  const identity = getCompanyIdentity(state, id);
  const companySummary = getCompanySummary(state, id);
  const set = (selector, value) => {
    const element = inspector.querySelector(selector);
    if (element && element.textContent !== value) {
      element.textContent = value;
    }
  };

  set('#insp-team', identity?.teamLabel ?? 'Unknown');
  set('#insp-company', identity?.companyLabel ?? 'Unassigned');
  set('#insp-company-role', identity?.roleLabel ?? '—');
  set('#insp-company-leader', identity?.leaderLabel ?? '—');
  set(
    '#insp-company-leader-icon',
    identity?.leaderLabel?.startsWith('Soldier #') ? '👑' : ''
  );
  set('#insp-company-assigned', companySummary ? String(companySummary.assignedCount) : '—');
  set('#insp-company-alive', companySummary ? String(companySummary.aliveCount) : '—');
  set('#insp-company-status', companySummary?.leaderStatus ?? '—');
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

  // Detailed inspector fields are only written when their displayed value changes.
  set('#insp-pos', `${fmt(state.x[id], 1)}, ${fmt(state.y[id], 1)}`);
  set('#insp-vel', `${fmt(state.vx[id], 1)}, ${fmt(state.vy[id], 1)}`);
  set('#insp-facing', `${fmt(state.facing[id], 2)} rad`);
  set('#insp-move', `${fmt(state.moveX[id], 2)}, ${fmt(state.moveY[id], 2)}`);
  set('#insp-atarget', state.actionTargetId[id] >= 0 ? `#${state.actionTargetId[id]}` : 'none');
  set('#insp-flash', `${fmt(state.hitFlash[id], 2)}`);

  const hpBar = inspector.querySelector('#insp-hp-bar');
  const staBar = inspector.querySelector('#insp-sta-bar');
  const hpWidth = `${hpPct * 100}%`;
  const staminaWidth = `${staPct * 100}%`;
  if (hpBar instanceof HTMLElement && hpBar.style.width !== hpWidth) {
    hpBar.style.width = hpWidth;
  }
  if (staBar instanceof HTMLElement && staBar.style.width !== staminaWidth) {
    staBar.style.width = staminaWidth;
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

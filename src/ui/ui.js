/**
 * UI Module - DOM controls for WAR simulation.
 *
 * RESPONSIBILITIES:
 * - Build DOM structure (controls panel, tabs, inspector, banner)
 * - Handle user interactions (team, brush, mode, start/pause/reset/clear)
 * - Display battle statistics (alive counts, kills, time)
 * - Display performance metrics (FPS, frame time, sim time)
 * - Unit inspector (HP/stamina bars, state, config)
 * - Visual overlay toggles
 * - Battle phase state management (banner, button states)
 *
 * ARCHITECTURE:
 * - Single createUI() factory returns {state, update}
 * - State object holds current UI values (team, brush, mode, debug, inspect)
 * - Callbacks for simulation control (onStart, onPause, etc.)
 * - Modular sub-components: tabs, inspector, performance panel
 * - Event delegation for dynamic elements
 *
 * UI STATE:
 * - team: TEAM_RED or TEAM_BLUE
 * - brush: 1, 4, 9, 16 (1x1, 2x2, 3x3, 4x4)
 * - mode: 'place' or 'remove'
 * - debug: boolean
 * - inspect: {target, move, fov, action, details}
 *
 * @module ui/ui
 */
import { PHASE_DEPLOYMENT, PHASE_RUNNING, TEAM_RED, TEAM_BLUE } from '../sim/constants.js';
import { initTabs } from './tabs.js';
import { buildInspector, updateInspector } from './inspector.js';
import { updatePerformancePanel } from './performancePanel.js';

/**
 * Return a required HTML element from a parent node.
 *
 * @template {HTMLElement} T
 * @param {ParentNode} parent
 * @param {string} selector
 * @returns {T}
 */
function requireElement(parent, selector) {
  const element = parent.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Required UI element not found: ${selector}`);
  }
  return /** @type {T} */ (element);
}

/**
 * Create the UI.
 *
 * @param {HTMLElement} root - Root DOM element
 * @param {Object} callbacks - Callback functions
 * @returns {{state: Object, update: Function}}
 */
export function createUI(root, callbacks) {
  root.innerHTML = `
    <div class="panel">
      <div class="title">WAR SANDBOX</div>
      <div class="tabs" id="tabs">
        <button data-tab="controls" class="active">Controls</button>
        <button data-tab="battles">Battles</button>
      </div>

      <div id="tab-controls">
        <div class="label">Team</div>
        <div class="row" id="team-row">
          <button data-team="red" class="red active">Red</button>
          <button data-team="blue" class="blue">Blue</button>
        </div>
        <div class="label">Brush</div>
        <div class="row" id="brush-row">
          <button data-brush="1" class="active">1x1</button>
          <button data-brush="4">2x2</button>
          <button data-brush="9">3x3</button>
          <button data-brush="16">4x4</button>
        </div>
        <div class="label">Mode</div>
        <div class="row" id="mode-row">
          <button data-mode="place" class="active">Place</button>
          <button data-mode="remove">Remove</button>
        </div>
        <div class="row">
          <button id="start-btn" class="primary">Start Battle</button>
          <button id="pause-btn">Pause</button>
        </div>
        <div class="row">
          <button id="reset-btn">Reset</button>
          <button id="clear-btn" class="danger">Clear</button>
          <button id="debug-btn">Debug</button>
        </div>
        <div class="stat" id="stats"></div>
        <div class="insp-section" style="padding:10px 0 0 0; margin-top:2px;">
          <div class="label" style="margin-bottom:6px">Performance</div>
          <div class="stat" id="perf"></div>
        </div>
        <div class="help">
          Deploy: LMB place/remove. Sim: LMB inspect unit.<br>
          RMB/MMB drag: pan. Wheel: zoom. Debug shows FOV, targets, and arcs.
        </div>
      </div>

      <div id="tab-battles" style="display:none">
        <div class="label">Presets</div>
        <div class="stat" style="margin-bottom:10px;">Load a preset deployment for quick testing and benchmarking.</div>
        <div class="row"><button data-preset="frontline-500">Frontline 500v500</button></div>
        <div class="row"><button data-preset="frontline-200">Frontline 200v200</button></div>
        <div class="row"><button data-preset="skirmish-100">Skirmish 100v100</button></div>
        <div class="label" style="margin-top:10px;">Benchmark</div>
        <div class="row"><button id="bench-log-btn">Log Benchmark</button></div>
        <div class="help">Presets replace the current deployment and reset battle state. "Log Benchmark" prints a pasteable report to console (also on <code>window.WAR_BENCH.log()</code>).</div>
      </div>
    </div>
    <div class="banner" id="banner"></div>
    <div class="inspector" id="inspector"></div>
  `;

  const teamRow = requireElement<HTMLDivElement>(root, '#team-row');
  const brushRow = requireElement<HTMLDivElement>(root, '#brush-row');
  const modeRow = requireElement<HTMLDivElement>(root, '#mode-row');
  const startBtn = requireElement<HTMLButtonElement>(root, '#start-btn');
  const pauseBtn = requireElement<HTMLButtonElement>(root, '#pause-btn');
  const resetBtn = requireElement<HTMLButtonElement>(root, '#reset-btn');
  const clearBtn = requireElement<HTMLButtonElement>(root, '#clear-btn');
  const debugBtn = requireElement<HTMLButtonElement>(root, '#debug-btn');
  const statsEl = requireElement<HTMLDivElement>(root, '#stats');
  const perfEl = requireElement<HTMLDivElement>(root, '#perf');
  const banner = requireElement<HTMLDivElement>(root, '#banner');
  const inspector = requireElement<HTMLDivElement>(root, '#inspector');
  const tabs = requireElement<HTMLDivElement>(root, '#tabs');
  const tabControls = requireElement<HTMLDivElement>(root, '#tab-controls');
  const tabBattles = requireElement<HTMLDivElement>(root, '#tab-battles');
  let lastInspectorId = -2;

  // Initialize tab switching
  initTabs(root, {
    onLoadPreset: callbacks.onLoadPreset,
    onBenchLog: callbacks.onBenchLog,
  });

  const benchLogBtn = requireElement<HTMLButtonElement>(root, '#bench-log-btn');
  benchLogBtn.addEventListener('click', () => callbacks.onBenchLog?.());

  // Inspector checkbox handlers
  inspector.addEventListener('change', e => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const inspectKey = target.dataset.inspect;
    if (!inspectKey) {
      return;
    }
    state.inspect[inspectKey] = target.checked;
    if (inspectKey === 'details') {
      const details = inspector.querySelector<HTMLElement>('#insp-details');
      if (details) {
        details.style.display = target.checked ? 'block' : 'none';
      }
    }
  });

  const state = {
    team: TEAM_RED,
    brush: 1,
    mode: 'place',
    debug: false,
    inspect: { target: true, move: true, fov: false, action: true, details: false },
  };

  function setActive(row, attr, value) {
    row
      .querySelectorAll('button')
      .forEach(b => b.classList.toggle('active', b.dataset[attr] === String(value)));
  }

  teamRow.addEventListener('click', e => {
    const target = e.target;
    if (!(target instanceof Element)) {
      return;
    }
    const btn = target.closest('button[data-team]');
    if (!(btn instanceof HTMLButtonElement)) {
      return;
    }
    state.team = btn.dataset.team === 'blue' ? TEAM_BLUE : TEAM_RED;
    setActive(teamRow, 'team', btn.dataset.team);
    callbacks.onChange?.(state);
  });

  brushRow.addEventListener('click', e => {
    const target = e.target;
    if (!(target instanceof Element)) {
      return;
    }
    const btn = target.closest('button[data-brush]');
    if (!(btn instanceof HTMLButtonElement)) {
      return;
    }
    state.brush = parseInt(btn.dataset.brush, 10);
    setActive(brushRow, 'brush', state.brush);
    callbacks.onChange?.(state);
  });

  modeRow.addEventListener('click', e => {
    const target = e.target;
    if (!(target instanceof Element)) {
      return;
    }
    const btn = target.closest('button[data-mode]');
    if (!(btn instanceof HTMLButtonElement)) {
      return;
    }
    state.mode = btn.dataset.mode;
    setActive(modeRow, 'mode', state.mode);
    callbacks.onChange?.(state);
  });

  startBtn.addEventListener('click', () => callbacks.onStart?.());
  pauseBtn.addEventListener('click', () => callbacks.onPause?.());
  resetBtn.addEventListener('click', () => callbacks.onReset?.());
  clearBtn.addEventListener('click', () => callbacks.onClear?.());
  debugBtn.addEventListener('click', () => {
    state.debug = !state.debug;
    debugBtn.classList.toggle('active', state.debug);
    callbacks.onDebug?.(state.debug);
  });

  /**
   * Update UI with current simulation state.
   *
   * @param {WorldState} simState
   * @param {Simulation} sim
   * @param {number} selectedId
   * @param {Object} perf
   */
  function update(simState, sim, selectedId = -1, perf = null) {
    const s = simState.stats();
    const paused = !!sim.paused;
    statsEl.innerHTML = `
      <strong style="color:var(--red)">Red</strong> ${s.redAlive}/${s.redTotal} alive &nbsp;|&nbsp;
      <strong style="color:var(--blue)">Blue</strong> ${s.blueAlive}/${s.blueTotal} alive<br>
      Kills: <span style="color:var(--red)">${s.redKills}</span> - <span style="color:var(--blue)">${s.blueKills}</span>
      &nbsp;|&nbsp; Time: ${s.time.toFixed(1)}s
    `;
    if (perf) {
      updatePerformancePanel(perfEl, simState, sim, perf);
    }

    if (s.phase === PHASE_DEPLOYMENT) {
      banner.style.display = 'block';
      banner.textContent = 'Deployment — place both armies, then start the battle';
      startBtn.textContent = 'Start Battle';
      startBtn.disabled = false;
      pauseBtn.disabled = true;
      pauseBtn.textContent = 'Pause';
    } else if (s.phase === PHASE_RUNNING) {
      banner.style.display = 'block';
      banner.textContent = paused ? 'Paused' : 'Battle running';
      startBtn.textContent = 'Running...';
      startBtn.disabled = true;
      pauseBtn.disabled = false;
      pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    } else {
      let msg = 'Draw';
      if (s.winner === TEAM_RED) {
        msg = 'Red wins';
      }
      if (s.winner === TEAM_BLUE) {
        msg = 'Blue wins';
      }
      banner.style.display = 'block';
      banner.textContent = `${msg} — Reset to adjust deployment, or Start to replay`;
      startBtn.textContent = 'Restart Battle';
      startBtn.disabled = false;
      pauseBtn.disabled = true;
      pauseBtn.textContent = 'Pause';
    }

    if (selectedId < 0 || selectedId >= simState.count) {
      inspector.style.display = 'none';
      if (lastInspectorId !== -1) {
        inspector.innerHTML = '';
        lastInspectorId = -1;
      }
    } else {
      if (lastInspectorId !== selectedId) {
        buildInspector(inspector, selectedId, simState, state, {
          onClearSelection: callbacks.onClearSelection,
        });
      }
      updateInspector(inspector, selectedId, simState);
    }
  }

  return { state, update };
}

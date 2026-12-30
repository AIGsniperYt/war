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
 * - Single createUI() factory returns {state, update, cleanup}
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
 * @param {ParentNode} parent
 * @param {string} selector
 * @returns {HTMLElement}
 */
function requireElement(parent, selector) {
  const element = parent.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Required UI element not found: ${selector}`);
  }
  return element;
}
/**
 * Create the UI.
 *
 * @param {HTMLElement} root - Root DOM element
 * @param {Object} callbacks - Callback functions
 * @returns {{state: Object, update: Function, cleanup: Function}}
 */
export function createUI(root, callbacks) {
  root.innerHTML = `
    <div class="panel">
      <div class="title">WAR SANDBOX</div>
      <div class="tabs" id="tabs" role="tablist" aria-label="Game panels">
        <button type="button" id="tab-controls-button" role="tab" aria-controls="tab-controls"
          aria-selected="true" tabindex="0" data-tab="controls" class="active">Controls</button>
        <button type="button" id="tab-battles-button" role="tab" aria-controls="tab-battles"
          aria-selected="false" tabindex="-1" data-tab="battles">Battles</button>
      </div>

      <div id="tab-controls" role="tabpanel" aria-labelledby="tab-controls-button" tabindex="0">
        <div class="label">Team</div>
        <div class="row" id="team-row" role="group" aria-label="Team">
          <button type="button" data-team="red" aria-pressed="true" class="red active">Red</button>
          <button type="button" data-team="blue" aria-pressed="false" class="blue">Blue</button>
        </div>
        <div class="label">Brush</div>
        <div class="row" id="brush-row" role="group" aria-label="Brush size">
          <button type="button" data-brush="1" aria-pressed="true" class="active">1x1</button>
          <button type="button" data-brush="4" aria-pressed="false">2x2</button>
          <button type="button" data-brush="9" aria-pressed="false">3x3</button>
          <button type="button" data-brush="16" aria-pressed="false">4x4</button>
        </div>
        <div class="label">Mode</div>
        <div class="row" id="mode-row" role="group" aria-label="Mode">
          <button type="button" data-mode="place" aria-pressed="true" class="active">Place</button>
          <button type="button" data-mode="remove" aria-pressed="false">Remove</button>
        </div>
        <div class="row">
          <button id="start-btn" class="primary">Start Battle</button>
          <button id="pause-btn">Pause</button>
        </div>
        <div class="row">
          <button id="reset-btn">Reset</button>
          <button id="clear-btn" class="danger">Clear</button>
          <button type="button" id="debug-btn" aria-pressed="false">Debug</button>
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

      <div id="tab-battles" role="tabpanel" aria-labelledby="tab-battles-button" tabindex="0" hidden>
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

  const listenerController = new AbortController();
  const { signal } = listenerController;

  const teamRow = requireElement(root, '#team-row');
  const brushRow = requireElement(root, '#brush-row');
  const modeRow = requireElement(root, '#mode-row');
  const startBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#start-btn'));
  const pauseBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#pause-btn'));
  const resetBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#reset-btn'));
  const clearBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#clear-btn'));
  const debugBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#debug-btn'));
  const statsEl = requireElement(root, '#stats');
  const perfEl = requireElement(root, '#perf');
  const banner = requireElement(root, '#banner');
  const inspector = requireElement(root, '#inspector');
  let lastInspectorId = -2;

  // Initialize tab switching
  initTabs(
    root,
    {
      onLoadPreset: callbacks.onLoadPreset,
      onBenchLog: callbacks.onBenchLog,
    },
    { signal }
  );

  // Inspector checkbox handlers
  inspector.addEventListener(
    'change',
    e => {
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
        const details = inspector.querySelector('#insp-details');
        if (details instanceof HTMLElement) {
          details.style.display = target.checked ? 'block' : 'none';
        }
      }
    },
    { signal }
  );

  const state = {
    team: TEAM_RED,
    brush: 1,
    mode: 'place',
    debug: false,
    inspect: { target: true, move: true, fov: false, action: true, details: false },
  };

  function setActive(row, attr, value) {
    row.querySelectorAll('button').forEach(button => {
      const selected = button.dataset[attr] === String(value);
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  teamRow.addEventListener(
    'click',
    e => {
      const target = e.target;
      if (!(target instanceof Element)) {
        return;
      }
      const btn = target.closest('button[data-team]');
      if (!(btn instanceof HTMLButtonElement) || !btn.dataset.team) {
        return;
      }
      state.team = btn.dataset.team === 'blue' ? TEAM_BLUE : TEAM_RED;
      setActive(teamRow, 'team', btn.dataset.team);
      callbacks.onChange?.(state);
    },
    { signal }
  );

  brushRow.addEventListener(
    'click',
    e => {
      const target = e.target;
      if (!(target instanceof Element)) {
        return;
      }
      const btn = target.closest('button[data-brush]');
      if (!(btn instanceof HTMLButtonElement) || !btn.dataset.brush) {
        return;
      }
      state.brush = parseInt(btn.dataset.brush, 10);
      setActive(brushRow, 'brush', state.brush);
      callbacks.onChange?.(state);
    },
    { signal }
  );

  modeRow.addEventListener(
    'click',
    e => {
      const target = e.target;
      if (!(target instanceof Element)) {
        return;
      }
      const btn = target.closest('button[data-mode]');
      if (!(btn instanceof HTMLButtonElement) || !btn.dataset.mode) {
        return;
      }
      state.mode = btn.dataset.mode;
      setActive(modeRow, 'mode', state.mode);
      callbacks.onChange?.(state);
    },
    { signal }
  );

  startBtn.addEventListener('click', () => callbacks.onStart?.(), { signal });
  pauseBtn.addEventListener('click', () => callbacks.onPause?.(), { signal });
  resetBtn.addEventListener('click', () => callbacks.onReset?.(), { signal });
  clearBtn.addEventListener('click', () => callbacks.onClear?.(), { signal });
  debugBtn.addEventListener(
    'click',
    () => {
      state.debug = !state.debug;
      debugBtn.classList.toggle('active', state.debug);
      debugBtn.setAttribute('aria-pressed', String(state.debug));
      callbacks.onDebug?.(state.debug);
    },
    { signal }
  );

  const STATS_UPDATE_INTERVAL_MS = 100;
  let lastStatsUpdate = -Infinity;
  let lastStatsMarkup = null;
  let lastPhase = null;
  let lastPaused = null;
  let lastPerfReport = null;

  /**
   * Update aggregate displays at a bounded rate while keeping the inspector
   * frame-driven for responsive values.
   *
   * @param {WorldState} simState
   * @param {Simulation} sim
   * @param {number} selectedId
   * @param {Object} perf
   */
  function update(simState, sim, selectedId = -1, perf = null) {
    const now = performance.now();
    const paused = !!sim.paused;
    const phaseChanged = simState.phase !== lastPhase;
    const pauseChanged = paused !== lastPaused;

    if (now - lastStatsUpdate >= STATS_UPDATE_INTERVAL_MS || phaseChanged || pauseChanged) {
      const s = simState.stats();
      const statsMarkup = `
        <strong style="color:var(--red)">Red</strong> ${s.redAlive}/${s.redTotal} alive &nbsp;|&nbsp;
        <strong style="color:var(--blue)">Blue</strong> ${s.blueAlive}/${s.blueTotal} alive<br>
        Kills: <span style="color:var(--red)">${s.redKills}</span> - <span style="color:var(--blue)">${s.blueKills}</span>
        &nbsp;|&nbsp; Time: ${s.time.toFixed(1)}s
      `;
      if (statsMarkup !== lastStatsMarkup) {
        statsEl.innerHTML = statsMarkup;
        lastStatsMarkup = statsMarkup;
      }

      let bannerMessage;
      let startLabel;
      let startDisabled;
      let pauseLabel;
      let pauseDisabled;

      if (s.phase === PHASE_DEPLOYMENT) {
        bannerMessage = 'Deployment — place both armies, then start the battle';
        startLabel = 'Start Battle';
        startDisabled = false;
        pauseLabel = 'Pause';
        pauseDisabled = true;
      } else if (s.phase === PHASE_RUNNING) {
        bannerMessage = paused ? 'Paused' : 'Battle running';
        startLabel = 'Running...';
        startDisabled = true;
        pauseLabel = paused ? 'Resume' : 'Pause';
        pauseDisabled = false;
      } else {
        let winnerMessage = 'Draw';
        if (s.winner === TEAM_RED) {
          winnerMessage = 'Red wins';
        } else if (s.winner === TEAM_BLUE) {
          winnerMessage = 'Blue wins';
        }
        bannerMessage = `${winnerMessage} — Reset to adjust deployment, or Start to replay`;
        startLabel = 'Restart Battle';
        startDisabled = false;
        pauseLabel = 'Pause';
        pauseDisabled = true;
      }

      if (banner.style.display !== 'block') banner.style.display = 'block';
      if (banner.textContent !== bannerMessage) banner.textContent = bannerMessage;
      if (startBtn.textContent !== startLabel) startBtn.textContent = startLabel;
      if (startBtn.disabled !== startDisabled) startBtn.disabled = startDisabled;
      if (pauseBtn.textContent !== pauseLabel) pauseBtn.textContent = pauseLabel;
      if (pauseBtn.disabled !== pauseDisabled) pauseBtn.disabled = pauseDisabled;

      lastStatsUpdate = now;
      lastPhase = simState.phase;
      lastPaused = paused;
    }

    if (perf && perf.lastReport !== lastPerfReport) {
      updatePerformancePanel(perfEl, simState, sim, perf);
      lastPerfReport = perf.lastReport;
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
          signal,
        });
        lastInspectorId = selectedId;
      }
      updateInspector(inspector, selectedId, simState);
    }
  }

  function cleanup() {
    listenerController.abort();
  }

  return { state, update, cleanup };
}

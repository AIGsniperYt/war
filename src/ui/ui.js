/**
 * UI Module - DOM controls for WAR simulation.
 *
 * @module ui/ui
 */
import {
  PHASE_DEPLOYMENT,
  PHASE_RUNNING,
  TEAM_RED,
  TEAM_BLUE,
  ARCHETYPE_INFANTRY,
  ARCHETYPE_HEAVY,
  ARCHETYPE_SKIRMISHER,
} from '../sim/constants.js';
import { initTabs } from './tabs.js';
import { buildInspector, updateInspector } from './inspector.js';
import { updatePerformancePanel } from './performancePanel.js';
import { getCompanyIntegritySummary } from './companyStatus.js';

function requireElement(parent, selector) {
  const element = parent.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Required UI element not found: ${selector}`);
  }
  return element;
}

function setTextIfChanged(element, value) {
  if (element.textContent !== value) {
    element.textContent = value;
  }
}

function setDisplayIfChanged(element, visible) {
  const display = visible ? 'block' : 'none';
  if (element.style.display !== display) {
    element.style.display = display;
  }
}

function setDisabledIfChanged(element, disabled) {
  if (element.disabled !== disabled) {
    element.disabled = disabled;
  }
}

/**
 * Create the UI.
 *
 * @param {HTMLElement} root
 * @param {Object} callbacks
 * @returns {{state: Object, update: Function, cleanup: Function}}
 */
export function createUI(root, callbacks) {
  const eventController = new AbortController();
  const { signal } = eventController;
  const listenerOptions = { signal };

  root.innerHTML = `
    <div class="panel">
      <div class="title">WAR SANDBOX</div>
      <div class="tabs" id="tabs" role="tablist" aria-label="Main views">
        <button id="tab-controls-trigger" data-tab="controls" class="active"
          role="tab" aria-controls="tab-controls" aria-selected="true" tabindex="0">Controls</button>
        <button id="tab-battles-trigger" data-tab="battles"
          role="tab" aria-controls="tab-battles" aria-selected="false" tabindex="-1">Battles</button>
      </div>

      <section id="tab-controls" role="tabpanel" aria-labelledby="tab-controls-trigger" tabindex="0">
        <div class="label">Team</div>
        <div class="row" id="team-row">
          <button data-team="red" class="red active" aria-pressed="true">Red</button>
          <button data-team="blue" class="blue" aria-pressed="false">Blue</button>
        </div>
        <div class="label">Brush</div>
        <div class="row" id="brush-row">
          <button data-brush="1" class="active" aria-pressed="true">1x1</button>
          <button data-brush="4" aria-pressed="false">2x2</button>
          <button data-brush="9" aria-pressed="false">3x3</button>
          <button data-brush="16" aria-pressed="false">4x4</button>
        </div>
        <div class="label">Mode</div>
        <div class="row" id="mode-row">
          <button data-mode="place" class="active" aria-pressed="true">Place</button>
          <button data-mode="remove" aria-pressed="false">Remove</button>
        </div>
        <div class="label">Archetype</div>
        <div class="row" id="archetype-row">
          <button data-archetype="${ARCHETYPE_INFANTRY}" class="active" aria-pressed="true">Infantry</button>
          <button data-archetype="${ARCHETYPE_HEAVY}" aria-pressed="false">Heavy</button>
          <button data-archetype="${ARCHETYPE_SKIRMISHER}" aria-pressed="false">Skirmisher</button>
        </div>
        <div class="row">
          <button id="start-btn" class="primary">Start Battle</button>
          <button id="pause-btn" aria-pressed="false">Pause</button>
        </div>
        <div class="row">
          <button id="reset-btn">Reset</button>
          <button id="clear-btn" class="danger">Clear</button>
          <button id="debug-btn" aria-pressed="false">Debug</button>
        </div>
        <div class="stat" id="stats"></div>
        <div class="row" style="margin-top:8px;">
          <button id="integrity-btn" type="button" aria-controls="integrity-panel" aria-expanded="false">Data integrity</button>
        </div>
        <section id="integrity-panel" class="insp-section" aria-label="Company data integrity" hidden>
          <div class="label" style="margin-bottom:6px">Read-only membership and leader-reference checks</div>
          <div class="stat integrity-summary" id="integrity-summary">No summary available</div>
        </section>
        <div class="insp-section" style="padding:10px 0 0 0; margin-top:2px;">
          <div class="label" style="margin-bottom:6px">Performance</div>
          <div class="stat" id="perf"></div>
        </div>
        <div class="help">
          Deploy: LMB place/remove. Sim: LMB inspect unit.<br>
          RMB/MMB drag: pan. Wheel: zoom. Debug shows FOV, targets, and arcs.
        </div>
      </section>

      <section id="tab-battles" role="tabpanel" aria-labelledby="tab-battles-trigger" tabindex="0" hidden>
        <div class="label">Presets</div>
        <div class="stat" style="margin-bottom:10px;">Load a preset deployment for quick testing and benchmarking.</div>
        <div class="row"><button data-preset="frontline-500">Frontline 500v500</button></div>
        <div class="row"><button data-preset="frontline-200">Frontline 200v200</button></div>
        <div class="row"><button data-preset="skirmish-100">Skirmish 100v100</button></div>
        <div class="label" style="margin-top:10px;">Benchmark</div>
        <div class="row"><button id="bench-log-btn">Log Benchmark</button></div>
        <div class="help">Presets replace the current deployment and reset battle state. "Log Benchmark" prints a pasteable report to console (also on <code>window.WAR_BENCH.log()</code>).</div>
      </section>
    </div>
    <div class="banner" id="banner"></div>
    <div class="inspector" id="inspector"></div>
  `;

  const teamRow = requireElement(root, '#team-row');
  const brushRow = requireElement(root, '#brush-row');
  const modeRow = requireElement(root, '#mode-row');
  const archetypeRow = requireElement(root, '#archetype-row');
  const startBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#start-btn'));
  const pauseBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#pause-btn'));
  const resetBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#reset-btn'));
  const clearBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#clear-btn'));
  const debugBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#debug-btn'));
  const statsEl = requireElement(root, '#stats');
  const integrityBtn = /** @type {HTMLButtonElement} */ (requireElement(root, '#integrity-btn'));
  const integrityPanel = requireElement(root, '#integrity-panel');
  const integritySummary = requireElement(root, '#integrity-summary');
  const perfEl = requireElement(root, '#perf');
  const banner = requireElement(root, '#banner');
  const inspector = requireElement(root, '#inspector');

  const state = {
    team: TEAM_RED,
    brush: 1,
    mode: 'place',
    archetype: ARCHETYPE_INFANTRY,
    debug: false,
    inspect: { target: true, move: true, fov: false, action: true, details: false },
  };

  const STATS_UPDATE_INTERVAL_MS = 100;
  let lastInspectorId = -2;
  let lastStatsUpdate = -Infinity;
  let lastStatsMarkup = null;
  let lastPerfReport = null;
  let integrityPanelOpen = false;
  let lastPhase = null;
  let lastPaused = null;
  let disposed = false;

  initTabs(
    root,
    {
      onLoadPreset: callbacks.onLoadPreset,
      onBenchLog: callbacks.onBenchLog,
    },
    signal
  );

  inspector.addEventListener(
    'change',
    event => {
      const target = event.target;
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
          setDisplayIfChanged(details, target.checked);
        }
      }
    },
    listenerOptions
  );

  function setActive(row, attribute, value) {
    row.querySelectorAll('button').forEach(button => {
      const active = button.dataset[attribute] === String(value);
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  teamRow.addEventListener(
    'click',
    event => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const button = target.closest('button[data-team]');
      if (!(button instanceof HTMLButtonElement) || !button.dataset.team) {
        return;
      }
      state.team = button.dataset.team === 'blue' ? TEAM_BLUE : TEAM_RED;
      setActive(teamRow, 'team', button.dataset.team);
      callbacks.onChange?.(state);
    },
    listenerOptions
  );

  brushRow.addEventListener(
    'click',
    event => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const button = target.closest('button[data-brush]');
      if (!(button instanceof HTMLButtonElement) || !button.dataset.brush) {
        return;
      }
      state.brush = parseInt(button.dataset.brush, 10);
      setActive(brushRow, 'brush', state.brush);
      callbacks.onChange?.(state);
    },
    listenerOptions
  );

  modeRow.addEventListener(
    'click',
    event => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const button = target.closest('button[data-mode]');
      if (!(button instanceof HTMLButtonElement) || !button.dataset.mode) {
        return;
      }
      state.mode = button.dataset.mode;
      setActive(modeRow, 'mode', state.mode);
      callbacks.onChange?.(state);
    },
    listenerOptions
  );

  archetypeRow.addEventListener(
    'click',
    event => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const button = target.closest('button[data-archetype]');
      if (!(button instanceof HTMLButtonElement) || !button.dataset.archetype) {
        return;
      }
      state.archetype = parseInt(button.dataset.archetype, 10);
      setActive(archetypeRow, 'archetype', state.archetype);
      callbacks.onChange?.(state);
    },
    listenerOptions
  );

  startBtn.addEventListener('click', () => callbacks.onStart?.(), listenerOptions);
  pauseBtn.addEventListener('click', () => callbacks.onPause?.(), listenerOptions);
  resetBtn.addEventListener('click', () => callbacks.onReset?.(), listenerOptions);
  clearBtn.addEventListener('click', () => callbacks.onClear?.(), listenerOptions);
  debugBtn.addEventListener(
    'click',
    () => {
      state.debug = !state.debug;
      debugBtn.classList.toggle('active', state.debug);
      debugBtn.setAttribute('aria-pressed', String(state.debug));
      callbacks.onDebug?.(state.debug);
    },
    listenerOptions
  );

  integrityBtn.addEventListener(
    'click',
    () => {
      integrityPanelOpen = !integrityPanelOpen;
      integrityPanel.hidden = !integrityPanelOpen;
      integrityBtn.classList.toggle('active', integrityPanelOpen);
      integrityBtn.setAttribute('aria-expanded', String(integrityPanelOpen));
      lastStatsUpdate = -Infinity;
    },
    listenerOptions
  );

  /**
   * Update UI with current application state.
   *
   * @param {WorldState} simState
   * @param {Simulation} sim
   * @param {number} selectedId
   * @param {Object|null} perf
   */
  function update(simState, sim, selectedId = -1, perf = null) {
    if (disposed) {
      return;
    }

    const now = performance.now();
    const paused = !!sim.paused;
    const phaseChanged = simState.phase !== lastPhase;
    const pauseChanged = paused !== lastPaused;

    if (now - lastStatsUpdate >= STATS_UPDATE_INTERVAL_MS || phaseChanged || pauseChanged) {
      const stats = simState.stats();
      const statsMarkup = `
        <strong style="color:var(--red)">Red</strong> ${stats.redAlive}/${stats.redTotal} alive &nbsp;|&nbsp;
        <strong style="color:var(--blue)">Blue</strong> ${stats.blueAlive}/${stats.blueTotal} alive<br>
        Kills: <span style="color:var(--red)">${stats.redKills}</span> - <span style="color:var(--blue)">${stats.blueKills}</span>
        &nbsp;|&nbsp; Time: ${stats.time.toFixed(1)}s
      `;
      if (statsMarkup !== lastStatsMarkup) {
        statsEl.innerHTML = statsMarkup;
        lastStatsMarkup = statsMarkup;
      }

      if (integrityPanelOpen) {
        const integrity = getCompanyIntegritySummary(simState);
        const integrityMarkup = [
          `Company records: ${integrity.companyRecords}`,
          `Assigned members: ${integrity.assignedMembers}`,
          `Unassigned members: ${integrity.unassignedMembers}`,
          `Membership issues: ${integrity.membershipIssues}`,
          `Leader references: ${integrity.leaderReferencesValid} valid`,
          `${integrity.leaderReferencesVacant} vacant · ${integrity.leaderReferencesInvalid} invalid`,
        ].join('\n');
        setTextIfChanged(integritySummary, integrityMarkup);
      }

      if (stats.phase === PHASE_DEPLOYMENT) {
        setDisplayIfChanged(banner, true);
        setTextIfChanged(banner, 'Deployment — place both armies, then start the battle');
        setTextIfChanged(startBtn, 'Start Battle');
        setDisabledIfChanged(startBtn, false);
        setDisabledIfChanged(pauseBtn, true);
        setTextIfChanged(pauseBtn, 'Pause');
        pauseBtn.setAttribute('aria-pressed', 'false');
      } else if (stats.phase === PHASE_RUNNING) {
        setDisplayIfChanged(banner, true);
        setTextIfChanged(banner, paused ? 'Paused' : 'Battle running');
        setTextIfChanged(startBtn, 'Running...');
        setDisabledIfChanged(startBtn, true);
        setDisabledIfChanged(pauseBtn, false);
        setTextIfChanged(pauseBtn, paused ? 'Resume' : 'Pause');
        pauseBtn.setAttribute('aria-pressed', String(paused));
      } else {
        let message = 'Draw';
        if (stats.winner === TEAM_RED) {
          message = 'Red wins';
        }
        if (stats.winner === TEAM_BLUE) {
          message = 'Blue wins';
        }
        setDisplayIfChanged(banner, true);
        setTextIfChanged(banner, `${message} — Reset to adjust deployment, or Start to replay`);
        setTextIfChanged(startBtn, 'Restart Battle');
        setDisabledIfChanged(startBtn, false);
        setDisabledIfChanged(pauseBtn, true);
        setTextIfChanged(pauseBtn, 'Pause');
        pauseBtn.setAttribute('aria-pressed', 'false');
      }

      lastStatsUpdate = now;
      lastPhase = simState.phase;
      lastPaused = paused;
    }

    // Performance metrics are reported every 500 ms by the game loop.
    if (perf && perf.lastReport !== lastPerfReport) {
      updatePerformancePanel(perfEl, simState, sim, perf);
      lastPerfReport = perf.lastReport;
    }

    // Keep the unit inspector responsive at the animation-frame rate.
    if (selectedId < 0 || selectedId >= simState.count) {
      setDisplayIfChanged(inspector, false);
      if (lastInspectorId !== -1) {
        inspector.innerHTML = '';
        lastInspectorId = -1;
      }
    } else {
      setDisplayIfChanged(inspector, true);
      if (lastInspectorId !== selectedId) {
        buildInspector(
          inspector,
          selectedId,
          simState,
          state,
          { onClearSelection: callbacks.onClearSelection },
          signal
        );
        lastInspectorId = selectedId;
      }
      updateInspector(inspector, selectedId, simState);
    }
  }

  function cleanup() {
    if (disposed) {
      return;
    }
    disposed = true;
    eventController.abort();
  }

  return { state, update, cleanup };
}

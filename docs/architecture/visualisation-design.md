# Visualisation and inspection architecture

**Milestone:** Stage 6A plus bounded Stage 6B.1–6D presentation and inspection work
**Status:** Renderer ownership, company identity/summary and non-tactical integrity diagnostics are implemented. Manual browser/performance playtesting remains open.
**Scope:** Presentation architecture, entity identity, selection/inspector flow, lifecycle boundaries, rendering cadence and read-only contracts. No new battlefield-position information is introduced.

## 1. Architecture summary

The application has one composition root, `src/main.js`, which creates the camera, canvas renderer, `WorldState`, simulation and DOM UI. The HTML shell contains two top-level presentation targets:

- `#battlefield`: a Canvas 2D surface owned by `Renderer`.
- `#ui`: a DOM root populated by `createUI`.

The simulation remains the source of truth. The renderer and inspector read `WorldState`; input/UI preferences live separately in presentation state. A render or inspector update may change canvas pixels, DOM nodes, camera/view state or UI-local preferences, but must not write simulation arrays.

## 2. Ownership map

| Layer | Owner | Reads / owns | Must not own |
|---|---|---|---|
| Composition | `src/main.js` | Creates shared instances; wires callbacks; handles application-level start/reset/clear/preset operations; clears selected/hovered indices at lifecycle boundaries. | Rendering details or duplicate simulation state. |
| Simulation truth | `src/sim/state.js`, `src/sim/sim.js` | Soldier arrays, team, alive status, company membership, stable company slots, leader references, battle lifecycle and reset. | DOM nodes, canvas objects, hover state or UI preferences. |
| Company identity helpers | `src/sim/companies.js` | Team-local leader lookup and replacement; leader arrays refer to current soldier array indices. | Presentation markup or cached visual entities. |
| Input/selection | `src/input.js` | Pointer/touch events, camera-coordinate conversion, hover and selected soldier indices in the shared `inputState`. | Company metadata or derived simulation decisions. |
| Camera | `src/render/camera.js` | View translation, zoom, viewport and world/screen conversion. | Soldier/company state. |
| Canvas renderer | `src/render/renderer.js` and `src/render/draw*.js` | Draws the current state into the canvas; uses camera and presentation flags. | Mutating `WorldState`, changing company membership or retaining authoritative simulation state. |
| DOM UI | `src/ui/ui.js`, `src/ui/inspector.js`, `src/ui/companyStatus.js`, `src/ui/tabs.js`, `src/ui/performancePanel.js` | Controls, status, performance display, selected-unit identity/company summary, aggregate membership-integrity panel and UI-local inspection preferences. | Writing simulation arrays directly; mutations go through callbacks wired by `main.js`. |
| Frame orchestration | `src/loop.js` | Runs one animation-frame cycle, invokes simulation update, canvas drawing and UI refresh; owns the scheduled animation-frame handle. | Duplicating the business rules owned by simulation or renderer modules. |

The renderer is not a second state owner. Company metadata shown by presentation features is read from the existing `WorldState` arrays and validated at the presentation boundary. The company UI is DOM-only: it labels the selected soldier's team, team-local company, member/leader role and current leader, summarises assigned/alive membership, and provides aggregate membership/leader-reference checks. The selected-unit inspector also uses distinct cosmetic symbols for Infantry, Heavy and Skirmisher, plus a crown beside a valid leader reference. These icons remain inside the DOM inspector; no identity markers or diagnostic markers are placed at battlefield coordinates.

## 3. Current execution and data flow

### 3.1 Application composition

`index.html` creates the canvas and UI roots and loads `src/main.js`. The composition root creates one `Camera`, `Renderer`, `WorldState` and `Simulation`, then passes application callbacks into `createUI` and `setupInputHandlers`.

The main module exposes `window.world` and `window.camera` for the existing Playwright test harness. Those globals are test/inspection access points, not a reason for new UI components to mutate the simulation directly.

### 3.2 Frame pipeline

The active frame path in `src/loop.js` is:

1. Calculate elapsed frame time and call `sim.update(dt)`.
2. Accumulate simulation timing and periodically publish performance metrics.
3. Update the cursor presentation.
4. Call `Renderer.renderFrame()`, which owns the canvas sequence: clear, grid, soldier layer, the single inspector/selection presentation and deployment brush preview.
5. Refresh DOM status, performance and the selected-unit inspector.
6. Schedule the next animation frame.

The simulation update happens before presentation. The game loop supplies current world and UI values to `Renderer.renderFrame()`; it no longer sequences individual canvas calls. Renderer owns that order. The presentation portion is read-only with respect to `WorldState`.

```mermaid
flowchart TD
  A[Browser animation frame] --> B[Simulation update]
  B --> C[Clear canvas]
  C --> D[Draw grid]
  D --> E[Draw soldiers and selection]
  E --> F[Draw deployment preview]
  F --> G[Update DOM status and inspector]
  G --> H[Schedule next frame]
```

The simulation uses a fixed step; the browser frame loop may render more or fewer frames than simulation steps. The DOM aggregate status is throttled to approximately 100 ms, performance data is published approximately every 500 ms, and selected-unit inspector values are refreshed on the animation-frame path.

### 3.3 Selection and inspector data flow

`inputState` is the current owner of `selectedId` and `hoverId`. These are soldier array indices, not durable entity IDs.

During a running battle, the input layer resolves a clicked point to a living soldier index and stores it in `inputState`. The same selected index is passed to both:

- Canvas selection/inspection drawing through `Renderer.drawSoldiers()`.
- DOM inspector refresh through `ui.update()`.

The DOM inspector is built when the selected index changes, then its values are refreshed while that index remains selected. Its displayed values are read from the corresponding `WorldState` soldier arrays. Inspection checkboxes are UI-local preferences and are passed to the renderer as flags.

```mermaid
flowchart LR
  A[Pointer event] --> B[input.js]
  B --> C[inputState selectedId / hoverId]
  C --> D[main.js frame wiring]
  D --> E[Renderer canvas selection]
  D --> F[createUI update]
  F --> G[DOM unit inspector]
  H[WorldState] --> E
  H --> G
  I[UI inspection preferences] --> E
```

The UI event handlers call application callbacks for actions such as start, reset, clear and preset load. Those callbacks are the application boundary for simulation mutations. A new inspector or marker must remain a projection of state, not an alternate command interface.

## 4. Entity identity and selection validity

### 4.1 Soldier identity

The current runtime uses the soldier's current array index as its reference in selection, target and leadership arrays. It does not currently expose a separate immutable public soldier ID for presentation.

The index has different lifecycle guarantees:

- **During a battle:** combat death marks the soldier dead but does not compact the soldier arrays. The index remains addressable, so a selected dead soldier can remain in the DOM inspector and be labelled as dead. Canvas selection drawing suppresses the dead soldier's highlight.
- **During deployment edits:** `WorldState.removeAt()` uses swap-remove. The application callback records the previous last index and remaps both selected and hovered indices with `remapIndexAfterSwapRemove()`.
- **After reset, clear or preset replacement:** the application clears selected and hovered indices. The deployment restore/clear paths also clear derived company and formation assignments.

New presentation code must not treat a soldier array index as a persistent ID across deployment edits, reset or a new battle. Any cached selection-derived DOM must be invalidated when the selected entity changes or selection is cleared.

### 4.2 Company and leader identity

Company IDs are team-local. Red company 0 and blue company 0 are distinct identities and must always be represented as a pair of team plus company ID.

The current source-of-truth fields are:
- `companyId[soldierIndex]`: the soldier's team-local company ID;
- `companySlot[soldierIndex]`: the member's stable slot for that battle;
- `redCompanyCount` / `blueCompanyCount`: active company-array bounds;
- `redCompanyLeader[companyId]` / `blueCompanyLeader[companyId]`: current leader soldier index.

Leader arrays are updated by the company lifecycle path when a leader is replaced. Empty companies keep their company identity and have a leader index of `-1`. DOM summaries resolve the current leader from these arrays rather than caching a soldier index as a separate view truth. Any lookup must check array bounds, living status, team and company consistency before reporting a leader as present. No battlefield marker is created.

Company IDs and slots are battle-local derived assignment data. They are cleared on reset/clear and rebuilt when a new battle starts; they are not campaign-level identities.

## 5. Lifecycle trace

### 5.1 Start, reset and clear

At battle start, `Simulation.startBattle()` snapshots the deployment, resets per-battle soldier state, clears influence data, rebuilds formation assignments and calls `WorldState.assignCompanies()`. Company identities and leader references therefore become valid before the first running frame.

`Simulation.resetToDeployment()` restores the deployment snapshot. `WorldState.restoreDeployment()` clears company and formation assignments before restoring deployment soldiers. `Simulation.clearAll()` clears the world and the same derived assignments. The main-module reset/clear/preset callbacks also set `selectedId` and `hoverId` to `-1`.

### 5.2 Death and leader replacement

Combat marks a casualty as not alive and clears affected references. If the casualty was the current company leader, the company lifecycle helper updates that team's leader array to the replacement index, or `-1` if no living member remains. The rendering layer should observe the new array value on the next frame; it should not keep its own leader cache.

### 5.3 Deployment removal

Deployment removal is only permitted in the deployment phase. After a successful swap-remove, `main.js` remaps the selected and hovered indices against the old final array index. This is necessary because a different soldier may now occupy the removed array slot.

```mermaid
flowchart TD
  A[Deployment] --> B[Start battle]
  B --> C[Snapshot and reset dynamic state]
  C --> D[Clear derived group assignments]
  D --> E[Rebuild formations and companies]
  E --> F[Running frames read current WorldState]
  F --> G[Combat lifecycle updates alive and leader references]
  G --> F
  F --> H[Reset or clear]
  H --> I[Clear derived assignments]
  I --> J[Clear selected and hovered indices]
  J --> A
  A --> K[Deployment removal]
  K --> L[Swap-remove soldier array entry]
  L --> M[Remap selected and hovered indices]
```

## 6. Read-only presentation contract

The following boundaries apply to all Stage 6 presentation work:

1. **WorldState is authoritative.** Markers and inspector fields are derived from existing state. Do not store a second copy of company membership, leader identity, alive counts or simulation status in renderer-owned mutable state.
2. **Renderer code only draws.** A renderer may read the state and mutate the canvas context/camera presentation, but must not write to `WorldState` or trigger simulation updates.
3. **Inspector code only projects.** DOM creation and updates may write to DOM elements and UI-local preferences, but not to soldier/company typed arrays.
4. **Simulation changes remain behind callbacks.** UI actions that intentionally change the simulation must call a callback owned by the application composition root; do not let inspector rendering become a mutation path.
5. **Resolve identities at read time.** Use team plus company ID for company identity; resolve current leader indices from the relevant leader array. Validate that the referenced soldier still exists, is alive and belongs to the expected team/company.
6. **Respect lifecycle boundaries.** Clear or refresh cached view data when selection changes, deployment is edited, a preset is loaded, reset/clear occurs, or a leader is replaced.
7. **No inferred tactical presentation.** The new Stage 6 work is limited to cosmetic identity, factual company membership/lifecycle information and aggregate application status. Do not add vision, route, flank, objective or tactical-decision overlays.

## 7. Implementation decisions and retained legacy paths

### 7.1 Selection, hover and inspection ownership

The UI-only ownership cleanup now covers selection/hover rings and selected-unit inspection overlays:

- `drawSoldiers()` no longer accepts selection or inspection arguments.
- `Renderer.drawSoldiers()` is the single owner of `drawInspector()` and `drawHoverSelection()`.
- The redundant `drawInspectOverlays()` implementation and call were removed from `drawSoldiers.js`; the same inspection fields continue to be rendered once by the dedicated inspector pass.
- `tests/rendering/selectionOwnership.test.js` verifies that the body pass does not draw selection/hover rings and that the renderer draws one hover ring. `tests/rendering/frameComposition.test.js` verifies one call to the renderer-owned soldier/inspector layer in the frame sequence. The DOM inspector is covered separately by Playwright.

This removes duplicate canvas work without adding inspection fields or changing simulation state.

### 7.2 Action-arc ownership

The active soldier layer now imports and invokes the single shared implementation in `src/render/drawActionArcs.js`. The duplicate local implementation and unused `Renderer.drawActionArcs()` wrapper were removed. The call remains at the same point in the soldier layer and receives the same world, camera and viewport values, so this is a code-ownership consolidation rather than a new overlay or changed display behaviour.

### 7.3 Standalone debug module

`src/render/drawDebug.js` remains disconnected from the active frame path; the existing debug toggle continues to use the pre-existing internal drawing implementation in `drawSoldiers.js`. The standalone module is retained as legacy code and is deliberately not reconnected, expanded or optimised in this scope. This is an explicit scope decision, not a pending Stage 6 task.

### 7.4 Existing browser-test baseline

The current Playwright suite already covers:
- loading the UI and placing/loading a deployment;
- start, pause and resume;
- displaying the unit inspector and preserving its DOM subtree while the same selection remains active;
- tab and button accessibility state;
- application cleanup of animation frames and event listeners;
- responsive panel reachability;
- bounded DOM mutation and aggregate-stat refresh frequency.

The current suite also verifies selected-unit identity and company-summary fields, and toggles the non-spatial integrity panel through battle start, reset and clear. It does not introduce or test battlefield identity markers; those remain excluded.

## 8. Stage 6 implementation sequence

| Substage | Dependency / acceptance |
|---|---|
| 6A — Architecture audit | **Complete.** This document records the current source path, ownership, identity, lifecycle, cadence and read-only boundary. |
| 6B.1-S — Selection/hover ownership | **Complete.** Renderer owns selection/hover rings exactly once. |
| 6B.1-R — Frame composition and inspection ownership | **Complete.** `Renderer.renderFrame()` owns top-level canvas order; the redundant selected-unit inspection call was removed; direct regression tests cover pass order and single inspection rendering. |
| 6B-I — Company identity labels | **Complete, non-spatial UI subset.** The selected-unit inspector shows team, company, member/leader role and current leader identity, with cosmetic archetype symbols and a crown beside a valid leader reference. No identity labels are attached to battlefield positions. |
| 6C — Company inspector summary | **Complete.** The selected-unit DOM inspector reports assigned members, living members and present/vacant leader status. `tests/ui/companyStatus.test.js` covers the pure projection; Playwright checks the visible values. |
| 6D — Non-tactical data-integrity panel | **Complete.** A collapsed, read-only DOM panel reports company-record totals, assigned/unassigned members, membership-slot issues and valid/vacant/invalid leader references. It reads no coordinates or tactical state. |
| 6E — Browser/performance validation | **Manual playtest pending.** Automated browser coverage exercises panel toggling and refresh after start/reset/clear. Manual gameplay review and render/frame-time/memory observations remain for the playtest phase. |
| 6F — Final consistency review | **Documentation pass complete.** Source ownership, tests, roadmap and scope notes have been reconciled. Exact-head CI remains the final code-quality check. |


No Stage 6 substage changes simulation policy, member movement, target selection or combat behaviour. The aggregate integrity panel is read-only and reports data consistency only; the standalone debug module remains intentionally disconnected.

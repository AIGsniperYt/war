# WAR Milestone Quality Gates

**Rule:** a milestone is complete only when its implementation is understandable from the source, covered by tests, traced through its consumers, documented, and reviewed against the complete diff.

## Required gate

1. **Code tracing** — identify each changed function, the state it reads/writes, upstream producers, downstream consumers, update cadence and lifecycle/reset paths.
2. **Implementation review** — check ownership boundaries, deterministic behaviour, complexity, finite-value handling, team isolation, invalid/stale references and unintended side effects.
3. **Unit and property testing** — exercise the core contract, edge cases, boundary values and important invariants. Property generators must be deterministic/reproducible where the suite requires it.
4. **Integration testing** — prove the change works in the simulation pipeline with individual AI, perception, formations, sectors, combat and physics as applicable.
5. **Documentation and comments** — update module/function JSDoc where contracts changed; explain non-obvious decisions and explicitly document what a module must not own.
6. **Flowcharts** — update Mermaid diagrams to describe the code that exists and passed tests. Mark design-only or historical flows clearly.
7. **Regression and performance** — run the relevant existing suites and benchmarks. Record comparable metrics and keep thresholds unchanged unless a separate, justified decision is approved.
8. **Independent diff review** — inspect every changed file, identify unrelated edits/dead code/stale comments, check PR metadata and record outstanding caveats.

## Stage exit rule

A stage may advance only when every required item for that stage has evidence on one exact commit. A previous commit's green CI does not verify a later change. If the source changes after successful CI, rerun the relevant checks on the new head.

A CI failure is an engineering finding, not a reason to weaken a test or increase a benchmark threshold without cause. Fix the underlying behaviour or test setup, then rerun the entire affected gate.

## Pull request workflow

- Keep `main` stable.
- Use the existing PR for sequential milestones when they form one dependent implementation programme; do not open duplicate PRs for each substep.
- Make small, reviewable commits with descriptive messages.
- Run tests before advancing to a dependent stage.
- Update architecture docs and the canonical roadmap with the same implementation checkpoint.
- Keep PR status and description aligned with the actual branch.
- Do not merge while a required check is failing or while design-only work is being represented as implemented.
- Keep the final code and test review separate from the act of merging.

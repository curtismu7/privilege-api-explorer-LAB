# Privilege API Explorer final-UI conversion

**Status:** fifth-round review corrections under verification; blocked on pinned shared stepper accessibility and delivery review · **Owner:** curtismu7 · **Tier:** 2 (Tester used by colleagues)

## Goal

Bring the existing Privilege console API explorer to the final UI standard without changing its Mock/Real server modes, credential protection, console calls, read-only default or write refusals. Use canonical AI-DEMO-Standalone `da1b968c1eb3b4824cc2a685fb261a6a5669a052` and exclude shared `#865/#868/#874/#887`.

## Acceptance criteria

1. Compare the existing TopMenu, ModeModal, JsonPane, floating-dialog and sheet against the immutable canonical snapshot, re-vendor differing files byte-for-byte, determine whether a historical canonical version supplies any locally edited file, regenerate pins by their documented commands, and never edit shared copies. Do not add unused `Json.jsx`.
2. Give the four destinations a one-row canonical header from the full-bleed 940px breakpoint upward, compact navigation below it, and a keyboard-accessible phone Menu. Preserve Mock/Real, Postman, Present, Talk track, Shelf, Help, Verify, Reset, version and the one View menu with persisted theme/text size. Ensure no tool disappears during 600–1399px adaptation. Header height must remain at most 64px.
3. Preserve the 447-operation search/filter/open/call workflow, connection/sample-create/credential test and per-connection write gate, audit, diagram/movie/Reset, Help and Talk track. Preserve inert result text, secret write-only behavior and UNVERIFIED product claims. Do not change server/API semantics.
4. Preserve Mock load and its honest modal, the runtime Real refusal with its reason, and the shown mode matching the executed path. Zero Mock outbound requests; no Real operation or credential read. Browser checks cover refusal, write gating, secret handling and request boundaries.
5. Correct app-owned palette, 12px text, accent-filled selection, old side-stripe and small-local-CSS drift using canonical tokens. Preserve contrast, non-color status words, diagram box positions and diagram-studio data. No custom CSS bi-directional motion may ignore reduced-motion preference.
6. Add failing-first regressions for shell/name, compact destination/tool reachability and any discovered defect before the corresponding repair. Keep production browser coverage of all workflows, keyboard/focus/resize, compact and phone controls, 375–1600px layouts, both themes and larger text, and inspect the captures.
7. Run all existing/new server/web/scripts tests, build, doctor, canonical pins/CSS/UI-pattern/Shelf/forbidden/host/UUID/no-attribution/diff checks; obtain independent exact-head review; publish an unmerged draft PR with fresh green CI. Exempt fixed or historical baseline problems must be reported, not hidden.

## Unhappy paths

- Compact Menu repeats navigation; closing, choosing a destination, Escape, outside click or crossing a breakpoint must not lose panel names, keyboard focus or controls, or leave stale open sheet state.
- Long connection labels, operation paths, result and audit bodies must resize without page-wide overflow or truncated controls. Both themes and 13px minimum readable text must survive responsive adaptations.
- An unavailable Real mode must remain visibly locked; write calls remain disabled until opted in per connection; secrets stay write-only and untrusted text inert.
- Canonical byte checks must reference the chosen immutable commit in local and CI use, not mutable main or a developer-only absolute path.
- A missing fresh mock dependency, unavailable Air or a screenshot capture failure is preparation/evidence debt, never a justification to weaken a regression or skip verification.

## Out of scope

New catalog operations, Real/tenant operations, credentials, server/gateway/call path changes, new diagrams, Story/airline adoption (not applicable), video recording, shared-source changes, deployments, merges, container/submodule changes, or unrelated Parked/legacy parts of the repo.

## Current classification and baseline

- Agent run **none**; business story **no**; shared Story overlay **no**; video take **no**. Existing presenter/Talk track and diagram Sequence remain.
- Main `63c29fc0c17dfa440d78fb6b897bed70a7b1226a`; no open lab PR; previously green main CI `46346823421`; isolated worktree `final-ui/privilege-api-explorer-convert`.
- Drift at main: TopMenu 3 behind; ModeModal 2 behind; JsonPane CSS behind / unused optional Json.jsx absent; floating-dialog CSS behind; stylesheet behind. Five current static pages are enforced-pass with advisory old-css P10/T5/S1/V1 findings to remove without worsening anything else.
- Air exits 3 (connection timeout); locked dependencies and local gates run explicitly on local Node 26. The initial no-dependency test preparation failed before test loading; complete baseline results follow dependency installation.

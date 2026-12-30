# docs/

Current incremental programme: [SOPHIA-INC-2026-11](execution/2026-11-08-incremental/README.md). Its [mission ledger](progress/SOPHIA-INC-2026-11.md) records actual work; the [installation record](execution/README.md) preserves the prior continuation and active ownership.

| Path | What |
|---|---|
| [execution/2026-10-01-unified/](execution/2026-10-01-unified/00_START_HERE.md) | The v2.0 unified continuation: retained baseline, amended for SOPHIA-INC-2026-11 by the incremental pack, installed byte for byte ([installation record](execution/README.md), [its validators](evidence/unified-v2.0/validate.run.txt)) |
| [progress/LFE-00.md](progress/LFE-00.md) | LFE-00: where the source and the deployments stand, the proposed one-writer map, the BASE cases and the next tickets |
| [pack/](pack/00_START_HERE.md) | Sophia Implementation Pack v0.4 Part 2 (cumulative: includes Part 1): history since the v2.0 continuation, imported byte-for-byte; do not edit |
| [SOURCE_MAP.md](SOURCE_MAP.md) | Which document governs what; which upstream files ground which Sophia files; facts learned at the pin; the evaluation reports the notes cite, which stay outside the repository |
| [DESTINATION_MAP.md](DESTINATION_MAP.md) | Every planned source path: built / partial / unbuilt and its owning goal (test-enforced) |
| [RUNTIME_UNIT.md](RUNTIME_UNIT.md) | The pinned runtime unit, its identities, the profile install and the composition gate |
| [evidence/S1-01/](evidence/S1-01/) | Retained outputs from actual S1-01 runs (path-normalized, no credentials) |
| [evidence/S1-02/](evidence/S1-02/2026-09-24-attempt-1.md) | The S1-02 attempt record: commands, counts, mutation checks, hosted steps |
| [evidence/pack-v0.4/](evidence/pack-v0.4/verify-local.run.txt) | The v0.4 pack's own validators, run on a throwaway copy |
| [handoffs/](handoffs/) | Session handoffs per goal attempt: [S1-01](handoffs/S1-01-attempt-1.md), [S1-02](handoffs/S1-02-attempt-1.md), [S1-05A](handoffs/S1-05A-attempt-1.md), [SMC-M01](handoffs/SMC-M01-attempt-1.md), [SMC-M02](handoffs/SMC-M02-attempt-1.md) |
| [alignment/2026-09-25/](alignment/2026-09-25/00_START_HERE.md) | The 2026-09-25 progress ledger and the S1-05A goal packet (additive to the frozen pack; [installation record](alignment/2026-09-25/INSTALLED.md)) |
| [progress/S1-05A.md](progress/S1-05A.md) | S1-05A acceptance cases: source, tests, hosted evidence and human acceptance kept apart |
| [evidence/S1-05A/](evidence/S1-05A/checkpoint-A.md) | S1-05A checkpoint records |
| [coordination/S1-05A/](coordination/S1-05A/README.md) | Claude ↔ Codex operator messages, posted on coordination issue [#14](https://github.com/davidelaverga/Sophia/issues/14) |
| [missions/](missions/README.md) | Mission packs, installed byte for byte with their installation records. [2026-09-27-companion-research/](missions/2026-09-27-companion-research/00_START_HERE.md) covers R00 and M01–M03 (mission companion, dsh upgrade, research workflow), with protocol v1.1 |
| [missions/2026-10-03-workboard-connection/](missions/2026-10-03-workboard-connection/00_START_HERE.md) | The workboard connection missions (WBC-01, Tasks ready for real work state; WBC-02, one Paperclip-managed source review), installed byte for byte ([installation record](missions/README.md)) |
| [missions/2026-10-04-native-design/](missions/2026-10-04-native-design/00_START_HERE.md) | The native design missions (M75, the reader foundation, merged in #75; SDD-01, native dsh HTML design, independent visual review and iteration), installed byte for byte ([installation record](missions/README.md)) |
| [missions/2026-10-09-con01-conversations/](missions/2026-10-09-con01-conversations/README.md) | CON-01, saved project conversations (Claude implements, Codex reviews and operates), installed byte for byte ([installation record](missions/README.md)) |
| [missions/2026-12-16-violet-pilot/](missions/2026-12-16-violet-pilot/00_START_HERE.md) | The Violet pilot (VIOLET-PILOT-2026-12): an alternative Home and Studio interface under `apps/studio/src/next/` behind a flag, on the Finch journey ([installation record](missions/README.md)). Its [ledger](progress/VIOLET-PILOT-2026-12.md) and [binding map](coordination/VIOLET-PILOT/BINDING_MAP.md) |
| [progress/CON-01.md](progress/CON-01.md) | CON-01: gates G0–G5, the 36 acceptance cases by evidence level, findings and the next action |
| [coordination/CON-01/](coordination/CON-01/README.md) | CON-01 Claude ↔ Codex messages and the G0 [binding map](coordination/CON-01/BINDING_MAP.md) |
| [progress/SDD-01.md](progress/SDD-01.md) | SDD-01: gates G0–G7, tests by level (L0–L3), findings and the next action |
| [coordination/SDD-01/](coordination/SDD-01/README.md) | SDD-01 Claude ↔ Codex messages, the [binding map](coordination/SDD-01/BINDING_MAP.md) and the proposed [parallel-execution addendum](coordination/SDD-01/PARALLEL_EXECUTION_ADDENDUM.md) with WBC-02 |
| [progress/WBC-01.md](progress/WBC-01.md) | WBC-01: the owner handoff, the contract proposal, the slices and the UI-01–UI-21 evidence (fixture evidence kept apart from live) |
| [progress/R00-foundation.md](progress/R00-foundation.md) | R00: the PR stack graph, the review and CI disposition, the bottom-up merge plan and its one approval, the separate OP-0009 release, and the open acceptance cases |
| [progress/SMC-M01.md](progress/SMC-M01.md) | SMC-M01, the mission companion: identities, goals, acceptance cases (source, tests, hosted, accepted kept apart), operations, and the G1 [contract binding](progress/SMC-M01-contract-binding.md) with its implementation notes |
| [progress/SMC-M02.md](progress/SMC-M02.md) | SMC-M02, the qualified dsh upgrade and preset binding: the G1 [target spec](progress/SMC-M02-G1-target-spec.md) and its re-verification, identities, the acceptance table (observed and pending kept apart), owner decisions, and the G1 [contract binding](progress/SMC-M02-contract-binding.md). Coordination issue [#26](https://github.com/davidelaverga/Sophia/issues/26); PR [#27](https://github.com/davidelaverga/Sophia/pull/27) |
| [coordination/SMC-M02/](coordination/SMC-M02/README.md) | SMC-M02 Claude ↔ Codex messages, posted on coordination issue [#26](https://github.com/davidelaverga/Sophia/issues/26) |
| [coordination/SMC-M01/](coordination/SMC-M01/README.md) | SMC-M01 Claude ↔ Codex messages, posted on coordination issue [#17](https://github.com/davidelaverga/Sophia/issues/17) |

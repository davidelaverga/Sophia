# Creative Flow release candidate

Creative Flow connects published Research and an accepted Brief to Explore, version-bound review and approval, and the existing owner-operated Build handoff. This source export carries the Studio and API changes, persistence, generated contracts, migrations, and repository tests. The baseline includes [#647](https://github.com/davidelaverga/Sophia/pull/647) for Studio copy, [#632](https://github.com/davidelaverga/Sophia/pull/632) for call continuity across projects, and [#633](https://github.com/davidelaverga/Sophia/pull/633) for in-place project navigation.

The private rehearsal runners and signed local return evidence are maintained separately. Repository tests use checked-in fixtures, including the stylesheet read by the Finch precision-mapping test.

Rehearsal used fictional Finch data and disposable local services. This export is a source candidate. Runtime activation, migration execution and production app verification require the separate [release trust process](../coordination/SOPHIA-INC-2026-11/RELEASE_TRUST_AMENDMENT.md).

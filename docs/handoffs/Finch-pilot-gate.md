# Finch Creator Flow pilot API

Davide owns the pilot release decision. The Sol gate authoring attempt started on `private/creator-pilot-dec16-gate` at `03708a63a1dca3f40f7e2cc939e17f074c90debe` with local implementation and test authority. The coordinator supplied the signed scope contract and owns candidate integration and independent verification.

## Server settings and API contract

Set all three to single canonical lowercase UUIDs in the standard API process.

| Setting | Server-side binding |
| --- | --- |
| `SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID` | Supabase ID of the signed user |
| `SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID` | Active, unarchived project ID |
| `SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID` | Existing open saved Work conversation in that project with saved text enabled |

`GET /api/v1/projects/:projectId/creative-flow-pilot` uses the ordinary signed-user bearer. An allowed request returns HTTP 200 with exactly `actorId`, `projectId`, and `conversationId` and `Cache-Control: private, no-store`. The actor ID comes from the verified subject. Callers must have current editor or admin authority. The API returns no scope on refusal. A wholly absent tuple disables pilot discovery and protected routes. Partial or malformed configuration fails startup. Standard signed Creative Flow admissions require the tuple and saved conversations. The existing per-feature flags and route permissions still govern admission.

## Covered signed operations

The gate checks live resource projection and selection, live Ask, qualified Research, managed and sourced Explore, native interactive runs and revisions, retained prototype source and preview-permit requests, feedback and approval, prototype Work questions, and founder handoff exports, source verification, Build transfers and return. The shared signed Explore route family is protected because it exposes retained artifacts and writes for both the root and revisions. The prototype Work-question routes verify their separate conversation address in the query or body. Project and conversation addresses are checked before route validation, and a narrow actor-scoped lookup confirms an unarchived project and an open, enabled conversation for each valid dispatch to a protected handler. Existing handlers still check their own owner, membership, lineage and grant rules.

Ordinary saved Work, Personal, Room, native static design and generic knowledge keep their existing routes and authorization. Private runtime and content-viewer capability routes keep their own authorization. The shipped signed server always installs the gate. The local signed `finch-pilot-v1` profile combines that tuple with the existing loopback and database guards. See [CF-P18](CF-P18.md) for the disposable local launcher.

The local authoring report records test commands, scope and first failures under `.runtime/patch/REPORT.md`. Hosted isolation, provider funding, dispatch, and independent review remain release gates.

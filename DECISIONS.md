# Decisions

### Add AI-ranked Mentor guidance and GitHub-sourced project labels
**Date:** 2026-10-25 · **Status:** Implemented on `codex/p5-implementation`; technical and product acceptance pending
**Files:** `docs/P5_CONTRACT.md`, `src/server/ai-jobs.ts`, `src/server/github.ts`, `src/server/recommendations.ts`, `src/shared/p5-types.ts`

In the context of the user approving P5, facing manual Staff referrals without a quick expertise/load comparison and free-form project tags without verifiable context, we decided for persistent, versioned AI analysis behind an opt-in sustained-Node worker, a bounded public-GitHub reader, owner-confirmed constrained labels, and a live top-three shortlist that preserves manual referral, to achieve traceable suggestions without automatic assignment, accepting provider/network failures that leave authored content intact and that real multi-instance PostgreSQL behavior remains unverified.

### Implement P4 Inbox and invitations on the existing transaction and thread services
**Date:** 2026-10-24 · **Status:** Implemented on372646c and independently accepted locally10/10 on2026-10-25; product acceptance/main merge pending
**Files:** db/schema.sql, src/server/inbox.ts, src/server/invitations.ts, src/server/invitation-runner.ts, src/instrumentation.ts, src/app/inbox/page.tsx

In the context of the frozen P4 contract asking for role Activity, automatic invitations and a browserless runner, facing lost notifications, duplicate sends and stale invitations under concurrent writes, we decided for Activity rows inserted inside each business transaction, invitations keyed by recipient plus kind/target with database limits, a singleton dispatch row taken first by every eligibility-changing write, and an opt-in Node runner via Next.js instrumentation reusing the app's database singleton, to achieve atomic, private, rate-limited delivery without new services, accepting serialized demo-scale writes and that only PGlite (single connection) was exercised; real multi-connection Postgres and cloud scheduling remain unverified.

### Specify one Inbox for role activity and bounded automatic invitations
**Date:** 2026-10-24 · **Status:** Specification implemented; final372646c independently accepted locally10/10, user product acceptance pending
**Files:** docs/P4_CONTRACT.md, docs/P4_AGENT_TASK.md, docs/P4_START_PROMPT.md

In the context of starting P4 after P3 product acceptance and the user's request for all-role messages, facing separate invitation and discussion notification flows, we decided for one private Inbox with transactional activity events and explicit invitation responses, to achieve consistent navigation and role-specific awareness, accepting a larger P4 slice. Automatic invitations use verifiable related contributions, persistent caps and conservative lifetime target/recipient dedup; accepting never assigns a Mentor. The specified local runner requires a persistent Node process; cloud scheduling is unverified. The initial specification was implemented on372646c and independently accepted locally; the user preview still runs P3 until a separate P4 preview is prepared.

### Retain clearly named system suggestions and use age-only help priority
**Date:** 2026-10-24 · **Status:** Implemented, locally checked and product accepted by user, including Detail toggle38e4901; main merge pending
**Supersedes:** Deadline scoring/UI and simultaneous status fields from the initial P3 specification
**Files:** docs/P3_PRODUCT_REVISION.md, src/server/priority.ts, src/components/project-form.tsx

In the context of manual product feedback, facing an editable-sounding system advice label, an overloaded form and an unnecessary reply-date variable, we decided for Suggestions for your project with unchanged action links, conditional state-specific fields backed by the same retained reflection state, and publication/wait-age-only priority, to achieve clearer authorship and fewer inputs, accepting retained legacy dueAt data/API that no longer influence ranking. Ordinary comments remain outside the help queue, and a follow-up starts its own unanswered request age after a formal reply.

### Specify explainable P3 priority with existing publication age and reply cycles
**Date:** 2026-10-24 · **Status:** Initial4839e77 independently accepted10/10; deadline/UI portions superseded by the product revision above, now product accepted; main merge pending
**Files:** docs/P3_CONTRACT.md, docs/P3_AGENT_TASK.md, docs/P3_START_PROMPT.md

In the context of the user starting P3 after all P2 product acceptance, facing missing pause timestamps, conflicting queue clocks and an unactionable suggestion to extend reply dates, we decided for deterministic request-time scores using actual project publication age and the common valid-post reply cycle, opt-in API sorting with stable ties and compatible default shapes, plus question-author-only dueAt updates, to achieve explainable discovery and actionable advice, accepting hand-tuned weights and no measured exposure guarantees. This contract adds no schema or AI/invitations; P4 retains rate-limited in-app invitations. P3 branches from the accepted P2 integration because main has not yet received P2.

### Project owners and post authors can remove discussion posts
**Date:** 2026-10-24 · **Status:** Implemented, locally tested and product accepted by user; main merge pending
**Files:** docs/COMMENT_DELETION.md, src/server/relay.ts, db/schema.sql

In the context of the user accepting the rest of P2 and requesting comment deletion by the project owner or comment author, facing existing history-retention rules and state derived from Mentor replies/follow-ups, we decided for server-authorized soft deletion and the same filtered post stream for discussions and queues, to achieve immediate removal with consistent workload counts, accepting retained private audit rows and no restore UI. This supersedes P1/P2's earlier exclusion of post deletion only; questions, referral records and post editing remain outside this addition.

### Specify P2 owner-reviewed browsing content and shared Mentor workload semantics
**Date:** 2026-10-24 · **Status:** Implemented on P2 branch and independently accepted locally; main merge pending
**Files:** docs/P2_AGENT_TASK.md, docs/P2_CONTRACT.md, docs/EXECUTION_ROADMAP.md

In the context of the user requesting the same single-agent handoff as P1, facing AI text overwriting authored experience and workload counts drifting from existing follow-up rules, we decided for separate draft/published introductions with source hashes and owner confirmation, plus Staff-only question counts reusing P1 thread state, to achieve reviewable AI browsing content and consistent manual referrals, accepting additional metadata and a required live AI verification gate. Provider/key decisions precede API implementation; no credentials or calls were authorized by writing the task. Subsequent independent acceptance is 10/10 and all user product acceptance, including comment deletion, passed; PR #3 remains unmerged.

### P1 single-agent delivery supersedes the two-worker split
**Date:** 2026-10-24 · **Status:** Accepted by user
**Supersedes:** P1 backend/frontend split in “Coordinate two external workers with a contract-first P1”.

In the context of the user choosing one Agent for P1 and requesting minimal report forwarding, facing unnecessary type handoffs and branch coordination, we decided for one full-stack task branch and one final READY report, to achieve continuous implementation with independent coordinator acceptance, accepting that a single worker owns both API and UI. P1 contract and ten gates stay unchanged; only genuine blockers add reports. No application implementation is claimed by this documentation change.

### Coordinate two external workers with a contract-first P1
**Date:** 2026-10-24 · **Status:** Accepted execution coordination
**Files:** docs/EXECUTION_ROADMAP.md, docs/P1_CONTRACT.md, docs/workers/

In the context of the user preparing two external agents and asking this chat to coordinate implementation and progress, facing contract divergence and unverified percentage reports, we decided for backend/frontend ownership on short-lived task branches, a first shared-types handoff and ten independently verified P1 gates, to achieve parallel implementation with measurable integration progress, accepting a small initial synchronization step and user-relayed status from external workers. Product labels remain English; the user clarified question-level reply deadlines and automatic rate-limited in-app invitations for later phases. No new feature is claimed complete by these coordination documents.

### Consolidate repository around main and one active checkout
**Date:** 2026-10-24 · **Status:** Accepted; merge explicitly authorized by user
**Files:** docs/PROJECT_OVERVIEW.md, docs/HANDOFF.md, design/README.md

In the context of the user requesting a project and branch cleanup and authorizing PR #1 to merge into main, facing stale preparation branches, repeated working directories and contradictory design notes, we decided for main as the shared baseline, one active checkout and short-lived task branches, to achieve an unambiguous handoff, accepting that future parallel work needs task-specific branches again. Both preparation branches were clean ancestors of the active MVP with no unique commits or ignored files; their checkouts and local/remote refs were removed. Design originals are copied as references with unresolved rules flagged; old planning notes remain archived.

### Project-centered relay specification supersedes independent Lesson adoption
**Date:** 2026-10-24 · **Status:** Accepted for specification; implementation pending
**Files:** docs/MVP_SPEC.md, docs/ACCEPTANCE.md, docs/API_CONTRACT.md, PROJECT_CONTEXT.md
**Supersedes:** Lesson-centered requirements in docs/legacy/MVP_SPEC_LESSON_V1.md (historical snapshot).

In the context of the user approving the teammate's three project-state designs and five scope decisions, facing unclear independent Lesson adoption and excessive MVP complexity, we decided for embedded project reflections, project questions with Staff/Mentor referrals, and linked successor projects for reproduce/continue/improve, to achieve one understandable handoff journey, accepting a future contract/data migration and removal of per-lesson outcome tracking from the target UI. This documents the approved direction on codex/buckeye-baton-mvp; code and records remain v1 until coordinated implementation preserves historical data.

### Keep source and dependencies on D: with explicit project Python
**Date:** 2026-10-22 Â· **Status:** Accepted
**Files:** `.venv/`, `start.ps1`, `.vscode/settings.json`

In the context of a Windows hackathon workstation with Miniconda on C:,
facing limited C: space and multiple Python installations,
we decided for a D: project-local venv based on the already working Python 3.11,
to achieve predictable launches and isolated dependencies,
accepting that Conda-specific native libraries would require a separate later environment.

### Rehearse connectivity without competition features or API spending
**Date:** 2026-10-22 Â· **Status:** Accepted
**Files:** `backend/main.py`, `frontend/`, `fallback/app.py`, `scripts/check_api.py`, `PRIOR_WORK.md`

In the context of preparation before the challenge is selected,
facing a need to verify full-stack development without inventing the entry,
we decided for a deterministic echo rehearsal with a Vite development proxy and a separate opt-in API check,
to achieve a testable local workflow and clear prior-work disclosure,
accepting that public hosting and actual product logic remain future work.

### Keep project context in the repository for future conversations
**Date:** 2026-10-23 Â· **Status:** Accepted
**Files:** `AGENTS.md`, `PROJECT_CONTEXT.md`, `project-docs/`, `CLAUDE.md`

In the context of reopening coding-agent conversations and collaborating with a beginner teammate,
facing context loss and historical checklist assumptions,
we decided for a short Markdown snapshot plus a maintained HTML project page linked from agent entry files,
to achieve a discoverable handoff with explicit verification dates and unknowns,
accepting that state changes require updating both the snapshot and the relevant HTML markers.


### Preserve rehearsal and add the competition app in a separate directory
**Date:** 2026-10-24 Â· **Status:** Accepted
**Files:** `pass-it-on/`, `PROJECT_CONTEXT.md`, `project-docs/index.html`

In the context of the user confirming Honda challenge and the buckeye-baton repository, facing a need to preserve pre-event work and concurrent teammate changes, we decided for an independent codex branch and a new pass-it-on/ application directory, to achieve reviewable integration without replacing rehearsal files, accepting two application entrypoints that documentation must distinguish. The current MVP uses Next.js 15 and Node.js 22 with hosted pg or explicitly selected local persistent PGlite; demo identity is not authentication. This adds a competition implementation without invalidating historical rehearsal decisions.

### Buckeye Baton root application cleanup
**Date:** 2026-10-24 · **Status:** Accepted

In the context of the user renaming the product and explicitly requesting removal of obsolete rehearsal code, facing duplicate entrypoints and unrelated dependencies, we decided for the Next.js competition application at repository root and removal of the superseded tracked examples, to achieve one clear runnable project, accepting that historical rehearsal files must be recovered from Git. The app uses pg for hosted PostgreSQL and explicit persistent PGlite for local development; demo identity is not authentication.

### Deliver project reflections first and preserve legacy records additively
**Date:** 2026-10-24 · **Status:** Accepted
**Files:** db/schema.sql, src/shared/types.ts, docs/PHASE1_ACCEPTANCE.md

In the context of the user authorizing homepage/card interactions before pickup and discussion sketches, facing the risk of deleting existing Lesson histories or claiming an unfinished relay, we decided for nullable project reflection JSONB via a repeatable additive migration, inline historical lessons for null reflections, and non-mutating inline placeholders for future actions, to achieve a usable first project-centered slice while preserving records, accepting historical data retention; the adoption endpoint/UI exception is superseded by the cleanup decision below. This stages the approved project-centered specification rather than superseding its complete relay target.

### Retire independent Lesson and adoption UI while preserving history
**Date:** 2026-10-24 · **Status:** Accepted
**Files:** src/app/lessons/[id]/page.tsx, src/server/api.ts, tests/e2e/journey.spec.ts
**Supersedes:** The adoption compatibility portion of “Deliver project reflections first and preserve legacy records additively”.

In the context of the user explicitly asking to delete the remaining old adoption implementation, facing old links that still exposed a superseded workflow, we decided for source-project redirects, removal of unused lesson/adoption components and adoption response fields, and HTTP 410 for retired adoption writes, to achieve one project-centered interface, accepting a deliberate compatibility break for obsolete adoption clients while preserving all stored history and inline historical experience.

### Restrict invitations to baton pickup and hide removed-post notifications
**Date:** 2026-10-25 · **Status:** Accepted
**Supersedes:** Original P4 help-invitation scope and universal Comment removed display.

In the context of P4 product acceptance and the user's clarified deletion rule, facing unwanted help invitations for old questions and unwanted deletion entries in other recipients' Inbox, we decided for pickup-only automatic dispatch and a shared server-side notification visibility predicate, to achieve an Inbox focused on useful activity and project continuation, accepting retained but inaccessible legacy help invitation history. Manual referrals remain intact; no table or user content is deleted.

### Dispatch automatic invitations from a scheduled Lambda on AWS Amplify
**Date:** 2026-11-30 · **Status:** Accepted
**Files:** docs/P4_CONTRACT.md, docs/RELEASE_PLAN.md, src/server/dispatch-handler.ts, infra/dispatch/template.yaml, amplify.yml

In the context of finishing the project after the hackathon on AWS Amplify (competition credit until 2026-12-24) with Neon PostgreSQL, facing serverless compute that keeps no long-running process for the 60-second runner, we decided for an EventBridge Scheduler that invokes an IAM-only Lambda once per minute running the unchanged locked dispatch transaction, an additive status mode field, build-time .env.production for the database URL, no OpenAI key on the public site, and identity-dependent API responses marked private, no-store, to achieve working automatic invitations without a public dispatch endpoint, accepting minute-level precision, a second deployment unit, hosted scheduling cost after the credit expires, and that the local runner remains for always-on Node processes.

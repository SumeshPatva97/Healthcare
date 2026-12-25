# Healtheasy: Project Status

Updated 2026-12-25. Current phase: **1, Foundation**.

Labels: **Implemented** (written, not fully tested), **Tested** (automated or recorded checks pass), **Mocked** (uses a stand-in), **Pending integration** (waiting for another part or provider), **Production verified** (confirmed live), **Not started**.

Nothing is production verified yet.

## Phase 1: Foundation

| ID | Task | Status | Evidence |
|---|---|---|---|
| P1-01 | Move the project out of OneDrive, create the Git repository | Tested | Copy compared file by file |
| P1-02 | Phase plan, API contracts, tracker | Implemented | `docs/` |
| P1-03 | API core: configuration, logging, errors, request IDs | Tested | API unit tests |
| P1-04 | Route access declarations, refused by default | Tested | API unit tests |
| P1-05 | Health and readiness, including a database outage | Tested | Unit tests, and a live run with MySQL stopped and restarted |
| P1-06 | Generated OpenAPI file and typed clients | Tested | Test fails if the file is out of date |
| P1-07 | Local MySQL 8.4 and Redis, separate accounts | Tested | Integration tests |
| P1-08 | First migration | Tested | Applied to an empty MySQL 8.4 database |
| P1-09 | Design tokens for both themes | Tested | 64 colour pairs meet WCAG AA targets |
| P1-10 | Storefront shell and core components | Tested | Component tests, screenshots |
| P1-11 | Admin shell with live system status | Tested | Component tests, live run |
| P1-12 | Automated checks on GitHub | Pending integration | Workflow written; needs a GitHub repository to run |

Remaining in Phase 1: owner review of the design, and P1-12.

## Next: Phase 2

| ID | Task | Depends on | Status |
|---|---|---|---|
| P2-01 | Staff, role, permission, session and audit tables, with table-level grants | - | Not started |
| P2-02 | Audit writer that saves with the change itself | P2-01 | Not started |
| P2-03 | Staff login, sessions, lockout and rate limits | P2-01, P2-02 | Not started |
| P2-04 | 2FA setup, login step, recovery codes and reset | P2-03 | Not started |
| P2-05 | Permission engine with scope, and the all-routes permission test | P2-03 | Not started |
| P2-06 | Admin screens: login, 2FA, employees, permission matrix | P2-04, P2-05 | Not started |
| P2-07 | Customer registration, login, verification and reset | P2-01, P2-02 | Not started |
| P2-08 | Business applications, documents and approval | P2-05, P2-07 | Not started |
| P2-09 | Consent records and customer data requests | P2-07 | Not started |
| P2-10 | CSRF protection and content security policy | P2-03 | Not started |

P2-06 and P2-07 can run in parallel once their dependencies are done.

## Later phases

Phases 3 to 9 are set out in the [development plan](DEVELOPMENT_PLAN.md). Their tasks are added here when the phase before them is close to finished.

## Waiting on the owner

| Item | Needed for |
|---|---|
| Licence status (GST, FSSAI, AYUSH-related) | Launch |
| Target launch month | Dated schedule |
| Dispatch state, accounting software, e-invoicing | Tax and invoice tables |
| Razorpay, Shiprocket, Amazon SES and MSG91 accounts | Phase 5; apply early |
| Private GitHub repository | P1-12 and off-computer backup |
| Legal and compliance adviser | Review during Phase 3 |
| Final logo and product photos | Launch |

Open risks are in the [decision log](DECISION_LOG.md).

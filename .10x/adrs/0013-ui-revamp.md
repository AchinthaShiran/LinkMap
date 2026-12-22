# ADR-0013: UI revamp on the existing React stack

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** ui-revamp

## Context

The web app grew screen by screen with one 1800-line stylesheet in a paper-and-pencil theme. The user asked for a modern, guided, production-ready interface with light and dark modes.

## Decision

Keep React 19, react-query, @xyflow/react and the hand-written CSS (no component library). Replace theme.css with design tokens (CSS custom properties per theme, data-theme on html) and rebuild the shell, home/first-run, review queue, settings steps and a Trace view. API and routes stay unchanged.

## Alternatives Considered

| Alternative          | Pros             | Cons                                     | Why Not                                                     |
| -------------------- | ---------------- | ---------------------------------------- | ----------------------------------------------------------- |
| Tailwind + shadcn/ui | Fast, consistent | New build deps, generic look, large diff | Adds tooling for a local tool; templated look was ruled out |
| Restyle only         | Small change     | No guided flows                          | User asked for workflows                                    |

## Consequences

Large UI diff in one branch; behaviour covered by existing API tests, UI checked by typecheck and screenshots. No UI unit tests exist; risk of visual regressions mitigated by screenshot review of each screen.

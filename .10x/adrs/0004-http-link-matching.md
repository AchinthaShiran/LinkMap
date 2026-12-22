# ADR-0004: Score-based HTTP link matching with confidence classes

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** phase1-explorer
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

Frontend calls rarely match backend routes textually: base URLs come from env vars, paths are built with template strings, and Express routes are composed from router mounts across files. The product principle "trust over assumptions" requires every edge to carry evidence and a confidence class.

## Decision

1. Compose full Express paths from mounts recorded per file (`app.use('/api/orders', router)`), following imports between files.
2. Normalize both sides: strip scheme/host/query, turn `:id`, `{id}`, `${x}` and `*` segments into one wildcard, drop trailing slashes.
3. Score each (reference, endpoint) pair: segment-by-segment match, literal-vs-wildcard penalties, method match, suffix match when the reference has an unknown base.
4. Classify: one clear winner with score >= 0.75 is `detected`; close runners-up or a best score of 0.4 to 0.75 is `inferred` with candidates saved for review; nothing >= 0.4 is `unresolved`.
5. User decisions (confirm/reject) override scoring and become `confirmed`.

## Alternatives Considered

| Alternative             | Pros              | Cons                                              | Why Not                 |
| ----------------------- | ----------------- | ------------------------------------------------- | ----------------------- |
| Exact string match only | Predictable       | Misses most real calls                            | Low recall              |
| Let an LLM match        | Handles odd cases | Non-deterministic, needs AI, not local by default | Phase 4 enrichment only |

## Consequences

### Positive

- Deterministic and explainable: each edge stores the rationale shown to the user.

### Negative

- Weights are hand-tuned; they must be calibrated against the fixture benchmark.

### Risks

- Generic paths (`/api/items/{}`) may match several services. Mitigation: candidates go to the review queue instead of being guessed.

## Dependencies

- ADR-0003.

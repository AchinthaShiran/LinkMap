# UI revamp

Approved 2026-12-22. New modern look, light and dark, four guided workflows.

## Look

Neutral surfaces, one blue accent (#2F62E0), status colours green (confirmed), amber (likely), red (unmatched). Repository line colours are the only other colour. Atkinson Hyperlegible for UI, JetBrains Mono for code, paths and URLs. 14px base, 1.2 scale. Light and dark follow the system, with a toggle stored in localStorage.

## Shell

Left sidebar: workspace switcher, Map, Review (count), Trace, Ask, Settings. Top bar: search (Ctrl K command menu), live note, Scan. Right drawer for details.

## Workflows

1. First run: name workspace, add repositories, first scan, results with next steps.
2. Review queue: one link at a time, evidence, AI pick, keys C/R/J/K/A, progress, Check with AI.
3. Connect AI: provider, sign in or key, check connection, connect Claude Code.
4. Trace: pick a node, see dependents grouped by repository, open code.

## Quality floor

Empty, loading, error states with next steps; visible focus; reduced motion; works to tablet width; unslop on all copy.

# pick-unmatched (QA)

- New link-check test: a call to `/zzz/nothing` is hidden by default and listed as `unmatched` with no candidates when asked; external calls never listed.
- Full suite, typecheck, Biome, build:cli pass.

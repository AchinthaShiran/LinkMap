# SRE — phase1-explorer

LinkMap is a local tool, so there is no service to keep up and no SLOs in the usual sense. Reliability here means: a scan always finishes, results are reproducible, and a user can recover on their own.

- **Targets (from PM success criteria):** first graph for two mid-size repos in under 3 minutes; incremental rescan of one changed file under 1 s. Fixture: 12 files in ~50-100 ms; unchanged rescan ~15 ms. Not yet measured on a large real repo — do this before 1.0.
- **Failure isolation:** a file that throws is reported and skipped; syntax errors are reported and partial facts kept; linking is rebuildable from stored facts at any time.
- **Diagnostics:** scan summary lists errors and syntax-error files; `show` prints evidence for every link; daemon returns structured errors without stack traces.
- **Runbook:** docs/TROUBLESHOOTING.md (missing links, serve errors, start over, what to include in a bug report and what not to attach).
- **Recovery:** delete `.linkmap/` and rescan; only confirm/reject decisions are lost.
- **Gaps:** no `--verbose` log of matcher scores; no telemetry by design (local-first). Add a `linkmap doctor` command if support questions repeat.

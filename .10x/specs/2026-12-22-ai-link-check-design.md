# AI link check — design

**Feature slug:** ai-link-check
**Status:** awaiting review

## Goal

Use a model to settle the calls that deterministic matching leaves open, at a cost the user
controls. Let Claude Code, on the user's own subscription, do the same work over MCP. Let the
Claude API connect through a Console sign-in instead of a key.

## Scope

### 1. What gets checked

A call is eligible when:

- it is an HTTP reference that is either unresolved with at least one suggestion, or inferred
  with two or more candidates scoring within 0.15 of each other;
- it has no human decision;
- its host is not external or ignored;
- it has no cached answer for the same inputs.

Everything else is never sent.

### 2. What is sent

Per call:

- method and URL;
- up to 20 lines around the call (the existing snippet plus context);
- up to 5 candidate endpoints, each with an id, method, path, file:line and its route line.

No other file contents are sent. Calls are batched up to 10 per request. The system prompt and
the tool definition are fixed, so they can be cached.

### 3. What comes back

The model answers through one tool, `record_matches`, with
`[{reference, choice: candidateId | "none", confidence: high|medium|low, reason}]`.

- A choice outside the listed candidates is discarded.
- Forced tool_choice is not used (it is rejected on current models). If the model replies
  without the tool, the batch counts as unanswered.

### 4. How results are stored

- The domain gets a new evidence producer, `ai-check`.
- A chosen candidate becomes an `inferred` edge whose evidence holds the model, the reason and
  the confidence.
- "none" is stored as a note, and the call stays unresolved.
- AI results never become `confirmed`. People confirm or reject them in the review list, as
  today; a human decision always wins.
- An answer cache keyed by a hash of (inputs, model) lives in the workspace database. Rescans
  reuse it; only changed calls are asked again.

### 5. Controls (settings; off until used)

- Per workspace: allow AI checks (off by default).
- Model: a provider and model separate from Ask (any registered provider, including Ollama).
- Limits:
  - most calls per run (default 25);
  - token budget per run (default 50k);
  - monthly token cap per workspace (default 500k).
- Usage is counted from the response `usage` fields and stored per month in the workspace
  database. Settings and the review list show "used X of Y this month".

### 6. Running it

- The review list gets a "Check with AI" button. Before it runs, it shows how many calls are
  eligible and an upper token estimate (inputs counted locally ×1.2, plus the output allowance).
- Progress streams over SSE.
- When a limit is hit, the run stops and the remaining calls show "Not checked: budget reached".
- The run can be stopped.
- A new endpoint, `POST /api/v1/w/:ws/ai-check`, runs inside the daemon through the existing
  ModelProvider interface.

### 7. Claude Code route (MCP)

New MCP tools:

- `uncertain_links`: the eligible calls, with snippets and candidates, in the same shape;
- `suggest_link`: records an `ai-check` suggestion with a reason, producer `mcp-agent`; it needs
  AI checks to be allowed for the workspace;
- `decide_link`: confirms or rejects a link like the review list does; it needs file-change
  permission, and the user's request.

Example: "Use LinkMap to review the uncertain links in SkillUp." Claude Code runs it on the
user's subscription, and LinkMap spends no tokens.

### 8. Console sign-in

- The Claude API provider also accepts an `ant auth login` profile. The Anthropic SDK resolves
  it when ANTHROPIC_API_KEY is unset.
- Status reads "Signed in with Claude Console (profile …)". Settings explains that this is
  billed as API usage, not a Claude subscription, and that LinkMap cannot use a claude.ai
  subscription login.

## Error handling

- Provider not ready: the button is disabled, with the reason.
- An API error part-way through: completed batches are kept; the run reports the error.
- A malformed tool input: that batch is discarded and counted.

## Testing

- Eligibility selection: what is skipped and why.
- Scripted-provider runs: valid choices, invalid ids dropped, "none", budget stops, cache hits on
  rescan.
- Daemon: SSE run, limits enforced server-side, a human decision overrides an AI suggestion.
- MCP: the three tools and their permission checks.
- Console sign-in status detection.

## Out of scope

- Using a claude.ai subscription from inside LinkMap (not permitted).
- AI-created links for calls that have no candidate endpoints at all.

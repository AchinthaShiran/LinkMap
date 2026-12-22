---

name: workspace-memory
description: Use LinkMap's workspace memory across sessions and agents. Trigger at the start of a coding task in a repository LinkMap maps, before changing unfamiliar code, after a compaction, and after learning something a later session would need (a decision and its reason, a convention, a gotcha, how something works).
---

# Workspace memory

LinkMap keeps a memory for each workspace. It outlives this conversation and is shared with other agents and the user. Use it so you don't rediscover what an earlier session already learned.

When the LinkMap plugin is installed, the memory brief is added to the conversation at session start and after a compaction. If you don't see it, call `memory_brief`.

## Reading

- At the start of a task, read the brief and run `recall` with a few words about the task. Pass `about` with the endpoints, components or files involved when you know them.
- Before changing a specific function, endpoint or component, run `context_for` with its name. It returns what memory says about it and the code around it, and what depends on it.
- Memory can be out of date. When a result says "May be out of date", check the code, then fix the item with `update_memory` or remove it with `forget`.

## Saving

Save with `remember` when you learn something durable that the code doesn't make obvious:

- a decision and why it was made;
- a convention the code follows;
- a gotcha: something that looks wrong but is intended, or breaks in a non-obvious way;
- a summary of an investigation that took real effort.

Keep each item to one idea with a specific title, and link it to the code with `about`. Run `recall` first, and update a matching item instead of saving a duplicate.

Don't save:

- progress notes or the plan for this session;
- what the code or git history already states plainly;
- secrets, tokens or personal data.

If memory is read-only for agents, tell the user what you would have saved.

---

name: workspace-notes
description: Use LinkMap's shared workspace notes as memory across sessions and agents. Trigger at the start of a coding task in a repository that LinkMap maps, before changing unfamiliar code, and after learning something a later session would need (a decision and its reason, a convention, a gotcha, how something works).
---

# Workspace notes

LinkMap keeps notes for each workspace. They outlive this conversation and are shared with other agents and the user. Use them to avoid rediscovering what an earlier session already learned.

## Reading

- At the start of a task: `recall` with a few words about the task. Pass `about` with the endpoints, components or files involved when you know them.
- Before changing a specific function, endpoint or component: `context_for` with its name. It returns the notes about it, notes about the code around it, and what depends on it.
- A note may be out of date. When a result says "May be out of date", check the code, then fix the note with `update_note` or remove it with `forget`.

## Writing

Save with `remember` when you learn something durable that is not obvious from the code:

- a decision and why it was made;
- a convention the code follows;
- a gotcha: something that looks wrong but is intended, or breaks in a non-obvious way;
- a summary of an investigation that took real effort.

Keep each note to one idea with a specific title, and link it to the code with `about`. Run `recall` first, and update a matching note instead of saving a duplicate.

Do not save:

- progress logs or the plan for this session;
- anything the code or git history already states plainly;
- secrets, tokens or personal data.

If notes are read-only for agents, tell the user what you would have saved.

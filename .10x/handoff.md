# Handoff

**From:** DevOps + SRE (Phase 6 done) **To:** next feature brainstorm (Phase 0)

Phase 1 is built, verified and packaged. To release v0.1.0:

1. Add a LICENSE file (Apache-2.0 full text; GitHub's "Add file > Create new file > LICENSE" offers the template).
2. Create the GitHub repository and push `main`; CI runs on Ubuntu + Windows, Node 22 + 24.
3. `git tag v0.1.0 && git push origin v0.1.0` -> Release workflow attaches the tarball.
4. Optional: `npm publish` from dist/linkmap (docs/RELEASING.md).

Candidate next features (need brainstorm + user choice):

- Spring Boot backend extractor (the open question from Phase 1).
- Larger benchmark fixture (axios clients, nested routers) and a performance run on a real mid-size repo.
- Browser walkthrough + polish of the web UI.
- `linkmap doctor` / verbose matcher output for support.

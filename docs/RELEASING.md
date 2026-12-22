# Releasing

1. Make sure `main` is green in CI.
2. Bump `version` in the root `package.json` (semver; 0.x while the plugin API may change) and commit: `chore: release v0.2.0`.
3. Tag and push: `git tag v0.2.0 && git push origin main v0.2.0`.
4. The Release workflow re-runs the checks, builds `dist/linkmap`, smoke-tests the packed tarball, and attaches `taprobana_studios-linkmap-<version>.tgz` to a GitHub Release with generated notes.
5. To publish on npm (manual; needs `npm login` as the owner of the `@taprobana_studios` organisation). The package is `@taprobana_studios/linkmap` because `linkmap` is taken; the command it installs is still `linkmap`:
   ```sh
   pnpm build:cli
   cd dist/linkmap && npm publish --access public
   ```

## Rolling back
- GitHub: mark the release as a pre-release or delete it; users keep whatever tarball they installed.
- npm: `npm deprecate @taprobana_studios/linkmap@<bad> "use <good>"`, then publish a fixed patch version. Avoid `npm unpublish`.
- Workspaces are forward-migrated by `PRAGMA user_version` (packages/graph-store/src/schema.ts). An older version cannot open a newer database: tell users to delete `.linkmap/` and rescan, which loses only link decisions.

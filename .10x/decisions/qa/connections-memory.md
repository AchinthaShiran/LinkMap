# QA: connections-memory

- connections.test.ts: credential stripping, JDBC/Redis/Mongo, compose images only in compose
  files, no match on `postgres:16`, Django and Prisma, S3 over AWS precedence.
- unknown-apis.test.ts (temp folders, fixtures untouched): grouping by port and prefix, billing
  folder suggested by port, database from .env without password, both on the map.
- mcp-server services.test.ts: tool offered only with a services source; output format.
- Memory: brief, resource, prompt, hook route (401 for a wrong key), plugin hooks end to end.
- Web tests were flaky from two React copies; fixed by inlining all web deps.

# LinkMap

LinkMap is a local-first tool that maps how your repositories connect: frontend components to API calls, API calls to backend handlers, and on through services, databases and events.

Status: early development (Phase 1). See [docs/TECHNICAL_PLAN.md](docs/TECHNICAL_PLAN.md) for the design and [docs/product_description.md](docs/product_description.md) for the product scope.

## Requirements

- Node.js 22.13 or later (uses the built-in `node:sqlite` module)
- pnpm 9 or later

## Development

```sh
pnpm install
pnpm test        # unit and golden-graph tests
pnpm typecheck
pnpm lint
```

## License

Apache-2.0

# chat fixture

A React frontend and a FastAPI backend, hand-labelled in `expected-links.json`.
Covers: axios client with an env base URL, `include_router` with and without prefix,
routers imported as modules (`from app.routes import chat`) and by name,
`APIRouter(prefix=...)` built from a constant, path parameters, `api_route`,
and a call to an external service that must stay unresolved.

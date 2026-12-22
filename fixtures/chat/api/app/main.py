from fastapi import FastAPI

from app.routes import chat, inference
from app.routes.users import router as users_router

API_PREFIX = "/api/v1"

app = FastAPI(title="chat")
app.include_router(chat.router, prefix=API_PREFIX)
app.include_router(users_router, prefix=API_PREFIX + "/users")
app.include_router(inference.router, prefix=API_PREFIX)


@app.get("/healthz")
def healthz():
    return {"ok": True}

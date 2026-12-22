from fastapi import APIRouter

from ..services.chat_service import reply, starter_queries

router = APIRouter(prefix="/chat", tags=["chat"])


@router.get("/sessions")
async def list_sessions():
    return []


@router.post("/{session_id}/messages")
async def send_message(session_id: str, body: dict):
    return reply(session_id, body)


@router.get("/starter-queries")
async def get_starter_queries():
    return starter_queries()

from fastapi import APIRouter

router = APIRouter(prefix="/inference")


@router.api_route("/query", methods=["POST"])
async def query_plan(body: dict):
    return build_plan(body)


def build_plan(body):
    return body

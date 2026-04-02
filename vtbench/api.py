from fastapi import APIRouter

router = APIRouter()

@router.get("/")
def api():
    return "api"
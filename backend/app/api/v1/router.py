from fastapi import APIRouter

from app.api.v1 import assistant, auth, documents, health, risks

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(documents.router, prefix="/documents", tags=["documents"])
api_router.include_router(assistant.router, prefix="/assistant", tags=["assistant"])
api_router.include_router(risks.router, prefix="/risks", tags=["risks"])

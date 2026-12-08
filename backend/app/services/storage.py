from urllib.parse import quote

import httpx
from fastapi import HTTPException, status

from app.core.config import get_settings


class SupabaseStorageService:
    """Minimal REST client for Supabase Storage private buckets."""

    def __init__(self, supabase_url: str, service_role_key: str, bucket: str) -> None:
        self._base_url = supabase_url.rstrip("/")
        self._service_role_key = service_role_key
        self._bucket = bucket

    def _headers(self, content_type: str | None = None) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self._service_role_key}",
            "apikey": self._service_role_key,
        }
        if content_type:
            headers["Content-Type"] = content_type
        return headers

    def _object_url(self, storage_path: str) -> str:
        encoded_path = quote(storage_path.lstrip("/"), safe="/")
        return f"{self._base_url}/storage/v1/object/{self._bucket}/{encoded_path}"

    async def upload_bytes(self, storage_path: str, data: bytes, content_type: str) -> None:
        """Upload raw document bytes to the private Supabase Storage bucket."""
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                self._object_url(storage_path),
                headers={**self._headers(content_type), "x-upsert": "true"},
                content=data,
            )
        if response.status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Failed to store document in Supabase Storage (HTTP {response.status_code}).",
            )

    async def delete_object(self, storage_path: str) -> None:
        """Delete an object from Supabase Storage, ignoring missing-object 404s."""
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.delete(
                self._object_url(storage_path),
                headers=self._headers(),
            )
        if response.status_code not in (200, 204, 404):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Failed to delete document from Supabase Storage (HTTP {response.status_code}).",
            )


def get_storage_service() -> SupabaseStorageService:
    """FastAPI dependency returning a configured SupabaseStorageService."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Storage is not configured (SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing).",
        )
    return SupabaseStorageService(
        supabase_url=settings.supabase_url,
        service_role_key=settings.supabase_service_role_key,
        bucket=settings.supabase_storage_bucket,
    )

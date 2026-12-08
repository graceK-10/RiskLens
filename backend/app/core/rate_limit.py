import asyncio
import math
import time
from collections import defaultdict, deque
from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import HTTPException, Request, status

from app.core.config import get_settings


class SlidingWindowRateLimiter:
    """Thread/async-safe in-memory sliding-window rate limiter keyed by scope + client IP."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()

    async def check(self, key: str, *, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds

        async with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                retry_after = max(1, math.ceil(bucket[0] + window_seconds - now))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please retry shortly.",
                    headers={"Retry-After": str(retry_after)},
                )

            bucket.append(now)

    def reset(self) -> None:
        """Clear all recorded rate-limit buckets (used by automated tests)."""
        self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()


def rate_limit(
    *,
    max_requests: int,
    window_seconds: int,
    scope: str,
) -> Callable[[Request], Coroutine[Any, Any, None]]:
    """Build a FastAPI dependency enforcing a sliding-window rate limit per client IP."""

    async def _dependency(request: Request) -> None:
        settings = get_settings()
        if not settings.rate_limit_enabled:
            return

        forwarded_for = request.headers.get("x-forwarded-for")
        client_ip = (
            forwarded_for.split(",")[0].strip()
            if forwarded_for
            else (request.client.host if request.client else "unknown")
        )
        key = f"{scope}:{client_ip}"
        await rate_limiter.check(
            key,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )

    return _dependency

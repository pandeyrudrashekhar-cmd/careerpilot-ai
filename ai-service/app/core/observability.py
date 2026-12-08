import json
import logging
import time
import uuid
from contextvars import ContextVar
from typing import Any


_request_id: ContextVar[str | None] = ContextVar("request_id", default=None)
_logger = logging.getLogger("careerpilot")
_COPILOT_ROUTE = "/internal/v1/copilot/respond"


def get_request_id() -> str | None:
    return _request_id.get()


def log_event(
    event: str,
    *,
    level: int = logging.INFO,
    **fields: str | int | float | bool | None,
) -> None:
    record: dict[str, Any] = {"event": event}
    request_id = get_request_id()
    if request_id:
        record["request_id"] = request_id
    record.update(fields)
    _logger.log(level, json.dumps(record, separators=(",", ":")))


class RequestContextMiddleware:
    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers", []))
        incoming_id = headers.get(b"x-request-id", b"").decode("ascii", errors="ignore")
        try:
            request_id = str(uuid.UUID(incoming_id))
        except (ValueError, AttributeError):
            request_id = str(uuid.uuid4())

        token = _request_id.set(request_id)
        scope_state = scope.setdefault("state", {})
        scope_state["request_id"] = request_id
        route = scope.get("path", "")
        is_copilot_request = route == _COPILOT_ROUTE
        started_at = time.perf_counter()
        scope_state["request_started_at"] = started_at
        response_status = 500
        if is_copilot_request:
            log_event(
                "copilot.request.received",
                method=scope.get("method", ""),
            )

        async def send_with_request_id(message) -> None:
            nonlocal response_status
            if message["type"] == "http.response.start":
                response_status = message["status"]
                response_headers = list(message.get("headers", []))
                response_headers.append((b"x-request-id", request_id.encode("ascii")))
                message = {**message, "headers": response_headers}
            await send(message)

        try:
            await self.app(scope, receive, send_with_request_id)
            if is_copilot_request:
                log_event(
                    "copilot.request.completed",
                    status=response_status,
                    duration_ms=round((time.perf_counter() - started_at) * 1000, 1),
                )
        finally:
            _request_id.reset(token)

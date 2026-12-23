import json
import logging
from typing import Dict, Optional
from .config import settings

logger = logging.getLogger("afterdark.redis")


class SessionStore:
    """
    Uses Redis when REDIS_URL is configured and reachable; otherwise falls back
    transparently to an in-memory store for zero-dependency local dev.
    """

    def __init__(self) -> None:
        self._client = None
        self._memory: Dict[str, dict] = {}
        self.mode: str = "memory"

    def connect(self) -> None:
        if not settings.redis_url:
            self.mode = "memory"
            return
        try:
            import redis

            client = redis.Redis.from_url(
                settings.redis_url,
                decode_responses=True,
                socket_connect_timeout=1.5,
                socket_timeout=1.5,
            )
            client.ping()
            self._client = client
            self.mode = "redis"
            logger.info("Connected to Redis session store")
        except Exception as exc:
            self._client = None
            self.mode = "memory"
            logger.warning("Redis unavailable (%s); falling back to in-memory session store", exc)

    def set_presence(self, room_code: str, participant_id: str, data: dict, ttl: int = 3600) -> None:
        key = f"afterdark:room:{room_code}:presence"
        if self._client:
            try:
                self._client.hset(key, participant_id, json.dumps(data))
                self._client.expire(key, ttl)
                return
            except Exception:
                pass
        self._memory.setdefault(key, {})[participant_id] = data

    def remove_presence(self, room_code: str, participant_id: str) -> None:
        key = f"afterdark:room:{room_code}:presence"
        if self._client:
            try:
                self._client.hdel(key, participant_id)
                return
            except Exception:
                pass
        if key in self._memory:
            self._memory[key].pop(participant_id, None)

    def get_presence(self, room_code: str) -> Dict[str, dict]:
        key = f"afterdark:room:{room_code}:presence"
        if self._client:
            try:
                raw = self._client.hgetall(key)
                return {k: json.loads(v) for k, v in raw.items()}
            except Exception:
                pass
        return dict(self._memory.get(key, {}))

    def set_state(self, room_code: str, state: dict, ttl: int = 86400) -> None:
        key = f"afterdark:room:{room_code}:state"
        if self._client:
            try:
                self._client.set(key, json.dumps(state), ex=ttl)
                return
            except Exception:
                pass
        self._memory[key] = state

    def get_state(self, room_code: str) -> Optional[dict]:
        key = f"afterdark:room:{room_code}:state"
        if self._client:
            try:
                raw = self._client.get(key)
                return json.loads(raw) if raw else None
            except Exception:
                pass
        return self._memory.get(key)

    def clear_room(self, room_code: str) -> None:
        for suffix in ("presence", "state"):
            key = f"afterdark:room:{room_code}:{suffix}"
            if self._client:
                try:
                    self._client.delete(key)
                except Exception:
                    pass
            self._memory.pop(key, None)


session_store = SessionStore()

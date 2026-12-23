import time
import jwt
from .config import settings


def create_livekit_token(
    room_code: str,
    participant_id: str,
    participant_name: str,
    can_publish: bool = True,
    ttl_seconds: int = 14400,
) -> dict:
    """
    Generate a standards-compliant LiveKit access token (HS256 JWT)
    without requiring the heavy native livekit SDK package.
    """
    if not settings.livekit_configured:
        raise ValueError(
            "LiveKit SFU is not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET."
        )

    now = int(time.time())
    payload = {
        "iss": settings.livekit_api_key,
        "sub": participant_id,
        "name": participant_name,
        "iat": now,
        "nbf": now - 5,
        "exp": now + ttl_seconds,
        "video": {
            "roomJoin": True,
            "room": room_code,
            "canPublish": can_publish,
            "canSubscribe": True,
            "canPublishData": True,
            "canUpdateOwnMetadata": True,
        },
        "metadata": f'{{"app":"afterdark","room":"{room_code}"}}',
    }
    token = jwt.encode(payload, settings.livekit_api_secret, algorithm="HS256")
    return {
        "token": token,
        "url": settings.livekit_public_url or settings.livekit_url,
        "room": room_code,
        "identity": participant_id,
    }

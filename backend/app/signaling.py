import datetime as dt
import logging
import time
from dataclasses import dataclass, field
from typing import Dict, Optional
from fastapi import WebSocket
from .database import SessionLocal
from .models import Room, RoomMessage
from .redis_store import session_store

logger = logging.getLogger("afterdark.signaling")


@dataclass
class ConnectedParticipant:
    participant_id: str
    name: str
    websocket: WebSocket
    is_host: bool = False
    is_muted: bool = False
    voice_active: bool = False
    media_sharing: bool = False
    joined_at: float = field(default_factory=time.time)
    last_ping: float = field(default_factory=time.time)

    def to_dict(self) -> dict:
        return {
            "id": self.participant_id,
            "name": self.name,
            "is_host": self.is_host,
            "is_muted": self.is_muted,
            "voice_active": self.voice_active,
            "media_sharing": self.media_sharing,
            "joined_at": self.joined_at,
        }


class RoomHub:
    """In-process WebSocket connection hub synchronized with Redis presence store."""

    def __init__(self) -> None:
        self.rooms: Dict[str, Dict[str, ConnectedParticipant]] = {}

    def participant_count(self, room_code: str) -> int:
        return len(self.rooms.get(room_code, {}))

    def list_participants(self, room_code: str) -> list[dict]:
        return [p.to_dict() for p in self.rooms.get(room_code, {}).values()]

    def recommend_topology(self, room_code: str, mode_override: str = "auto") -> str:
        if mode_override in ("p2p", "sfu"):
            return mode_override
        count = self.participant_count(room_code)
        return "p2p" if count <= 2 else "sfu"

    async def send_json(self, ws: WebSocket, payload: dict) -> bool:
        try:
            await ws.send_json(payload)
            return True
        except Exception:
            return False

    async def broadcast(
        self, room_code: str, payload: dict, exclude_id: Optional[str] = None
    ) -> None:
        members = list(self.rooms.get(room_code, {}).values())
        for member in members:
            if exclude_id and member.participant_id == exclude_id:
                continue
            await self.send_json(member.websocket, payload)

    async def send_to(self, room_code: str, target_id: str, payload: dict) -> bool:
        member = self.rooms.get(room_code, {}).get(target_id)
        if not member:
            return False
        return await self.send_json(member.websocket, payload)

    async def join(
        self,
        room_code: str,
        participant_id: str,
        name: str,
        ws: WebSocket,
        room: Room,
    ) -> ConnectedParticipant:
        members = self.rooms.setdefault(room_code, {})
        # If same participant reconnects, replace socket cleanly
        existing = members.get(participant_id)
        is_host = participant_id == room.host_id or (len(members) == 0 and not existing)

        if is_host and room.host_id != participant_id:
            with SessionLocal() as db:
                db_room = db.query(Room).filter(Room.code == room_code).first()
                if db_room:
                    db_room.host_id = participant_id
                    db_room.host_name = name
                    db.commit()

        participant = ConnectedParticipant(
            participant_id=participant_id,
            name=name[:80],
            websocket=ws,
            is_host=is_host,
        )
        members[participant_id] = participant
        session_store.set_presence(room_code, participant_id, participant.to_dict())

        # Fetch recent chat history
        with SessionLocal() as db:
            recent = (
                db.query(RoomMessage)
                .filter(RoomMessage.room_code == room_code)
                .order_by(RoomMessage.created_at.desc())
                .limit(50)
                .all()
            )
            recent_messages = [
                {
                    "id": m.id,
                    "sender_id": m.sender_id,
                    "sender_name": m.sender_name,
                    "kind": m.kind,
                    "content": m.content,
                    "created_at": m.created_at.isoformat(),
                }
                for m in reversed(recent)
            ]

        topology = self.recommend_topology(room_code, room.transport_mode)
        await self.send_json(
            ws,
            {
                "type": "room_snapshot",
                "room": {
                    "code": room.code,
                    "name": room.name,
                    "host_id": participant_id if is_host else room.host_id,
                    "host_name": room.host_name,
                    "movie_id": room.movie_id,
                    "preset_id": room.preset_id,
                    "is_locked": room.is_locked,
                    "host_only_controls": room.host_only_controls,
                    "max_participants": room.max_participants,
                    "transport_mode": room.transport_mode,
                    "active_topology": topology,
                    "media_mode": room.media_mode,
                    "is_playing": room.is_playing,
                    "playback_position": room.playback_position,
                    "playback_rate": room.playback_rate,
                },
                "self_id": participant_id,
                "is_host": is_host,
                "participants": self.list_participants(room_code),
                "messages": recent_messages,
                "server_time": time.time(),
            },
        )

        # Inform peers
        await self.broadcast(
            room_code,
            {
                "type": "participant_joined",
                "participant": participant.to_dict(),
                "participants": self.list_participants(room_code),
                "active_topology": topology,
                "server_time": time.time(),
            },
            exclude_id=participant_id,
        )
        await self._store_and_broadcast_system(
            room_code, f"{participant.name} entered the screening room."
        )
        return participant

    async def leave(self, room_code: str, participant_id: str) -> None:
        members = self.rooms.get(room_code)
        if not members:
            return
        removed = members.pop(participant_id, None)
        session_store.remove_presence(room_code, participant_id)
        if not removed:
            return

        new_host_id = None
        if removed.is_host and members:
            next_host = next(iter(members.values()))
            next_host.is_host = True
            new_host_id = next_host.participant_id
            session_store.set_presence(room_code, next_host.participant_id, next_host.to_dict())
            with SessionLocal() as db:
                db_room = db.query(Room).filter(Room.code == room_code).first()
                if db_room:
                    db_room.host_id = next_host.participant_id
                    db_room.host_name = next_host.name
                    db.commit()

        if not members:
            self.rooms.pop(room_code, None)
            return

        with SessionLocal() as db:
            db_room = db.query(Room).filter(Room.code == room_code).first()
            mode_override = db_room.transport_mode if db_room else "auto"

        topology = self.recommend_topology(room_code, mode_override)
        await self.broadcast(
            room_code,
            {
                "type": "participant_left",
                "participant_id": participant_id,
                "new_host_id": new_host_id,
                "participants": self.list_participants(room_code),
                "active_topology": topology,
                "server_time": time.time(),
            },
        )
        await self._store_and_broadcast_system(room_code, f"{removed.name} left the room.")

    async def _store_and_broadcast_system(self, room_code: str, content: str) -> None:
        with SessionLocal() as db:
            msg = RoomMessage(
                room_code=room_code,
                sender_id="system",
                sender_name="AFTERDARK",
                kind="system",
                content=content,
            )
            db.add(msg)
            db.commit()
            db.refresh(msg)
            payload = {
                "type": "chat_message",
                "message": {
                    "id": msg.id,
                    "sender_id": msg.sender_id,
                    "sender_name": msg.sender_name,
                    "kind": msg.kind,
                    "content": msg.content,
                    "created_at": msg.created_at.isoformat(),
                },
            }
        await self.broadcast(room_code, payload)

    async def handle_message(
        self, room_code: str, sender: ConnectedParticipant, data: dict
    ) -> None:
        msg_type = data.get("type", "")
        now = time.time()

        if msg_type == "ping":
            sender.last_ping = now
            await self.send_json(
                sender.websocket,
                {"type": "pong", "client_ts": data.get("client_ts"), "server_ts": now},
            )
            return

        # Real-time text chat
        if msg_type == "chat":
            content = str(data.get("content", "")).strip()[:1200]
            if not content:
                return
            with SessionLocal() as db:
                msg = RoomMessage(
                    room_code=room_code,
                    sender_id=sender.participant_id,
                    sender_name=sender.name,
                    kind="chat",
                    content=content,
                )
                db.add(msg)
                db.commit()
                db.refresh(msg)
                payload = {
                    "type": "chat_message",
                    "message": {
                        "id": msg.id,
                        "sender_id": msg.sender_id,
                        "sender_name": msg.sender_name,
                        "kind": msg.kind,
                        "content": msg.content,
                        "created_at": msg.created_at.isoformat(),
                    },
                }
            await self.broadcast(room_code, payload)
            return

        # Ephemeral emoji reaction burst
        if msg_type == "reaction":
            emoji = str(data.get("emoji", ""))[:12]
            if emoji:
                await self.broadcast(
                    room_code,
                    {
                        "type": "reaction",
                        "sender_id": sender.participant_id,
                        "sender_name": sender.name,
                        "emoji": emoji,
                    },
                )
            return

        # WebRTC P2P signaling relay (offer / answer / ice_candidate / renegotiate)
        if msg_type in ("webrtc_offer", "webrtc_answer", "webrtc_ice", "media_request"):
            target_id = data.get("target_id")
            envelope = {
                **data,
                "from_id": sender.participant_id,
                "from_name": sender.name,
            }
            if target_id:
                await self.send_to(room_code, target_id, envelope)
            else:
                await self.broadcast(room_code, envelope, exclude_id=sender.participant_id)
            return

        # Voice / sharing presence state updates
        if msg_type == "participant_state":
            if "voice_active" in data:
                sender.voice_active = bool(data["voice_active"])
            if "is_muted" in data:
                sender.is_muted = bool(data["is_muted"])
            if "media_sharing" in data:
                sender.media_sharing = bool(data["media_sharing"])
            session_store.set_presence(room_code, sender.participant_id, sender.to_dict())
            await self.broadcast(
                room_code,
                {
                    "type": "participants_updated",
                    "participants": self.list_participants(room_code),
                },
            )
            return

        # Check host-only permission for control actions
        with SessionLocal() as db:
            db_room = db.query(Room).filter(Room.code == room_code).first()
            if not db_room:
                return
            can_control = sender.is_host or not db_room.host_only_controls

            if msg_type == "sync_playback":
                if not can_control:
                    await self.send_json(
                        sender.websocket,
                        {"type": "error", "message": "Only the host can control playback right now."},
                    )
                    return
                action = data.get("action", "sync")
                position = max(0.0, float(data.get("position", db_room.playback_position)))
                is_playing = bool(data.get("is_playing", db_room.is_playing))
                rate = float(data.get("playback_rate", db_room.playback_rate or 1.0))
                rate = min(2.0, max(0.25, rate))

                db_room.playback_position = position
                db_room.is_playing = is_playing
                db_room.playback_rate = rate
                db_room.updated_at = dt.datetime.now(dt.timezone.utc)
                db.commit()

                sync_state = {
                    "type": "sync_playback",
                    "action": action,
                    "position": position,
                    "is_playing": is_playing,
                    "playback_rate": rate,
                    "sender_id": sender.participant_id,
                    "server_time": now,
                }
                session_store.set_state(room_code, sync_state)
                await self.broadcast(room_code, sync_state, exclude_id=sender.participant_id)
                return

            if msg_type == "change_media":
                if not can_control:
                    await self.send_json(
                        sender.websocket,
                        {"type": "error", "message": "Only the host can switch media."},
                    )
                    return
                media_mode = str(data.get("media_mode", "idle"))
                movie_id = data.get("movie_id")
                db_room.media_mode = media_mode
                if "movie_id" in data:
                    db_room.movie_id = movie_id
                db_room.playback_position = float(data.get("position", 0.0))
                db_room.is_playing = bool(data.get("is_playing", False))
                db.commit()

                await self.broadcast(
                    room_code,
                    {
                        "type": "media_changed",
                        "media_mode": media_mode,
                        "movie_id": db_room.movie_id,
                        "video_url": data.get("video_url", ""),
                        "title": data.get("title", ""),
                        "sender_id": sender.participant_id,
                        "sender_name": sender.name,
                        "position": db_room.playback_position,
                        "is_playing": db_room.is_playing,
                        "server_time": now,
                    },
                )
                return

            if msg_type == "change_preset":
                if not can_control:
                    await self.send_json(
                        sender.websocket,
                        {"type": "error", "message": "Only the host can change the room preset."},
                    )
                    return
                preset_id = str(data.get("preset_id", "cinema_eco"))
                db_room.preset_id = preset_id
                db.commit()
                await self.broadcast(
                    room_code,
                    {
                        "type": "preset_changed",
                        "preset_id": preset_id,
                        "sender_name": sender.name,
                    },
                )
                return

            if msg_type == "host_action":
                if not sender.is_host:
                    await self.send_json(
                        sender.websocket,
                        {"type": "error", "message": "Host privileges required."},
                    )
                    return
                action = data.get("action")
                target_id = data.get("target_id")

                if action == "toggle_lock":
                    db_room.is_locked = bool(data.get("is_locked", not db_room.is_locked))
                    db.commit()
                    await self.broadcast(
                        room_code,
                        {"type": "room_settings", "is_locked": db_room.is_locked},
                    )
                elif action == "toggle_host_controls":
                    db_room.host_only_controls = bool(
                        data.get("host_only_controls", not db_room.host_only_controls)
                    )
                    db.commit()
                    await self.broadcast(
                        room_code,
                        {
                            "type": "room_settings",
                            "host_only_controls": db_room.host_only_controls,
                        },
                    )
                elif action == "set_transport":
                    mode = str(data.get("transport_mode", "auto"))
                    if mode in ("auto", "p2p", "sfu"):
                        db_room.transport_mode = mode
                        db.commit()
                        await self.broadcast(
                            room_code,
                            {
                                "type": "room_settings",
                                "transport_mode": mode,
                                "active_topology": self.recommend_topology(room_code, mode),
                            },
                        )
                elif action == "mute_participant" and target_id:
                    member = self.rooms.get(room_code, {}).get(target_id)
                    if member:
                        member.is_muted = True
                        await self.send_to(
                            room_code,
                            target_id,
                            {"type": "force_mute", "by": sender.name},
                        )
                        await self.broadcast(
                            room_code,
                            {
                                "type": "participants_updated",
                                "participants": self.list_participants(room_code),
                            },
                        )
                elif action == "kick_participant" and target_id and target_id != sender.participant_id:
                    target = self.rooms.get(room_code, {}).get(target_id)
                    if target:
                        await self.send_json(
                            target.websocket,
                            {"type": "kicked", "by": sender.name},
                        )
                        try:
                            await target.websocket.close(code=4003, reason="Removed by host")
                        except Exception:
                            pass
                        await self.leave(room_code, target_id)
                elif action == "promote_host" and target_id:
                    target = self.rooms.get(room_code, {}).get(target_id)
                    if target:
                        sender.is_host = False
                        target.is_host = True
                        db_room.host_id = target.participant_id
                        db_room.host_name = target.name
                        db.commit()
                        await self.broadcast(
                            room_code,
                            {
                                "type": "host_changed",
                                "host_id": target.participant_id,
                                "host_name": target.name,
                                "participants": self.list_participants(room_code),
                            },
                        )


hub = RoomHub()

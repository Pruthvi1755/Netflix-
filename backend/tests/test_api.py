import io
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.media import srt_to_vtt


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health_and_config(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["app"] == "AFTERDARK"
    assert "database" in body
    assert "ffmpeg" in body

    cfg = client.get("/api/config")
    assert cfg.status_code == 200
    cfg_body = cfg.json()
    assert len(cfg_body["presets"]) == 5
    preset_ids = [p["id"] for p in cfg_body["presets"]]
    assert preset_ids == ["data_saver", "balanced", "cinema_eco", "cinema_hd", "cinema_ultra"]
    assert cfg_body["audio_codec"] == "opus"


def test_library_crud_and_filters(client):
    # Seeded movies should exist
    res = client.get("/api/movies")
    assert res.status_code == 200
    movies = res.json()
    assert len(movies) >= 4

    # Create a custom movie URL entry
    created = client.post(
        "/api/movies",
        json={
            "title": "Test Midnight Film",
            "description": "Authorized test clip",
            "year": 2025,
            "genres": "Noir, Test",
            "source_type": "url",
            "video_url": "https://example.com/test.mp4",
        },
    )
    assert created.status_code == 201
    movie_id = created.json()["id"]

    # Search filter
    search = client.get("/api/movies?q=Test Midnight")
    assert search.status_code == 200
    assert any(m["id"] == movie_id for m in search.json())

    # Toggle favourite
    fav = client.patch(f"/api/movies/{movie_id}", json={"is_favourite": True})
    assert fav.status_code == 200
    assert fav.json()["is_favourite"] is True

    # Progress & continue watching
    prog = client.post(
        f"/api/movies/{movie_id}/progress",
        json={"position_seconds": 120, "duration_seconds": 600, "watched_delta_seconds": 15},
    )
    assert prog.status_code == 200
    assert prog.json()["watch_position_seconds"] == 120

    cw = client.get("/api/movies?continue_watching=true")
    assert cw.status_code == 200
    assert any(m["id"] == movie_id for m in cw.json())

    # Upload SRT subtitle -> auto converted to WebVTT
    srt_bytes = b"1\n00:00:01,000 --> 00:00:04,500\nWelcome to AFTERDARK.\n"
    sub = client.post(
        f"/api/movies/{movie_id}/subtitles",
        files={"file": ("test.srt", io.BytesIO(srt_bytes), "text/plain")},
        data={"label": "English Test", "language": "en", "is_default": "true"},
    )
    assert sub.status_code == 201
    assert sub.json()["url"].endswith(".vtt")

    # Playlist flow
    pl = client.post("/api/playlists", json={"name": "QA List", "description": "Temp"}).json()
    added = client.post(f"/api/playlists/{pl['id']}/movies/{movie_id}")
    assert added.status_code == 200
    assert movie_id in added.json()["movie_ids"]
    client.delete(f"/api/playlists/{pl['id']}")

    # Delete movie
    deleted = client.delete(f"/api/movies/{movie_id}")
    assert deleted.status_code == 204


def test_srt_to_vtt_conversion():
    sample = "1\n00:01:02,345 --> 00:01:05,678\nQuiet night in the theatre.\n"
    vtt = srt_to_vtt(sample)
    assert vtt.startswith("WEBVTT")
    assert "00:01:02.345 --> 00:01:05.678" in vtt


def test_room_and_websocket_signaling(client):
    room_res = client.post(
        "/api/rooms",
        json={"name": "Screening QA", "host_name": "Alice", "preset_id": "cinema_eco"},
    )
    assert room_res.status_code == 201
    room = room_res.json()
    code = room["code"]
    host_id = room["host_id"]

    with client.websocket_connect(f"/ws/rooms/{code}?participant_id={host_id}&name=Alice") as ws1:
        snap1 = ws1.receive_json()
        assert snap1["type"] == "room_snapshot"
        assert snap1["is_host"] is True
        assert snap1["room"]["active_topology"] == "p2p"

        # consume system join message
        sys1 = ws1.receive_json()
        assert sys1["type"] == "chat_message"

        with client.websocket_connect(f"/ws/rooms/{code}?participant_id=peer2&name=Bob") as ws2:
            snap2 = ws2.receive_json()
            assert snap2["type"] == "room_snapshot"
            assert snap2["is_host"] is False
            assert len(snap2["participants"]) == 2
            assert snap2["room"]["active_topology"] == "p2p"

            joined = ws1.receive_json()
            assert joined["type"] == "participant_joined"
            # drain join system messages
            ws1.receive_json()
            ws2.receive_json()

            # Sync playback broadcast from host -> peer2
            ws1.send_json(
                {
                    "type": "sync_playback",
                    "action": "play",
                    "position": 42.5,
                    "is_playing": True,
                    "playback_rate": 1.0,
                }
            )
            sync_msg = ws2.receive_json()
            assert sync_msg["type"] == "sync_playback"
            assert sync_msg["position"] == 42.5
            assert sync_msg["is_playing"] is True

            # Real-time chat
            ws2.send_json({"type": "chat", "content": "Audio sounds crisp!"})
            chat1 = ws1.receive_json()
            chat2 = ws2.receive_json()
            assert chat1["message"]["content"] == "Audio sounds crisp!"
            assert chat2["message"]["content"] == "Audio sounds crisp!"

            # P2P WebRTC offer relay
            ws1.send_json(
                {
                    "type": "webrtc_offer",
                    "target_id": "peer2",
                    "sdp": {"type": "offer", "sdp": "v=0-fake-signal-test"},
                }
            )
            offer = ws2.receive_json()
            assert offer["type"] == "webrtc_offer"
            assert offer["from_id"] == host_id
            assert offer["sdp"]["sdp"] == "v=0-fake-signal-test"

            # Topology switches to SFU automatically at 3 participants
            with client.websocket_connect(f"/ws/rooms/{code}?participant_id=peer3&name=Cara") as ws3:
                snap3 = ws3.receive_json()
                assert snap3["room"]["active_topology"] == "sfu"

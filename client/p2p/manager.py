"""
P2P Manager - bridges P2PClient with FastAPI backend.
Thread-safe singleton that manages the P2P client lifecycle.
"""
from __future__ import annotations
import logging
import threading
from typing import Optional

from .peer import P2PClient
from .protocol import PeerInfo
from .stun import NAT_LABELS
from .config import Config

log = logging.getLogger(__name__)


class P2PManager:
    """Thread-safe manager wrapping P2PClient for FastAPI integration."""

    def __init__(self) -> None:
        self._client: Optional[P2PClient] = None
        self._lock = threading.Lock()

    @property
    def is_running(self) -> bool:
        with self._lock:
            return self._client is not None and self._client.running

    @property
    def status(self) -> dict:
        with self._lock:
            if not self._client or not self._client.running:
                return {"running": False}
            c = self._client
            cp = c.connected_peer
            return {
                "running": True,
                "peer_id": c.peer_id or "",
                "registered": c.registered,
                "connected": cp is not None,
                "connected_peer_id": cp.peer_id if cp else None,
                "connected_addr": (
                    f"{cp.public_addr[0]}:{cp.public_addr[1]}" if cp else None
                ),
                "nat_type": NAT_LABELS.get(c.nat_result.nat_type, "unknown")
                if c.nat_result else "unknown",
            }

    def start(self, server_host: str, server_port: int = 8110,
              peer_id: Optional[str] = None) -> dict:
        with self._lock:
            if self._client and self._client.running:
                return {"success": False, "message": "P2P 客户端已在运行"}

            cfg = Config()
            cfg.SERVER_PORT = server_port

            client = P2PClient(server_host, server_port, peer_id, config=cfg)
            ok = client.start()
            if ok:
                self._client = client
                return {
                    "success": True,
                    "peer_id": client.peer_id,
                    "nat_type": NAT_LABELS.get(
                        client.nat_result.nat_type, "unknown"
                    ),
                }
            else:
                return {"success": False, "message": "P2P 客户端启动失败"}

    def stop(self) -> dict:
        with self._lock:
            if self._client:
                self._client.stop()
                self._client = None
            return {"success": True}

    def get_peers(self) -> list[dict]:
        with self._lock:
            if not self._client or not self._client.running:
                return []
            cli = self._client
        peers = cli.get_peer_list()
        return [p.to_dict() for p in peers]

    def connect(self, target_id: str) -> dict:
        with self._lock:
            if not self._client or not self._client.running:
                return {"success": False, "message": "P2P 客户端未运行"}
            cli = self._client
        ok = cli.connect(target_id)
        return {"success": ok, "peer_id": target_id}

    def disconnect(self) -> dict:
        with self._lock:
            if self._client:
                self._client.disconnect()
            return {"success": True}

    def request_screen(self, start: bool = True) -> dict:
        with self._lock:
            if not self._client or not self._client.connected_peer:
                return {"success": False, "message": "未连接 P2P 节点"}
            target_id = self._client.connected_peer.peer_id
            self._client.send_screen_request(target_id, start=start)
            return {"success": True}

    def get_latest_frame(self) -> Optional[dict]:
        with self._lock:
            if not self._client:
                return None
            return self._client.get_latest_frame_data()

    def send_input(self, event_type: str, x: int = 0, y: int = 0,
                   button: str = "", key: str = "") -> dict:
        with self._lock:
            if not self._client or not self._client.connected_peer:
                return {"success": False, "message": "未连接 P2P 节点"}
            self._client.send_input_event(
                self._client.connected_peer.peer_id,
                event_type, x=x, y=y, button=button, key=key,
            )
            return {"success": True}

    def get_inbox(self) -> list[str]:
        with self._lock:
            if not self._client or not self._client.running:
                return []
        return self._client.pop_inbox()

    def send_message(self, text: str, relay: bool = False) -> dict:
        with self._lock:
            client = self._client
            if not client or not client.running:
                return {"success": False, "message": "P2P 客户端未运行"}
        ok = client.send_message(text, relay=relay)
        return {"success": ok}


# Global singleton
p2p_manager = P2PManager()

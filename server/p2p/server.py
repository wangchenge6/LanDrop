"""P2P NAT Traversal - Signaling Server (UDP)"""
from __future__ import annotations
import json
import logging
import socket
import threading
import time
from typing import Optional

from .config import Config
from .protocol import (
    PeerInfo,
    REGISTER, REGISTERED, UNREGISTER,
    PEER_LIST, PEER_LIST_RESP,
    CONNECT, CONNECT_INFO,
    STUN_REFLECT, STUN_RESPONSE,
    NAT_CHANGE_PORT, NAT_RESULT,
    HEARTBEAT, HEARTBEAT_ACK,
    RELAY, MSG,
    QUIT, ERROR, OK,
    SCREEN_FRAME, INPUT_EVENT,
    make_msg, parse_msg,
    make_peer_list_payload,
)

log = logging.getLogger(__name__)


class SignalingServer:
    def __init__(self, config: Config | None = None) -> None:
        self.config = config or Config()
        self.sock: socket.socket | None = None
        self.running = False
        self.peers: dict[str, PeerInfo] = {}
        self._lock = threading.Lock()
        self._pending_punches: dict[str, float] = {}

    def start(self) -> None:
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF,
                             self.config.UDP_RECV_BUF_SIZE)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF,
                             self.config.UDP_SEND_BUF_SIZE)
        self.sock.bind((self.config.SERVER_HOST, self.config.SERVER_PORT))
        self.running = True
        log.info("Signaling server listening on %s:%d",
                 self.config.SERVER_HOST, self.config.SERVER_PORT)
        threading.Thread(target=self._cleanup_loop, daemon=True).start()
        try:
            self._serve()
        except KeyboardInterrupt:
            log.info("Server shutting down (Ctrl+C)...")
        finally:
            self.running = False
            if self.sock:
                self.sock.close()

    def stop(self) -> None:
        self.running = False

    def _serve(self) -> None:
        while self.running:
            try:
                data, addr = self.sock.recvfrom(self.config.MAX_DATAGRAM_SIZE)
            except (OSError, ValueError):
                if self.running:
                    log.exception("recvfrom error")
                continue
            try:
                cmd, args = parse_msg(data)
            except Exception as exc:
                log.warning("Failed to parse message from %s: %s", addr, exc)
                self._sendto(ERROR, addr, "malformed_message")
                continue
            handler = getattr(self, f"_handle_{cmd.lower()}", None)
            if handler:
                try:
                    handler(addr, *args)
                except Exception as exc:
                    log.exception("Handler for %s from %s failed: %s", cmd, addr, exc)
                    self._sendto(ERROR, addr, f"internal_error:{exc}")
            else:
                log.debug("Unknown command '%s' from %s", cmd, addr)
                self._sendto(ERROR, addr, f"unknown_command:{cmd}")

    def _handle_register(self, addr: tuple[str, int], peer_id: Optional[str] = None,
                           local_ip: Optional[str] = None, local_port: Optional[str] = None) -> None:
        if not peer_id or peer_id.strip() == "":
            peer_id = f"peer_{addr[0]}_{addr[1]}"
        now = time.time()
        local_addr = (local_ip, int(local_port)) if local_ip and local_port else addr
        info = PeerInfo(
            peer_id=peer_id,
            public_addr=addr,
            local_addr=local_addr,
            first_seen=now,
            last_seen=now,
        )
        with self._lock:
            old = self.peers.get(peer_id)
            if old:
                if old.public_addr != addr:
                    log.info("Peer '%s' re-registered from %s (was %s) - overwritten",
                             peer_id, addr, old.public_addr)
                else:
                    log.info("Peer '%s' refreshed registration from %s - updated",
                             peer_id, addr)
            self.peers[peer_id] = info
        log.info("Peer registered: %s @ %s:%d", peer_id, addr[0], addr[1])
        self._sendto(REGISTERED, addr, addr[0], str(addr[1]), peer_id)

    def _handle_unregister(self, addr: tuple[str, int], peer_id: Optional[str] = None) -> None:
        with self._lock:
            to_remove = [pid for pid, info in self.peers.items() if info.public_addr == addr]
            for pid in to_remove:
                del self.peers[pid]
                log.info("Peer unregistered: %s", pid)
        self._sendto(OK, addr)

    def _handle_peer_list(self, addr: tuple[str, int]) -> None:
        with self._lock:
            peers_copy = list(self.peers.values())
        payload = make_peer_list_payload(peers_copy)
        self._sendto(PEER_LIST_RESP, addr, payload)

    def _handle_connect(self, addr: tuple[str, int], target_id: str) -> None:
        with self._lock:
            requester = self._find_peer_by_addr(addr)
            target = self.peers.get(target_id)
        if requester is None:
            self._sendto(ERROR, addr, "not_registered")
            return
        if target is None:
            self._sendto(ERROR, addr, f"peer_not_found:{target_id}")
            return
        self._sendto(
            CONNECT_INFO, target.public_addr,
            requester.peer_id,
            requester.public_addr[0], str(requester.public_addr[1]),
            requester.local_addr[0], str(requester.local_addr[1]),
        )
        self._sendto(
            CONNECT_INFO, addr,
            target.peer_id,
            target.public_addr[0], str(target.public_addr[1]),
            target.local_addr[0], str(target.local_addr[1]),
        )
        log.info("=== P2P hole punching ===")
        log.info("Requester: %s @ %s:%d (local %s:%d)", 
                 requester.peer_id, 
                 requester.public_addr[0], requester.public_addr[1],
                 requester.local_addr[0], requester.local_addr[1])
        log.info("Target:    %s @ %s:%d (local %s:%d)", 
                 target_id,
                 target.public_addr[0], target.public_addr[1],
                 target.local_addr[0], target.local_addr[1])
        log.info("Exchanged connect info -> both peers should now punch")

    def _handle_stun_reflect(self, addr: tuple[str, int], seq: str) -> None:
        seq_int = int(seq) if seq.isdigit() else 0
        self._sendto(STUN_RESPONSE, addr, addr[0], str(addr[1]), str(seq_int))

    def _handle_nat_change_port(self, addr: tuple[str, int], seq: str) -> None:
        if not self.sock:
            return
        original_port = self.config.SERVER_PORT
        alt_port = original_port + self.config.STUN_CHANGE_PORT_OFFSET
        temp_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        temp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            temp_sock.bind((self.config.SERVER_HOST, alt_port))
        except OSError:
            alt_port = original_port + self.config.STUN_CHANGE_PORT_OFFSET + 1
            try:
                temp_sock.bind((self.config.SERVER_HOST, alt_port))
            except OSError:
                log.warning("Cannot bind alternate port %d for change-port test", alt_port)
                temp_sock.close()
                return
        payload = json.dumps({"change_port_ok": True, "seq": seq, "alt_port": alt_port})
        try:
            temp_sock.sendto(make_msg(NAT_RESULT, payload), addr)
            log.debug("Change-port response sent to %s from port %d", addr, alt_port)
        except OSError:
            log.debug("Change-port send failed")
        finally:
            temp_sock.close()

    def _handle_heartbeat(self, addr: tuple[str, int]) -> None:
        with self._lock:
            peer = self._find_peer_by_addr(addr)
            if peer:
                peer.last_seen = time.time()
            else:
                log.debug("Heartbeat from unregistered peer: %s:%d", addr[0], addr[1])
        self._sendto(HEARTBEAT_ACK, addr)

    def _handle_relay(self, addr: tuple[str, int], target_id: str, *payload_parts: str) -> None:
        with self._lock:
            target = self.peers.get(target_id)
        if target is None:
            self._sendto(ERROR, addr, f"relay_target_not_found:{target_id}")
            return
        payload = ":".join(payload_parts)
        self._sendto(RELAY, target.public_addr, "relayed", payload)
        log.info("Relayed message from %s:%d to %s (%s:%d)", 
                 addr[0], addr[1], target_id, target.public_addr[0], target.public_addr[1])

    def _handle_screen_frame(self, addr: tuple[str, int], *args: str) -> None:
        if not args:
            return
        target_id = args[0]
        with self._lock:
            target = self.peers.get(target_id)
        if target is None:
            return
        self._sendto(SCREEN_FRAME, target.public_addr, *args)

    def _handle_input_event(self, addr: tuple[str, int], *args: str) -> None:
        if not args:
            return
        target_id = args[0]
        with self._lock:
            target = self.peers.get(target_id)
        if target is None:
            return
        self._sendto(INPUT_EVENT, target.public_addr, *args)

    def _handle_msg(self, addr: tuple[str, int], target_id: str, *text_parts: str) -> None:
        with self._lock:
            sender = self._find_peer_by_addr(addr)
            target = self.peers.get(target_id)
        if sender is None:
            self._sendto(ERROR, addr, "not_registered")
            return
        if target is None:
            self._sendto(ERROR, addr, f"target_not_found:{target_id}")
            return
        text = ":".join(text_parts)
        self._sendto(MSG, target.public_addr, sender.peer_id, text)

    def _handle_quit(self, addr: tuple[str, int]) -> None:
        self._handle_unregister(addr)

    def _sendto(self, cmd: str, addr: tuple[str, int], *args: str) -> None:
        if not self.sock:
            return
        try:
            self.sock.sendto(make_msg(cmd, *args), addr)
        except OSError as exc:
            log.debug("sendto(%s) to %s failed: %s", cmd, addr, exc)

    def _find_peer_by_addr(self, addr: tuple[str, int]) -> Optional[PeerInfo]:
        for info in self.peers.values():
            if info.public_addr == addr:
                return info
        return None

    def _cleanup_loop(self) -> None:
        while self.running:
            time.sleep(self.config.SERVER_CLEANUP_INTERVAL)
            now = time.time()
            stale = []
            with self._lock:
                for pid, info in self.peers.items():
                    if now - info.last_seen > self.config.PEER_TIMEOUT:
                        stale.append(pid)
                for pid in stale:
                    del self.peers[pid]
            if stale:
                log.info("Cleaned up %d stale peer(s): %s", len(stale), stale)

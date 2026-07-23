"""
P2P NAT Traversal Testing Tool - Peer Client
=============================================
All-in-one P2P peer: registration, NAT detection, hole punching,
communication, and network quality testing.

Usage:
    python -m p2p_test_tool.run_peer <server_host> [--id PEER_ID]
"""

from __future__ import annotations

import base64
import io
import logging
import queue
import socket
import threading
import time
from collections import defaultdict
from typing import Optional, Callable

from .config import Config
from .protocol import (
    PeerInfo,
    PingStats, ThroughputStats,
    REGISTER, REGISTERED, UNREGISTER,
    PEER_LIST, PEER_LIST_RESP,
    CONNECT, CONNECT_INFO,
    PUNCH, PUNCH_ACK,
    STUN_REFLECT, STUN_RESPONSE,
    HEARTBEAT, HEARTBEAT_ACK,
    PING, PONG,
    THROUGHPUT_START, THROUGHPUT_DATA, THROUGHPUT_DONE,
    RELAY, MSG, DISCONNECT,
    QUIT, ERROR, OK,
    SCREEN_START, SCREEN_STOP, SCREEN_FRAME,
    INPUT_EVENT,
    make_msg, parse_msg,
    make_peer_list_payload, parse_peer_list_payload,
)
from .stun import detect_nat_type, NATResult, NAT_LABELS

log = logging.getLogger(__name__)


class P2PClient:
    """P2P NAT traversal peer with testing capabilities."""

    def __init__(self, server_host: str, server_port: int = 9999,
                 peer_id: Optional[str] = None,
                 config: Config | None = None) -> None:
        self.server_addr = (server_host, server_port)
        self.peer_id = peer_id or ""
        self.config = config or Config()

        self.sock: socket.socket | None = None
        self.running = False
        self.registered = False

        # Connected / punching state
        self.connected_peer: Optional[PeerInfo] = None
        self.relay_mode = False
        self.punch_active = False
        self.punch_token: Optional[str] = None
        self._p2p_hb_stop = threading.Event()

        # Heartbeat
        self._hb_stop = threading.Event()

        # Ping / test state
        self._pending_pings: dict[int, float] = {}       # seq → send_time_ns
        self._ping_stats = PingStats()
        self._ping_lock = threading.Lock()

        # Throughput state
        self._tp_state: dict[str, ThroughputStats] = {}
        self._tp_lock = threading.Lock()

        # Public address assigned by server after registration
        self.public_addr: Optional[tuple[str, int]] = None

        # NAT detection result (cached)
        self.nat_result: Optional[NATResult] = None

        # Received messages (for CLI display)
        self.inbox: list[str] = []
        self._inbox_lock = threading.Lock()

        # Callback for incoming messages
        self.on_message: Optional[callable] = None
        self.on_connect: Optional[callable] = None
        self.on_disconnect: Optional[callable] = None

        # Thread reference for join
        self._recv_thread: Optional[threading.Thread] = None

        # Peer list response (set by recv loop, read by get_peer_list)
        self._peer_list_result: Optional[list[PeerInfo]] = None
        self._peer_list_event = threading.Event()

        # Connect / punch state (set by recv loop, read by connect())
        self._connect_info_result: Optional[PeerInfo] = None
        self._connect_info_event = threading.Event()
        self._punch_key: Optional[str] = None
        self._punch_confirmed_event = threading.Event()

        # Registration state (set by recv loop, read by _register)
        self._register_result: Optional[tuple[str, str, str]] = None  # (ip, port, peer_id)
        self._register_event = threading.Event()

        # Screen capture state (screencast sender)
        self._screencasting = False
        self._screencast_fps = 1.0
        self._screencast_target: Optional[str] = None
        self._screencast_thread: Optional[threading.Thread] = None

        # Screen receive state (viewer receiver)
        self._screen_frame_queue: queue.Queue = queue.Queue(maxsize=5)
        self._screen_assembler: dict[int, dict[int, tuple[int, int, bytes]]] = {}
        self._screen_frame_id = 0
        self._screen_lock = threading.Lock()

        # Callback for new screen frame (called from recv loop)
        self.on_screen_frame: Optional[Callable] = None

        # Latest complete frame data for API polling
        self._latest_frame_lock = threading.Lock()
        self._latest_frame_data: Optional[dict] = None
        self._frame_counter = 0

    # ── Public API ─────────────────────────────────────────────────────────

    def start(self) -> bool:
        """Create socket, register with server, detect NAT.

        Returns True on success.
        """
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF,
                             self.config.UDP_RECV_BUF_SIZE)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF,
                             self.config.UDP_SEND_BUF_SIZE)
        self.sock.bind((self.config.CLIENT_BIND_HOST, self.config.CLIENT_BIND_PORT))

        log.info("P2P Client starting (local: %s:%d)",
                 *self.sock.getsockname()[:2])

        self.running = True
        self._recv_thread = threading.Thread(target=self._recv_loop, daemon=True)
        self._recv_thread.start()

        # Register with server
        if not self._register():
            log.error("Failed to register with server at %s:%d",
                      *self.server_addr)
            self.running = False
            return False

        # Detect NAT type
        self.nat_result = detect_nat_type(self.sock, self.server_addr, self.config)
        log.info("NAT type: %s", NAT_LABELS.get(self.nat_result.nat_type, "unknown"))

        # Start heartbeat
        self._start_heartbeat()

        log.info("Client ready (ID: %s)", self.peer_id)
        return True

    def stop(self) -> None:
        """Gracefully shut down."""
        self.running = False
        self._hb_stop.set()
        self._screencasting = False
        if self.sock:
            try:
                self.sock.sendto(make_msg(QUIT), self.server_addr)
            except OSError:
                pass
            self.sock.close()
            self.sock = None
        log.info("Client stopped")

    # ── Peer operations ───────────────────────────────────────────────────

    def get_peer_list(self) -> list[PeerInfo]:
        """Request the list of registered peers from the server."""
        if not self.sock:
            return []
        self._peer_list_result = None
        self._peer_list_event.clear()
        self.sock.sendto(make_msg(PEER_LIST), self.server_addr)

        # Wait for recv loop to populate _peer_list_result
        if self._peer_list_event.wait(timeout=3.0):
            return self._peer_list_result or []
        log.warning("PEER_LIST request timed out")
        return []

    def connect(self, target_id: str) -> bool:
        """Initiate P2P connection to another peer.

        Three-phase hole punching:
          Phase 1 (3s) - Try LAN/local addresses first (same-LAN fast path)
          Phase 2 (9s) - Try all addresses (public + local)
          Phase 3       - Fall back to relay via signaling server

        Returns True if any channel (P2P or relay) was established.
        """
        if not self.sock or not self.registered:
            log.error("Not registered")
            return False

        if self.connected_peer:
            log.info("Already connected to %s, disconnecting first",
                     self.connected_peer.peer_id)
            self.disconnect()

        # Symmetric token for bidirectional matching
        ids = sorted([self.peer_id, target_id])
        self.punch_token = f"{ids[0]}<->{ids[1]}"
        self._punch_key = self.punch_token
        self.punch_active = True

        log.info("Connecting to '%s' (token=%s)...", target_id, self.punch_token)

        # Reset connect-info state
        self._connect_info_result = None
        self._connect_info_event.clear()

        # Ask server to exchange addresses
        self.sock.sendto(make_msg(CONNECT, target_id), self.server_addr)

        # Wait for CONNECT_INFO via background thread
        if not self._connect_info_event.wait(timeout=self.config.PUNCH_CONFIRM_TIMEOUT):
            log.error("Timeout waiting for peer info from server")
            self.punch_active = False
            self._punch_key = None
            return False

        target_info = self._connect_info_result
        if not target_info:
            log.error("Could not get info for peer '%s'", target_id)
            self.punch_active = False
            self._punch_key = None
            return False

        log.info("Target peer: %s @ %s:%d (local %s:%d)",
                 target_info.peer_id, *target_info.public_addr,
                 *target_info.local_addr)

        public_addr = target_info.public_addr
        local_addr = target_info.local_addr

        # Detect same-LAN: both peers behind same NAT -> same public IP
        same_lan = (self.public_addr is not None
                    and self.public_addr[0] == public_addr[0])

        # Phase 1: LAN-only punching (3s, 50 packets)
        self._punch_confirmed_event.clear()
        start = time.time()
        punch_count = 0
        phase1_timeout = 3.0

        if local_addr != public_addr or same_lan:
            lan_targets = [local_addr]
            log.info("Phase 1: LAN punching -> %s:%d ...", *local_addr)
            while (punch_count < 50
                   and time.time() - start < phase1_timeout
                   and not self._punch_confirmed_event.is_set()):
                for addr in lan_targets:
                    try:
                        self.sock.sendto(make_msg(PUNCH, self.punch_token), addr)
                    except OSError:
                        continue
                punch_count += 1
                if self._punch_confirmed_event.wait(timeout=self.config.PUNCH_INTERVAL):
                    break
        else:
            log.info("Phase 1: skipped (no distinct local addr)")

        # Phase 2: Full punching (public + local, up to 12s)
        if not self._punch_confirmed_event.is_set():
            all_targets = set()
            if public_addr:
                all_targets.add(public_addr)
            if local_addr and local_addr != public_addr:
                all_targets.add(local_addr)

            elapsed = time.time() - start
            remaining = max(2.0, self.config.PUNCH_CONFIRM_TIMEOUT - elapsed)
            phase2_start = time.time()
            log.info("Phase 2: full punching -> %s (%.1fs remaining)",
                     [f"{a[0]}:{a[1]}" for a in all_targets], remaining)

            while (punch_count < self.config.PUNCH_MAX_PACKETS
                   and time.time() - phase2_start < remaining
                   and not self._punch_confirmed_event.is_set()):
                for addr in all_targets:
                    try:
                        self.sock.sendto(make_msg(PUNCH, self.punch_token), addr)
                    except OSError:
                        continue
                punch_count += 1
                if self._punch_confirmed_event.wait(timeout=self.config.PUNCH_INTERVAL):
                    break

        self.punch_active = False
        self._punch_key = None

        # Post-punch: confirm or relay
        if self._punch_confirmed_event.is_set():
            self.connected_peer = target_info
            self.relay_mode = False
            self._start_peer_heartbeat()
            log.info("P2P connection established with '%s'!", target_id)
            if self.on_connect:
                self.on_connect(target_info)
            return True

        # Phase 3: Relay fallback
        log.warning("Punch failed after %d packets (%.1fs), trying relay...",
                    punch_count, time.time() - start)
        self.connected_peer = PeerInfo(
            peer_id=target_id,
            public_addr=self.server_addr,
            local_addr=self.server_addr,
        )
        self.relay_mode = True
        self._start_peer_heartbeat()
        log.info("Relay mode established with '%s' via server", target_id)
        if self.on_connect:
            self.on_connect(self.connected_peer)
        return True

    def disconnect(self) -> None:
        """Disconnect from current peer."""
        self._p2p_hb_stop.set()
        if self.connected_peer and self.sock:
            try:
                self.sock.sendto(
                    make_msg(DISCONNECT, self.connected_peer.peer_id),
                    self.connected_peer.public_addr,
                )
            except OSError:
                pass
        if self.on_disconnect and self.connected_peer:
            self.on_disconnect(self.connected_peer)
        self.connected_peer = None
        self.relay_mode = False

    # ── Remote Desktop: Screen capture sender ────────────────────────────

    def start_screencast(self, target_id: str, fps: float = 1.0) -> bool:
        """Start capturing and sending screen frames to *target_id*."""
        if self._screencasting:
            log.info("Screencast already running")
            return True
        if not self.sock:
            return False
        self._screencasting = True
        self._screencast_fps = max(0.2, min(fps, 10.0))
        self._screencast_target = target_id
        self._screencast_thread = threading.Thread(
            target=self._screencast_loop, daemon=True
        )
        self._screencast_thread.start()
        log.info("Screencast started → %s @ %.1f fps", target_id, self._screencast_fps)
        return True

    def stop_screencast(self) -> None:
        """Stop screencast."""
        self._screencasting = False
        self._screencast_target = None
        log.info("Screencast stopped")

    def _screencast_loop(self) -> None:
        """Background thread: capture screen, JPEG compress, fragment, send."""
        cam = None
        try:
            import dxcam
            cam = dxcam.create(output_idx=0)
            # Test capture
            test = cam.grab()
            if test is None:
                raise RuntimeError("dxcam grab returned None")
            log.info("Screencast using dxcam (DXGI)")
        except Exception:
            log.warning("dxcam not available, falling back to PIL.ImageGrab")
            try:
                from PIL import ImageGrab
            except ImportError:
                log.error("Pillow not installed – cannot screencast")
                self._screencasting = False
                return

        from PIL import Image
        target = self._screencast_target
        frame_id = 0
        quality = 25

        try:
            while self._screencasting and self.running and self.sock:
                try:
                    if cam:
                        frame = cam.grab()
                        if frame is not None:
                            img = Image.fromarray(frame[:, :, ::-1])  # BGR -> RGB
                        else:
                            time.sleep(1.0 / self._screencast_fps)
                            continue
                    else:
                        img = ImageGrab.grab()
                    if not img:
                        time.sleep(1.0 / self._screencast_fps)
                        continue
                except Exception as exc:
                    log.warning("Screen capture error: %s", exc)
                    time.sleep(1.0 / self._screencast_fps)
                    continue

                # Keep original resolution (cap at 1920 wide for very large screens)
                if img.width > 1920:
                    ratio = 1920 / img.width
                    img = img.resize((1920, int(img.height * ratio)), Image.LANCZOS)

                # JPEG compress → bytes (fixed quality, let fragmentation handle size)
                jpeg_bytes = io.BytesIO()
                quality = 25
                img.save(jpeg_bytes, format="JPEG", quality=quality, optimize=True)
                jpeg_bytes = jpeg_bytes.getvalue()
                width, height = img.size

                # Base64 encode
                b64 = base64.b64encode(jpeg_bytes).decode("ascii")

                # Fragment and send (one chunk ≈ one UDP packet)
                chunk_size = 1400  # base64 chars per fragment, near max UDP payload
                total = (len(b64) + chunk_size - 1) // chunk_size
                frag_id = frame_id & 0x7FFFFFFF

                for i in range(total):
                    chunk = b64[i * chunk_size : (i + 1) * chunk_size]
                    addr = (self.connected_peer.public_addr
                            if self.connected_peer else self.server_addr)
                    try:
                        self.sock.sendto(
                            make_msg(SCREEN_FRAME, target,
                                     str(frag_id), str(i), str(total),
                                     str(width), str(height), chunk),
                            addr,
                        )
                    except OSError:
                        break

                frame_id += 1
                time.sleep(1.0 / self._screencast_fps)
        finally:
            if cam:
                try:
                    cam.stop()
                    cam.release()
                except Exception:
                    pass

    # ── Peer heartbeat (keep-alive) ────────────────────────────────────

    def _start_peer_heartbeat(self) -> None:
        """Start background thread to send periodic heartbeats to connected peer."""
        self._p2p_hb_stop.clear()
        t = threading.Thread(target=self._peer_heartbeat_loop, daemon=True)
        t.start()

    def _peer_heartbeat_loop(self) -> None:
        """Send heartbeat to connected peer every 10 seconds."""
        while self.running and not self._p2p_hb_stop.is_set():
            time.sleep(10.0)
            peer = self.connected_peer
            if not peer or not self.sock:
                continue
            try:
                if self.relay_mode:
                    self.sock.sendto(make_msg(HEARTBEAT), self.server_addr)
                else:
                    self.sock.sendto(make_msg(HEARTBEAT), peer.public_addr)
            except OSError:
                log.debug("Peer heartbeat send failed")

    # ── Remote Desktop: Input sender ────────────────────────────────────

    def send_input_event(self, target_id: str,
                         event_type: str, *,
                         x: int = 0, y: int = 0,
                         button: str = "",
                         key: str = "") -> None:
        """Send a mouse/keyboard input event via P2P channel."""
        if not self.sock:
            return
        addr = (self.connected_peer.public_addr
                if self.connected_peer else self.server_addr)
        try:
            self.sock.sendto(
                make_msg(INPUT_EVENT, target_id,
                         event_type, str(x), str(y), button, key),
                addr,
            )
        except OSError:
            log.debug("Failed to send input event")

    # ── Latest frame polling ──────────────────────────────────────────────

    def get_latest_frame_data(self) -> Optional[dict]:
        """Returns the latest complete screen frame as {b64, w, h, frame_id} or None."""
        with self._latest_frame_lock:
            if self._latest_frame_data:
                return dict(self._latest_frame_data)
            return None

    # ── Screen request ─────────────────────────────────────────────────

    def send_screen_request(self, target_id: str, start: bool = True) -> None:
        """Request remote peer to start/stop sending screen."""
        if not self.sock:
            return
        addr = (self.connected_peer.public_addr
                if self.connected_peer else self.server_addr)
        cmd = SCREEN_START if start else SCREEN_STOP
        try:
            self.sock.sendto(make_msg(cmd, target_id), addr)
        except OSError:
            log.debug("Failed to send screen request")

    # ── Testing: Ping / RTT ───────────────────────────────────────────────

    def ping(self, count: Optional[int] = None,
             interval: Optional[float] = None) -> PingStats:
        """Run a ping test against the connected peer.

        Returns PingStats with results.
        """
        if not self.connected_peer or not self.sock:
            log.error("Not connected to any peer")
            return PingStats()

        count = count or self.config.PING_COUNT_DEFAULT
        interval = interval or self.config.PING_INTERVAL
        stats = PingStats()
        target = self.connected_peer.public_addr

        log.info("Pinging %s (%d packets)…", self.connected_peer.peer_id, count)

        with self._ping_lock:
            self._pending_pings.clear()

        for seq in range(1, count + 1):
            if not self.running or not self.connected_peer:
                break

            ts = time.time_ns()
            try:
                self.sock.sendto(
                    make_msg(PING, str(seq), str(ts)),
                    target,
                )
            except OSError:
                log.warning("Ping #%d send failed", seq)
                continue

            with self._ping_lock:
                self._pending_pings[seq] = ts
            stats.sent += 1

            # Wait for pong
            self.sock.settimeout(self.config.PING_TIMEOUT)
            try:
                while True:
                    data, raddr = self.sock.recvfrom(4096)
                    cmd, args = parse_msg(data)
                    if cmd == PONG and len(args) >= 2:
                        try:
                            pong_seq = int(args[0])
                            orig_ts = int(args[1])
                        except ValueError:
                            continue

                        with self._ping_lock:
                            send_ts = self._pending_pings.pop(pong_seq, None)

                        if send_ts is not None:
                            now = time.time_ns()
                            rtt_ns = now - orig_ts
                            rtt_ms = rtt_ns / 1_000_000.0
                            stats.received += 1
                            stats.record_rtt(rtt_ms)
                            log.info("  pong #%d: rtt=%.1fms", pong_seq, rtt_ms)
                            break
                    else:
                        self._dispatch(cmd, data, raddr)
            except socket.timeout:
                stats.lost += 1
                log.info("  ping #%d: timeout", seq)
            except OSError:
                break
            finally:
                self.sock.settimeout(None)

            if seq < count:
                time.sleep(interval)

        return stats

    # ── Testing: Throughput ───────────────────────────────────────────────

    def throughput_test(self, packet_count: Optional[int] = None,
                        payload_size: Optional[int] = None) -> Optional[ThroughputStats]:
        """Run a throughput test against the connected peer.

        Sends *packet_count* UDP packets of *payload_size* bytes each
        and measures how many arrive.

        Returns ThroughputStats or None on failure.
        """
        if not self.connected_peer or not self.sock:
            log.error("Not connected to any peer")
            return None

        packet_count = packet_count or self.config.THROUGHPUT_PACKET_COUNT
        payload_size = min(
            payload_size or self.config.THROUGHPUT_PAYLOAD_SIZE,
            self.config.MAX_DATAGRAM_SIZE - 128,  # leave room for protocol header
        )
        burst_id = f"tp_{int(time.time())}_{self.peer_id}"
        target = self.connected_peer.public_addr

        stats = ThroughputStats(
            burst_id=burst_id,
            packet_count=packet_count,
            payload_size=payload_size,
            start_time=time.time(),
        )

        log.info("Throughput test: %d packets of %d bytes → %s",
                 packet_count, payload_size, self.connected_peer.peer_id)

        # Create payload data
        payload_body = "x" * payload_size

        # Send start marker
        try:
            self.sock.sendto(
                make_msg(THROUGHPUT_START, burst_id,
                         str(packet_count), str(payload_size)),
                target,
            )
        except OSError:
            log.error("Failed to send throughput start marker")
            return None

        with self._tp_lock:
            self._tp_state[burst_id] = stats

        # Send packets
        for seq in range(1, packet_count + 1):
            if not self.running or not self.connected_peer:
                break
            try:
                self.sock.sendto(
                    make_msg(THROUGHPUT_DATA, burst_id,
                             str(seq), payload_body),
                    target,
                )
                stats.data_sent_bytes += len(payload_body) + len(burst_id) + 20
            except OSError:
                log.warning("Throughput packet #%d send failed", seq)
                continue

        # Send done marker
        try:
            self.sock.sendto(
                make_msg(THROUGHPUT_DONE, burst_id,
                         str(stats.received_count), str(stats.received_count)),
                target,
            )
        except OSError:
            pass

        # Wait briefly for any remaining THROUGHPUT_DONE from peer
        self.sock.settimeout(self.config.THROUGHPUT_TIMEOUT)
        try:
            while True:
                data, raddr = self.sock.recvfrom(4096)
                cmd, args = parse_msg(data)
                if cmd == THROUGHPUT_DONE and args:
                    peer_burst_id = args[0]
                    if peer_burst_id == burst_id:
                        try:
                            stats.received_count += int(args[1])
                        except (ValueError, IndexError):
                            pass
                        stats.end_time = time.time()
                        log.info("Throughput test complete: %s", stats.summary())
                        break
                else:
                    self._dispatch(cmd, data, raddr)
        except socket.timeout:
            log.warning("Throughput test timed out waiting for completion")
            stats.end_time = time.time()
        except OSError:
            pass
        finally:
            self.sock.settimeout(None)
            with self._tp_lock:
                self._tp_state.pop(burst_id, None)

        return stats

    # ── Messaging ─────────────────────────────────────────────────────────

    def send_message(self, text: str,
                     target: Optional[PeerInfo] = None,
                     relay: bool = False,
                     relay_target_id: Optional[str] = None) -> bool:
        """Send a chat message.

        If *relay* is True, the message is relayed through the server.
        Otherwise it is sent directly via P2P.

        *relay_target_id* can be specified to relay without a P2P connection.

        Returns True on success.
        """
        # Relay with explicit target ID (no P2P connection needed)
        if relay and relay_target_id and self.sock:
            try:
                self.sock.sendto(
                    make_msg(RELAY, relay_target_id, text),
                    self.server_addr,
                )
                return True
            except OSError:
                log.error("Failed to relay message")
                return False

        tgt = target or self.connected_peer
        if not tgt or not self.sock:
            log.error("No target peer")
            return False

        try:
            if relay or self.relay_mode:
                self.sock.sendto(
                    make_msg(RELAY, tgt.peer_id, text),
                    self.server_addr,
                )
            else:
                self.sock.sendto(
                    make_msg(MSG, tgt.peer_id, text),
                    tgt.public_addr,
                )
            return True
        except OSError:
            log.error("Failed to send message")
            return False

    # ── Internal: Registration ────────────────────────────────────────────

    def _register(self) -> bool:
        """Register with the signaling server.  Retry on failure."""
        if not self.sock:
            return False

        peer_id_part = self.peer_id if self.peer_id else ""
        # 获取本地内网地址
        for attempt in range(3):
            self._register_result = None
            self._register_event.clear()

            try:
                self.sock.sendto(
                    make_msg(REGISTER, peer_id_part),
                    self.server_addr,
                )
            except OSError:
                continue

            # Wait for recv loop to populate _register_result
            if self._register_event.wait(timeout=3.0):
                ip, port, assigned_id = self._register_result
                self.peer_id = assigned_id or peer_id_part
                self.registered = True
                self.public_addr = (ip, int(port))
                log.info("Registered as '%s' (public: %s:%s)",
                         self.peer_id, ip, port)
                return True

            log.warning("Registration attempt %d timed out", attempt + 1)

        return False

    # ── Internal: Receive loop ────────────────────────────────────────────

    def _recv_loop(self) -> None:
        """Background thread: receive and dispatch all UDP messages."""
        while self.running:
            if not self.sock:
                break
            try:
                data, addr = self.sock.recvfrom(4096)
            except (OSError, ValueError):
                if self.running:
                    log.debug("recvfrom error in recv_loop")
                continue

            try:
                cmd, args = parse_msg(data)
            except Exception:
                continue

            self._dispatch(cmd, data, addr)

    def _dispatch(self, cmd: str, data: bytes, addr: tuple[str, int]) -> None:
        """Dispatch an incoming message to the appropriate handler."""
        handler = getattr(self, f"_on_{cmd.lower()}", None)
        if handler:
            try:
                handler(data, addr)
            except Exception as exc:
                log.debug("Handler for '%s' failed: %s", cmd, exc)
        else:
            log.debug("Unhandled message: %s from %s", cmd, addr)

    # ── Internal: Message handlers ────────────────────────────────────────

    def _on_registered(self, data: bytes, addr: tuple[str, int]) -> None:
        """Store registration result (consumed by _register)."""
        cmd, args = parse_msg(data)
        if len(args) >= 3:
            self._register_result = (args[0], args[1], args[2])
            self._register_event.set()

    def _on_connect_info(self, data: bytes, addr: tuple[str, int]) -> None:
        """Store connect info from server and punch back if passive."""
        cmd, args = parse_msg(data)
        if len(args) >= 5:
            pid = args[0]
            pub_ip, pub_port = args[1], int(args[2])
            loc_ip, loc_port = args[3], int(args[4])

            info = PeerInfo(
                peer_id=pid,
                public_addr=(pub_ip, pub_port),
                local_addr=(loc_ip, loc_port),
            )
            self._connect_info_result = info
            self._connect_info_event.set()

            # If we are not actively connecting, this is an inbound
            # connection request - punch back in a separate thread
            if not self._punch_key:
                ids = sorted([self.peer_id, pid])
                token = f"{ids[0]}<->{ids[1]}"
                log.info("Punching back to '%s' @ %s:%d", pid, pub_ip, pub_port)
                punch_targets = [info.public_addr]
                if info.local_addr != info.public_addr:
                    punch_targets.append(info.local_addr)
                # Send punch-back in a thread so recv loop is not blocked
                def _do_punch_back(tgt=token, targets=punch_targets):
                    for _ in range(100):
                        for taddr in targets:
                            try:
                                self.sock.sendto(make_msg(PUNCH, tgt), taddr)
                            except OSError:
                                pass
                        time.sleep(0.02)
                t = threading.Thread(target=_do_punch_back, daemon=True)
                t.start()  # 20ms interval
    def _on_punch(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming punch - reply with ACK and signal confirmation."""
        cmd, args = parse_msg(data)
        if args:
            token = args[0]
            log.info("Punch received from %s (token: %s)", addr, token)
            try:
                self.sock.sendto(make_msg(PUNCH_ACK, token), addr)
            except OSError:
                pass

            # If this matches our current punch key, signal confirmation
            if self._punch_key and token == self._punch_key:
                self._punch_confirmed_event.set()

            # If we do not have a connected peer yet, set it up
            if not self.connected_peer:
                # Extract sender ID from symmetric token
                sender_id = f"peer@{addr[0]}:{addr[1]}"
                if token and "<->" in token:
                    parts = token.split("<->")
                    sender_id = parts[1] if len(parts) > 1 and parts[0] == self.peer_id else parts[0]
                elif token and "->" in token:
                    sender_id = token.split("->")[0]
                self.connected_peer = PeerInfo(
                    peer_id=sender_id,
                    public_addr=addr,
                    local_addr=addr,
                )
                if self.on_connect:
                    self.on_connect(self.connected_peer)
    def _on_punch_ack(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming punch ACK – signal confirmation to connect()."""
        cmd, args = parse_msg(data)
        if args and self._punch_key and args[0] == self._punch_key:
            log.info("Punch ACK'd by %s", addr)
            self._punch_confirmed_event.set()

    def _on_ping(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming ping – respond with pong."""
        cmd, args = parse_msg(data)
        if len(args) >= 2:
            seq, ts = args[0], args[1]
            try:
                self.sock.sendto(make_msg(PONG, seq, ts), addr)
            except OSError:
                pass

    def _on_pong(self, data: bytes, addr: tuple[str, int]) -> None:
        """Pong is consumed during ping()."""
        pass

    def _on_throughput_start(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming throughput test – prepare to receive."""
        cmd, args = parse_msg(data)
        if len(args) >= 3:
            burst_id = args[0]
            try:
                pkt_count = int(args[1])
                pkt_size = int(args[2])
            except ValueError:
                return
            ts = ThroughputStats(
                burst_id=burst_id,
                packet_count=pkt_count,
                payload_size=pkt_size,
                start_time=time.time(),
            )
            with self._tp_lock:
                self._tp_state[burst_id] = ts
            log.info("Throughput test incoming: burst=%s %dx%d",
                     burst_id, pkt_count, pkt_size)

    def _on_throughputdata(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming throughput data packet."""
        cmd, args = parse_msg(data)
        if len(args) >= 2:
            burst_id = args[0]
            with self._tp_lock:
                ts = self._tp_state.get(burst_id)
                if ts:
                    ts.received_count += 1
                    ts.data_received_bytes += len(data)

    def _on_throughputdone(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming throughput done marker."""
        cmd, args = parse_msg(data)
        if len(args) >= 2:
            burst_id = args[0]
            with self._tp_lock:
                ts = self._tp_state.get(burst_id)
                if ts:
                    try:
                        # Send back our received count
                        self.sock.sendto(
                            make_msg(THROUGHPUT_DONE, burst_id,
                                     str(ts.received_count), "done"),
                            addr,
                        )
                    except OSError:
                        pass
                    ts.end_time = time.time()
                    log.info("Throughput receive complete: %s", ts.summary())

    def _on_heartbeat(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming heartbeat – acknowledge."""
        try:
            self.sock.sendto(make_msg(HEARTBEAT_ACK), addr)
        except OSError:
            pass

    def _on_heartbeat_ack(self, data: bytes, addr: tuple[str, int]) -> None:
        pass  # Heartbeat ACK is monitored in the heartbeat thread

    def _on_msg(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming chat message – add to inbox."""
        cmd, args = parse_msg(data)
        if len(args) >= 2:
            sender_id = args[0]
            text = ":".join(args[1:])
            display = f"[{sender_id}]: {text}"
            with self._inbox_lock:
                self.inbox.append(display)
            if self.on_message:
                self.on_message(sender_id, text)

    def _on_relay(self, data: bytes, addr: tuple[str, int]) -> None:
        """Incoming relayed message (server-forwarded)."""
        cmd, args = parse_msg(data)
        if len(args) >= 2:
            tag = args[0]  # "relayed"
            payload = ":".join(args[1:])
            display = f"[relayed]: {payload}"
            with self._inbox_lock:
                self.inbox.append(display)
            if self.on_message:
                self.on_message("(relay)", payload)

    def _on_disconnect(self, data: bytes, addr: tuple[str, int]) -> None:
        """Peer disconnected."""
        log.info("Peer disconnected: %s", addr)
        if self.on_disconnect and self.connected_peer:
            self.on_disconnect(self.connected_peer)
        self.connected_peer = None

    def _on_error(self, data: bytes, addr: tuple[str, int]) -> None:
        cmd, args = parse_msg(data)
        err = ":".join(args)
        log.warning("Server error: %s", err)
        with self._inbox_lock:
            self.inbox.append(f"[error]: {err}")
        # If waiting for connect info, signal failure
        if "peer_not_found" in err or "not_registered" in err:
            self._connect_info_event.set()

    def _on_ok(self, data: bytes, addr: tuple[str, int]) -> None:
        pass

    def _on_peer_list_resp(self, data: bytes, addr: tuple[str, int]) -> None:
        """Store peer list from server (consumed by get_peer_list)."""
        cmd, args = parse_msg(data)
        if args:
            payload = args[0] if len(args) == 1 else ":".join(args)
            self._peer_list_result = parse_peer_list_payload(payload)
            self._peer_list_event.set()

    # ── Remote Desktop handlers ─────────────────────────────────────────

    def _on_screen_frame(self, data: bytes, addr: tuple[str, int]) -> None:
        """Receive a screen frame fragment, reassemble when complete."""
        cmd, args = parse_msg(data)
        if len(args) < 7:
            return

        try:
            sender_id = args[0]
            frame_id = int(args[1])
            frag_idx = int(args[2])
            frag_total = int(args[3])
            width = int(args[4])
            height = int(args[5])
            b64_chunk = args[6]
        except (ValueError, IndexError):
            return

        # Log every 30th received fragment for debugging
        if frag_idx == 0 and frame_id % 30 == 0:
            log.info("Screen frame #%d received (%d frags)", frame_id, frag_total)

        with self._screen_lock:
            if frame_id not in self._screen_assembler:
                self._screen_assembler[frame_id] = {}
            fragments = self._screen_assembler[frame_id]
            fragments[frag_idx] = (frag_total, width, height, b64_chunk)

            # Check if complete
            if len(fragments) == frag_total:
                # Reassemble
                b64_all = ""
                for i in range(frag_total):
                    entry = fragments.get(i)
                    if entry is None:
                        break
                    b64_all += entry[3]
                else:
                    # All fragments present
                    del self._screen_assembler[frame_id]
                    # Decode and put in queue
                    try:
                        jpeg_bytes = base64.b64decode(b64_all)
                        from PIL import Image
                        img = Image.open(io.BytesIO(jpeg_bytes))
                        img.info["remote_w"] = width
                        # Store latest frame data for API polling
                        with self._latest_frame_lock:
                            self._frame_counter += 1
                            self._latest_frame_data = {
                                "b64": b64_all,
                                "w": width,
                                "h": height,
                                "frame_id": self._frame_counter,
                            }
                        img.info["remote_h"] = height
                        if self.on_screen_frame:
                            self.on_screen_frame(img)
                        # Also put in queue for viewer
                        try:
                            self._screen_frame_queue.put_nowait(img)
                        except queue.Full:
                            pass  # Drop oldest
                    except Exception:
                        pass
                return

            # Clean up old incomplete frames (keep only last 3)
            while len(self._screen_assembler) > 3:
                oldest = min(self._screen_assembler.keys())
                del self._screen_assembler[oldest]

    def _on_input_event(self, data: bytes, addr: tuple[str, int]) -> None:
        """Receive input event – simulate locally with pyautogui."""
        cmd, args = parse_msg(data)
        if len(args) < 4:
            return
        try:
            sender_id = args[0]
            event_type = args[1]
            x = int(args[2])
            y = int(args[3])
            button = args[4]
            key = args[5]
        except (ValueError, IndexError):
            return

        try:
            import pyautogui
            pyautogui.FAILSAFE = False

            if event_type == "mousemove":
                pyautogui.moveTo(x, y)
            elif event_type == "mousedown":
                pyautogui.mouseDown(x, y, button=button or "left")
            elif event_type == "mouseup":
                pyautogui.mouseUp(x, y, button=button or "left")
            elif event_type == "click":
                pyautogui.click(x, y, button=button or "left")
            elif event_type == "scroll":
                pyautogui.scroll(x, y)  # x=clicks, y unused
            elif event_type == "keydown":
                pyautogui.keyDown(key)
            elif event_type == "keyup":
                pyautogui.keyUp(key)
            elif event_type == "hotkey":
                pyautogui.hotkey(*key.split("+"))
        except Exception as exc:
            log.debug("Input simulation failed: %s", exc)

    def _on_screen_start(self, data: bytes, addr: tuple[str, int]) -> None:
        """Remote peer wants to see our screen – auto-start screencast."""
        cmd, args = parse_msg(data)
        target_id = args[0] if args else self.peer_id
        log.info("Screen share requested by %s, starting...", target_id)
        self.start_screencast(target_id, fps=1.0)

    def _on_screen_stop(self, data: bytes, addr: tuple[str, int]) -> None:
        """Remote peer stopped viewing our screen."""
        cmd, args = parse_msg(data)
        log.info("Screen share stopped by remote peer")
        self.stop_screencast()

    # ── Internal: Heartbeat ───────────────────────────────────────────────

    def _start_heartbeat(self) -> None:
        """Start background heartbeat thread."""
        self._hb_stop.clear()
        t = threading.Thread(target=self._heartbeat_loop, daemon=True)
        t.start()

    def _heartbeat_loop(self) -> None:
        """Periodically send heartbeat to server."""
        while self.running and not self._hb_stop.is_set():
            time.sleep(self.config.HEARTBEAT_INTERVAL)
            if not self.running or not self.sock:
                break
            try:
                self.sock.sendto(make_msg(HEARTBEAT), self.server_addr)
            except OSError:
                log.debug("Heartbeat send failed")

    # ── Info ──────────────────────────────────────────────────────────────

    def status_line(self) -> str:
        """Return a one-line status summary."""
        parts = [f"ID: {self.peer_id}"]
        parts.append("Registered" if self.registered else "Not registered")
        if self.nat_result:
            parts.append(f"NAT: {NAT_LABELS.get(self.nat_result.nat_type, '?')}")
        if self.connected_peer:
            parts.append(f"P2P: {self.connected_peer.peer_id} @ "
                         f"{self.connected_peer.public_addr[0]}:{self.connected_peer.public_addr[1]}")
        else:
            parts.append("P2P: disconnected")
        return " | ".join(parts)

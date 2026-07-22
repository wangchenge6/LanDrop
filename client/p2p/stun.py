"""
P2P NAT Traversal Testing Tool - STUN / NAT Type Detection
Implements NAT type detection (RFC 3489-style) using a single-address
signaling server.
"""
from __future__ import annotations
import socket
import time
import logging
from typing import Optional

from .config import Config
from .protocol import (
    NATResult,
    STUN_REFLECT, STUN_RESPONSE,
    NAT_CHANGE_PORT, NAT_RESULT,
    make_msg, parse_msg,
)

log = logging.getLogger(__name__)

NAT_LABELS: dict[str, str] = {
    "full_cone":            "Full Cone NAT",
    "restricted_cone":      "Restricted Cone NAT",
    "port_restricted_cone": "Port Restricted Cone NAT",
    "symmetric":            "Symmetric NAT",
    "unknown":              "Unknown / Detection failed",
}

NAT_TYPES = tuple(NAT_LABELS.keys())


def _recv_with_timeout(sock: socket.socket,
                       timeout: float,
                       expected_seq: Optional[int] = None,
                       ) -> Optional[tuple[str, int, int]]:
    sock.settimeout(timeout)
    try:
        data, addr = sock.recvfrom(4096)
    except socket.timeout:
        return None
    except OSError as exc:
        log.debug("Socket error during STUN recv: %s", exc)
        return None
    finally:
        sock.settimeout(None)
    try:
        cmd, args = parse_msg(data) if isinstance(data, bytes) else ("", [])
    except Exception:
        return None
    if cmd == STUN_RESPONSE and len(args) >= 3:
        ip = args[0]
        try:
            port = int(args[1])
            seq = int(args[2])
        except ValueError:
            return None
        if expected_seq is not None and seq != expected_seq:
            return None
        return (ip, port, seq)
    return None


def detect_nat_type(sock: socket.socket,
                          server_addr: tuple[str, int],
                          config: Config | None = None,
                          ) -> NATResult:
    cfg = config or Config()
    result = NATResult(
        nat_type="unknown",
        public_ip="",
        public_port=0,
        local_ip="",
        local_port=0,
    )
    # Phase 1 – discover public address
    log.info("STUN: Discovering public address...")
    for attempt in range(cfg.STUN_RETRIES):
        seq = attempt
        sock.sendto(make_msg(STUN_REFLECT, str(seq)), server_addr)
        resp = _recv_with_timeout(sock, cfg.STUN_TIMEOUT, expected_seq=seq)
        if resp:
            ip, port, _ = resp
            result.public_ip = ip
            result.public_port = port
            result.local_ip, result.local_port = sock.getsockname()[:2]
            log.info("  Mapped address: %s:%d (attempt %d)", ip, port, attempt)
            break
        log.debug("  STUN reflect attempt %d timed out", attempt)
    else:
        log.warning("STUN: Could not reach server after %d retries", cfg.STUN_RETRIES)
        result.nat_type = "unknown"
        return result

    # Phase 2 – mapping behavior
    log.info("STUN: Testing mapping behavior...")
    for attempt in range(cfg.STUN_RETRIES):
        seq = 100 + attempt
        sock.sendto(make_msg(STUN_REFLECT, str(seq)), server_addr)
        resp = _recv_with_timeout(sock, cfg.STUN_TIMEOUT, expected_seq=seq)
        if resp:
            ip2, port2, _ = resp
            if port2 != result.public_port or ip2 != result.public_ip:
                log.info("  Port changed on re-request: %s:%d -> %s:%d",
                         result.public_ip, result.public_port, ip2, port2)
                result.mapping_behavior = "changing"
                result.details["second_mapped"] = f"{ip2}:{port2}"
                result.nat_type = "symmetric"
                return result
            else:
                log.info("  Port stable: %s:%d", ip2, port2)
                result.mapping_behavior = "consistent"
                break
        log.debug("  Mapping test attempt %d timed out", attempt)
    else:
        log.warning("STUN: Mapping test inconclusive, assuming consistent")
    if result.mapping_behavior == "":
        result.mapping_behavior = "consistent"

    # Phase 3 – filtering behavior
    log.info("STUN: Testing filtering behavior (change-port probe)...")
    received_change_port = False
    for attempt in range(cfg.STUN_RETRIES):
        seq = 200 + attempt
        sock.sendto(make_msg(NAT_CHANGE_PORT, str(seq)), server_addr)
        sock.settimeout(cfg.STUN_TIMEOUT)
        try:
            while True:
                data, raddr = sock.recvfrom(4096)
                cmd, args = parse_msg(data) if isinstance(data, bytes) else ("", [])
                if cmd == NAT_RESULT:
                    try:
                        import json
                        payload = data.decode("utf-8").split(":", 1)[1]
                        nr = json.loads(payload)
                        received_change_port = nr.get("change_port_ok", False)
                    except (IndexError, json.JSONDecodeError):
                        pass
                    break
                elif cmd == STUN_RESPONSE and len(args) >= 3:
                    received_change_port = True
                    break
        except socket.timeout:
            log.debug("  Change-port test attempt %d timed out", attempt)
            continue
        except OSError:
            continue
        finally:
            sock.settimeout(None)
        if received_change_port:
            log.info("  Change-port probe succeeded")
            break

    # Classify
    if result.nat_type == "symmetric":
        pass
    elif received_change_port:
        result.nat_type = "full_cone"
        result.filtering_behavior = "full"
    else:
        result.nat_type = "port_restricted_cone"
        result.filtering_behavior = "port_restricted"
        result.details["note"] = (
            "Cannot distinguish Restricted vs Port Restricted without "
            "a second peer helper. Defaulting to Port Restricted."
        )
    log.info("STUN: Detection complete - %s", NAT_LABELS.get(result.nat_type, result.nat_type))
    return result


def nat_type_human(nat_type: str) -> str:
    return NAT_LABELS.get(nat_type, nat_type)

"""
P2P NAT Traversal Testing Tool - Protocol Definitions
Text-based protocol over UDP, newline-delimited messages.
"""
from __future__ import annotations
import json
import time
from dataclasses import dataclass, field, asdict
from typing import Optional

REGISTER = "REGISTER"
REGISTERED = "REGISTERED"
UNREGISTER = "UNREGISTER"
PEER_LIST = "PEER_LIST"
PEER_LIST_RESP = "PEER_LIST_RESP"
CONNECT = "CONNECT"
CONNECT_INFO = "CONNECT_INFO"
PUNCH = "PUNCH"
PUNCH_ACK = "PUNCH_ACK"
DISCONNECT = "DISCONNECT"
STUN_REFLECT = "STUN_REFLECT"
STUN_RESPONSE = "STUN_RESPONSE"
NAT_CHANGE_PORT = "NAT_CHANGE_PORT"
NAT_CHANGE_IP = "NAT_CHANGE_IP"
NAT_RESULT = "NAT_RESULT"
HEARTBEAT = "HEARTBEAT"
HEARTBEAT_ACK = "HEARTBEAT_ACK"
PING = "PING"
PONG = "PONG"
THROUGHPUT_START = "THROUGHPUT"
THROUGHPUT_DATA = "THROUGHDATA"
THROUGHPUT_DONE = "THROUGHDONE"
RELAY = "RELAY"
MSG = "MSG"
QUIT = "QUIT"
ERROR = "ERROR"
OK = "OK"
SCREEN_START = "SCREEN_START"
SCREEN_STOP = "SCREEN_STOP"
SCREEN_FRAME = "SCREEN_FRAME"
INPUT_EVENT = "INPUT_EVENT"


@dataclass
class PeerInfo:
    peer_id: str
    public_addr: tuple[str, int]
    local_addr: tuple[str, int]
    nat_type: str = "unknown"
    first_seen: float = 0.0
    last_seen: float = 0.0

    def to_dict(self) -> dict:
        return {
            "peer_id": self.peer_id,
            "public_ip": self.public_addr[0],
            "public_port": self.public_addr[1],
            "local_ip": self.local_addr[0],
            "local_port": self.local_addr[1],
            "nat_type": self.nat_type,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "PeerInfo":
        return cls(
            peer_id=d["peer_id"],
            public_addr=(d["public_ip"], d["public_port"]),
            local_addr=(d["local_ip"], d["local_port"]),
            nat_type=d.get("nat_type", "unknown"),
        )


@dataclass
class NATResult:
    nat_type: str = "unknown"
    public_ip: str = ""
    public_port: int = 0
    local_ip: str = ""
    local_port: int = 0
    mapping_behavior: str = ""
    filtering_behavior: str = ""
    details: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "nat_type": self.nat_type,
            "public_ip": self.public_ip,
            "public_port": self.public_port,
            "local_ip": self.local_ip,
            "local_port": self.local_port,
            "mapping_behavior": self.mapping_behavior,
            "filtering_behavior": self.filtering_behavior,
            "details": self.details,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "NATResult":
        return cls(**{k: v for k, v in d.items() if k in cls.__dataclass_fields__})


@dataclass
class PingStats:
    sent: int = 0
    received: int = 0
    lost: int = 0
    rtt_min: float = float("inf")
    rtt_max: float = 0.0
    rtt_sum: float = 0.0
    rtt_values: list[float] = field(default_factory=list)

    @property
    def loss_rate(self) -> float:
        return (self.lost / self.sent * 100) if self.sent > 0 else 0.0

    @property
    def rtt_avg(self) -> float:
        return (self.rtt_sum / self.received) if self.received > 0 else 0.0

    @property
    def rtt_jitter(self) -> float:
        if len(self.rtt_values) < 2:
            return 0.0
        diffs = [abs(self.rtt_values[i] - self.rtt_values[i - 1])
                 for i in range(1, len(self.rtt_values))]
        return sum(diffs) / len(diffs)

    def record_rtt(self, rtt_ms: float) -> None:
        self.rtt_values.append(rtt_ms)
        self.rtt_sum += rtt_ms
        if rtt_ms < self.rtt_min:
            self.rtt_min = rtt_ms
        if rtt_ms > self.rtt_max:
            self.rtt_max = rtt_ms

    def summary(self) -> str:
        return (
            f"RTT: min={self.rtt_min:.1f}ms  avg={self.rtt_avg:.1f}ms  "
            f"max={self.rtt_max:.1f}ms  jitter={self.rtt_jitter:.1f}ms  "
            f"loss={self.loss_rate:.1f}%  ({self.sent} sent, {self.received} received)"
        )


@dataclass
class ThroughputStats:
    burst_id: str = ""
    packet_count: int = 0
    payload_size: int = 0
    received_count: int = 0
    start_time: float = 0.0
    end_time: float = 0.0
    data_sent_bytes: int = 0
    data_received_bytes: int = 0

    @property
    def duration(self) -> float:
        return self.end_time - self.start_time if self.end_time > self.start_time else 0.0

    @property
    def loss_rate(self) -> float:
        return ((self.packet_count - self.received_count) / self.packet_count * 100) if self.packet_count > 0 else 0.0

    @property
    def throughput_mbps(self) -> float:
        if self.duration <= 0:
            return 0.0
        bits = self.data_received_bytes * 8
        return (bits / self.duration) / 1_000_000

    def summary(self) -> str:
        return (
            f"Throughput: {self.throughput_mbps:.2f} Mbps  "
            f"({self.data_received_bytes / 1024:.1f} KB in {self.duration:.2f}s, "
            f"{self.packet_count} pkts, loss {self.loss_rate:.1f}%)"
        )


def make_msg(*parts: str) -> bytes:
    return (":".join(str(p) for p in parts) + "\n").encode("utf-8")


def parse_msg(data: bytes) -> tuple[str, list[str]]:
    text = data.decode("utf-8", errors="replace").strip()
    parts = text.split(":", maxsplit=1)
    cmd = parts[0]
    args = parts[1].split(":") if len(parts) > 1 else []
    return cmd, args


def make_peer_list_payload(peers: list[PeerInfo]) -> str:
    return json.dumps([p.to_dict() for p in peers])


def parse_peer_list_payload(data: str) -> list[PeerInfo]:
    try:
        return [PeerInfo.from_dict(d) for d in json.loads(data)]
    except (json.JSONDecodeError, KeyError, TypeError):
        return []

"""P2P NAT Traversal - Configuration"""
from __future__ import annotations
import os


class Config:
    SERVER_HOST: str = os.getenv("P2P_SERVER_HOST", "0.0.0.0")
    SERVER_PORT: int = int(os.getenv("P2P_SERVER_PORT", "8110"))
    SERVER_MAX_PEERS: int = 1000
    SERVER_CLEANUP_INTERVAL: float = 30.0
    PEER_TIMEOUT: float = 120.0

    CLIENT_BIND_HOST: str = "0.0.0.0"
    CLIENT_BIND_PORT: int = 0

    STUN_TIMEOUT: float = 3.0
    STUN_RETRIES: int = 3
    STUN_CHANGE_PORT_OFFSET: int = 1

    PUNCH_INTERVAL: float = 0.05
    PUNCH_MAX_PACKETS: int = 200
    PUNCH_CONFIRM_TIMEOUT: float = 15.0

    HEARTBEAT_INTERVAL: float = 15.0
    HEARTBEAT_TIMEOUT: float = 45.0

    PING_COUNT_DEFAULT: int = 5
    PING_INTERVAL: float = 0.5
    PING_TIMEOUT: float = 5.0

    THROUGHPUT_PACKET_COUNT: int = 100
    THROUGHPUT_PAYLOAD_SIZE: int = 1400
    THROUGHPUT_TIMEOUT: float = 30.0

    UDP_RECV_BUF_SIZE: int = 65536
    UDP_SEND_BUF_SIZE: int = 65536
    MAX_DATAGRAM_SIZE: int = 1472

    LOG_LEVEL: str = os.getenv("P2P_LOG_LEVEL", "INFO")

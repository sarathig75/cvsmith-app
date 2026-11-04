"""Token counts of Claude calls, for the `events` table (cost per user and feature).

Only numbers are kept, never text. A counter belongs to one writer, parser or aligner and adds up
every call it makes; the parser's three parts run in threads, so adding is guarded by a lock.
"""
import threading
from typing import Any, Dict

FIELDS = {
    "input_tokens": "input_tokens",
    "output_tokens": "output_tokens",
    "cache_read_tokens": "cache_read_input_tokens",
    "cache_write_tokens": "cache_creation_input_tokens",
}


class TokenCounter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._totals = {name: 0 for name in FIELDS}
        self._calls = 0

    def add(self, usage: Any) -> None:
        """Add one response's usage. A missing or odd usage object counts as a call with no tokens."""
        with self._lock:
            self._calls += 1
            for name, attr in FIELDS.items():
                value = getattr(usage, attr, None)
                if isinstance(value, int):
                    self._totals[name] += value

    def metadata(self) -> Dict[str, int]:
        with self._lock:
            return {**self._totals, "ai_calls": self._calls}


def metadata_of(source: Any) -> Dict[str, int]:
    """Token metadata of anything that has a `tokens` counter; empty for fakes without one."""
    counter = getattr(source, "tokens", None)
    return counter.metadata() if isinstance(counter, TokenCounter) else {}

"""Append-only metrics store: JSONL on disk + in-memory ring for fast reads.

Survives restarts via volumes/logs/metrics.jsonl. Single-worker safe
(matches the existing in-memory sessions assumption).
"""

import json
import os
import statistics
import uuid
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..core.logging import log


def _default_path() -> Path:
    base = os.getenv("LOG_DIR", "/app/logs")
    return Path(base) / "metrics.jsonl"


class MetricsStore:
    def __init__(self, path: Optional[str] = None, ring_size: int = 500):
        self.path = Path(path) if path else _default_path()
        self.ring: deque = deque(maxlen=ring_size)
        self._load_tail()

    def _load_tail(self) -> None:
        """Replay the JSONL: request records, with later patch lines merged in."""
        try:
            if not self.path.exists():
                return
            records: Dict[str, Dict[str, Any]] = {}
            for line in self.path.read_text().splitlines():
                try:
                    entry = json.loads(line)
                    if entry.get("kind") == "patch":
                        if entry["target"] in records:
                            records[entry["target"]].update(entry["patch"])
                    else:
                        records[entry["id"]] = entry
                except Exception:
                    continue
            self.ring.extend(records.values())
        except Exception as e:
            log.error(f"metrics load failed: {e}")

    def _append(self, entry: Dict[str, Any]) -> None:
        # shortcut: the file only grows; compact or rotate if it gets large.
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with open(self.path, "a") as f:
                f.write(json.dumps(entry) + "\n")
        except Exception as e:
            log.error(f"metrics append failed: {e}")

    def record(self, entry: Dict[str, Any]) -> Dict[str, Any]:
        entry = {
            "id": str(uuid.uuid4()),
            "ts": datetime.now(timezone.utc).isoformat(),
            "kind": "request",
            **entry,
        }
        self.ring.append(entry)
        self._append(entry)
        return entry

    def requests(self, limit: int = 50, offset: int = 0) -> List[Dict[str, Any]]:
        # The ring is in append (= time) order, so newest-first is just reversed.
        items = [e for e in reversed(list(self.ring)) if e.get("kind") == "request"]
        # Passage text is left out: the dashboard polls this list; see get().
        return [{k: v for k, v in e.items() if k != "sources"}
                for e in items[offset:offset + limit]]

    def get(self, request_id: str) -> Optional[Dict[str, Any]]:
        """One full record, including the passages behind its answer."""
        return next((e for e in list(self.ring)
                     if e.get("id") == request_id and e.get("kind") == "request"), None)

    def _requests_all(self) -> List[Dict[str, Any]]:
        return [e for e in self.ring if e.get("kind") == "request"]

    def overview(self) -> Dict[str, Any]:
        reqs = self._requests_all()
        total = len(reqs)
        blocked = sum(1 for r in reqs if r.get("guardrail_action") == "block")

        def _avg(key: str) -> Optional[float]:
            vals = [r[key] for r in reqs
                    if isinstance(r.get(key), (int, float))]
            return round(sum(vals) / len(vals), 1) if vals else None

        lats = sorted(r.get("latency_ms", 0) for r in reqs
                      if isinstance(r.get("latency_ms"), (int, float)))
        p50 = lats[len(lats) // 2] if lats else 0
        p95 = lats[int(len(lats) * 0.95)] if lats else 0

        judged = sum(1 for r in reqs if r.get("judge_faithfulness") is not None)
        return {
            "total_requests": total,
            "blocked_requests": blocked,
            "block_rate_pct": round(100 * blocked / total, 1) if total else 0.0,
            "avg_accuracy_pct": _avg("accuracy_pct"),
            "avg_faithfulness_pct": _avg("faithfulness_pct"),
            "avg_relevancy_pct": _avg("relevancy_pct"),
            "avg_precision_pct": _avg("precision_pct"),
            "judged_requests": judged,
            "latency_p50_ms": p50,
            "latency_p95_ms": p95,
        }

    def timeseries(self, bucket: str = "hour", limit: int = 48) -> List[Dict[str, Any]]:
        buckets: Dict[str, Dict[str, Any]] = {}
        for r in self._requests_all():
            ts = str(r.get("ts", ""))[:13] if bucket == "hour" else str(r.get("ts", ""))[:10]
            b = buckets.setdefault(ts, {"ts": ts, "n": 0, "acc": [], "lat": []})
            b["n"] += 1
            if isinstance(r.get("accuracy_pct"), (int, float)):
                b["acc"].append(r["accuracy_pct"])
            if isinstance(r.get("latency_ms"), (int, float)):
                b["lat"].append(r["latency_ms"])
        out = []
        for ts in sorted(buckets)[-limit:]:
            b = buckets[ts]
            out.append({
                "ts": ts,
                "requests": b["n"],
                "avg_accuracy": round(sum(b["acc"]) / len(b["acc"]), 1) if b["acc"] else None,
                "p50_latency": statistics.median(b["lat"]) if b["lat"] else None,
            })
        return out

    def guardrail_events(self, limit: int = 50) -> List[Dict[str, Any]]:
        evts = [r for r in self._requests_all()
                if r.get("guardrail_action") == "block"]
        evts = sorted(evts, key=lambda e: e.get("ts", ""), reverse=True)
        return [{
            "id": e["id"], "ts": e.get("ts"),
            "category": e.get("guardrail_category"),
            "query": e.get("query"),
            "session_id": e.get("session_id"),
        } for e in evts[:limit]]

    def feedback(self, request_id: str, vote: str) -> Optional[Dict[str, Any]]:
        for e in self.ring:
            if e.get("id") == request_id and e.get("kind") == "request":
                return self.refine(request_id, {"feedback": vote})
        return None

    def refine(self, request_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Async judge writes scores back onto the stored record."""
        for e in self.ring:
            if e.get("id") == request_id and e.get("kind") == "request":
                e.update(patch)
                self._append({"kind": "patch", "target": request_id, "patch": patch})
                return e
        return None

    def reset(self) -> int:
        """Clear all metrics (ring + JSONL). Returns records removed."""
        removed = len(self.ring)
        self.ring.clear()
        try:
            if self.path.exists():
                self.path.unlink()
        except Exception as e:
            log.error(f"metrics reset failed: {e}")
        return removed

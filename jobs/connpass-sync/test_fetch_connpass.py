#!/usr/bin/env python3
"""fetch_connpass.py の単体テスト。"""

from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_connpass import derive_prefecture, emit_events_doc, normalize_event  # noqa: E402


class TestPrefectureDerivation(unittest.TestCase):
    def test_derive_prefecture_from_address(self):
        raw = {"address": "東京都千代田区丸の内1-1-1", "place": "JPタワー Hall"}
        self.assertEqual(derive_prefecture(raw), "tokyo")

    def test_derive_prefecture_from_place_online(self):
        raw = {"address": None, "place": "オンライン(Zoom)"}
        self.assertEqual(derive_prefecture(raw), "online")

    def test_derive_prefecture_returns_none_when_unknown(self):
        raw = {"address": None, "place": "秘密会場"}
        self.assertIsNone(derive_prefecture(raw))


class TestEventNormalization(unittest.TestCase):
    def test_normalize_event_sets_prefecture(self):
        raw = {
            "id": 1,
            "title": "Test Event",
            "started_at": "2026-07-01T19:00:00+09:00",
            "ended_at": None,
            "place": "サンシャイン60",
            "address": "東京都豊島区東池袋3-1-1",
            "accepted": 42,
            "waiting": 0,
            "limit": 50,
            "owner_nickname": "owner",
            "group": {"id": 10, "subdomain": "bpstudy", "title": "BPStudy", "url": "https://bpstudy.connpass.com/"},
        }
        event = normalize_event(raw)
        self.assertEqual(event["prefecture"], "tokyo")

    def test_emit_events_doc_includes_prefecture(self):
        event = {
            "event_id": 1,
            "title": "Test Event",
            "started_at": "2026-07-01T19:00:00+09:00",
            "place": "オンライン",
            "prefecture": "online",
            "accepted": 12,
            "series": {"title": "BPStudy"},
        }
        _action, source = emit_events_doc(event)
        self.assertEqual(source["prefecture"], "online")


if __name__ == "__main__":
    unittest.main(verbosity=2)

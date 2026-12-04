"""Offline unit/integration tests for the MUSiKO local preview server."""
from __future__ import annotations

import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch
from urllib.error import URLError
from urllib.request import urlopen

import server


class FakeResponse:
    def __init__(self, payload: dict):
        self.body = json.dumps(payload).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self, size=-1):
        return self.body[:size]


class PreviewLookupTests(unittest.TestCase):
    def setUp(self):
        with server._cache_lock:
            server._cache.clear()

    def test_normalize_removes_accents_and_punctuation(self):
        self.assertEqual(server.normalize("  Olá, Coração! "), "ola coracao")

    def test_similarity_and_artist_weighting(self):
        self.assertGreater(server.similarity("Bohemian Rhapsody", "Bohemian Rhapsody"), 0.99)
        wanted = {"title": "Bohemian Rhapsody", "artist": {"name": "Queen"}}
        correct = server.score_match(wanted, "Bohemian Rhapsody", "Queen")
        wrong_artist = server.score_match({"title": "Bohemian Rhapsody", "artist": {"name": "Unknown"}}, "Bohemian Rhapsody", "Queen")
        self.assertGreater(correct, wrong_artist)

    def test_only_https_deezer_cdn_preview_hosts_are_allowed(self):
        self.assertTrue(server.is_deezer_preview_url("https://cdn-preview-1.dzcdn.net/stream/a.mp3"))
        self.assertTrue(server.is_deezer_preview_url("https://dzcdn.net/preview.mp3"))
        self.assertFalse(server.is_deezer_preview_url("http://cdn-preview-1.dzcdn.net/a.mp3"))
        self.assertFalse(server.is_deezer_preview_url("https://dzcdn.net.evil.example/a.mp3"))
        self.assertFalse(server.is_deezer_preview_url("https://example.com/a.mp3"))

    def test_lookup_returns_best_match_and_caches_result(self):
        payload = {"data": [
            {"title": "Wrong Song", "artist": {"name": "Other"}, "preview": "https://cdn-preview-1.dzcdn.net/wrong.mp3", "album": {}},
            {"title": "Bohemian Rhapsody", "artist": {"name": "Queen"}, "preview": "https://cdn-preview-1.dzcdn.net/right.mp3", "album": {"title": "A Night at the Opera", "cover_medium": "https://example.com/cover.jpg"}, "link": "https://www.deezer.com/track/1", "duration": 355},
        ]}
        with patch.object(server, "urlopen", return_value=FakeResponse(payload)) as mocked:
            status, result = server.lookup_preview("Bohemian Rhapsody", "Queen")
            self.assertEqual(status, 200)
            self.assertTrue(result["ok"])
            self.assertEqual(result["previewUrl"], "https://cdn-preview-1.dzcdn.net/right.mp3")
            self.assertEqual(result["provider"], "Deezer")
            status_cached, cached = server.lookup_preview("Bohemian Rhapsody", "Queen")
            self.assertEqual(status_cached, 200)
            self.assertEqual(cached["previewUrl"], result["previewUrl"])
            self.assertEqual(mocked.call_count, 1)

    def test_same_title_but_wrong_artist_is_not_played(self):
        payload = {"data": [
            {"title": "Halo", "artist": {"name": "Cover Band"}, "preview": "https://cdn-preview-1.dzcdn.net/cover.mp3"}
        ]}
        with patch.object(server, "urlopen", return_value=FakeResponse(payload)):
            status, result = server.lookup_preview("Halo", "Beyoncé")
        self.assertEqual(status, 404)
        self.assertFalse(result["ok"])

    def test_unrelated_track_is_not_played(self):
        payload = {"data": [
            {"title": "Something Else Entirely", "artist": {"name": "Different Band"}, "preview": "https://cdn-preview-1.dzcdn.net/other.mp3"}
        ]}
        with patch.object(server, "urlopen", return_value=FakeResponse(payload)):
            status, result = server.lookup_preview("Song That Does Not Exist", "Unknown Artist")
        self.assertEqual(status, 404)
        self.assertFalse(result["ok"])
        self.assertIn("correspondência", result["error"])

    def test_external_catalogue_failure_returns_actionable_error(self):
        with patch.object(server, "urlopen", side_effect=URLError("offline")):
            status, result = server.lookup_preview("Song", "Artist")
        self.assertEqual(status, 502)
        self.assertFalse(result["ok"])
        self.assertIn("Internet", result["error"])


class LocalHttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = server.LocalServer(("127.0.0.1", 0), server.Handler)
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.httpd.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=2)

    def test_health_endpoint(self):
        with urlopen(self.base + "/api/health", timeout=2) as response:
            payload = json.loads(response.read().decode("utf-8"))
        self.assertEqual(payload["service"], "MUSiKO")
        self.assertEqual(payload["version"], server.APP_VERSION)
        self.assertTrue(payload["ok"])
        with urlopen(self.base + "/", timeout=2) as response:
            self.assertEqual(response.headers.get("X-Frame-Options"), "DENY")
            self.assertIn("Content-Security-Policy", response.headers)

    def test_untrusted_host_header_is_rejected(self):
        from urllib.error import HTTPError
        from urllib.request import Request
        request = Request(self.base + "/api/health", headers={"Host": "untrusted.example"})
        with self.assertRaises(HTTPError) as caught:
            urlopen(request, timeout=2)
        self.assertEqual(caught.exception.code, 403)

    def test_preview_endpoint_rejects_missing_parameters(self):
        from urllib.error import HTTPError
        with self.assertRaises(HTTPError) as caught:
            urlopen(self.base + "/api/deezer-preview?title=&artist=", timeout=2)
        self.assertEqual(caught.exception.code, 400)
        payload = json.loads(caught.exception.read().decode("utf-8"))
        self.assertFalse(payload["ok"])
        self.assertIn("obrigatórios", payload["error"])


if __name__ == "__main__":
    unittest.main(verbosity=2)

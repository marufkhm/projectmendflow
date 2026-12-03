# -*- coding: utf-8 -*-
"""HTTP-сервис с подменённой моделью. Нужны fastapi и httpx (requirements-dev.txt), иначе тест пропускается."""

import importlib
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:
    from fastapi.testclient import TestClient
except ImportError:  # pragma: no cover
    TestClient = None


class FakeClassifier:
    model_name = "fake-model"

    def __init__(self, score):
        self.score = score

    def predict(self, text):
        if self.score is None:
            raise RuntimeError("model down")
        return self.score


@unittest.skipIf(TestClient is None, "fastapi/httpx не установлены")
class ServiceTest(unittest.TestCase):
    def tearDown(self):
        os.environ.pop("MODERATION_USE_MODEL", None)

    def make_client(self, score=0.1, key="secret", use_model=True):
        os.environ["MODERATION_API_KEY"] = key
        os.environ["MODERATION_USE_MODEL"] = "1" if use_model else "0"
        os.environ["MODERATION_PRELOAD"] = "0"
        import moderation.classifier as classifier
        import moderation.pipeline as pipeline
        fake = FakeClassifier(score)
        pipeline.get_classifier = lambda name=None: fake
        classifier.get_classifier = lambda name=None: fake
        import service
        service = importlib.reload(service)
        return TestClient(service.app)

    def test_requires_key(self):
        with self.make_client() as c:
            self.assertEqual(c.post("/v1/moderate", json={"text": "привет"}).status_code, 401)
            r = c.post("/v1/moderate", json={"text": "привет"}, headers={"X-Api-Key": "wrong"})
            self.assertEqual(r.status_code, 401)

    def test_health_is_public(self):
        with self.make_client() as c:
            self.assertTrue(c.get("/health").json()["ok"])

    def test_decisions(self):
        h = {"X-Api-Key": "secret"}
        with self.make_client(score=0.1) as c:
            r = c.post("/v1/moderate", json={"text": "Отличная лекция", "kind": "comment"}, headers=h).json()
            self.assertEqual((r["status"], r["kind"], r["model"]), ("approved", "comment", "fake-model"))
            r = c.post("/v1/moderate", json={"text": "ты мудак"}, headers=h).json()
            self.assertEqual((r["status"], r["detected_by"]), ("rejected", "regex"))
        with self.make_client(score=0.9) as c:
            r = c.post("/v1/moderate", json={"text": "ты никому не нужен"}, headers=h).json()
            self.assertEqual((r["status"], r["reason"]), ("rejected", "TOXICITY_MODEL"))

    def test_model_error_hides_details(self):
        with self.make_client(score=None) as c:
            r = c.post("/v1/moderate", json={"text": "обычный текст"}, headers={"X-Api-Key": "secret"}).json()
            self.assertEqual(r["status"], "error")
            self.assertNotIn("error_detail", r)

    def test_rules_only_mode(self):
        c = self.make_client(score=None, use_model=False)  # модель «сломана», но не вызывается
        h = c.get("/health").json()
        self.assertEqual((h["mode"], h["model"]), ("rules", None))
        r = c.post("/v1/moderate", json={"text": "ты тупой неудачник"}, headers={"X-Api-Key": "secret"}).json()
        self.assertEqual((r["status"], r["model"]), ("approved", None))
        r = c.post("/v1/moderate", json={"text": "х у й"}, headers={"X-Api-Key": "secret"}).json()
        self.assertEqual((r["status"], r["reason"]), ("rejected", "PROFANITY_RULE"))

    def test_validation(self):
        h = {"X-Api-Key": "secret"}
        with self.make_client() as c:
            self.assertEqual(c.post("/v1/moderate", json={"text": "a", "kind": "dm"}, headers=h).status_code, 422)
            self.assertEqual(c.post("/v1/moderate", json={"text": "а" * 20001}, headers=h).status_code, 422)


if __name__ == "__main__":
    unittest.main()

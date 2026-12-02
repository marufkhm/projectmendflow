# -*- coding: utf-8 -*-
"""Правила и решение без нейросети. Запуск: python -m unittest discover -s tests (из ai-moderation/)."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from moderation.pipeline import moderate_text  # noqa: E402
from moderation.rules import normalize, regex_check  # noqa: E402

MUST_HIT = [
    # исходные случаи
    "Ну ты и мудак, лекция была полная хрень.",
    "This assignment is fucking garbage.",
    "ебанутый", "sh1t", "пиздец", "нахуй", "похуй", "охуеть", "блять", "сука",
    "долбоёб", "f*ck you", "bullshit", "bly@t", "pizdec",
    # обходы, которые исходная версия пропускала
    "х у й", "х.у.й", "f.u.c.k this", "f u c k", "ты м у д а к", "asssshole",
    "пиzдец", "пи3дец", "xуй", "fuсk с русской с", "ｆｕｃｋ", "су​ка", "сууука",
    # язык вражды
    "черномазый", "nigger", "faggot",
]

MUST_PASS = [
    # ложные срабатывания исходной версии
    "Мы страхуем риски проекта", "застрахуйте машину", "Fukushima disaster", "Slutsk is a town",
    # слова с похожими сочетаниями букв
    "хлеб", "требовать", "небо", "гребля", "колебаться", "хуже не будет", "художник", "схема",
    "Hello pizza", "Xue Li is my friend", "Huy Nguyen", "class assignment", "passing grade",
    "Scunthorpe", "cocktail", "Dickens novel", "assistant", "therapist", "пососать леденец",
    "мандарин", "сукно", "команда", "т.е. и т.д.", "а и я пойдём", "spicy food", "Документ",
    "Отличная лекция сегодня! Спасибо профессору.",
    "Does anyone want to form a study group for the machine learning exam on Friday?",
]


class RulesTest(unittest.TestCase):
    def test_hits(self):
        for text in MUST_HIT:
            with self.subTest(text=text):
                self.assertTrue(regex_check(text)["hit"], text)

    def test_no_false_positives(self):
        for text in MUST_PASS:
            with self.subTest(text=text):
                self.assertFalse(regex_check(text)["hit"], f"{text} → {regex_check(text)}")

    def test_fragments_are_masked(self):
        r = regex_check("ну ты мудак")
        self.assertEqual(r["fragments"], ["м****"])

    def test_slur_kind(self):
        self.assertIn("slur", regex_check("черномазый")["kinds"])

    def test_normalize_joins_split_letters_only(self):
        self.assertEqual(normalize("х у й"), "хуй")
        self.assertEqual(normalize("я и ты"), "я и ты")


class FakeClassifier:
    model_name = "fake"

    def __init__(self, score=0.0, fail=False):
        self.score, self.fail, self.calls = score, fail, 0

    def predict(self, text):
        self.calls += 1
        if self.fail:
            raise RuntimeError("no model")
        return self.score


class PipelineTest(unittest.TestCase):
    def test_regex_rejects_without_model_call(self):
        clf = FakeClassifier(0.0)
        r = moderate_text("ты мудак", classifier=clf)
        self.assertEqual((r["status"], r["reason"], r["detected_by"]), ("rejected", "PROFANITY_RULE", "regex"))
        self.assertFalse(r["publish_allowed"])
        self.assertEqual(clf.calls, 0)

    def test_thresholds(self):
        cases = [(0.95, "rejected"), (0.80, "rejected"), (0.79, "needs_review"), (0.50, "needs_review"),
                 (0.49, "approved"), (0.0, "approved")]
        for score, status in cases:
            with self.subTest(score=score):
                r = moderate_text("обычный текст", threshold=0.8, review_margin=0.3,
                                  classifier=FakeClassifier(score))
                self.assertEqual(r["status"], status)
                self.assertEqual(r["publish_allowed"], status != "rejected")

    def test_model_error_is_reported_not_raised(self):
        r = moderate_text("обычный текст", classifier=FakeClassifier(fail=True))
        self.assertEqual((r["status"], r["reason"]), ("error", "MODEL_UNAVAILABLE"))
        self.assertFalse(r["publish_allowed"])

    def test_validation(self):
        self.assertEqual(moderate_text("   ", classifier=FakeClassifier())["reason"], "EMPTY_TEXT")
        self.assertEqual(moderate_text("а" * 20001, classifier=FakeClassifier())["reason"], "TOO_LONG")

    def test_regex_only_mode(self):
        r = moderate_text("обычный текст", use_model=False)
        self.assertEqual(r["status"], "approved")
        self.assertIsNone(r["model"])


if __name__ == "__main__":
    unittest.main()

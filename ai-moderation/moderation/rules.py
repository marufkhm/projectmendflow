# -*- coding: utf-8 -*-
"""
Уровень 1: нормализация текста и правила (регулярные выражения).

Автор правил — Рената (S6-R1, исходник: app.py). Доработки S7-R1:
- убраны ложные срабатывания: «страхуем», «Fukushima», «Slutsk»;
- ловятся разбивки по буквам: «х у й», «х.у.й», «f-u-c-k», «м у д а к»;
- 3+ повтора сжимаются до одной буквы, поэтому паттерны допускают это («asssshole» → «ashole»);
- смешанные написания вроде «пиzдец», «пи3дец».
Список правил намеренно короткий: явный мат и язык вражды. Всё остальное решает нейросеть.
"""

from __future__ import annotations

import re
import unicodedata

# Невидимые символы, которыми «разбавляют» слова.
_ZERO_WIDTH = dict.fromkeys(
    map(ord, "​‌‍‎‏⁠⁡⁢⁣⁤﻿­"), None
)

# Латинские двойники и цифры → кириллица (для русских паттернов: «xуй», «пиzдец», «пи3дец»).
_TO_CYR = str.maketrans({
    "a": "а", "c": "с", "e": "е", "o": "о", "p": "р", "x": "х", "y": "у",
    "k": "к", "m": "м", "t": "т", "b": "в", "h": "н", "z": "з",
    "3": "з", "0": "о", "6": "б", "@": "а",
})
# Кириллические двойники → латиница и leet-замены (для английских паттернов: «fuсk», «sh1t»).
_TO_LAT = str.maketrans({
    "а": "a", "с": "c", "е": "e", "о": "o", "р": "p", "х": "x", "у": "y",
    "к": "k", "м": "m", "т": "t",
    "@": "a", "0": "o", "1": "i", "!": "i", "3": "e", "$": "s", "4": "a", "5": "s", "7": "t",
})

# Цепочка из 3+ одиночных букв через пробел/точку/дефис/звёздочку: «х у й», «f.u.c.k».
_SPLIT_LETTERS = re.compile(r"(?<!\w)(?:\w[\s.\-_*•·]+){2,}\w(?!\w)")
_SEPARATORS = re.compile(r"[\s.\-_*•·]+")


def _join_split_letters(text: str) -> str:
    def join(m: re.Match) -> str:
        parts = _SEPARATORS.split(m.group(0))
        if all(len(p) == 1 for p in parts):
            return "".join(parts)
        return m.group(0)
    return _SPLIT_LETTERS.sub(join, text)


def normalize(text: str) -> str:
    """Единый вид: NFKC, без невидимых символов, нижний регистр, ё→е, 3+ повтора → 1."""
    t = unicodedata.normalize("NFKC", text)
    t = t.translate(_ZERO_WIDTH).lower().replace("ё", "е")
    t = _join_split_letters(t)
    t = re.sub(r"(.)\1{2,}", r"\1", t)
    return t


def build_variants(text: str) -> dict:
    """Две копии текста: для русских паттернов и для английских."""
    t = normalize(text)
    return {"ru": t.translate(_TO_CYR), "en": t.translate(_TO_LAT)}


# --- Русский мат. Приставки перечислены явно: «\w{0,4}» ловил «страхуем». ----------
_RU_PREFIX = r"(?:на|по|ни|за|до|от|о|об|у|вы|раз|рас|под|при|с|съ|пере|недо|до)?"
_RU_PROFANITY = [
    r"\b" + _RU_PREFIX + r"ху(?:й|е|я|и|ле)\w*",                    # хуй, нахуй, похуй, хуета, охуеть
    r"\b\w{0,4}пизд\w*",                                            # пизда, пиздец, распиздяй
    r"\b(?:вы|за|по|на|от|до|про|раз|рас|под|подъ|при|съ|с|об|пере|над|не|ни|у)?"
    r"еб(?:ан|ал|ат|ну|ыр|ыв|ис|уч|л[оау])\w*",                     # ебать, заебал, уебан, ебучий
    r"\b(?:вы|за|по|на|от|до|про|у|съ|с)?еб(?:у|ешь|ет|ут|ем|ете)\b",
    r"\bдолб[оа]еб\w*",                                             # долбоёб
    r"\bбля(?:д\w*|ть|т)?\b",                                       # бля, блять, блядь
    r"\bмуд(?:ак|ил|ач)\w*",                                        # мудак, мудила
    r"\bпид[оа]р\w*", r"\bпидр\w*",                                 # пидор, пидорас
    r"\bпедик(?:и|а|у|ом|ов|е)?\b",
    r"\bгандон\w*", r"\bзалуп\w*", r"\bшлюх\w*",
    r"\bманд(?:а|ы|у|ой)\b",
    r"\bдроч\w*",
    r"\bсук(?:а|и|у|ой|ами)\b", r"\bсучар\w*",
]
_RU_SLURS = [
    r"\bчурк\w*", r"\bхач(?:и|ей|ам|ом|а)?\b", r"\bчерномаз\w*",
    r"\bниггер\w*", r"\bузкоглаз\w*",
]
# --- Английский. «f\w*k» ловил «Fukushima», «slut\w*» — «Slutsk». ---------------
_EN_PROFANITY = [
    r"\b(?:mother)?f+u+c+k+\w*",                                    # fuck, fucking, motherfucker
    r"\bf[u*]+[c*]+k+\w*", r"\bf\*+k\w*",                           # f*ck, f**k
    r"\bfuk(?:ing|in|ed|er|s)?\b",
    r"\b(?:bull)?sh[i*]t\w*",                                       # shit, bullshit, sh*t
    r"\bb[i*]tch\w*",
    r"\bas+holes?\b", r"\basshat\w*", r"\b(?:dumb|jack)as+\w*",
    r"\bdick(?:head|wad)s?\b",
    r"\bc[u*]nts?\b",
    r"\bwhores?\b", r"\bsluts?\b", r"\bslutty\b",
    r"\bcocksuck\w*", r"\bwank(?:er|ers)?\b", r"\btwats?\b",
    r"\bbastards?\b",
]
_EN_SLURS = [
    r"\bnigg(?:er|a)s?\b", r"\bfag(?:got)?s?\b", r"\bkikes?\b",
    r"\bretard(?:ed|s)?\b", r"\btrann(?:y|ies)\b", r"\bspics?\b",
]
# Русский мат латиницей. «huy» не включён: это вьетнамское имя.
_RU_TRANSLIT = [
    r"\bbly(?:a|at|ad)\w*", r"\bpizd\w*", r"\b(?:na|po|oh)hu(?:y|i|e)\w*", r"\bxu[yi]\b",
    r"\bpid(?:o|a)r\w*", r"\bebat\w*", r"\bebal\w*", r"\bzaeb\w*", r"\bdolboeb\w*",
    r"\bmudak\w*", r"\bgandon\w*", r"\bsuchar\w*",
]

_FLAGS = re.IGNORECASE | re.UNICODE


def _compile(patterns: list) -> list:
    return [re.compile(p, _FLAGS) for p in patterns]


RULES = [
    {"category": "profanity_ru",          "variant": "ru", "kind": "profanity", "patterns": _compile(_RU_PROFANITY)},
    {"category": "slur_ru",               "variant": "ru", "kind": "slur",      "patterns": _compile(_RU_SLURS)},
    {"category": "profanity_en",          "variant": "en", "kind": "profanity", "patterns": _compile(_EN_PROFANITY)},
    {"category": "slur_en",               "variant": "en", "kind": "slur",      "patterns": _compile(_EN_SLURS)},
    {"category": "profanity_ru_translit", "variant": "en", "kind": "profanity", "patterns": _compile(_RU_TRANSLIT)},
]


def mask(word: str) -> str:
    """'слово' → 'с****': мат не тиражируется в логах и интерфейсе."""
    word = word.strip()
    return word[0] + "*" * (len(word) - 1) if len(word) > 1 else "*"


def regex_check(text: str) -> dict:
    """{"hit": bool, "kinds": set, "categories": [...], "fragments": [...] (маскированные, до 5)}"""
    variants = build_variants(text)
    kinds, categories, fragments = set(), [], []
    for rule in RULES:
        haystack = variants[rule["variant"]]
        for pattern in rule["patterns"]:
            for match in pattern.finditer(haystack):
                kinds.add(rule["kind"])
                if rule["category"] not in categories:
                    categories.append(rule["category"])
                masked = mask(match.group(0))
                if masked not in fragments:
                    fragments.append(masked)
    return {"hit": bool(kinds), "kinds": kinds, "categories": categories, "fragments": fragments[:5]}


def detect_language(text: str) -> str:
    """Грубо по алфавиту: 'ru', 'en', 'mixed', 'unknown'."""
    cyr = len(re.findall(r"[а-яё]", text, re.IGNORECASE))
    lat = len(re.findall(r"[a-z]", text, re.IGNORECASE))
    total = cyr + lat
    if total == 0:
        return "unknown"
    share = cyr / total
    if share > 0.8:
        return "ru"
    if share < 0.2:
        return "en"
    return "mixed"

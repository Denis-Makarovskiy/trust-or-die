"""
Content & Tone — follows content_tone_modes.md.
Brain-Rot mode: aggressive, meme, absurd.
Core rule: all NPCs always claim to be honest, always justify betrayal.
"""
import random


# ── Pre-round phrases (step 4 display) ───────────────────────────────────────
# Always positive/misleading to create false sense of security

PRE_ROUND_PHRASES: dict[str, list] = {
    "saint": [
        "Я человек простой, давай по-честному",
        "Со мной без обмана. Всё чисто.",
        "Я не такой как остальные",
        "По рукам — по-честному",
        "Доверяй, и я доверяю",
    ],
    "rat": [
        "Я честный партнёр. Доверься мне.",
        "Слышал о тебе только хорошее",
        "Ты же знаешь — я всегда по-честному",
        "Давай по-братски, без лишних вопросов",
        "Я не из этих. Честно работаю.",
    ],
    "tit_for_tat": [
        "Как ты — так и я. По-братски.",
        "Давай по-человечески, без подстав",
        "Я нормально начну — посмотрим",
        "По-братски работаем",
        "Зеркально — честно и выгодно",
    ],
    "grudger": [
        "Я доверяю людям. Пока не дали повод.",
        "Обмани — пожалеешь",
        "Я всегда помню, кто меня подвёл",
        "Честным — честно. Это моё правило.",
        "Я серьёзный человек. Работаем?",
    ],
    "random": [
        "Как пойдёт, посмотрим",
        "Сегодня настроение хорошее",
        "Я открытый человек. Давай.",
        "Без лишних вопросов — просто бизнес",
        "Как карта ляжет",
    ],
    "manipulator": [
        "Я твой лучший партнёр. Поверь.",
        "Работаем долгосрочно. Выгодно обоим.",
        "Я вижу в тебе потенциал",
        "Это не просто сделка — это инвестиция в отношения",
        "Доверие строится годами. Начнём сегодня.",
    ],
}


# ── Post-round justification phrases ─────────────────────────────────────────
# NPCs never admit wrongdoing; always rationalize

# When NPC betrayed the player
_BETRAY_JUSTIFICATION: dict[str, list] = {
    "saint": [
        "Прости. Это было необходимо.",
        "Так получилось. Я не хотел.",
        "Иногда честность — это вот так",
    ],
    "rat": [
        "Без обид. Просто бизнес.",
        "Ты бы сделал так же.",
        "Это не кидок — это стратегия.",
        "Не кидай. Или кидай. Я кинул.",
    ],
    "tit_for_tat": [
        "Как ты — так и я",
        "Я же нормально начал",
        "Ты первый начал. Помнишь?",
    ],
    "grudger": [
        "Я тебе поверил. Больше не буду.",
        "Теперь всё. До свидания.",
        "Я помню всё. Навсегда.",
        "Это называется — последствия",
    ],
    "random": [
        "Сегодня настроение такое",
        "Как пойдёт, так и вышло",
        "Это случайность, не обижайся",
    ],
    "manipulator": [
        "Это не предательство — это рост",
        "Ты просто не понял стратегию",
        "Я же говорил — думай долгосрочно",
        "Delayed exploitation — классика",
        "Ученик не осилил курс",
    ],
}

# When NPC trusted but player betrayed
_TRUST_BUT_BETRAYED: dict[str, list] = {
    "saint": [
        "Как ты мог...",
        "Я верил тебе.",
        "Разочарован. Честно.",
    ],
    "rat": [
        "Ничего. Я запомню.",
        "Неплохо сыграно.",
        "Теперь правила поменялись",
    ],
    "tit_for_tat": [
        "Окей. Теперь я знаю как с тобой.",
        "Зеркало работает в обе стороны.",
        "Сам выбрал.",
    ],
    "grudger": [
        "Всё. Конец доверию.",
        "Запомнил. Навсегда.",
        "Одного раза достаточно.",
    ],
    "random": [
        "Ладно, в следующий раз посмотрим",
        "Интересный ход",
        "Норм",
    ],
    "manipulator": [
        "Ученик превзошёл учителя",
        "Неожиданно. Уважаю.",
        "Это ты сам придумал или подсказали?",
    ],
}

# Both trusted
_MUTUAL_TRUST: list = [
    "Приятно работать с нормальными людьми",
    "Вот так и надо",
    "Взаимовыгодно. Редкость.",
    "Я же говорил — по-честному выгоднее",
    "Обоим хорошо. Так и должно быть.",
]

# Both betrayed
_MUTUAL_BETRAY: list = [
    "Оба хороши",
    "Предсказуемо",
    "В этом мире по-другому нельзя",
    "Ноль — это тоже результат",
    "Честная ничья",
]


# ── System result texts ───────────────────────────────────────────────────────

_RESULT_TEXTS: dict[tuple, list] = {
    ("trust",  "trust"):  [
        "Взаимное доверие. Редкость.",
        "Оба сыграли честно.",
        "Иногда это работает.",
        "Мир не такой плохой. Иногда.",
    ],
    ("trust",  "betray"): [
        "Ты доверился. Он нет.",
        "Опять поверил.",
        "Классика.",
        "Ожидаемо.",
        "Ты странный. Он нет.",
    ],
    ("betray", "trust"):  [
        "Ты кинул. Он не ожидал.",
        "Быстрые деньги.",
        "Он верил тебе.",
        "Жёстко, но эффективно.",
        "Крыса на марше.",
    ],
    ("betray", "betray"): [
        "Никто никому не доверяет. Логично.",
        "Оба знали правила.",
        "Мир такой.",
        "Взаимное уважение крыс.",
    ],
}


# ── End-game labels ───────────────────────────────────────────────────────────

def get_endgame_label(capital: int, reputation: int, betray_count: int, total_rounds: int) -> tuple:
    """
    Returns (label: str, description: str) based on play style.
    Follows progression_design.md §Endgame.
    """
    betray_ratio = betray_count / max(1, total_rounds)

    if betray_ratio > 0.6 and capital > 20:
        return (
            "КРЫСА",
            "Высокий доход. Нулевая совесть. Типичная история успеха."
        )
    elif betray_ratio > 0.6 and capital <= 20:
        return (
            "РАЗРУШИТЕЛЬ",
            "Предавал всех. Но даже это не помогло."
        )
    elif reputation >= 70 and capital < 15:
        return (
            "НАИВНЫЙ",
            "Честный человек в мире без правил. Уважаю, но..."
        )
    elif betray_ratio < 0.35 and capital >= 20 and reputation >= 60:
        return (
            "СТРАТЕГ",
            "Баланс доверия и расчёта. Редкость в этом мире."
        )
    else:
        return (
            "РАЗРУШИТЕЛЬ",
            "Ни рыба ни мясо. Хаос без прибыли."
        )


# ── Public API ────────────────────────────────────────────────────────────────

def get_pre_round_phrase(npc_type: str) -> str:
    phrases = PRE_ROUND_PHRASES.get(npc_type, ["Давай по делу"])
    return random.choice(phrases)


def get_post_round_phrase(npc_type: str, player_move: str, npc_move: str) -> str:
    if player_move == "trust" and npc_move == "trust":
        return random.choice(_MUTUAL_TRUST)
    if player_move == "betray" and npc_move == "betray":
        return random.choice(_MUTUAL_BETRAY)
    if npc_move == "betray":
        phrases = _BETRAY_JUSTIFICATION.get(npc_type, ["Так получилось"])
        return random.choice(phrases)
    # npc_move == "trust", player_move == "betray"
    phrases = _TRUST_BUT_BETRAYED.get(npc_type, ["Запомнил"])
    return random.choice(phrases)


def get_result_text(player_move: str, npc_move: str) -> str:
    texts = _RESULT_TEXTS.get((player_move, npc_move), ["Результат"])
    return random.choice(texts)

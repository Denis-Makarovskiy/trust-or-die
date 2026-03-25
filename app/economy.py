"""
Economy & Balance — follows economy_balance.md exactly.
All deterministic (no randomness here).
"""

# ── Level tables ─────────────────────────────────────────────────────────────

STAKE_BY_LEVEL: dict[int, int] = {1: 1, 2: 3, 3: 5, 4: 10}

BASE_INCOME_BY_LEVEL: dict[int, int] = {1: 1, 2: 2, 3: 3, 4: 5}

LEVEL_NAMES: dict[int, str] = {
    1: "Ларёк",
    2: "Магазин",
    3: "Сеть",
    4: "Опт",
}

# ── Upgrade tables ────────────────────────────────────────────────────────────

# Minimum capital AND reputation required to *unlock* upgrade offer
UPGRADE_REQUIREMENTS: dict[int, dict] = {
    2: {"capital": 10, "reputation": 40},
    3: {"capital": 20, "reputation": 55},
    4: {"capital": 40, "reputation": 70},
}

# Capital cost deducted when upgrading
UPGRADE_COSTS: dict[int, int] = {2: 10, 3: 20, 4: 40}

# ── Payoff matrix ─────────────────────────────────────────────────────────────
# (player_move, npc_move) → base delta (multiplied by stake)
PAYOFF_MATRIX: dict[tuple, int] = {
    ("trust",  "trust"):  1,
    ("trust",  "betray"): -1,
    ("betray", "trust"):  2,
    ("betray", "betray"): 0,
}

# ── Reputation deltas ─────────────────────────────────────────────────────────
REP_DELTA: dict[tuple, int] = {
    ("trust",  "trust"):  2,
    ("betray", "trust"):  -3,
    ("trust",  "betray"): 1,
    ("betray", "betray"): -1,
}

MAX_DAYS = 30


# ── Calculation helpers ───────────────────────────────────────────────────────

def calculate_income(level: int, reputation: int) -> int:
    """income = base_income[level] * (0.5 + reputation/100)  — rounded, min 0."""
    base = BASE_INCOME_BY_LEVEL.get(level, 1)
    multiplier = 0.5 + reputation / 100.0
    return max(0, round(base * multiplier))


def get_stake(level: int) -> int:
    return STAKE_BY_LEVEL.get(level, 1)


def calculate_payoff(player_move: str, npc_move: str, level: int) -> int:
    base = PAYOFF_MATRIX[(player_move, npc_move)]
    return base * get_stake(level)


def calculate_rep_delta(player_move: str, npc_move: str) -> int:
    return REP_DELTA[(player_move, npc_move)]


def clamp_reputation(rep: int) -> int:
    """Clamp to [0, 100] per game_rules_spec.md."""
    return max(0, min(100, rep))


# ── Bankruptcy ────────────────────────────────────────────────────────────────

def check_bankruptcy(capital: int) -> bool:
    return capital <= 0


def apply_bankruptcy(player) -> tuple:
    """
    Recovery formula: recovered = invested_amount * 0.7; capital = max(1, recovered)
    Penalties: level -1, reputation -20
    If level == 1: game over
    Returns (new_capital, new_level, new_reputation, game_over: bool)
    """
    recovered = round(player.invested_amount * 0.7)
    new_capital = max(1, recovered)
    new_rep = clamp_reputation(player.reputation - 20)

    if player.level <= 1:
        return new_capital, 1, new_rep, True

    new_level = player.level - 1
    return new_capital, new_level, new_rep, False


# ── Upgrades ──────────────────────────────────────────────────────────────────

def check_upgrade_available(player) -> bool:
    """True if player meets capital+reputation threshold for next level."""
    next_level = player.level + 1
    if next_level > 4:
        return False
    reqs = UPGRADE_REQUIREMENTS.get(next_level)
    if not reqs:
        return False
    return player.capital >= reqs["capital"] and player.reputation >= reqs["reputation"]


def apply_upgrade(player) -> tuple:
    """
    Deduct upgrade cost, increment level.
    Returns (new_capital, new_level, success: bool)
    """
    next_level = player.level + 1
    cost = UPGRADE_COSTS.get(next_level)
    if cost is None or player.capital < cost:
        return player.capital, player.level, False
    return player.capital - cost, next_level, True

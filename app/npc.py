"""
NPC archetypes — follows npc_archetypes.md exactly.
6 types: saint, rat, tit_for_tat, grudger, random, manipulator
"""
import random
from app.models import NPCState, NPCMemory

# ── Display names ─────────────────────────────────────────────────────────────

NPC_DISPLAY_NAMES: dict[str, str] = {
    "saint":       "Кузьмич",
    "rat":         "Скользкий",
    "tit_for_tat": "Братан",
    "grudger":     "Обидчивый",
    "random":      "Лотерея",
    "manipulator": "Бизнес-коуч",
}

ALL_TYPES = list(NPC_DISPLAY_NAMES.keys())


# ── NPC pool generation ───────────────────────────────────────────────────────

def _get_weights(day: int, reputation: int) -> dict:
    """
    NPC pool weights per progression_design.md day-based curve.
    Randomness allowed here per game_rules_spec.md.
    """
    if day <= 10:
        w = {"saint": 4, "rat": 1, "tit_for_tat": 3, "grudger": 1, "random": 2, "manipulator": 1}
    elif day <= 20:
        w = {"saint": 2, "rat": 3, "tit_for_tat": 2, "grudger": 2, "random": 2, "manipulator": 2}
    else:
        # Days 21-30: toxic environment
        w = {"saint": 1, "rat": 4, "tit_for_tat": 1, "grudger": 2, "random": 2, "manipulator": 4}

    # High reputation → slightly more honest NPCs
    if reputation >= 70:
        w["saint"] = w["saint"] + 1
        w["rat"] = max(1, w["rat"] - 1)
    # Low reputation → more rats
    elif reputation < 30:
        w["rat"] = w["rat"] + 2
        w["saint"] = max(1, w["saint"] - 1)

    return w


def generate_npc(day: int, reputation: int, npc_pool: list) -> NPCState:
    """
    Select NPC for this round.
    30% chance to return a returning NPC (with existing memory) if pool non-empty.
    Otherwise weighted random selection by day/reputation.
    """
    if npc_pool and random.random() < 0.30:
        return random.choice(npc_pool)

    weights = _get_weights(day, reputation)
    types = list(weights.keys())
    probs = [weights[t] for t in types]
    chosen_type = random.choices(types, weights=probs, k=1)[0]

    npc_id = f"{chosen_type}_{len(npc_pool) + 1}"
    return NPCState(
        id=npc_id,
        npc_type=chosen_type,
        display_name=NPC_DISPLAY_NAMES[chosen_type],
        memory=NPCMemory(),
    )


# ── NPC decision logic ────────────────────────────────────────────────────────

def decide_npc_move(npc: NPCState, day: int) -> str:
    """
    Resolve NPC action based on archetype strategy and memory.
    Randomness allowed only for: random, manipulator timing (per game_rules_spec.md).
    """
    t = npc.npc_type
    mem = npc.memory

    if t == "saint":
        # Always trusts — no memory used
        return "trust"

    elif t == "rat":
        # Always betrays — no memory used
        return "betray"

    elif t == "tit_for_tat":
        # First move: trust. Then: copy last player move.
        if mem.interaction_count == 0:
            return "trust"
        return mem.last_player_move if mem.last_player_move else "trust"

    elif t == "grudger":
        # Trust until first betray from player, then always betray (permanent)
        if mem.trust_broken:
            return "betray"
        return "trust"

    elif t == "random":
        # Pure random — allowed per spec
        return random.choice(["trust", "betray"])

    elif t == "manipulator":
        # Trust for first 3 encounters, then random betrayal window opens.
        # Once betrayed (last_npc_move == "betray"), always betray.
        if mem.last_npc_move == "betray":
            return "betray"
        if mem.interaction_count < 3:
            return "trust"
        # Random timing window — 40% chance to betray per round (allowed per spec)
        if random.random() < 0.40:
            return "betray"
        return "trust"

    # Fallback
    return "trust"


# ── Memory update ─────────────────────────────────────────────────────────────

def update_npc_memory(npc: NPCState, player_move: str, npc_move: str) -> NPCState:
    """Update NPC memory fields after round. Mutates in place, also returns."""
    npc.memory.last_player_move = player_move
    npc.memory.last_npc_move = npc_move
    npc.memory.interaction_count += 1
    if player_move == "betray":
        npc.memory.trust_broken = True
    return npc

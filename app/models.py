"""
State model — all dataclasses, JSON-serialisable.
Follows state_model.md exactly.
"""
from dataclasses import dataclass, field
from typing import Optional, List


@dataclass
class NPCMemory:
    last_player_move: str = ""
    trust_broken: bool = False
    interaction_count: int = 0
    last_npc_move: str = ""


@dataclass
class NPCState:
    id: str
    npc_type: str
    display_name: str
    memory: NPCMemory = field(default_factory=NPCMemory)


@dataclass
class PlayerState:
    capital: int = 5
    reputation: int = 50
    level: int = 1
    day: int = 0
    invested_amount: int = 5   # capital at start of round (for bankruptcy recovery)
    last_action: str = ""
    bankruptcy_flag: bool = False


@dataclass
class RoundResult:
    player_move: str
    npc_move: str
    outcome: str          # "win" / "lose" / "neutral"
    delta_capital: int
    delta_reputation: int
    stake: int
    npc_id: str


@dataclass
class GameSession:
    session_id: str
    current_day: int = 0
    player: PlayerState = field(default_factory=PlayerState)
    active_npc: Optional[NPCState] = None
    npc_pool: List[NPCState] = field(default_factory=list)
    history: List[RoundResult] = field(default_factory=list)
    game_over: bool = False
    # last_event drives template state:
    # "normal" | "result" | "upgrade_available" | "bankruptcy" | "end"
    last_event: str = "normal"
    pending_result: Optional[RoundResult] = None
    upgrade_available: bool = False
    # --- display-only transient fields (not persisted, but stored in memory) ---
    active_npc_phrase: str = ""    # pre-round phrase shown before player acts
    npc_post_phrase: str = ""      # NPC's post-round justification
    result_text: str = ""          # system summary text

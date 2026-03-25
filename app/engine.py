"""
Core game engine.
Execution order strictly follows game_rules_spec.md §Execution Order.
"""
from app.models import GameSession, PlayerState, RoundResult
from app import economy, npc as npc_module, content


MAX_DAYS = economy.MAX_DAYS


# ── Session initialisation ────────────────────────────────────────────────────

def start_new_game(session_id: str) -> GameSession:
    session = GameSession(session_id=session_id)
    session.player = PlayerState(
        capital=5,
        reputation=50,
        level=1,
        day=0,
        invested_amount=5,
    )
    session.npc_pool = []
    session.history = []
    session.game_over = False
    session.last_event = "normal"
    # Prepare day 1 immediately so the player sees an NPC on first load
    _prepare_next_round(session)
    return session


# ── Round preparation (steps 1-4 of execution order) ─────────────────────────

def _prepare_next_round(session: GameSession) -> None:
    """
    Step 1 – Increment day counter
    Step 2 – Calculate and apply income
    Step 3 – Generate NPC (or select returning NPC)
    Step 4 – Present NPC to player (store phrase)
    """
    # 1. Increment day
    session.current_day += 1
    session.player.day = session.current_day

    # 2. Income
    income = economy.calculate_income(session.player.level, session.player.reputation)
    session.player.capital += income
    # Track invested_amount AFTER income for bankruptcy recovery formula
    session.player.invested_amount = session.player.capital

    # 3. Generate NPC
    session.active_npc = npc_module.generate_npc(
        session.current_day,
        session.player.reputation,
        session.npc_pool,
    )

    # 4. Pre-round phrase (always deceptively positive per content_tone_modes.md)
    session.active_npc_phrase = content.get_pre_round_phrase(session.active_npc.npc_type)

    # Reset result fields
    session.pending_result = None
    session.npc_post_phrase = ""
    session.result_text = ""
    session.last_event = "normal"
    session.upgrade_available = economy.check_upgrade_available(session.player)


# ── Round resolution (steps 5-11 of execution order) ─────────────────────────

def resolve_round(session: GameSession, player_move: str) -> GameSession:
    """
    Step 5  – Player input received (passed as argument)
    Step 6  – Resolve NPC decision
    Step 7  – Calculate payoff (apply stake multiplier)
    Step 8  – Apply results: update capital + reputation
    Step 9  – Update NPC memory
    Step 10 – Append RoundResult to history
    Step 11 – Check events: bankruptcy → upgrade → endgame
    """

    # 5. Record player action
    session.player.last_action = player_move

    # 6. NPC decision
    npc_move = npc_module.decide_npc_move(session.active_npc, session.current_day)

    # 7. Payoff calculation
    stake = economy.get_stake(session.player.level)
    delta_capital = economy.calculate_payoff(player_move, npc_move, session.player.level)
    delta_reputation = economy.calculate_rep_delta(player_move, npc_move)

    outcome = "win" if delta_capital > 0 else ("lose" if delta_capital < 0 else "neutral")

    # 8. Apply results
    session.player.capital += delta_capital
    session.player.reputation = economy.clamp_reputation(
        session.player.reputation + delta_reputation
    )

    # 9. Update NPC memory
    session.active_npc = npc_module.update_npc_memory(
        session.active_npc, player_move, npc_move
    )

    # Persist updated NPC back into pool
    ids = [n.id for n in session.npc_pool]
    if session.active_npc.id in ids:
        session.npc_pool[ids.index(session.active_npc.id)] = session.active_npc
    else:
        session.npc_pool.append(session.active_npc)

    # 10. Append RoundResult
    round_result = RoundResult(
        player_move=player_move,
        npc_move=npc_move,
        outcome=outcome,
        delta_capital=delta_capital,
        delta_reputation=delta_reputation,
        stake=stake,
        npc_id=session.active_npc.id,
    )
    session.history.append(round_result)
    session.pending_result = round_result

    # Store display texts
    session.npc_post_phrase = content.get_post_round_phrase(
        session.active_npc.npc_type, player_move, npc_move
    )
    session.result_text = content.get_result_text(player_move, npc_move)

    # 11. Check events — strict order: bankruptcy → upgrade → endgame
    bankruptcy_triggered = False

    # 11a. Bankruptcy
    if economy.check_bankruptcy(session.player.capital):
        new_capital, new_level, new_rep, game_over = economy.apply_bankruptcy(session.player)
        session.player.capital = new_capital
        session.player.reputation = new_rep
        session.last_event = "bankruptcy"
        bankruptcy_triggered = True

        if game_over:
            # Level 1 bankruptcy → game over (permanent)
            session.game_over = True
            # Don't check upgrade or endgame; return immediately
            return session
        else:
            session.player.level = new_level
            session.player.invested_amount = new_capital
            # Upgrade cancelled per spec ("Upgrade + Bankruptcy Same Turn")
            session.upgrade_available = False

    # 11b. Upgrade check (skipped if bankruptcy occurred)
    if not bankruptcy_triggered:
        session.upgrade_available = economy.check_upgrade_available(session.player)
        session.last_event = "upgrade_available" if session.upgrade_available else "result"

    # 11c. Endgame check — overrides everything if day limit reached
    if session.current_day >= MAX_DAYS:
        session.game_over = True
        session.last_event = "end"

    return session


# ── Upgrade action ────────────────────────────────────────────────────────────

def apply_upgrade(session: GameSession) -> GameSession:
    """Apply upgrade if affordable; update player level and capital."""
    new_capital, new_level, success = economy.apply_upgrade(session.player)
    if success:
        session.player.capital = new_capital
        session.player.level = new_level
        session.player.invested_amount = new_capital
        session.upgrade_available = False
    return session


# ── Advance to next round ─────────────────────────────────────────────────────

def next_day(session: GameSession) -> GameSession:
    """
    Clear result state and prepare next round.
    If game_over, only clears pending_result (to reveal end screen).
    """
    session.pending_result = None
    if session.game_over:
        return session          # Reveal end screen; don't advance day
    _prepare_next_round(session)
    return session

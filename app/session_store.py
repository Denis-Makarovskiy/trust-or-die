"""
In-memory session store — keyed by session_id (cookie).
No database, no persistence across server restart (MVP requirement).
"""
import uuid
from app.models import GameSession

_sessions: dict[str, GameSession] = {}


def create_session() -> tuple[str, GameSession]:
    from app.engine import start_new_game
    session_id = str(uuid.uuid4())
    session = start_new_game(session_id)
    _sessions[session_id] = session
    return session_id, session


def get_session(session_id: str | None) -> GameSession | None:
    if not session_id:
        return None
    return _sessions.get(session_id)


def save_session(session: GameSession) -> None:
    _sessions[session.session_id] = session


def delete_session(session_id: str) -> None:
    _sessions.pop(session_id, None)

"""
Trust or Die — Tornado entry point.
Single-screen, cookie-based sessions, no database.
"""
import os
import tornado.ioloop
import tornado.web
import jinja2

from app import session_store, engine, content
from app.economy import UPGRADE_COSTS, LEVEL_NAMES


# ── Jinja2 environment ────────────────────────────────────────────────────────

_TEMPLATE_DIR = os.path.join(os.path.dirname(__file__), "templates")
_jinja_env = jinja2.Environment(
    loader=jinja2.FileSystemLoader(_TEMPLATE_DIR),
    autoescape=jinja2.select_autoescape(["html"]),
)


# ── Base handler ──────────────────────────────────────────────────────────────

class BaseHandler(tornado.web.RequestHandler):

    def render_jinja(self, template_name: str, **ctx):
        tmpl = _jinja_env.get_template(template_name)
        self.finish(tmpl.render(**ctx))

    def build_context(self, session) -> dict:
        betray_count = sum(1 for r in session.history if r.player_move == "betray")
        label, desc = content.get_endgame_label(
            session.player.capital,
            session.player.reputation,
            betray_count,
            len(session.history),
        )
        next_level = session.player.level + 1
        upgrade_cost = UPGRADE_COSTS.get(next_level, 0)
        return {
            "session": session,
            "level_names": LEVEL_NAMES,
            "endgame_label": label,
            "endgame_desc": desc,
            "upgrade_cost": upgrade_cost,
        }

    def get_session(self):
        sid = self.get_cookie("game_session")
        return session_store.get_session(sid)

    def set_session_cookie(self, session_id: str):
        self.set_cookie("game_session", session_id, expires_days=1, httponly=True)


# ── Handlers ──────────────────────────────────────────────────────────────────

class IndexHandler(BaseHandler):
    """GET / — load existing session or start a new game."""

    def get(self):
        session = self.get_session()
        if session and not session.game_over:
            self.render_jinja("game.html", **self.build_context(session))
            return

        session_id, session = session_store.create_session()
        self.set_session_cookie(session_id)
        self.render_jinja("game.html", **self.build_context(session))


class NewGameHandler(BaseHandler):
    """GET /new — force-start a new game."""

    def get(self):
        session_id, session = session_store.create_session()
        self.set_session_cookie(session_id)
        self.render_jinja("game.html", **self.build_context(session))


class ActionHandler(BaseHandler):
    """POST /action — player chooses Trust or Betray."""

    def post(self):
        session = self.get_session()

        # Guard
        if not session or session.game_over or session.pending_result:
            self.redirect("/")
            return

        move = self.get_argument("move", "")
        if move not in ("trust", "betray"):
            self.redirect("/")
            return

        session = engine.resolve_round(session, move)
        session_store.save_session(session)
        self.render_jinja("game.html", **self.build_context(session))


class ContinueHandler(BaseHandler):
    """POST /continue — advance past result / bankruptcy to next day (or end screen)."""

    def post(self):
        session = self.get_session()
        if not session:
            self.redirect("/")
            return

        session = engine.next_day(session)
        session_store.save_session(session)
        self.render_jinja("game.html", **self.build_context(session))


class UpgradeHandler(BaseHandler):
    """POST /upgrade — accept or skip upgrade offer, then advance to next day."""

    def post(self):
        session = self.get_session()
        if not session or session.game_over:
            self.redirect("/")
            return

        action = self.get_argument("action", "skip")
        if action == "upgrade":
            session = engine.apply_upgrade(session)

        session = engine.next_day(session)
        session_store.save_session(session)
        self.render_jinja("game.html", **self.build_context(session))


# ── App factory ───────────────────────────────────────────────────────────────

def make_app():
    static_dir = os.path.join(os.path.dirname(__file__), "static")
    return tornado.web.Application(
        [
            (r"/",         IndexHandler),
            (r"/new",      NewGameHandler),
            (r"/action",   ActionHandler),
            (r"/continue", ContinueHandler),
            (r"/upgrade",  UpgradeHandler),
            (r"/static/(.*)", tornado.web.StaticFileHandler, {"path": static_dir}),
        ],
        debug=False,
        xsrf_cookies=False,   # MVP — no CSRF protection needed
    )


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    app = make_app()
    app.listen(port)
    print(f"Trust or Die running on http://localhost:{port}")
    tornado.ioloop.IOLoop.current().start()

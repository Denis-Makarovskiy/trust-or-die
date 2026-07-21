"""
Антихрупкость — статический сервер.

Вся игра — на клиенте (Canvas + JS). Серверу остаётся только раздать файлы.
Можно так же просто открыть index.html в браузере напрямую.
"""
import os
import tornado.ioloop
import tornado.web

ROOT = os.path.dirname(os.path.abspath(__file__))


def make_app():
    return tornado.web.Application(
        [
            (r"/",              tornado.web.StaticFileHandler, {"path": ROOT, "default_filename": "index.html"}),
            (r"/(index\.html)", tornado.web.StaticFileHandler, {"path": ROOT}),
            (r"/static/(.*)",   tornado.web.StaticFileHandler, {"path": os.path.join(ROOT, "static")}),
        ],
        debug=False,
    )


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    make_app().listen(port)
    print(f"Антихрупкость running on http://localhost:{port}")
    tornado.ioloop.IOLoop.current().start()

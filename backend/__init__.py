from pathlib import Path
from flask import Flask

from backend.routes.level_routes import level_bp
from backend.routes.page_routes import page_bp


def create_app():
    project_root = Path(__file__).resolve().parent.parent
    frontend_root = project_root / "frontend"

    app = Flask(
        __name__,
        template_folder=str(frontend_root / "templates"),
        static_folder=str(frontend_root / "static"),
        static_url_path="/static",
    )
    app.config.from_pyfile("config.py")
    app.config["TEMPLATES_AUTO_RELOAD"] = True

    app.register_blueprint(page_bp)
    app.register_blueprint(level_bp, url_prefix="/api/levels")

    return app

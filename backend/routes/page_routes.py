from flask import Blueprint, current_app, render_template, send_from_directory

page_bp = Blueprint("pages", __name__)

@page_bp.get("/")
def home():
    return render_template("index.html")

@page_bp.get("/game")
def game_page():
    return render_template("game.html")

@page_bp.get("/editor")
def editor_page():
    return render_template("editor.html")

@page_bp.get("/levels")
def levels_page():
    return render_template("levels.html")

@page_bp.get("/script-guide")
def script_guide():
    return render_template("script_guide.html")

@page_bp.get("/script-worker.js")
def script_worker():
    worker_directory = current_app.config["PROJECT_ROOT"] / "frontend" / "static" / "js" / "game"
    response = send_from_directory(worker_directory, "object_script_worker.js", mimetype="text/javascript")
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; script-src 'unsafe-eval'; connect-src 'none'; "
        "object-src 'none'; base-uri 'none'; worker-src 'none'"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response

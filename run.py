from backend import create_app

app = create_app()

if __name__ == "__main__":
    app.run(debug=app.config["DEBUG"]) # True  (發佈前再改成app.config["DEBUG"])

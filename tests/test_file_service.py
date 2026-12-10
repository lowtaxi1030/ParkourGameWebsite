from backend.services.level_service import list_levels, load_level, save_level


def test_example_levels_are_listed_and_loaded(tmp_path):
    examples = tmp_path / "examples"
    examples.mkdir()
    (examples / "demo.json").write_text(
        '{"metadata":{"name":"Demo"},"settings":{"width":320},"objects":[]}',
        encoding="utf-8",
    )

    levels = list_levels(tmp_path)

    assert any(level["id"] == "demo" for level in levels)
    assert load_level(tmp_path, "demo")["metadata"]["name"] == "Demo"


def test_user_level_takes_precedence_over_example_with_same_id(tmp_path):
    examples = tmp_path / "examples"
    examples.mkdir()
    (examples / "demo.json").write_text(
        '{"metadata":{"name":"Example"},"settings":{"width":320},"objects":[]}',
        encoding="utf-8",
    )
    save_level(tmp_path, {
        "id": "demo",
        "metadata": {"name": "User copy"},
        "settings": {"width": 640, "height": 480},
        "objects": [],
    })

    demo = next(level for level in list_levels(tmp_path) if level["id"] == "demo")

    assert demo["source"] == "user"
    assert demo["name"] == "User copy"

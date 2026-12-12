from backend import create_app
from backend.services.level_service import save_level, load_level

def test_save_and_load_level(tmp_path):
    data = {
        "metadata": {"name": "Test Level"},
        "settings": {"width": 640, "height": 480},
        "objects": [],
    }
    saved = save_level(tmp_path, data)
    loaded = load_level(tmp_path, saved["id"])
    assert loaded["metadata"]["name"] == "Test Level"
    assert loaded["settings"]["viewport_width"] == 960
    assert loaded["settings"]["viewport_height"] == 540


def test_game_viewport_size_is_saved_and_validated(tmp_path):
    data = {
        "metadata": {"name": "Viewport Level"},
        "settings": {
            "width": 640,
            "height": 480,
            "viewport_width": 1280,
            "viewport_height": 720,
        },
        "objects": [],
    }

    saved = save_level(tmp_path, data)
    loaded = load_level(tmp_path, saved["id"])
    assert loaded["settings"]["viewport_width"] == 1280
    assert loaded["settings"]["viewport_height"] == 720

    for key, value in (("viewport_width", 1921), ("viewport_height", 1201)):
        try:
            invalid_data = {
                **data,
                "settings": {**data["settings"], key: value},
            }
            save_level(tmp_path, invalid_data)
            assert False, f"應拒絕超出範圍的遊戲畫面設定：{key}={value}"
        except ValueError as error:
            assert "不可大於" in str(error)


def test_level_api_lists_example_and_rejects_invalid_payload(tmp_path, monkeypatch):
    app = create_app()
    app.config["TESTING"] = True
    app.config["LEVELS_DIR"] = tmp_path
    client = app.test_client()

    empty_response = client.get("/api/levels/")
    assert empty_response.status_code == 200
    assert empty_response.get_json()["levels"] == []

    bad_response = client.post("/api/levels/", json={"metadata": {}})
    assert bad_response.status_code == 400
    assert "關卡" in bad_response.get_json()["error"]


def test_delete_api_removes_user_levels_but_preserves_examples(tmp_path):
    examples = tmp_path / "examples"
    examples.mkdir()
    (examples / "demo.json").write_text(
        '{"metadata":{"name":"Demo"},"settings":{"width":320},"objects":[]}',
        encoding="utf-8",
    )
    saved = save_level(tmp_path, {
        "id": "my_level",
        "metadata": {"name": "My Level"},
        "settings": {"width": 640, "height": 480},
        "objects": [],
    })

    app = create_app()
    app.config["TESTING"] = True
    app.config["LEVELS_DIR"] = tmp_path
    client = app.test_client()

    response = client.delete(f"/api/levels/{saved['id']}")

    assert response.status_code == 200
    assert not (tmp_path / "user" / "my_level.json").exists()
    assert client.get("/api/levels/demo").status_code == 200
    assert client.delete("/api/levels/demo").status_code == 404


def test_save_level_rejects_invalid_object(tmp_path):
    data = {
        "metadata": {"name": "Bad Level"},
        "settings": {"width": 640, "height": 480},
        "objects": [{
            "id": "platform_1",
            "type": "platform",
            "x": 620,
            "y": 0,
            "width": 64,
            "height": 32,
        }],
    }
    try:
        save_level(tmp_path, data)
        assert False, "應拒絕超出關卡範圍的物件"
    except ValueError as error:
        assert "超出關卡範圍" in str(error)


def test_save_level_rejects_duplicate_object_ids(tmp_path):
    item = {
        "id": "platform_1",
        "type": "platform",
        "x": 0,
        "y": 0,
        "width": 64,
        "height": 32,
    }
    data = {
        "metadata": {"name": "Duplicate IDs"},
        "settings": {"width": 640, "height": 480},
        "objects": [item, dict(item)],
    }
    try:
        save_level(tmp_path, data)
        assert False, "應拒絕重複的物件 ID"
    except ValueError as error:
        assert "重複" in str(error)


def test_spike_rotation_is_saved_and_loaded(tmp_path):
    data = {
        "metadata": {"name": "Spike Rotation"},
        "settings": {"width": 640, "height": 480},
        "objects": [{
            "id": "spike_1", "type": "spike", "x": 100, "y": 100,
            "width": 32, "height": 32, "rotation": 270,
        }],
    }
    saved = save_level(tmp_path, data)
    loaded = load_level(tmp_path, saved["id"])
    assert loaded["objects"][0]["rotation"] == 270


def test_checkpoint_object_is_saved_and_loaded(tmp_path):
    data = {
        "metadata": {"name": "Checkpoint Level"},
        "settings": {"width": 640, "height": 480},
        "objects": [{
            "id": "checkpoint_1", "type": "checkpoint", "x": 100, "y": 100,
            "width": 32, "height": 64,
        }],
    }
    saved = save_level(tmp_path, data)
    loaded = load_level(tmp_path, saved["id"])
    assert loaded["objects"][0]["type"] == "checkpoint"
    assert loaded["objects"][0]["color"] == "#22d3ee"
    assert loaded["objects"][0]["rotation"] == 0


def test_decoration_object_is_saved_and_loaded_as_non_gameplay_object(tmp_path):
    data = {
        "metadata": {"name": "Decoration Level"},
        "settings": {"width": 640, "height": 480},
        "objects": [{
            "id": "decoration_1", "type": "decoration", "x": 100, "y": 100,
            "width": 48, "height": 48,
        }],
    }

    saved = save_level(tmp_path, data)
    loaded = load_level(tmp_path, saved["id"])

    assert loaded["objects"][0]["type"] == "decoration"
    assert loaded["objects"][0]["color"] == "#94a3b8"
    assert loaded["objects"][0]["width"] == 48
    assert loaded["objects"][0]["height"] == 48


def test_portal_ids_are_saved_trimmed_and_defaulted(tmp_path):
    data = {
        "metadata": {"name": "Portal Level"},
        "settings": {"width": 640, "height": 480},
        "objects": [
            {
                "id": "portal_in", "type": "portal_entry", "portal_id": "  cave-1  ",
                "x": 100, "y": 100, "width": 32, "height": 64,
            },
            {
                "id": "portal_out", "type": "portal_exit",
                "x": 300, "y": 100, "width": 32, "height": 64,
            },
        ],
    }

    saved = save_level(tmp_path, data)
    loaded = load_level(tmp_path, saved["id"])
    assert [item["portal_id"] for item in loaded["objects"]] == ["cave-1", "1"]
    assert loaded["objects"][0]["color"] == "#22d3ee"
    assert loaded["objects"][1]["color"] == "#c084fc"


def test_portal_id_rejects_empty_non_string_and_oversized_values(tmp_path):
    data = {
        "metadata": {"name": "Invalid Portal"},
        "settings": {"width": 640, "height": 480},
        "objects": [{
            "id": "portal_in", "type": "portal_entry",
            "x": 100, "y": 100, "width": 32, "height": 64,
        }],
    }
    for portal_id in (" ", 12, "x" * 41):
        data["objects"][0]["portal_id"] = portal_id
        try:
            save_level(tmp_path, data)
            assert False, f"應拒絕無效的傳送門 ID：{portal_id!r}"
        except ValueError as error:
            assert "傳送門 ID" in str(error)


def test_portal_exit_ids_must_be_unique_but_entry_ids_may_repeat(tmp_path):
    data = {
        "metadata": {"name": "Portal IDs"},
        "settings": {"width": 640, "height": 480},
        "objects": [
            {
                "id": "entry_a", "type": "portal_entry", "portal_id": "cave",
                "x": 40, "y": 100, "width": 32, "height": 64,
            },
            {
                "id": "entry_b", "type": "portal_entry", "portal_id": "cave",
                "x": 100, "y": 100, "width": 32, "height": 64,
            },
            {
                "id": "exit_a", "type": "portal_exit", "portal_id": "cave",
                "x": 200, "y": 100, "width": 32, "height": 64,
            },
        ],
    }

    saved = save_level(tmp_path, data)
    assert len(saved["objects"]) == 3

    duplicate_exit = dict(data["objects"][2], id="exit_b", x=300)
    data["objects"].append(duplicate_exit)
    try:
        save_level(tmp_path, data)
        assert False, "應拒絕重複的傳送門出口 ID"
    except ValueError as error:
        assert "傳送門出口 ID 重複" in str(error)


def test_platform_rotation_is_saved_and_rotated_bounds_are_validated(tmp_path):
    data = {
        "metadata": {"name": "Rotated Platform"},
        "settings": {"width": 640, "height": 480},
        "objects": [{
            "id": "platform_rotated", "type": "platform", "x": 576, "y": 100,
            "width": 32, "height": 64, "rotation": 90,
        }],
    }
    saved = save_level(tmp_path, data)
    loaded = load_level(tmp_path, saved["id"])
    assert loaded["objects"][0]["rotation"] == 90

    data["objects"][0]["x"] = 600
    try:
        save_level(tmp_path, data)
        assert False, "應依旋轉後的外框拒絕超出關卡的物件"
    except ValueError as error:
        assert "超出關卡範圍" in str(error)


def test_legacy_flipped_spike_is_migrated_to_rotation(tmp_path):
    data = {
        "metadata": {"name": "Legacy Spike"},
        "settings": {"width": 640, "height": 480},
        "objects": [{
            "id": "spike_legacy", "type": "spike", "x": 100, "y": 100,
            "width": 32, "height": 32, "flipped": True,
        }],
    }
    saved = save_level(tmp_path, data)
    assert saved["objects"][0]["rotation"] == 180
    assert "flipped" not in saved["objects"][0]


def test_spike_rotation_rejects_unsupported_angle(tmp_path):
    data = {
        "metadata": {"name": "Bad Spike Rotation"},
        "settings": {"width": 640, "height": 480},
        "objects": [{
            "id": "spike_bad", "type": "spike", "x": 100, "y": 100,
            "width": 32, "height": 32, "rotation": 45,
        }],
    }
    try:
        save_level(tmp_path, data)
        assert False, "應拒絕不支援的尖刺角度"
    except ValueError as error:
        assert "只能是 0、90、180 或 270" in str(error)

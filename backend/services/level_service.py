import json
import math
import re
from pathlib import Path
from uuid import uuid4

SAFE_ID = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
ALLOWED_OBJECT_TYPES = {
    "platform", "decoration", "spike", "coin", "spawn", "checkpoint", "portal_entry", "portal_exit", "goal",
}
DEFAULT_OBJECT_COLORS = {
    "platform": "#60a5fa",
    "decoration": "#94a3b8",
    "spike": "#fb7185",
    "coin": "#fbbf24",
    "spawn": "#a3e635",
    "checkpoint": "#22d3ee",
    "portal_entry": "#22d3ee",
    "portal_exit": "#c084fc",
    "goal": "#facc15",
}
SAFE_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_OBJECT_SCRIPT_LENGTH = 50000
MAX_SHARED_SCRIPT_LENGTH = 50000


def _level_folder(levels_dir):
    folder = Path(levels_dir) / "user"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def _number(value, field, minimum=None, maximum=None):
    if isinstance(value, bool):
        raise ValueError(f"{field} 必須是數字。")
    try:
        result = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field} 必須是數字。")
    if not math.isfinite(result):
        raise ValueError(f"{field} 必須是有效數字。")
    if minimum is not None and result < minimum:
        raise ValueError(f"{field} 不可小於 {minimum}。")
    if maximum is not None and result > maximum:
        raise ValueError(f"{field} 不可大於 {maximum}。")
    return result


def validate_level(data):
    if not isinstance(data, dict):
        raise ValueError("關卡資料必須是 JSON 物件。")

    metadata = data.get("metadata")
    settings = data.get("settings")
    objects = data.get("objects")
    if not isinstance(metadata, dict) or not isinstance(settings, dict) or not isinstance(objects, list):
        raise ValueError("關卡必須包含 metadata、settings 及 objects。")
    if len(objects) > 5000:
        raise ValueError("單一關卡最多只能有 5000 個物件。")

    shared_script = data.get("shared_script", "")
    if not isinstance(shared_script, str) or len(shared_script) > MAX_SHARED_SCRIPT_LENGTH:
        raise ValueError(f"同關卡共用程式不可超過 {MAX_SHARED_SCRIPT_LENGTH} 個字元")

    level_id = data.get("id") or uuid4().hex[:12]
    if not isinstance(level_id, str) or not SAFE_ID.fullmatch(level_id):
        raise ValueError("關卡 ID 格式不正確。")

    width = int(_number(settings.get("width", 3200), "關卡寬度", 320, 100000))
    height = int(_number(settings.get("height", 960), "關卡高度", 320, 20000))
    viewport_width = int(_number(settings.get("viewport_width", 960), "遊戲畫面寬度", 320, 1920))
    viewport_height = int(_number(settings.get("viewport_height", 540), "遊戲畫面高度", 240, 1200))
    tile_size = int(_number(settings.get("tile_size", 32), "格子大小", 8, 256))
    gravity = _number(settings.get("gravity", 980), "重力", 0, 5000)
    move_speed = _number(settings.get("move_speed", 300), "角色移動速度", 50, 1000)
    jump_strength = _number(settings.get("jump_strength", 520), "角色跳躍力度", 100, 1500)

    normalized_objects = []
    seen_ids = set()
    seen_portal_exit_ids = set()
    for index, item in enumerate(objects):
        label = f"第 {index + 1} 個物件"
        if not isinstance(item, dict):
            raise ValueError(f"{label}資料格式不正確。")
        object_id = item.get("id")
        object_type = item.get("type")
        if not isinstance(object_id, str) or not SAFE_ID.fullmatch(object_id):
            raise ValueError(f"{label}缺少有效的物件 ID。")
        if object_id in seen_ids:
            raise ValueError(f"物件 ID 重複：{object_id}")
        seen_ids.add(object_id)
        if object_type not in ALLOWED_OBJECT_TYPES:
            raise ValueError(f"{label}的類型不支援。")

        x = _number(item.get("x"), f"{label} X 位置", 0, width)
        y = _number(item.get("y"), f"{label} Y 位置", 0, height)
        object_width = _number(item.get("width"), f"{label}寬度", 8, width)
        object_height = _number(item.get("height"), f"{label}高度", 8, height)
        old_rotation = item.get("rotation", 180 if object_type == "spike" and item.get("flipped") else 0)
        rotation = _number(old_rotation, f"{label}旋轉角度", 0, 270)
        if rotation not in {0, 90, 180, 270}:
            raise ValueError(f"{label}旋轉角度只能是 0、90、180 或 270。")
        sideways = rotation in {90, 270}
        bounds_width = object_height if sideways else object_width
        bounds_height = object_width if sideways else object_height
        bounds_x = x + (object_width - bounds_width) / 2
        bounds_y = y + (object_height - bounds_height) / 2
        if (
            bounds_x < 0 or bounds_y < 0 or
            bounds_x + bounds_width > width or bounds_y + bounds_height > height
        ):
            raise ValueError(f"{label}超出關卡範圍。")
        portal_id = None
        if object_type in {"portal_entry", "portal_exit"}:
            portal_id = item.get("portal_id", "1")
            if not isinstance(portal_id, str) or not portal_id.strip() or len(portal_id.strip()) > 40:
                raise ValueError(f"{label}的傳送門 ID 必須是 1 到 40 個字元。")
            portal_id = portal_id.strip()
            if object_type == "portal_exit":
                if portal_id in seen_portal_exit_ids:
                    raise ValueError(f"傳送門出口 ID 重複：{portal_id}")
                seen_portal_exit_ids.add(portal_id)

        color = item.get("color", DEFAULT_OBJECT_COLORS[object_type])
        if not isinstance(color, str) or not SAFE_COLOR.fullmatch(color):
            raise ValueError(f"{label}的顏色格式不正確，請使用 #RRGGBB。")
        script = item.get("script", "")
        if not isinstance(script, str) or len(script) > MAX_OBJECT_SCRIPT_LENGTH:
            raise ValueError(f"{label}的程式內容必須是文字，且不可超過 {MAX_OBJECT_SCRIPT_LENGTH} 個字元。")

        normalized_object = {
            "id": object_id,
            "type": object_type,
            "color": color.lower(),
            "x": x,
            "y": y,
            "width": object_width,
            "height": object_height,
            "rotation": int(rotation),
            "script": script,
        }
        if object_type == "platform":
            push_player = item.get("push_player", False)
            if not isinstance(push_player, bool):
                raise ValueError(f"{label} 的推開玩家設定必須是布林值")
            normalized_object["push_player"] = push_player
        if portal_id is not None:
            normalized_object["portal_id"] = portal_id
        normalized_objects.append(normalized_object)

    try:
        version = int(data.get("version", 1))
    except (TypeError, ValueError):
        raise ValueError("關卡版本格式不正確。")
    if version < 1 or version > 100:
        raise ValueError("關卡版本必須介於 1 到 100。")

    return {
        "id": level_id,
        "version": version,
        "shared_script": shared_script,
        "metadata": {
            "name": str(metadata.get("name", "未命名關卡"))[:80],
            "author": str(metadata.get("author", "Player"))[:40],
            "description": str(metadata.get("description", ""))[:500],
        },
        "settings": {
            "width": width,
            "height": height,
            "viewport_width": viewport_width,
            "viewport_height": viewport_height,
            "tile_size": tile_size,
            "gravity": gravity,
            "move_speed": move_speed,
            "jump_strength": jump_strength,
        },
        "objects": normalized_objects,
    }


def list_levels(levels_dir):
    results = []
    levels_path = Path(levels_dir)
    folders = [(levels_path / "examples", "example"), (levels_path / "user", "user")]
    for folder, source in folders:
        folder.mkdir(parents=True, exist_ok=True)
        for file_path in sorted(folder.glob("*.json")):
            try:
                data = json.loads(file_path.read_text(encoding="utf-8"))
                metadata = data.get("metadata", {})
                if not isinstance(metadata, dict):
                    metadata = {}
                results.append({
                    "id": file_path.stem,
                    "name": metadata.get("name", file_path.stem),
                    "author": metadata.get("author", "Unknown"),
                    "source": source,
                })
            except (OSError, json.JSONDecodeError):
                continue
    seen = {}
    unique_results = []
    for level in results:
        if level["id"] not in seen:
            seen[level["id"]] = len(unique_results)
            unique_results.append(level)
        elif level["source"] == "user":
            unique_results[seen[level["id"]]] = level
    return unique_results


def load_level(levels_dir, level_id):
    if not isinstance(level_id, str) or not SAFE_ID.fullmatch(level_id):
        return None
    levels_path = Path(levels_dir)
    candidates = [
        levels_path / "user" / f"{level_id}.json",
        levels_path / "examples" / f"{level_id}.json",
    ]
    for file_path in candidates:
        if not file_path.is_file():
            continue
        try:
            return json.loads(file_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
    return None


def save_level(levels_dir, data):
    normalized = validate_level(data)
    file_path = _level_folder(levels_dir) / f"{normalized['id']}.json"
    file_path.write_text(
        json.dumps(normalized, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return normalized


def delete_level(levels_dir, level_id):
    if not isinstance(level_id, str) or not SAFE_ID.fullmatch(level_id):
        return False

    file_path = Path(levels_dir) / "user" / f"{level_id}.json"
    try:
        file_path.unlink()
    except FileNotFoundError:
        return False
    return True

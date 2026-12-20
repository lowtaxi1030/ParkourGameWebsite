import { getLevel } from "../api.js";
import { overlapsSpike } from "./collision.js";
import { ObjectScriptRuntime } from "./object_script_runtime.js";
import { getObjectBounds, getObjectRotation, getObjectStrokeWidth } from "../shared/object_geometry.js";
import { GAME_CONFIG, PLAYER_SIZE } from "../shared/config.js";

const canvas = document.querySelector("#game-canvas");
const context = canvas?.getContext("2d");
const status = document.querySelector("#game-status");
const scriptErrorPanel = document.querySelector("#game-script-errors");
const scriptErrorList = document.querySelector("#game-script-error-list");
const restartButton = document.querySelector("#restart-game");
const returnEditorButton = document.querySelector("#return-editor");
const PROJECT_SHARED_SCRIPT_KEY = "parkour_project_shared_script";

const keys = new Set();
const collectedCoinIds = new Set();
const objectScriptRuntime = new ObjectScriptRuntime();
let level = null;
let player = null;
let gameViewWidth = GAME_CONFIG.canvasWidth;
let gameViewHeight = GAME_CONFIG.canvasHeight;
let respawnPoint = null;
let activeCheckpointId = null;
let portalCooldown = 0;
let cameraX = 0;
let cameraY = 0;
const CAMERA_SMOOTHING = 8;
let completed = false;
let lastTime = performance.now();

function showScriptError(objectId, message) {
    const item = document.createElement("li");
    const label = objectId === "@project_shared"
        ? "全部專案共用程式"
        : objectId === "@level_shared"
            ? "同關卡共用程式"
            : `物件 ${objectId}`;
    item.textContent = `${label}：${message}`;
    scriptErrorList.append(item);
    scriptErrorPanel.hidden = false;
}

function resizeCanvasBackingStore() {
    if (!canvas || !context) return;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    const pixelRatio = window.devicePixelRatio || 1;
    const backingWidth = Math.round(bounds.width * pixelRatio);
    const backingHeight = Math.round(bounds.height * pixelRatio);
    if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
        canvas.width = backingWidth;
        canvas.height = backingHeight;
    }
    context.setTransform(
        canvas.width / gameViewWidth, 0,
        0, canvas.height / gameViewHeight,
        0, 0
    );
}

window.addEventListener("resize", resizeCanvasBackingStore);
if (canvas?.parentElement && "ResizeObserver" in window) {
    new ResizeObserver(resizeCanvasBackingStore).observe(canvas.parentElement);
}

function overlaps(a, b) {
    return a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y;
}

function sweptBounds(previous, current) {
    const x = Math.min(previous.x, current.x);
    const y = Math.min(previous.y, current.y);
    return {
        x,
        y,
        width: Math.max(previous.x + current.width, current.x + current.width) - x,
        height: Math.max(previous.y + current.height, current.y + current.height) - y,
    };
}

function clampCamera(position, worldSize, viewSize) {
    return Math.max(0, Math.min(Math.max(0, worldSize - viewSize), position));
}

function updateCamera(delta) {
    if (!player || !level) return;

    const targetX = clampCamera(
        player.x - gameViewWidth * 0.35,
        level.settings.width,
        gameViewWidth
    );
    const targetY = clampCamera(
        player.y - gameViewHeight * 0.58,
        level.settings.height,
        gameViewHeight
    );

    // 使用時間差計算平滑程度，讓不同 FPS 下的跟隨速度接近。
    const smoothing = 1 - Math.exp(-CAMERA_SMOOTHING * delta);
    cameraX += (targetX - cameraX) * smoothing;
    cameraY += (targetY - cameraY) * smoothing;
}

function resetGame(message = "", resetCoins = false) {
    if (!level) return;
    portalCooldown = 0;
    if (resetCoins) collectedCoinIds.clear();
    const spawn = level.objects.find((object) => object.type === "spawn");
    const spawnBounds = spawn ? getObjectBounds(spawn) : null;
    if (!respawnPoint) {
        respawnPoint = { x: spawnBounds?.x ?? 64, y: spawnBounds?.y ?? 400 };
    }
    player = {
        x: respawnPoint.x,
        y: respawnPoint.y,
        width: spawnBounds?.width ?? PLAYER_SIZE.width,
        height: spawnBounds?.height ?? PLAYER_SIZE.height,
        vx: 0,
        vy: 0,
        grounded: false,
    };
    // 重置時直接把攝影機放到出生點附近，避免從關卡左上角滑過去。
    cameraX = clampCamera(player.x - gameViewWidth * 0.35, level.settings.width, gameViewWidth);
    cameraY = clampCamera(player.y - gameViewHeight * 0.58, level.settings.height, gameViewHeight);
    completed = false;
    status.textContent = message || `關卡：${level.metadata.name}`;
}

function draw() {
    if (!context || !level) return;

    context.clearRect(0, 0, gameViewWidth, gameViewHeight);
    context.fillStyle = "#101b2b";
    context.fillRect(0, 0, gameViewWidth, gameViewHeight);

    const objects = Array.isArray(level.objects) ? level.objects : [];
    context.save();
    context.translate(-cameraX, -cameraY);
    for (const object of objects) {
        if (object.type === "coin" && collectedCoinIds.has(object.id)) continue;
        const defaultColors = {
            platform: "#60a5fa",
            decoration: "#94a3b8",
            spike: "#fb7185",
            coin: "#fbbf24",
            spawn: "#a3e635",
            checkpoint: "#22d3ee",
            portal_entry: "#22d3ee",
            portal_exit: "#c084fc",
            goal: "#facc15",
        };
        const rotation = getObjectRotation(object);
        const bounds = getObjectBounds(object);
        const centerX = bounds.x + bounds.width / 2;
        const centerY = bounds.y + bounds.height / 2;
        context.fillStyle = object.color || defaultColors[object.type] || "#ffffff";
        context.save();
        context.translate(centerX, centerY);
        context.rotate(rotation * Math.PI / 180);
        if (object.type === "checkpoint") {
            const poleX = -object.width * 0.22;
            const checkpointColor = object.id === activeCheckpointId
                ? "#a3e635" : (object.color || defaultColors.checkpoint);
            context.strokeStyle = checkpointColor;
            context.fillStyle = checkpointColor;
            context.lineWidth = getObjectStrokeWidth(object);
            context.beginPath();
            context.moveTo(poleX - object.width * 0.18, object.height / 2);
            context.lineTo(poleX + object.width * 0.18, object.height / 2);
            context.moveTo(poleX, object.height / 2);
            context.lineTo(poleX, -object.height * 0.4);
            context.stroke();
            context.beginPath();
            context.moveTo(poleX, -object.height * 0.38);
            context.lineTo(object.width * 0.42, -object.height * 0.26);
            context.lineTo(poleX, -object.height * 0.06);
            context.closePath();
            context.fill();
        } else if (object.type === "portal_entry" || object.type === "portal_exit") {
            const radiusX = object.width * 0.4;
            const radiusY = object.height * 0.46;
            context.strokeStyle = object.color || defaultColors[object.type];
            context.lineWidth = getObjectStrokeWidth(object);
            context.beginPath();
            context.ellipse(0, 0, radiusX, radiusY, 0, 0, Math.PI * 2);
            context.stroke();
            context.globalAlpha = 0.55;
            context.beginPath();
            context.ellipse(0, 0, radiusX * 0.65, radiusY * 0.78, 0, 0, Math.PI * 2);
            context.stroke();
            context.globalAlpha = 1;
            context.fillStyle = object.color || defaultColors[object.type];
            if (object.type === "portal_entry") {
                context.beginPath();
                context.moveTo(-object.width * 0.18, 0);
                context.lineTo(object.width * 0.18, 0);
                context.lineTo(object.width * 0.04, -object.height * 0.12);
                context.moveTo(object.width * 0.18, 0);
                context.lineTo(object.width * 0.04, object.height * 0.12);
                context.stroke();
            } else {
                context.beginPath();
                context.arc(0, 0, Math.min(object.width, object.height) * 0.12, 0, Math.PI * 2);
                context.fill();
            }
        } else if (object.type === "spike") {
            context.fillStyle = object.color || defaultColors.spike;
            context.beginPath();
            context.moveTo(-object.width / 2, object.height / 2);
            context.lineTo(0, -object.height / 2);
            context.lineTo(object.width / 2, object.height / 2);
            context.closePath();
            context.fill();
        } else if (object.type === "coin") {
            context.beginPath();
            context.ellipse(0, 0, object.width * 0.36, object.height * 0.46, 0, 0, Math.PI * 2);
            context.fill();
            context.strokeStyle = "#fef3c7";
            context.lineWidth = getObjectStrokeWidth(object);
            context.stroke();
            context.beginPath();
            context.moveTo(0, -object.height * 0.24);
            context.lineTo(0, object.height * 0.24);
            context.stroke();
        } else {
            context.fillRect(-object.width / 2, -object.height / 2, object.width, object.height);
        }
        context.restore();
    }
    if (player) {
        context.fillStyle = "#e5e7eb";
        context.fillRect(player.x, player.y, player.width, player.height);
    }
    context.restore();

    if (objects.length === 0) {
        context.fillStyle = "#f8fafc";
        context.font = "20px system-ui, sans-serif";
        context.textAlign = "center";
        context.fillText("這個關卡目前沒有任何物件", gameViewWidth / 2, gameViewHeight / 2);
    }
}

function update(delta) {
    if (!player || completed) return;
    portalCooldown = Math.max(0, portalCooldown - delta);
    const acceleration = 1800;
    const maxSpeed = level.settings.move_speed ?? 300;
    const friction = 0.82;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) player.vx -= acceleration * delta;
    if (keys.has("ArrowRight") || keys.has("KeyD")) player.vx += acceleration * delta;
    if (!(keys.has("ArrowLeft") || keys.has("KeyA") || keys.has("ArrowRight") || keys.has("KeyD"))) {
        player.vx *= friction;
        if (Math.abs(player.vx) < 2) player.vx = 0;
    }
    player.vx = Math.max(-maxSpeed, Math.min(maxSpeed, player.vx));

    player.vy += level.settings.gravity * delta;
    player.vy = Math.min(player.vy, 900);

    const previousPosition = { x: player.x, y: player.y };
    player.x += player.vx * delta;
    for (const object of level.objects) {
        const bounds = getObjectBounds(object);
        if (object.type !== "platform" || !overlaps(player, bounds)) continue;
        if (player.vx > 0) player.x = bounds.x - player.width;
        else if (player.vx < 0) player.x = bounds.x + bounds.width;
        player.vx = 0;
    }

    player.y += player.vy * delta;
    player.grounded = false;
    for (const object of level.objects) {
        const bounds = getObjectBounds(object);
        if (object.type !== "platform" || !overlaps(player, bounds)) continue;
        if (player.vy > 0) {
            player.y = bounds.y - player.height;
            player.grounded = true;
        } else if (player.vy < 0) {
            player.y = bounds.y + bounds.height;
        }
        player.vy = 0;
    }

    for (const object of level.objects) {
        const bounds = getObjectBounds(object);
        if (object.type === "coin") {
            if (!collectedCoinIds.has(object.id) && overlaps(player, bounds)) {
                collectedCoinIds.add(object.id);
            }
            continue;
        }
        if (object.type === "checkpoint" && overlaps(player, bounds) &&
            object.id !== activeCheckpointId) {
            activeCheckpointId = object.id;
            respawnPoint = { x: bounds.x, y: bounds.y };
            status.textContent = "已啟用紀錄點！死亡後會從此處重新開始。";
        }
        if (object.type === "spike" && overlapsSpike(player, object)) {
            resetGame("撞到尖刺！已從最近的紀錄點重新開始。");
            return;
        }
        if (object.type === "goal" && overlaps(player, bounds)) {
            completed = true;
            status.textContent = "恭喜到達終點！";
        }
    }
    if (completed) return;

    player.x = Math.max(0, Math.min(player.x, Math.max(0, level.settings.width - player.width)));
    if (player.y > level.settings.height + 200) {
        resetGame("掉出關卡！已從最近的紀錄點重新開始。");
        return;
    }

    if (portalCooldown === 0) {
        const sweptPlayer = sweptBounds(previousPosition, player);
        const entry = level.objects.find((object) =>
            object.type === "portal_entry" && overlaps(sweptPlayer, getObjectBounds(object))
        );
        if (entry) {
            const portalId = entry.portal_id || "1";
            const exit = level.objects.find((object) =>
                object.type === "portal_exit" && (object.portal_id || "1") === portalId
            );
            portalCooldown = 0.75;
            if (!exit) {
                status.textContent = `找不到 ID「${portalId}」的傳送門出口。`;
            } else {
                const exitBounds = getObjectBounds(exit);
                player.x = exitBounds.x + (exitBounds.width - player.width) / 2;
                player.y = exitBounds.y + exitBounds.height - player.height;
                player.vx = 0;
                player.vy = 0;
                player.grounded = false;
                cameraX = clampCamera(player.x - gameViewWidth * 0.35, level.settings.width, gameViewWidth);
                cameraY = clampCamera(player.y - gameViewHeight * 0.58, level.settings.height, gameViewHeight);
                status.textContent = `已傳送至 ID「${portalId}」的出口。`;
                return;
            }
        }
    }

    updateCamera(delta);
}

window.addEventListener("keydown", (event) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "Space"].includes(event.code)) event.preventDefault();
    if ((event.code === "ArrowUp" || event.code === "KeyW" || event.code === "Space") &&
        player?.grounded) {
        player.vy = -(level.settings.jump_strength ?? 520);
        player.grounded = false;
    }
    keys.add(event.code);
});
window.addEventListener("keyup", (event) => keys.delete(event.code));
restartButton?.addEventListener("click", () => resetGame("", true));

function bindTouchControls() {
    for (const button of document.querySelectorAll("[data-game-key]")) {
        const key = button.dataset.gameKey;
        const release = (event) => {
            event.preventDefault();
            keys.delete(key);
        };
        button.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            button.setPointerCapture?.(event.pointerId);
            keys.add(key);
        });
        button.addEventListener("pointerup", release);
        button.addEventListener("pointercancel", release);
        button.addEventListener("lostpointercapture", () => keys.delete(key));
        button.addEventListener("contextmenu", (event) => event.preventDefault());
    }

    const jumpButton = document.querySelector('[data-game-action="jump"]');
    const jump = (event) => {
        event.preventDefault();
        if (player?.grounded && !completed) {
            player.vy = -(level.settings.jump_strength ?? 520);
            player.grounded = false;
        }
    };
    jumpButton?.addEventListener("pointerdown", jump);
    jumpButton?.addEventListener("contextmenu", (event) => event.preventDefault());
}

bindTouchControls();

function loop(now) {
    requestAnimationFrame(loop);

    const delta = Math.min((now - lastTime) / 1000, 0.032);
    lastTime = now;

    if (!level) return;

    // 先繪製畫面，再更新物理；即使物理計算出錯，也不會讓整個畫面消失。
    try {
        draw();
    } catch (error) {
        console.error("遊戲繪圖發生錯誤：", error);
        status.textContent = `繪圖錯誤：${error.message}`;
    }

    try {
        update(delta);
        objectScriptRuntime.update(delta, player);
    } catch (error) {
        console.error("遊戲更新發生錯誤：", error);
        status.textContent = `遊戲更新錯誤：${error.message}`;
    }
}

async function initialize() {
    if (!context) return;
    const params = new URLSearchParams(window.location.search);
    const isEditorTest = params.get("source") === "editor";
    if (returnEditorButton) {
        returnEditorButton.hidden = !isEditorTest;
        returnEditorButton.addEventListener("click", () => {
            const editorUrl = new URL("/editor", window.location.origin);
            const levelId = level?.id || params.get("level");
            if (levelId) editorUrl.searchParams.set("level", levelId);
            window.location.href = editorUrl.href;
        });
    }
    try {
        if (isEditorTest) {
            const draft = sessionStorage.getItem("parkour_test_level");
            if (!draft) throw new Error("找不到編輯器傳來的測試關卡，請回編輯器重新測試。");
            level = JSON.parse(draft);
        } else {
            const levelId = params.get("level") || "example_first";
            level = await getLevel(levelId);
        }

        if (!level || typeof level !== "object") {
            throw new Error("關卡資料格式不正確。");
        }
        level.metadata ??= { name: "未命名關卡" };
        level.settings ??= {};
        level.settings.width ??= 3200;
        level.settings.height ??= 960;
        level.settings.viewport_width ??= GAME_CONFIG.canvasWidth;
        level.settings.viewport_height ??= GAME_CONFIG.canvasHeight;
        level.settings.gravity ??= 980;
        level.settings.move_speed ??= 300;
        level.settings.jump_strength ??= 520;
        level.objects = Array.isArray(level.objects) ? level.objects : [];
        gameViewWidth = Number.isInteger(Number(level.settings.viewport_width)) &&
            level.settings.viewport_width >= GAME_CONFIG.minViewportWidth &&
            level.settings.viewport_width <= GAME_CONFIG.maxViewportWidth
            ? Number(level.settings.viewport_width)
            : GAME_CONFIG.canvasWidth;
        gameViewHeight = Number.isInteger(Number(level.settings.viewport_height)) &&
            level.settings.viewport_height >= GAME_CONFIG.minViewportHeight &&
            level.settings.viewport_height <= GAME_CONFIG.maxViewportHeight
            ? Number(level.settings.viewport_height)
            : GAME_CONFIG.canvasHeight;
        canvas.width = gameViewWidth;
        canvas.height = gameViewHeight;
        resizeCanvasBackingStore();
        const spawn = level.objects.find((object) => object.type === "spawn");
        const spawnBounds = spawn ? getObjectBounds(spawn) : null;
        respawnPoint = { x: spawnBounds?.x ?? 64, y: spawnBounds?.y ?? 400 };
        activeCheckpointId = null;
        portalCooldown = 0;

        resetGame("", true);
        status.textContent = `關卡：${level.metadata.name}（物件：${level.objects.length} 個）`;
        let projectSharedScript = "";
        try {
            projectSharedScript = localStorage.getItem(PROJECT_SHARED_SCRIPT_KEY) || "";
        } catch (error) {
            console.warn("無法讀取同裝置共用程式。", error);
        }
        objectScriptRuntime.start(level.objects, level.settings, player, {
            project: projectSharedScript,
            level: level.shared_script || "",
        }, (objectId, message) => {
            console.error(`物件 ${objectId} 的程式錯誤：`, message);
            showScriptError(objectId, message);
        });
    } catch (error) {
        status.textContent = `載入失敗：${error.message}`;
        context.fillStyle = "#101b2b";
        context.fillRect(0, 0, gameViewWidth, gameViewHeight);
    }
}

window.addEventListener("pagehide", () => objectScriptRuntime.stop());

initialize();
requestAnimationFrame(loop);

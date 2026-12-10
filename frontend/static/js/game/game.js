import { getLevel } from "../api.js";

const canvas = document.querySelector("#game-canvas");
const context = canvas?.getContext("2d");
const status = document.querySelector("#game-status");
const restartButton = document.querySelector("#restart-game");
const returnEditorButton = document.querySelector("#return-editor");

const keys = new Set();
let level = null;
let player = null;
let respawnPoint = null;
let activeCheckpointId = null;
let cameraX = 0;
let cameraY = 0;
const CAMERA_SMOOTHING = 8;
let completed = false;
let lastTime = performance.now();


function overlaps(a, b) {
    return a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y;
}

function clampCamera(position, worldSize, viewSize) {
    return Math.max(0, Math.min(Math.max(0, worldSize - viewSize), position));
}

function updateCamera(delta) {
    if (!player || !level) return;

    const targetX = clampCamera(
        player.x - canvas.width * 0.35,
        level.settings.width,
        canvas.width
    );
    const targetY = clampCamera(
        player.y - canvas.height * 0.58,
        level.settings.height,
        canvas.height
    );

    // 使用時間差計算平滑程度，讓不同 FPS 下的跟隨速度接近。
    const smoothing = 1 - Math.exp(-CAMERA_SMOOTHING * delta);
    cameraX += (targetX - cameraX) * smoothing;
    cameraY += (targetY - cameraY) * smoothing;
}

function resetGame(message = "") {
    if (!level) return;
    const spawn = level.objects.find((object) => object.type === "spawn");
    if (!respawnPoint) {
        respawnPoint = { x: spawn?.x ?? 64, y: spawn?.y ?? 400 };
    }
    player = {
        x: respawnPoint.x,
        y: respawnPoint.y,
        width: 30,
        height: 52,
        vx: 0,
        vy: 0,
        grounded: false,
    };
    // 重置時直接把攝影機放到出生點附近，避免從關卡左上角滑過去。
    cameraX = clampCamera(player.x - canvas.width * 0.35, level.settings.width, canvas.width);
    cameraY = clampCamera(player.y - canvas.height * 0.58, level.settings.height, canvas.height);
    completed = false;
    status.textContent = message || `關卡：${level.metadata.name}`;
}

function draw() {
    if (!context || !level) return;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#101b2b";
    context.fillRect(0, 0, canvas.width, canvas.height);

    const objects = Array.isArray(level.objects) ? level.objects : [];
    context.save();
    context.translate(-cameraX, -cameraY);
    for (const object of objects) {
        const defaultColors = {
            platform: "#60a5fa",
            spike: "#fb7185",
            spawn: "#a3e635",
            checkpoint: "#22d3ee",
            goal: "#facc15",
        };
        context.fillStyle = object.color || defaultColors[object.type] || "#ffffff";
        if (object.type === "platform") context.fillRect(object.x, object.y, object.width, object.height);
        if (object.type === "checkpoint") {
            const poleX = object.x + object.width * 0.28;
            const checkpointColor = object.id === activeCheckpointId
                ? "#a3e635" : (object.color || defaultColors.checkpoint);
            context.save();
            context.strokeStyle = checkpointColor;
            context.fillStyle = checkpointColor;
            context.lineWidth = 4;
            context.beginPath();
            context.moveTo(poleX - object.width * 0.18, object.y + object.height);
            context.lineTo(poleX + object.width * 0.18, object.y + object.height);
            context.moveTo(poleX, object.y + object.height);
            context.lineTo(poleX, object.y + object.height * 0.1);
            context.stroke();
            context.beginPath();
            context.moveTo(poleX, object.y + object.height * 0.12);
            context.lineTo(object.x + object.width * 0.92, object.y + object.height * 0.24);
            context.lineTo(poleX, object.y + object.height * 0.44);
            context.closePath();
            context.fill();
            context.restore();
        }
        if (object.type === "spike") {
            context.fillStyle = object.color || "#fb7185";
            const centerX = object.x + object.width / 2;
            const centerY = object.y + object.height / 2;
            const rotation = ((Number(object.rotation ?? (object.flipped ? 180 : 0)) % 360) + 360) % 360;
            const sideways = rotation === 90 || rotation === 270;
            const triangleWidth = sideways ? object.height : object.width;
            const triangleHeight = sideways ? object.width : object.height;
            context.save();
            context.translate(centerX, centerY);
            context.rotate(rotation * Math.PI / 180);
            context.beginPath();
            context.moveTo(-triangleWidth / 2, triangleHeight / 2);
            context.lineTo(0, -triangleHeight / 2);
            context.lineTo(triangleWidth / 2, triangleHeight / 2);
            context.closePath();
            context.fill();
            context.restore();
        }
        if (object.type === "spawn") context.fillRect(object.x, object.y, object.width, object.height);
        if (object.type === "goal") context.fillRect(object.x, object.y, object.width, object.height);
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
        context.fillText("這個關卡目前沒有任何物件", canvas.width / 2, canvas.height / 2);
    }
}

function update(delta) {
    if (!player || completed) return;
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

    player.x += player.vx * delta;
    for (const object of level.objects) {
        if (object.type !== "platform" || !overlaps(player, object)) continue;
        if (player.vx > 0) player.x = object.x - player.width;
        else if (player.vx < 0) player.x = object.x + object.width;
        player.vx = 0;
    }

    player.y += player.vy * delta;
    player.grounded = false;
    for (const object of level.objects) {
        if (object.type !== "platform" || !overlaps(player, object)) continue;
        if (player.vy > 0) {
            player.y = object.y - player.height;
            player.grounded = true;
        } else if (player.vy < 0) {
            player.y = object.y + object.height;
        }
        player.vy = 0;
    }

    for (const object of level.objects) {
        if (object.type === "checkpoint" && overlaps(player, object) &&
            object.id !== activeCheckpointId) {
            activeCheckpointId = object.id;
            respawnPoint = { x: object.x, y: object.y };
            status.textContent = "已啟用紀錄點！死亡後會從此處重新開始。";
        }
        if (object.type === "spike" && overlaps(player, object)) {
            resetGame("撞到尖刺！已從最近的紀錄點重新開始。");
            return;
        }
        if (object.type === "goal" && overlaps(player, object)) {
            completed = true;
            status.textContent = "恭喜到達終點！";
        }
    }

    player.x = Math.max(0, Math.min(player.x, Math.max(0, level.settings.width - player.width)));
    if (player.y > level.settings.height + 200) {
        resetGame("掉出關卡！已從最近的紀錄點重新開始。");
        return;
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
restartButton?.addEventListener("click", resetGame);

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
        level.settings.gravity ??= 980;
        level.settings.move_speed ??= 300;
        level.settings.jump_strength ??= 520;
        level.objects = Array.isArray(level.objects) ? level.objects : [];
        const spawn = level.objects.find((object) => object.type === "spawn");
        respawnPoint = { x: spawn?.x ?? 64, y: spawn?.y ?? 400 };
        activeCheckpointId = null;

        resetGame();
        status.textContent = `關卡：${level.metadata.name}（物件：${level.objects.length} 個）`;
    } catch (error) {
        status.textContent = `載入失敗：${error.message}`;
        context.fillStyle = "#101b2b";
        context.fillRect(0, 0, canvas.width, canvas.height);
    }
}

initialize();
requestAnimationFrame(loop);

import { getObjectBounds, getObjectRotation, setObjectBoundsPosition } from "../shared/object_geometry.js";

const MIN_SIZE = 8;
const MUTABLE_FIELDS = ["x", "y", "width", "height", "rotation", "color"];

function applyPlayerState(player, state, levelSettings) {
    if (!player || !state || typeof state !== "object") return;

    for (const field of ["x", "y", "vx", "vy"]) {
        if (Number.isFinite(state[field])) player[field] = state[field];
    }
    for (const field of ["width", "height"]) {
        if (Number.isFinite(state[field])) {
            player[field] = Math.max(MIN_SIZE, Math.min(levelSettings[field], state[field]));
        }
    }
    if (typeof state.grounded === "boolean") player.grounded = state.grounded;

    player.x = Math.max(0, Math.min(levelSettings.width - player.width, player.x));
    player.y = Math.max(0, Math.min(levelSettings.height, player.y));
}

function objectState(object, player) {
    const state = {};
    for (const field of ["id", "type", ...MUTABLE_FIELDS, "portal_id", "push_player"]) {
        if (object[field] !== undefined) state[field] = object[field];
    }
    const bounds = getObjectBounds(object);
    state.playerInX = Boolean(player &&
        player.x < bounds.x + bounds.width && player.x + player.width > bounds.x);
    state.playerInY = Boolean(player &&
        player.y < bounds.y + bounds.height && player.y + player.height > bounds.y);
    state.collideplayer = state.playerInX && state.playerInY;
    return state;
}

function applyObjectState(object, state, levelSettings, player) {
    if (!state || typeof state !== "object") return;

    const previousBounds = getObjectBounds(object);
    for (const field of ["x", "y", "width", "height"]) {
        if (Number.isFinite(state[field])) object[field] = state[field];
    }
    const rotation = Number(state.rotation);
    if ([0, 90, 180, 270].includes(rotation)) object.rotation = rotation;
    if (typeof state.color === "string" && /^#[0-9a-fA-F]{6}$/.test(state.color)) {
        object.color = state.color.toLowerCase();
    }

    const sideways = [90, 270].includes(getObjectRotation(object));
    const maximumWidth = sideways ? levelSettings.height : levelSettings.width;
    const maximumHeight = sideways ? levelSettings.width : levelSettings.height;
    object.width = Math.max(MIN_SIZE, Math.min(maximumWidth, Number(object.width) || MIN_SIZE));
    object.height = Math.max(MIN_SIZE, Math.min(maximumHeight, Number(object.height) || MIN_SIZE));

    let bounds = getObjectBounds(object);
    let x = bounds.x;
    const y = Math.max(0, Math.min(bounds.y, levelSettings.height - bounds.height));

    if (object.type === "platform" && object.push_player !== true && player) {
        const overlapsVertically = player.y < bounds.y + bounds.height &&
            player.y + player.height > bounds.y;
        const movingLeftIntoPlayer = overlapsVertically &&
            bounds.x < previousBounds.x && previousBounds.x >= player.x + player.width &&
            bounds.x < player.x + player.width;
        const movingRightIntoPlayer = overlapsVertically &&
            bounds.x > previousBounds.x && previousBounds.x + previousBounds.width <= player.x &&
            bounds.x + bounds.width > player.x;

        if (movingLeftIntoPlayer) x = player.x + player.width;
        else if (movingRightIntoPlayer) x = player.x - bounds.width;
    }

    x = Math.max(0, Math.min(x, levelSettings.width - bounds.width));
    setObjectBoundsPosition(object, x, y);
}

export class ObjectScriptRuntime {
    constructor() {
        this.worker = null;
        this.entries = new Map();
        this.onError = null;
        this.ready = false;
        this.pending = false;
        this.timeout = null;
        this.levelSettings = null;
        this.player = null;
        this.pendingPlayer = null;
    }

    start(objects, levelSettings, player, sharedScripts, onError) {
        this.stop();
        const scriptedObjects = objects.filter((object) =>
            typeof object.script === "string" && object.script.trim()
        );
        const hasSharedScripts = Boolean(sharedScripts?.project?.trim() || sharedScripts?.level?.trim());
        if (scriptedObjects.length === 0 && !hasSharedScripts) return;

        this.levelSettings = levelSettings;
        this.player = player;
        this.pendingPlayer = player;
        this.onError = onError;
        for (const object of scriptedObjects) this.entries.set(object.id, object);

        try {
            this.worker = new Worker("/script-worker.js", { name: "object-scripts" });
            this.worker.addEventListener("message", (event) => this.handleMessage(event.data));
            this.worker.addEventListener("error", (event) => {
                event.preventDefault();
                this.failAll(event.message || "物件程式執行失敗。", event.filename);
            });
            this.worker.addEventListener("messageerror", () => {
                this.failAll("物件程式傳回的資料無法讀取。", "");
            });
            this.setTimeout("物件程式啟動逾時，已停止執行。", 2000);
            this.worker.postMessage({
                type: "initialize",
                objects: scriptedObjects.map((object) => ({
                    object: objectState(object, player),
                    script: object.script,
                })),
                player,
                sharedScripts,
            });
        } catch (error) {
            this.failAll(error.message, "");
        }
    }

    update(delta, player) {
        this.player = player;
        if (!this.worker || !this.ready || this.pending || this.entries.size === 0) return;
        this.pending = true;
        this.pendingPlayer = player;
        this.setTimeout("物件程式執行太久，已停止執行。", 500);
        try {
            this.worker.postMessage({
                type: "update",
                delta,
                objects: [...this.entries.values()].map((object) => objectState(object, player)),
                player,
            });
        } catch (error) {
            this.failAll(error.message, "");
        }
    }

    setTimeout(message, delay) {
        window.clearTimeout(this.timeout);
        this.timeout = window.setTimeout(() => this.failAll(message, ""), delay);
    }

    handleMessage(message) {
        if (message?.type === "error") {
            this.failAll(message.message || "物件程式執行失敗。", "");
            return;
        }
        window.clearTimeout(this.timeout);
        this.timeout = null;
        this.pending = false;
        const pendingPlayer = this.pendingPlayer;
        this.pendingPlayer = null;
        if (pendingPlayer && pendingPlayer === this.player) {
            applyPlayerState(this.player, message?.player, this.levelSettings);
        }

        if (message?.type === "ready") this.ready = true;
        for (const error of message?.errors || []) this.reportObjectError(error.id, error.message);
        for (const update of message?.objects || []) {
            const object = this.entries.get(update.id);
            if (object) applyObjectState(object, update.state, this.levelSettings, this.player);
        }
        if (message?.type === "ready") {
            const activeIds = new Set(message.activeIds || []);
            this.entries = new Map([...this.entries].filter(([id]) => activeIds.has(id)));
            if (this.entries.size === 0) {
                this.worker?.terminate();
                this.worker = null;
                this.ready = false;
            }
        }
    }

    reportObjectError(id, message) {
        this.entries.delete(id);
        this.onError?.(id, message);
    }

    failAll(message, source) {
        const affectedIds = [...this.entries.keys()];
        this.stop();
        for (const id of affectedIds) this.onError?.(id, source ? `${message}（${source}）` : message);
    }

    stop() {
        window.clearTimeout(this.timeout);
        this.timeout = null;
        this.worker?.terminate();
        this.worker = null;
        this.entries.clear();
        this.ready = false;
        this.pending = false;
        this.player = null;
        this.pendingPlayer = null;
    }
}

const scriptObjects = new Map();
const MUTABLE_FIELDS = ["x", "y", "width", "height", "rotation", "color"];
const PLAYER_FIELDS = ["x", "y", "width", "height", "vx", "vy", "grounded"];
let playerApi = {};
let projectShared = {};
let levelShared = {};

function changedPlayerFields(before) {
    const changed = {};
    for (const field of PLAYER_FIELDS) {
        if (!Object.is(playerApi[field], before[field])) changed[field] = playerApi[field];
    }
    return changed;
}

function getState(object) {
    const state = {};
    for (const field of ["id", "type", ...MUTABLE_FIELDS, "portal_id", "push_player", "playerInX", "playerInY", "collideplayer"]) {
        if (object[field] !== undefined) state[field] = object[field];
    }
    return state;
}

function reportError(id, error) {
    return {
        id,
        message: String(error?.message || error || "未知錯誤").slice(0, 500),
    };
}

function runSharedScript(id, source, errors) {
    if (typeof source !== "string" || !source.trim()) return;
    try {
        const run = new Function(
            "projectShared", "levelShared",
            `"use strict";\n${source}`
        );
        run(projectShared, levelShared);
    } catch (error) {
        errors.push(reportError(id, error));
    }
}

function initialize(objects, playerState, sharedScripts = {}) {
    scriptObjects.clear();
    const errors = [];
    projectShared = {};
    levelShared = {};
    runSharedScript("@project_shared", sharedScripts.project, errors);
    runSharedScript("@level_shared", sharedScripts.level, errors);
    playerApi = Object.fromEntries(PLAYER_FIELDS.map((field) => [field, playerState[field]]));
    for (const [field, getValue] of Object.entries({
        top: () => playerApi.y,
        bottom: () => playerApi.y + playerApi.height,
        left: () => playerApi.x,
        right: () => playerApi.x + playerApi.width,
    })) {
        Object.defineProperty(playerApi, field, {
            enumerable: true,
            get: getValue,
        });
    }
    const playerBefore = { ...playerApi };

    for (const item of objects) {
        const object = { ...item.object };
        try {
            for (const field of ["id", "type", "portal_id", "push_player"]) {
                Object.defineProperty(object, field, { writable: false, configurable: false });
            }
            const entry = {
                object,
                hooks: null,
                playerInX: Boolean(object.playerInX),
                playerInY: Boolean(object.playerInY),
                collideplayer: Boolean(object.collideplayer),
            };
            for (const field of ["playerInX", "playerInY", "collideplayer"]) {
                Object.defineProperty(object, field, {
                    enumerable: true,
                    configurable: false,
                    get: () => entry[field],
                });
            }
            const getHooks = new Function(
                "this_ob", "player", "projectShared", "levelShared",
                `"use strict";\n${item.script}\nreturn {\n` +
                    '  onStart: typeof onStart === "function" ? onStart : null,\n' +
                    '  onUpdate: typeof onUpdate === "function" ? onUpdate : null\n' +
                    "};"
            );
            const hooks = getHooks(object, playerApi, projectShared, levelShared);
            entry.hooks = hooks;
            scriptObjects.set(object.id, entry);
            hooks.onStart?.();
        } catch (error) {
            scriptObjects.delete(object.id);
            errors.push(reportError(object.id, error));
        }
    }

    const objectsToApply = [...scriptObjects.entries()].map(([id, entry]) => ({
        id,
        state: getState(entry.object),
    }));
    const activeIds = [...scriptObjects.entries()]
        .filter(([, entry]) => entry.hooks.onUpdate)
        .map(([id]) => id);
    for (const [id, entry] of scriptObjects) {
        if (!entry.hooks.onUpdate) scriptObjects.delete(id);
    }

    self.postMessage({
        type: "ready",
        objects: objectsToApply,
        activeIds,
        errors,
        player: changedPlayerFields(playerBefore),
    });
}

function update(delta, currentObjects, playerState) {
    const currentById = new Map(currentObjects.map((object) => [object.id, object]));
    const updates = [];
    const errors = [];
    Object.assign(playerApi, Object.fromEntries(PLAYER_FIELDS.map((field) => [field, playerState[field]])));
    const playerBefore = { ...playerApi };

    for (const [id, entry] of scriptObjects) {
        const current = currentById.get(id);
        if (current) {
            for (const field of MUTABLE_FIELDS) entry.object[field] = current[field];
            entry.playerInX = Boolean(current.playerInX);
            entry.playerInY = Boolean(current.playerInY);
            entry.collideplayer = Boolean(current.collideplayer);
        }
        if (!entry.hooks.onUpdate) continue;

        try {
            entry.hooks.onUpdate(delta);
            updates.push({ id, state: getState(entry.object) });
        } catch (error) {
            scriptObjects.delete(id);
            errors.push(reportError(id, error));
        }
    }

    self.postMessage({
        type: "update",
        objects: updates,
        errors,
        player: changedPlayerFields(playerBefore),
    });
}

self.addEventListener("message", (event) => {
    const message = event.data;
    try {
        if (message?.type === "initialize") {
            initialize(message.objects || [], message.player || {}, message.sharedScripts || {});
        }
        else if (message?.type === "update") update(message.delta, message.objects || [], message.player || {});
    } catch (error) {
        self.postMessage({ type: "error", message: String(error?.message || error).slice(0, 500) });
    }
});

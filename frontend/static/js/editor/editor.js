import { createEmptyLevel } from "../shared/level.js";
import { getLevel, saveLevel } from "../api.js";
import { drawEditor } from "./editor_renderer.js";
import { getScreenPoint, panCamera, screenToWorld, zoomAt } from "./editor_camera.js";
import { applySnapping } from "./grid/snapping.js";
import { getObjectBounds, getObjectRotation, setObjectBoundsPosition } from "../shared/object_geometry.js";
import { GAME_CONFIG, PLAYER_SIZE } from "../shared/config.js";

const canvas = document.querySelector("#editor-canvas");
const showGridInput = document.querySelector("#show-grid");
const snapGridInput = document.querySelector("#snap-grid");
const gridWidthInput = document.querySelector("#grid-width");
const editorToolButtons = document.querySelectorAll("[data-editor-tool]");
const levelNameInput = document.querySelector("#level-name");
const saveButton = document.querySelector("#save-level");
const undoButton = document.querySelector("#undo");
const redoButton = document.querySelector("#redo");
const deleteButton = document.querySelector("#delete-selected");
const status = document.querySelector("#editor-status");
const zoomInButton = document.querySelector("#zoom-in");
const zoomOutButton = document.querySelector("#zoom-out");
const resetCameraButton = document.querySelector("#reset-camera");
const zoomValue = document.querySelector("#zoom-value");
const testButton = document.querySelector("#test-level");
const exportButton = document.querySelector("#export-level");
const importButton = document.querySelector("#import-level");
const importFileInput = document.querySelector("#import-level-file");
const propertyEmpty = document.querySelector("#property-empty");
const propertyFields = document.querySelector("#property-fields");
const propertyMultiple = document.querySelector("#property-multiple");
const propertySelectionCount = document.querySelector("#property-selection-count");
const objectCodeTabs = document.querySelector("#object-code-tabs");
const objectCodeEmpty = document.querySelector("#object-code-empty");
const objectCodeEditorWrap = document.querySelector("#object-code-editor-wrap");
const objectCodeEditor = document.querySelector("#object-code-editor");
const objectCodeCount = document.querySelector("#object-code-count");
const objectCodePanel = document.querySelector("#object-code-panel");
const objectCodeToggle = document.querySelector("#toggle-object-code");
const levelSharedCodeEditor = document.querySelector("#level-shared-code-editor");
const levelSharedCodeCount = document.querySelector("#level-shared-code-count");
const projectSharedCodeEditor = document.querySelector("#project-shared-code-editor");
const projectSharedCodeCount = document.querySelector("#project-shared-code-count");
const multiPropertyInputs = {
    x: document.querySelector("#property-multi-x"),
    y: document.querySelector("#property-multi-y"),
    width: document.querySelector("#property-multi-width"),
    height: document.querySelector("#property-multi-height"),
};
const multiApplyColorInput = document.querySelector("#property-multi-apply-color");
const multiColorInput = document.querySelector("#property-multi-color");
const multiColorValue = document.querySelector("#property-multi-color-value");
const applyMultiplePropertiesButton = document.querySelector("#apply-multiple-properties");
const propertyInputs = {
    id: document.querySelector("#property-id"),
    type: document.querySelector("#property-type"),
    x: document.querySelector("#property-x"),
    y: document.querySelector("#property-y"),
    width: document.querySelector("#property-width"),
    height: document.querySelector("#property-height"),
};
const applyPropertiesButton = document.querySelector("#apply-properties");
const levelSettingInputs = {
    width: document.querySelector("#level-width"),
    height: document.querySelector("#level-height"),
    viewport_width: document.querySelector("#level-viewport-width"),
    viewport_height: document.querySelector("#level-viewport-height"),
    tile_size: document.querySelector("#level-tile-size"),
    gravity: document.querySelector("#level-gravity"),
    move_speed: document.querySelector("#level-move-speed"),
    jump_strength: document.querySelector("#level-jump-strength"),
};
const applyLevelSettingsButton = document.querySelector("#apply-level-settings");
const propertyColorInput = document.querySelector("#property-color");
const propertyColorValue = document.querySelector("#property-color-value");
const propertyPortalIdWrap = document.querySelector("#property-portal-id-wrap");
const propertyPortalIdInput = document.querySelector("#property-portal-id");
const propertyPushPlayerWrap = document.querySelector("#property-push-player-wrap");
const propertyPushPlayerInput = document.querySelector("#property-push-player");

const editorState = {
    level: createEmptyLevel(),
    camera: { x: 0, y: 0, zoom: 1 },
    showGrid: true,
    snapToGrid: true,
    gridWidth: 32,
    activeTool: "select",
    selectedObjectIds: [],
    selectionRect: null,
    openCodeObjectIds: [],
    activeCodeObjectId: null,
};

const history = [];
const future = [];
let autosaveTimer = null;
let drag = null;
let selectionDrag = null;
let viewportResizeDrag = null;
let hoverHandle = null;
let panDrag = null;
let spacePressed = false;
let copiedObject = null;
let propertyPanelSelectionKey = "";
let codePanelSelectionKey = "";
let codeTabsRenderKey = "";
let renderedCodeObjectId = null;
let codeEditObjectId = null;

const HANDLE_SIZE = 12;
const MIN_OBJECT_SIZE = 8;
const MAX_OBJECT_SCRIPT_LENGTH = 50000;
const MAX_SHARED_SCRIPT_LENGTH = 50000;
const PROJECT_SHARED_SCRIPT_KEY = "parkour_project_shared_script";
let projectSharedScript = "";
let renderedLevelSharedScript = null;
let renderedProjectSharedScript = null;
let sharedCodeEditActive = false;
let projectCodeSaveTimer = null;

try {
    projectSharedScript = localStorage.getItem(PROJECT_SHARED_SCRIPT_KEY) || "";
} catch (error) {
    console.warn("無法讀取同裝置共用程式。", error);
}
const ROTATION_HANDLE_OFFSET = 22;
const ROTATION_HANDLE_RADIUS = 12;

function getRotationHandle(object) {
    if (!object) return null;
    const bounds = getObjectBounds(object);
    return {
        x: bounds.x + bounds.width + ROTATION_HANDLE_OFFSET / editorState.camera.zoom,
        y: bounds.y + bounds.height / 2,
    };
}

function hitRotationHandle(point) {
    const object = getSelectedObject();
    const handle = getRotationHandle(object);
    if (!handle) return null;
    const radius = ROTATION_HANDLE_RADIUS / editorState.camera.zoom;
    return Math.hypot(point.x - handle.x, point.y - handle.y) <= radius
        ? object
        : null;
}

function getResizeHandle(point) {
    if (editorState.selectedObjectIds.length !== 1) return null;
    const object = editorState.level.objects.find(
        (item) => item.id === editorState.selectedObjectIds[0]
    );
    if (!object) return null;

    const half = HANDLE_SIZE / (2 * editorState.camera.zoom);
    const bounds = getObjectBounds(object);
    const handles = {
        nw: { x: bounds.x, y: bounds.y },
        ne: { x: bounds.x + bounds.width, y: bounds.y },
        sw: { x: bounds.x, y: bounds.y + bounds.height },
        se: { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
        n: { x: bounds.x + bounds.width / 2, y: bounds.y },
        s: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height },
        w: { x: bounds.x, y: bounds.y + bounds.height / 2 },
        e: { x: bounds.x + bounds.width, y: bounds.y + bounds.height / 2 },
    };

    for (const [name, position] of Object.entries(handles)) {
        if (
            point.x >= position.x - half &&
            point.x <= position.x + half &&
            point.y >= position.y - half &&
            point.y <= position.y + half
        ) return name;
    }
    return null;
}

function getViewportFrame() {
    return {
        x: editorState.camera.x,
        y: editorState.camera.y,
        width: Number(editorState.level.settings.viewport_width) || GAME_CONFIG.canvasWidth,
        height: Number(editorState.level.settings.viewport_height) || GAME_CONFIG.canvasHeight,
    };
}

function getViewportDimensionLimits(minimum, maximum, gridSize) {
    return {
        min: Math.ceil(minimum / gridSize) * gridSize,
        max: Math.floor(maximum / gridSize) * gridSize,
    };
}

function snapViewportDimension(value, minimum, maximum, gridSize) {
    const limits = getViewportDimensionLimits(minimum, maximum, gridSize);
    return Math.max(limits.min, Math.min(limits.max, Math.round(value / gridSize) * gridSize));
}

function isViewportResizeHandle(point) {
    const frame = getViewportFrame();
    const radius = HANDLE_SIZE / editorState.camera.zoom;
    const inset = 32 / editorState.camera.zoom;
    const handleX = frame.x + frame.width - inset;
    const handleY = frame.y + frame.height - inset;
    return Math.hypot(point.x - handleX, point.y - handleY) <= radius;
}

function snapshot() {
    return JSON.stringify(editorState.level);
}

function restore(serialized) {
    editorState.level = JSON.parse(serialized);
    editorState.selectedObjectIds = [];
    levelNameInput.value = editorState.level.metadata.name;
    updateAndDraw();
}

function recordChange() {
    history.push(snapshot());
    if (history.length > 100) history.shift();
    future.length = 0;
}

function cloneObject(object) {
    return JSON.parse(JSON.stringify(object));
}

function createObjectId(type) {
    const usedIds = new Set(editorState.level.objects.map((object) => object.id));
    const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    let candidate;
    do {
        const randomBytes = new Uint8Array(8);
        if (globalThis.crypto?.getRandomValues) {
            globalThis.crypto.getRandomValues(randomBytes);
        } else {
            for (let index = 0; index < randomBytes.length; index += 1) {
                randomBytes[index] = Math.floor(Math.random() * 256);
            }
        }
        const suffix = Array.from(randomBytes, (value) => alphabet[value % alphabet.length]).join("");
        candidate = `${type}_${suffix}`;
    } while (usedIds.has(candidate));
    return candidate;
}

function getNextPortalExitId() {
    const usedIds = new Set(editorState.level.objects
        .filter((object) => object.type === "portal_exit")
        .map((object) => object.portal_id || "1"));
    let candidate = 1;
    while (usedIds.has(String(candidate))) candidate += 1;
    return String(candidate);
}

function copySelectedObject() {
    const object = getSelectedObject();
    if (!object) {
        status.textContent = "請先選取一個物件，再使用複製。";
        return;
    }
    copiedObject = cloneObject(object);
    status.textContent = `已複製 ${object.type} 物件。`;
}

function pasteCopiedObject() {
    if (!copiedObject) {
        status.textContent = "目前沒有可貼上的物件，請先複製。";
        return;
    }

    const offset = editorState.snapToGrid ? editorState.gridWidth : 32;
    const object = cloneObject(copiedObject);
    object.id = createObjectId(object.type);
    if (object.type === "portal_exit") object.portal_id = getNextPortalExitId();
    object.x = Math.max(0, Math.min(
        copiedObject.x + offset,
        editorState.level.settings.width - object.width
    ));
    object.y = Math.max(0, Math.min(
        copiedObject.y + offset,
        editorState.level.settings.height - object.height
    ));

    recordChange();
    editorState.level.objects.push(object);
    editorState.selectedObjectIds = [object.id];
    copiedObject = cloneObject(object);
    status.textContent = `已貼上物件（位置已偏移 ${offset}）。`;
    updateAndDraw();
}

function getObjectSize(type) {
    const tileSize = editorState.gridWidth;
    const widthLimit = editorState.level.settings.width;
    const heightLimit = editorState.level.settings.height;
    if (type === "spawn") {
        return {
            width: Math.min(PLAYER_SIZE.width, widthLimit),
            height: Math.min(PLAYER_SIZE.height, heightLimit),
        };
    }
    let width = type === "platform" ? tileSize * 4 : tileSize;
    let height = ["checkpoint", "portal_entry", "portal_exit", "goal"].includes(type)
        ? tileSize * 2
        : tileSize;
    return {
        width: Math.min(width, widthLimit),
        height: Math.min(height, heightLimit),
    };
}

const DEFAULT_OBJECT_COLORS = {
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

function createObject(type, x, y) {
    const size = getObjectSize(type);
    return {
        id: createObjectId(type),
        type,
        color: DEFAULT_OBJECT_COLORS[type] || "#ffffff",
        rotation: 0,
        ...(type === "platform" ? { push_player: false } : {}),
        ...(type === "portal_entry" ? { portal_id: "1" } : {}),
        ...(type === "portal_exit" ? { portal_id: getNextPortalExitId() } : {}),
        x: Math.max(0, Math.min(x, editorState.level.settings.width - size.width)),
        y: Math.max(0, Math.min(y, editorState.level.settings.height - size.height)),
        ...size,
    };
}

function canvasPoint(event) {
    const screenPoint = getScreenPoint(canvas, event);
    return screenToWorld(screenPoint, editorState.camera);
}

function hitObject(point) {
    for (let index = editorState.level.objects.length - 1; index >= 0; index -= 1) {
        const object = editorState.level.objects[index];
        const bounds = getObjectBounds(object);
        if (
            point.x >= bounds.x && point.x <= bounds.x + bounds.width &&
            point.y >= bounds.y && point.y <= bounds.y + bounds.height
        ) return object;
    }
    return null;
}

function draftStorageKey(level = editorState.level) {
    return `parkour_editor_autosave:${level.id || "draft"}`;
}

function saveDraftNow() {
    try {
        editorState.level.metadata.name = levelNameInput.value.trim() || "未命名關卡";
        localStorage.setItem(draftStorageKey(), JSON.stringify(editorState.level));
        return true;
    } catch (error) {
        console.warn("無法自動保存關卡草稿：", error);
        return false;
    }
}

function scheduleDraftSave() {
    if (autosaveTimer !== null) window.clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(() => {
        autosaveTimer = null;
        if (saveDraftNow()) {
            status.textContent = "已自動保存到這台裝置；重新整理後仍可繼續編輯。";
        } else {
            status.textContent = "自動保存失敗，請使用「儲存關卡」或匯出 JSON 備份。";
        }
    }, 350);
}

function saveProjectSharedScriptNow() {
    if (projectCodeSaveTimer !== null) {
        window.clearTimeout(projectCodeSaveTimer);
        projectCodeSaveTimer = null;
    }
    try {
        localStorage.setItem(PROJECT_SHARED_SCRIPT_KEY, projectSharedScript);
        return true;
    } catch (error) {
        console.warn("無法保存同裝置共用程式。", error);
        return false;
    }
}

function scheduleProjectSharedScriptSave() {
    if (projectCodeSaveTimer !== null) window.clearTimeout(projectCodeSaveTimer);
    projectCodeSaveTimer = window.setTimeout(saveProjectSharedScriptNow, 300);
}

function restoreLocalDraft(levelId = null) {
    const key = `parkour_editor_autosave:${levelId || "draft"}`;
    try {
        const serialized = localStorage.getItem(key);
        if (!serialized) return false;
        const draft = validateImportedLevel(JSON.parse(serialized));
        editorState.level = draft;
        levelNameInput.value = draft.metadata.name || "未命名關卡";
        status.textContent = "已還原上次自動保存的編輯內容。";
        return true;
    } catch (error) {
        console.warn("自動保存草稿無法讀取：", error);
        localStorage.removeItem(key);
        return false;
    }
}

window.addEventListener("pagehide", () => {
    if (autosaveTimer !== null) window.clearTimeout(autosaveTimer);
    saveDraftNow();
    saveProjectSharedScriptNow();
});

function updateAndDraw() {
    scheduleDraftSave();
    editorState.showGrid = showGridInput.checked;
    editorState.snapToGrid = snapGridInput.checked;
    editorState.gridWidth = Math.max(8, Math.min(128, Number(gridWidthInput.value) || 32));
    if (zoomValue) zoomValue.textContent = `${Math.round(editorState.camera.zoom * 100)}%`;
    drawEditor(canvas, editorState);
    updatePropertyPanel();
    updateLevelSettingsPanel();
    updateCodePanel();
}

function getSelectedObject() {
    if (editorState.selectedObjectIds.length !== 1) return null;
    return editorState.level.objects.find(
        (object) => object.id === editorState.selectedObjectIds[0]
    ) || null;
}

function openCodeTab(objectId) {
    if (!editorState.openCodeObjectIds.includes(objectId)) {
        editorState.openCodeObjectIds.push(objectId);
    }
    if (editorState.activeCodeObjectId !== objectId) {
        codeEditObjectId = null;
    }
    editorState.activeCodeObjectId = objectId;
}

function updateCodePanel() {
    const objectsById = new Map(editorState.level.objects.map((object) => [object.id, object]));
    editorState.openCodeObjectIds = editorState.openCodeObjectIds.filter((id) => objectsById.has(id));

    const selectionKey = editorState.selectedObjectIds.join(",");
    const selectedObject = getSelectedObject();
    if (selectionKey !== codePanelSelectionKey) {
        codePanelSelectionKey = selectionKey;
        if (selectedObject) openCodeTab(selectedObject.id);
    }

    if (!objectsById.has(editorState.activeCodeObjectId)) {
        editorState.activeCodeObjectId = editorState.openCodeObjectIds.at(-1) || null;
    }
    const activeObject = objectsById.get(editorState.activeCodeObjectId) || null;
    const tabsRenderKey = JSON.stringify([
        editorState.openCodeObjectIds,
        editorState.activeCodeObjectId,
    ]);

    if (tabsRenderKey !== codeTabsRenderKey) {
        objectCodeTabs.replaceChildren();
        for (const objectId of editorState.openCodeObjectIds) {
            const tab = document.createElement("div");
            tab.className = `object-code-tab${objectId === editorState.activeCodeObjectId ? " is-active" : ""}`;
            tab.setAttribute("role", "presentation");

            const selectButton = document.createElement("button");
            selectButton.className = "object-code-tab-select";
            selectButton.type = "button";
            selectButton.setAttribute("role", "tab");
            selectButton.setAttribute("aria-selected", String(objectId === editorState.activeCodeObjectId));
            selectButton.textContent = objectId;
            selectButton.addEventListener("click", () => {
                if (!objectsById.has(objectId)) return;
                editorState.selectedObjectIds = [objectId];
                openCodeTab(objectId);
                updateAndDraw();
            });

            const closeButton = document.createElement("button");
            closeButton.className = "object-code-tab-close";
            closeButton.type = "button";
            closeButton.setAttribute("aria-label", `關閉物件 ${objectId} 程式分頁`);
            closeButton.textContent = "×";
            closeButton.addEventListener("click", () => {
                const closedIndex = editorState.openCodeObjectIds.indexOf(objectId);
                editorState.openCodeObjectIds = editorState.openCodeObjectIds.filter((id) => id !== objectId);
                if (editorState.activeCodeObjectId === objectId) {
                    editorState.activeCodeObjectId = editorState.openCodeObjectIds[
                        Math.min(closedIndex, editorState.openCodeObjectIds.length - 1)
                    ] || null;
                    codeEditObjectId = null;
                }
                updateAndDraw();
            });

            tab.append(selectButton, closeButton);
            objectCodeTabs.append(tab);
        }
        codeTabsRenderKey = tabsRenderKey;
    }

    objectCodeEmpty.hidden = Boolean(activeObject);
    objectCodeEditorWrap.hidden = !activeObject;
    if (activeObject) {
        const script = activeObject.script || "";
        if (renderedCodeObjectId !== activeObject.id ||
            (objectCodeEditor.value !== script && document.activeElement !== objectCodeEditor)) {
            objectCodeEditor.value = script;
            renderedCodeObjectId = activeObject.id;
            codeEditObjectId = null;
        }
        objectCodeCount.textContent = `${objectCodeEditor.value.length} / ${MAX_OBJECT_SCRIPT_LENGTH}`;
    } else {
        renderedCodeObjectId = null;
        objectCodeCount.textContent = `0 / ${MAX_OBJECT_SCRIPT_LENGTH}`;
    }

    const levelScript = editorState.level.shared_script || "";
    if (renderedLevelSharedScript !== levelScript ||
        (levelSharedCodeEditor !== document.activeElement && levelSharedCodeEditor.value !== levelScript)) {
        levelSharedCodeEditor.value = levelScript;
        renderedLevelSharedScript = levelScript;
    }
    levelSharedCodeCount.textContent = `${levelSharedCodeEditor.value.length} / ${MAX_SHARED_SCRIPT_LENGTH}`;

    if (renderedProjectSharedScript !== projectSharedScript ||
        (projectSharedCodeEditor !== document.activeElement && projectSharedCodeEditor.value !== projectSharedScript)) {
        projectSharedCodeEditor.value = projectSharedScript;
        renderedProjectSharedScript = projectSharedScript;
    }
    projectSharedCodeCount.textContent = `${projectSharedCodeEditor.value.length} / ${MAX_SHARED_SCRIPT_LENGTH}`;
}

function updatePropertyPanel() {
    const selectedObjects = editorState.level.objects.filter((object) =>
        editorState.selectedObjectIds.includes(object.id)
    );
    const selectionKey = editorState.selectedObjectIds.join(",");
    propertyEmpty.hidden = selectedObjects.length > 0;
    propertyFields.hidden = selectedObjects.length !== 1;
    propertyMultiple.hidden = selectedObjects.length < 2;
    if (selectedObjects.length > 1) {
        propertySelectionCount.textContent = `已選取 ${selectedObjects.length} 個物件`;
        if (selectionKey !== propertyPanelSelectionKey) {
            multiPropertyInputs.x.value = "0";
            multiPropertyInputs.y.value = "0";
            multiPropertyInputs.width.value = "";
            multiPropertyInputs.height.value = "";
            multiApplyColorInput.checked = false;
        }
        propertyPanelSelectionKey = selectionKey;
        return;
    }
    propertyPanelSelectionKey = selectionKey;
    const object = getSelectedObject();
    const isPortal = object?.type === "portal_entry" || object?.type === "portal_exit";
    propertyPortalIdWrap.hidden = !isPortal;
    propertyPushPlayerWrap.hidden = object?.type !== "platform";
    if (!object) return;
    for (const key of ["id", "type", "x", "y", "width", "height"]) {
        propertyInputs[key].value = object[key];
    }
    const typeLabels = {
        portal_entry: "傳送門入口",
        portal_exit: "傳送門出口",
    };
    propertyInputs.type.value = typeLabels[object.type] || object.type;
    propertyColorInput.value = /^#[0-9a-fA-F]{6}$/.test(object.color || "")
        ? object.color : (DEFAULT_OBJECT_COLORS[object.type] || "#ffffff");
    propertyColorValue.textContent = propertyColorInput.value.toUpperCase();
    if (isPortal) propertyPortalIdInput.value = object.portal_id || "1";
    propertyPushPlayerInput.checked = object.type === "platform" && object.push_player === true;
}

function updateLevelSettingsPanel() {
    const defaults = {
        width: 3200,
        height: 960,
        viewport_width: GAME_CONFIG.canvasWidth,
        viewport_height: GAME_CONFIG.canvasHeight,
        tile_size: 32,
        gravity: 980,
        move_speed: 300,
        jump_strength: 520,
    };
    for (const key of Object.keys(levelSettingInputs)) {
        editorState.level.settings[key] ??= defaults[key];
        levelSettingInputs[key].value = editorState.level.settings[key];
    }
    if (editorState.snapToGrid) {
        const viewportWidthLimits = getViewportDimensionLimits(
            GAME_CONFIG.minViewportWidth, GAME_CONFIG.maxViewportWidth, editorState.gridWidth
        );
        const viewportHeightLimits = getViewportDimensionLimits(
            GAME_CONFIG.minViewportHeight, GAME_CONFIG.maxViewportHeight, editorState.gridWidth
        );
        levelSettingInputs.viewport_width.min = viewportWidthLimits.min;
        levelSettingInputs.viewport_width.max = viewportWidthLimits.max;
        levelSettingInputs.viewport_width.step = editorState.gridWidth;
        levelSettingInputs.viewport_height.min = viewportHeightLimits.min;
        levelSettingInputs.viewport_height.max = viewportHeightLimits.max;
        levelSettingInputs.viewport_height.step = editorState.gridWidth;
    } else {
        levelSettingInputs.viewport_width.min = GAME_CONFIG.minViewportWidth;
        levelSettingInputs.viewport_width.max = GAME_CONFIG.maxViewportWidth;
        levelSettingInputs.viewport_width.step = 1;
        levelSettingInputs.viewport_height.min = GAME_CONFIG.minViewportHeight;
        levelSettingInputs.viewport_height.max = GAME_CONFIG.maxViewportHeight;
        levelSettingInputs.viewport_height.step = 1;
    }
}

function validateImportedLevel(level) {
    if (!level || typeof level !== "object" || Array.isArray(level)) {
        throw new Error("JSON 最外層必須是物件。");
    }
    level.shared_script ??= "";
    if (typeof level.shared_script !== "string" || level.shared_script.length > MAX_SHARED_SCRIPT_LENGTH) {
        throw new Error(`同關卡共用程式不可超過 ${MAX_SHARED_SCRIPT_LENGTH} 個字元。`);
    }
    if (!level.metadata || typeof level.metadata !== "object" || Array.isArray(level.metadata) ||
        !level.settings || typeof level.settings !== "object" || Array.isArray(level.settings) ||
        !Array.isArray(level.objects)) {
        throw new Error("關卡必須包含 metadata、settings 與 objects。");
    }
    level.settings.viewport_width ??= GAME_CONFIG.canvasWidth;
    level.settings.viewport_height ??= GAME_CONFIG.canvasHeight;
    level.settings.move_speed ??= 300;
    level.settings.jump_strength ??= 520;
    for (const key of [
        "width", "height", "viewport_width", "viewport_height",
        "tile_size", "gravity", "move_speed", "jump_strength",
    ]) {
        if (!Number.isFinite(Number(level.settings[key]))) {
            throw new Error(`設定值 ${key} 必須是有效數字。`);
        }
    }
    if (Number(level.settings.width) < 320 || Number(level.settings.width) > 100000 ||
        Number(level.settings.height) < 320 || Number(level.settings.height) > 20000 ||
        Number(level.settings.viewport_width) < GAME_CONFIG.minViewportWidth ||
        Number(level.settings.viewport_width) > GAME_CONFIG.maxViewportWidth ||
        Number(level.settings.viewport_height) < GAME_CONFIG.minViewportHeight ||
        Number(level.settings.viewport_height) > GAME_CONFIG.maxViewportHeight ||
        Number(level.settings.tile_size) < 8 || Number(level.settings.tile_size) > 256 ||
        Number(level.settings.gravity) < 0 || Number(level.settings.gravity) > 5000 ||
        Number(level.settings.move_speed) < 50 || Number(level.settings.move_speed) > 1000 ||
        Number(level.settings.jump_strength) < 100 || Number(level.settings.jump_strength) > 1500) {
        throw new Error("關卡設定超出允許範圍。");
    }
    const ids = new Set();
    const portalExitIds = new Set();
    for (const object of level.objects) {
        if (!object || typeof object !== "object" ||
            !["platform", "decoration", "spike", "coin", "spawn", "checkpoint", "portal_entry", "portal_exit", "goal"].includes(object.type)) {
            throw new Error("物件資料或物件類型不正確。");
        }
        if (typeof object.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(object.id) || ids.has(object.id)) {
            throw new Error("每個物件都必須有不重複的有效 ID（只能使用英文字母、數字、底線及連字號）。");
        }
        ids.add(object.id);
        object.script ??= "";
        if (typeof object.script !== "string" || object.script.length > MAX_OBJECT_SCRIPT_LENGTH) {
            throw new Error(`物件 ${object.id} 的程式內容不可超過 ${MAX_OBJECT_SCRIPT_LENGTH} 個字元。`);
        }
        if (object.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(object.color)) {
            throw new Error(`物件 ${object.id} 的顏色必須是六位數 HEX 色碼。`);
        }
        object.color = object.color || DEFAULT_OBJECT_COLORS[object.type];
        if (object.type === "platform") {
            object.push_player ??= false;
            if (typeof object.push_player !== "boolean") {
                throw new Error(`物件 ${object.id} 的推開玩家設定必須是開啟或關閉。`);
            }
        } else {
            delete object.push_player;
        }
        if (object.type === "portal_entry" || object.type === "portal_exit") {
            if (object.portal_id !== undefined && typeof object.portal_id !== "string") {
                throw new Error(`傳送門 ${object.id} 的 ID 必須是文字。`);
            }
            const portalId = (object.portal_id ?? "1").trim();
            if (!portalId || portalId.length > 40) {
                throw new Error(`傳送門 ${object.id} 的 ID 必須是 1 到 40 個字元。`);
            }
            object.portal_id = portalId;
            if (object.type === "portal_exit") {
                if (portalExitIds.has(portalId)) {
                    throw new Error(`傳送門出口 ID「${portalId}」重複，請使用不同的 ID。`);
                }
                portalExitIds.add(portalId);
            }
        }
        object.rotation = getObjectRotation(object);
        delete object.flipped;
        for (const key of ["x", "y", "width", "height"]) {
            if (!Number.isFinite(Number(object[key]))) {
                throw new Error(`物件 ${object.id} 的 ${key} 不是有效數字。`);
            }
        }
        const bounds = getObjectBounds(object);
        if (Number(object.x) < 0 || Number(object.y) < 0 ||
            Number(object.width) < 8 || Number(object.height) < 8 ||
            bounds.x < 0 || bounds.y < 0 ||
            bounds.x + bounds.width > Number(level.settings.width) ||
            bounds.y + bounds.height > Number(level.settings.height)) {
            throw new Error(`物件 ${object.id} 的位置或大小不合理，或超出關卡範圍。`);
        }
    }
    return level;
}

function startPan(event) {
    panDrag = {
        screenPoint: getScreenPoint(canvas, event),
        camera: { ...editorState.camera },
    };
    canvas.style.cursor = "grabbing";
}

showGridInput.addEventListener("change", updateAndDraw);
snapGridInput.addEventListener("change", updateAndDraw);
gridWidthInput.addEventListener("change", updateAndDraw);
for (const button of editorToolButtons) {
    button.addEventListener("click", () => {
        editorState.activeTool = button.dataset.editorTool;
        for (const toolButton of editorToolButtons) {
            const isActive = toolButton === button;
            toolButton.classList.toggle("is-active", isActive);
            toolButton.setAttribute("aria-pressed", String(isActive));
        }
        updateAndDraw();
    });
}

function zoomFromCenter(factor) {
    const center = { x: canvas.width / 2, y: canvas.height / 2 };
    editorState.camera = zoomAt(
        editorState.camera,
        center,
        editorState.camera.zoom * factor
    );
    updateAndDraw();
}

zoomInButton?.addEventListener("click", () => zoomFromCenter(1.2));
zoomOutButton?.addEventListener("click", () => zoomFromCenter(0.8));
resetCameraButton?.addEventListener("click", () => {
    editorState.camera = { x: 0, y: 0, zoom: 1 };
    status.textContent = "已重置檢視位置。";
    updateAndDraw();
});

canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    if (event.button === 1 || event.button === 2 || spacePressed) {
        startPan(event);
        event.preventDefault();
        return;
    }
    const point = canvasPoint(event);
    if (editorState.activeTool === "select" && event.shiftKey) {
        selectionDrag = {
            start: point,
            baseIds: [...editorState.selectedObjectIds],
        };
        editorState.selectionRect = { x: point.x, y: point.y, width: 0, height: 0 };
        canvas.style.cursor = "crosshair";
        updateAndDraw();
        event.preventDefault();
        return;
    }
    if (editorState.activeTool === "select" && (event.ctrlKey || event.metaKey)) {
        const object = hitObject(point);
        if (object) {
            editorState.selectedObjectIds = editorState.selectedObjectIds.includes(object.id)
                ? editorState.selectedObjectIds.filter((id) => id !== object.id)
                : [...editorState.selectedObjectIds, object.id];
            updateAndDraw();
        }
        event.preventDefault();
        return;
    }
    if (editorState.activeTool === "select" && isViewportResizeHandle(point)) {
        const frame = getViewportFrame();
        viewportResizeDrag = {
            start: point,
            width: frame.width,
            height: frame.height,
            changed: false,
        };
        canvas.style.cursor = "nwse-resize";
        event.preventDefault();
        return;
    }
    const rotatingObject = hitRotationHandle(point);
    if (rotatingObject) {
        const bounds = getObjectBounds(rotatingObject);
        const centerX = bounds.x + bounds.width / 2;
        const centerY = bounds.y + bounds.height / 2;
        drag = {
            object: cloneObject(rotatingObject),
            mode: "rotate",
            centerX,
            centerY,
            startAngle: Math.atan2(point.y - centerY, point.x - centerX),
            initialRotation: getObjectRotation(rotatingObject),
            changed: false,
        };
        canvas.style.cursor = "grabbing";
        event.preventDefault();
        return;
    }
    const tool = editorState.activeTool;
    if (tool === "erase") {
        const object = hitObject(point);
        if (object) {
            recordChange();
            editorState.level.objects = editorState.level.objects.filter((item) => item.id !== object.id);
            updateAndDraw();
        }
        return;
    }
    if (tool !== "select") {
        recordChange();
        const placement = applySnapping(
            point,
            editorState.gridWidth,
            editorState.snapToGrid
        );
        const object = createObject(tool, placement.x, placement.y);
        editorState.level.objects.push(object);
        editorState.selectedObjectIds = [object.id];
        status.textContent = `已放置 ${tool}物件。`;
        updateAndDraw();
        return;
    }
    const resizeHandle = getResizeHandle(point);
    if (resizeHandle) {
        const selectedObject = editorState.level.objects.find(
            (item) => item.id === editorState.selectedObjectIds[0]
        );
        if (selectedObject) {
            drag = {
                object: cloneObject(selectedObject),
                mode: "resize",
                handle: resizeHandle,
                changed: false,
            };
            updateAndDraw();
            return;
        }
    }
    const object = hitObject(point);
    if (!object) {
        editorState.selectedObjectIds = [];
        startPan(event);
        updateAndDraw();
        return;
    }
    openCodeTab(object.id);
    if (!editorState.selectedObjectIds.includes(object.id)) {
        editorState.selectedObjectIds = [object.id];
    }
    const objectBounds = getObjectBounds(object);
    drag = {
        object: cloneObject(object),
        objects: editorState.level.objects
            .filter((item) => editorState.selectedObjectIds.includes(item.id))
            .map(cloneObject),
        mode: "move",
        offsetX: point.x - objectBounds.x,
        offsetY: point.y - objectBounds.y,
        changed: false,
    };
    updateAndDraw();
});

canvas.addEventListener("pointermove", (event) => {
    const point = canvasPoint(event);
    if (panDrag) {
        editorState.camera = panCamera(
            panDrag.camera,
            panDrag.screenPoint,
            getScreenPoint(canvas, event)
        );
        updateAndDraw();
        return;
    }
    if (selectionDrag) {
        const left = Math.min(selectionDrag.start.x, point.x);
        const top = Math.min(selectionDrag.start.y, point.y);
        editorState.selectionRect = {
            x: left,
            y: top,
            width: Math.abs(point.x - selectionDrag.start.x),
            height: Math.abs(point.y - selectionDrag.start.y),
        };
        updateAndDraw();
        return;
    }
    if (viewportResizeDrag) {
        const width = editorState.snapToGrid
            ? snapViewportDimension(
                viewportResizeDrag.width + point.x - viewportResizeDrag.start.x,
                GAME_CONFIG.minViewportWidth,
                GAME_CONFIG.maxViewportWidth,
                editorState.gridWidth
            )
            : Math.max(
                GAME_CONFIG.minViewportWidth,
                Math.min(
                    GAME_CONFIG.maxViewportWidth,
                    Math.round(viewportResizeDrag.width + point.x - viewportResizeDrag.start.x)
                )
            );
        const height = editorState.snapToGrid
            ? snapViewportDimension(
                viewportResizeDrag.height + point.y - viewportResizeDrag.start.y,
                GAME_CONFIG.minViewportHeight,
                GAME_CONFIG.maxViewportHeight,
                editorState.gridWidth
            )
            : Math.max(
                GAME_CONFIG.minViewportHeight,
                Math.min(
                    GAME_CONFIG.maxViewportHeight,
                    Math.round(viewportResizeDrag.height + point.y - viewportResizeDrag.start.y)
                )
            );
        if (width !== Number(editorState.level.settings.viewport_width) ||
            height !== Number(editorState.level.settings.viewport_height)) {
            if (!viewportResizeDrag.changed) {
                recordChange();
                viewportResizeDrag.changed = true;
            }
            editorState.level.settings.viewport_width = width;
            editorState.level.settings.viewport_height = height;
            levelSettingInputs.viewport_width.value = width;
            levelSettingInputs.viewport_height.value = height;
            status.textContent = editorState.snapToGrid
                ? `遊戲畫面預覽：${width} × ${height} px（吸附 ${editorState.gridWidth}px 格線）`
                : `遊戲畫面預覽：${width} × ${height} px`;
            updateAndDraw();
        }
        return;
    }
    if (!drag) {
        const viewportHandle = editorState.activeTool === "select" && isViewportResizeHandle(point);
        const rotationObject = viewportHandle ? null : hitRotationHandle(point);
        if (viewportHandle) {
            hoverHandle = null;
            canvas.style.cursor = "nwse-resize";
            canvas.title = "拖曳右下角調整遊戲畫面大小";
            return;
        }
        hoverHandle = rotationObject ? "rotate" : getResizeHandle(point);
        if (hoverHandle === "rotate") {
            canvas.style.cursor = "grab";
            canvas.title = "拖曳旋轉按鈕，每次旋轉 90°";
        } else if (hoverHandle) {
            canvas.title = "";
            const vertical = hoverHandle.includes("n") || hoverHandle.includes("s");
            const horizontal = hoverHandle.includes("e") || hoverHandle.includes("w");
            if (vertical && horizontal) {
                canvas.style.cursor = (hoverHandle === "nw" || hoverHandle === "se")
                    ? "nwse-resize"
                    : "nesw-resize";
            } else if (vertical) {
                canvas.style.cursor = "ns-resize";
            } else {
                canvas.style.cursor = "ew-resize";
            }
        } else {
            canvas.title = "";
            canvas.style.cursor = editorState.activeTool === "select" ? "move" : "crosshair";
        }
    }
    if (!drag) return;
    if (!drag.changed) {
        recordChange();
        drag.changed = true;
    }
    const object = editorState.level.objects.find((item) => item.id === drag.object.id);
    if (object && drag.mode === "rotate") {
        const angle = Math.atan2(point.y - drag.centerY, point.x - drag.centerX);
        const rawDelta = angle - drag.startAngle;
        const delta = Math.atan2(Math.sin(rawDelta), Math.cos(rawDelta));
        const quarterTurns = Math.round(delta / (Math.PI / 2));
        object.rotation = ((drag.initialRotation + quarterTurns * 90) % 360 + 360) % 360;
        const bounds = getObjectBounds(object);
        const left = Math.max(0, Math.min(
            bounds.x,
            editorState.level.settings.width - bounds.width
        ));
        const top = Math.max(0, Math.min(
            bounds.y,
            editorState.level.settings.height - bounds.height
        ));
        setObjectBoundsPosition(object, left, top);
        status.textContent = `物件角度：${object.rotation}°`;
        updateAndDraw();
        return;
    }
    if (object && drag.mode === "move") {
        const originalObjects = drag.objects;
        const anchorBounds = getObjectBounds(drag.object);
        const position = applySnapping(
            { x: point.x - drag.offsetX, y: point.y - drag.offsetY },
            editorState.gridWidth,
            editorState.snapToGrid
        );
        let deltaX = position.x - anchorBounds.x;
        let deltaY = position.y - anchorBounds.y;
        const originalBounds = originalObjects.map(getObjectBounds);
        const groupBounds = {
            left: Math.min(...originalObjects.map((item, index) =>
                Math.min(item.x, originalBounds[index].x)
            )),
            top: Math.min(...originalObjects.map((item, index) =>
                Math.min(item.y, originalBounds[index].y)
            )),
            right: Math.max(...originalObjects.map((item, index) =>
                Math.max(item.x + item.width, originalBounds[index].x + originalBounds[index].width)
            )),
            bottom: Math.max(...originalObjects.map((item, index) =>
                Math.max(item.y + item.height, originalBounds[index].y + originalBounds[index].height)
            )),
        };
        deltaX = Math.max(-groupBounds.left, Math.min(
            deltaX, editorState.level.settings.width - groupBounds.right
        ));
        deltaY = Math.max(-groupBounds.top, Math.min(
            deltaY, editorState.level.settings.height - groupBounds.bottom
        ));
        for (const original of originalObjects) {
            const current = editorState.level.objects.find((item) => item.id === original.id);
            if (!current) continue;
            const bounds = getObjectBounds(original);
            setObjectBoundsPosition(current, bounds.x + deltaX, bounds.y + deltaY);
        }
        updateAndDraw();
        return;
    }
    if (object && drag.mode === "resize") {
        const original = drag.object;
        const handle = drag.handle;
        const snappedPoint = applySnapping(
            point,
            editorState.gridWidth,
            editorState.snapToGrid
        );
        const resizePoint = {
            x: Math.max(0, Math.min(snappedPoint.x, editorState.level.settings.width)),
            y: Math.max(0, Math.min(snappedPoint.y, editorState.level.settings.height)),
        };
        const originalBounds = getObjectBounds(original);
        let left = originalBounds.x;
        let top = originalBounds.y;
        let right = originalBounds.x + originalBounds.width;
        let bottom = originalBounds.y + originalBounds.height;

        if (handle.includes("w")) left = Math.min(resizePoint.x, right - MIN_OBJECT_SIZE);
        if (handle.includes("e")) right = Math.max(resizePoint.x, left + MIN_OBJECT_SIZE);
        if (handle.includes("n")) top = Math.min(resizePoint.y, bottom - MIN_OBJECT_SIZE);
        if (handle.includes("s")) bottom = Math.max(resizePoint.y, top + MIN_OBJECT_SIZE);

        left = Math.max(0, left);
        top = Math.max(0, top);
        const resizedWidth = Math.max(MIN_OBJECT_SIZE, right - left);
        const resizedHeight = Math.max(MIN_OBJECT_SIZE, bottom - top);
        if (getObjectRotation(object) === 90 || getObjectRotation(object) === 270) {
            object.width = resizedHeight;
            object.height = resizedWidth;
        } else {
            object.width = resizedWidth;
            object.height = resizedHeight;
        }
        setObjectBoundsPosition(object, left, top);
        updateAndDraw();
    }
});

function endPointerInteraction(event, canceled = false) {
    viewportResizeDrag = null;
    if (selectionDrag) {
        if (!canceled && event) {
            const point = canvasPoint(event);
            const left = Math.min(selectionDrag.start.x, point.x);
            const top = Math.min(selectionDrag.start.y, point.y);
            const right = Math.max(selectionDrag.start.x, point.x);
            const bottom = Math.max(selectionDrag.start.y, point.y);
            const threshold = 4 / editorState.camera.zoom;
            if (right - left >= threshold || bottom - top >= threshold) {
                const enclosedIds = editorState.level.objects
                    .filter((object) => {
                        const bounds = getObjectBounds(object);
                        return bounds.x <= right && bounds.x + bounds.width >= left &&
                            bounds.y <= bottom && bounds.y + bounds.height >= top;
                    })
                    .map((object) => object.id);
                editorState.selectedObjectIds = [...new Set([
                    ...selectionDrag.baseIds,
                    ...enclosedIds,
                ])];
            }
        }
        selectionDrag = null;
        editorState.selectionRect = null;
        updateAndDraw();
    }
    drag = null;
    panDrag = null;
    canvas.style.cursor = "crosshair";
}

canvas.addEventListener("pointerup", endPointerInteraction);
canvas.addEventListener("pointercancel", (event) => endPointerInteraction(event, true));

canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    const screenPoint = getScreenPoint(canvas, event);
    const factor = event.deltaY > 0 ? 0.9 : 1.1;
    editorState.camera = zoomAt(
        editorState.camera,
        screenPoint,
        editorState.camera.zoom * factor
    );
    status.textContent = `檢視縮放：${Math.round(editorState.camera.zoom * 100)}%`;
    updateAndDraw();
}, { passive: false });

canvas.addEventListener("contextmenu", (event) => event.preventDefault());

undoButton.addEventListener("click", () => {
    if (history.length === 0) return;
    future.push(snapshot());
    restore(history.pop());
});

redoButton.addEventListener("click", () => {
    if (future.length === 0) return;
    history.push(snapshot());
    restore(future.pop());
});

function deleteSelectedObjects() {
    if (editorState.selectedObjectIds.length === 0) return;
    recordChange();
    editorState.level.objects = editorState.level.objects.filter(
        (object) => !editorState.selectedObjectIds.includes(object.id)
    );
    editorState.selectedObjectIds = [];
    status.textContent = "已刪除選取物件。";
    updateAndDraw();
}

deleteButton.addEventListener("click", deleteSelectedObjects);

window.addEventListener("keydown", (event) => {
    const isShortcut = event.ctrlKey || event.metaKey;
    if (!isShortcut || event.altKey) return;

    const key = event.key.toLowerCase();
    if (key !== "c" && key !== "v") return;

    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement || target?.isContentEditable) return;

    event.preventDefault();
    if (key === "c") copySelectedObject();
    else pasteCopiedObject();
});

window.addEventListener("keydown", (event) => {
    if (event.key !== "Delete") return;
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement || target?.isContentEditable) return;
    if (editorState.selectedObjectIds.length === 0) return;
    event.preventDefault();
    deleteSelectedObjects();
});

saveButton.addEventListener("click", async () => {
    editorState.level.metadata.name = levelNameInput.value.trim() || "未命名關卡";
    try {
        if (!saveProjectSharedScriptNow()) throw new Error("無法保存同裝置共用程式。");
        const previousDraftKey = draftStorageKey();
        const saved = await saveLevel(editorState.level);
        editorState.level = saved;
        if (previousDraftKey !== draftStorageKey()) localStorage.removeItem(previousDraftKey);
        saveDraftNow();
        status.textContent = `已儲存關卡：${saved.id}（同時保留本機自動保存）`;
        history.push(snapshot());
    } catch (error) {
        status.textContent = `儲存失敗：${error.message}`;
    }
});

levelNameInput.addEventListener("change", () => {
    recordChange();
    editorState.level.metadata.name = levelNameInput.value.trim() || "未命名關卡";
    scheduleDraftSave();
});

window.addEventListener("keydown", (event) => {
    if (event.code === "Space") {
        spacePressed = true;
        if (event.target === document.body || event.target === canvas) event.preventDefault();
    }
});

window.addEventListener("keyup", (event) => {
    if (event.code === "Space") {
        spacePressed = false;
        if (!panDrag) canvas.style.cursor = "crosshair";
    }
});

window.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement) return;
    if (editorState.selectedObjectIds.length !== 1) return;
    event.preventDefault();

    const object = editorState.level.objects.find(
        (item) => item.id === editorState.selectedObjectIds[0]
    );
    if (!object) return;

    const step = event.shiftKey ? 32 : editorState.snapToGrid ? editorState.gridWidth : 1;
    recordChange();
    const objectBounds = getObjectBounds(object);
    let position = { x: objectBounds.x, y: objectBounds.y };
    if (event.key === "ArrowLeft") position.x = Math.max(0, position.x - step);
    if (event.key === "ArrowRight") position.x += step;
    if (event.key === "ArrowUp") position.y = Math.max(0, position.y - step);
    if (event.key === "ArrowDown") position.y += step;
    position = applySnapping(position, editorState.gridWidth, editorState.snapToGrid);
    const left = Math.max(0, Math.min(
        position.x, editorState.level.settings.width - objectBounds.width
    ));
    const top = Math.max(0, Math.min(
        position.y, editorState.level.settings.height - objectBounds.height
    ));
    setObjectBoundsPosition(object, left, top);
    status.textContent = "已使用方向鍵微調物件位置。";
    updateAndDraw();
});

propertyColorInput.addEventListener("input", () => {
    propertyColorValue.textContent = propertyColorInput.value.toUpperCase();
});

multiColorInput.addEventListener("input", () => {
    multiColorValue.textContent = multiColorInput.value.toUpperCase();
});

applyPropertiesButton.addEventListener("click", () => {
    const object = getSelectedObject();
    if (!object) return;
    const nextId = propertyInputs.id.value.trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(nextId)) {
        status.textContent = "物件 ID 只能使用英文字母、數字、底線及連字號，長度為 1 到 64 個字元。";
        return;
    }
    if (editorState.level.objects.some((other) => other !== object && other.id === nextId)) {
        status.textContent = `物件 ID「${nextId}」已被使用，請換一個 ID。`;
        return;
    }
    const values = {};
    for (const key of ["x", "y", "width", "height"]) {
        values[key] = Number(propertyInputs[key].value);
        if (!Number.isFinite(values[key])) {
            status.textContent = "物件屬性必須是有效數字。";
            return;
        }
    }
    const proposedObject = { ...object, ...values };
    const proposedBounds = getObjectBounds(proposedObject);
    if (values.x < 0 || values.y < 0 || values.width < MIN_OBJECT_SIZE ||
        values.height < MIN_OBJECT_SIZE ||
        proposedBounds.x + proposedBounds.width > editorState.level.settings.width ||
        proposedBounds.y + proposedBounds.height > editorState.level.settings.height) {
        status.textContent = "物件不可超出關卡範圍，寬高至少要 8。";
        return;
    }
    const color = propertyColorInput.value;
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
        status.textContent = "請選擇有效的物件顏色。";
        return;
    }
    const portalId = propertyPortalIdInput.value.trim();
    if ((object.type === "portal_entry" || object.type === "portal_exit") &&
        (!portalId || portalId.length > 40)) {
        status.textContent = "傳送門連結 ID 必須是 1 到 40 個字元。";
        return;
    }
    if (object.type === "portal_exit" && editorState.level.objects.some((other) =>
        other.type === "portal_exit" && other.id !== object.id && (other.portal_id || "1") === portalId
    )) {
        status.textContent = `已有另一個傳送門出口使用 ID「${portalId}」，請使用不同的 ID。`;
        return;
    }
    recordChange();
    const previousId = object.id;
    Object.assign(object, values, { id: nextId, color });
    if (previousId !== nextId) {
        editorState.selectedObjectIds = editorState.selectedObjectIds.map((id) =>
            id === previousId ? nextId : id
        );
        editorState.openCodeObjectIds = editorState.openCodeObjectIds.map((id) =>
            id === previousId ? nextId : id
        );
        if (editorState.activeCodeObjectId === previousId) {
            editorState.activeCodeObjectId = nextId;
        }
        if (codeEditObjectId === previousId) codeEditObjectId = nextId;
    }
    if (object.type === "portal_entry" || object.type === "portal_exit") {
        object.portal_id = portalId;
    }
    if (object.type === "platform") {
        object.push_player = propertyPushPlayerInput.checked;
    }
    status.textContent = "已更新物件 ID、位置、大小與顏色。";
    updateAndDraw();
});

objectCodeEditor.addEventListener("input", () => {
    const object = editorState.level.objects.find(
        (item) => item.id === editorState.activeCodeObjectId
    );
    if (!object) return;
    if (codeEditObjectId !== object.id) {
        recordChange();
        codeEditObjectId = object.id;
    }
    object.script = objectCodeEditor.value;
    objectCodeCount.textContent = `${objectCodeEditor.value.length} / ${MAX_OBJECT_SCRIPT_LENGTH}`;
    scheduleDraftSave();
});

objectCodeEditor.addEventListener("blur", () => {
    codeEditObjectId = null;
});

objectCodeEditor.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.shiftKey) return;
    event.preventDefault();
    objectCodeEditor.setRangeText(
        "    ",
        objectCodeEditor.selectionStart,
        objectCodeEditor.selectionEnd,
        "end"
    );
    objectCodeEditor.dispatchEvent(new Event("input", { bubbles: true }));
});

levelSharedCodeEditor.addEventListener("input", () => {
    if (!sharedCodeEditActive) {
        recordChange();
        sharedCodeEditActive = true;
    }
    editorState.level.shared_script = levelSharedCodeEditor.value;
    renderedLevelSharedScript = levelSharedCodeEditor.value;
    levelSharedCodeCount.textContent = `${levelSharedCodeEditor.value.length} / ${MAX_SHARED_SCRIPT_LENGTH}`;
    scheduleDraftSave();
});
levelSharedCodeEditor.addEventListener("blur", () => {
    sharedCodeEditActive = false;
});
levelSharedCodeEditor.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.shiftKey) return;
    event.preventDefault();
    levelSharedCodeEditor.setRangeText(
        "    ",
        levelSharedCodeEditor.selectionStart,
        levelSharedCodeEditor.selectionEnd,
        "end"
    );
    levelSharedCodeEditor.dispatchEvent(new Event("input", { bubbles: true }));
});

projectSharedCodeEditor.addEventListener("input", () => {
    projectSharedScript = projectSharedCodeEditor.value;
    renderedProjectSharedScript = projectSharedScript;
    projectSharedCodeCount.textContent = `${projectSharedScript.length} / ${MAX_SHARED_SCRIPT_LENGTH}`;
    scheduleProjectSharedScriptSave();
});
projectSharedCodeEditor.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.shiftKey) return;
    event.preventDefault();
    projectSharedCodeEditor.setRangeText(
        "    ",
        projectSharedCodeEditor.selectionStart,
        projectSharedCodeEditor.selectionEnd,
        "end"
    );
    projectSharedCodeEditor.dispatchEvent(new Event("input", { bubbles: true }));
});

objectCodeToggle.addEventListener("click", () => {
    const isOpening = objectCodePanel.hidden;
    objectCodePanel.hidden = !isOpening;
    objectCodeToggle.setAttribute("aria-expanded", String(isOpening));
    objectCodeToggle.textContent = isOpening ? "隱藏程式編輯區" : "開啟程式編輯區";
    if (isOpening) {
        const selectedObject = getSelectedObject();
        if (selectedObject) openCodeTab(selectedObject.id);
        updateAndDraw();
    }
});

applyMultiplePropertiesButton.addEventListener("click", () => {
    const selectedObjects = editorState.level.objects.filter((object) =>
        editorState.selectedObjectIds.includes(object.id)
    );
    if (selectedObjects.length < 2) return;

    const deltaX = Number(multiPropertyInputs.x.value);
    const deltaY = Number(multiPropertyInputs.y.value);
    const widthValue = multiPropertyInputs.width.value.trim();
    const heightValue = multiPropertyInputs.height.value.trim();
    const width = widthValue === "" ? null : Number(widthValue);
    const height = heightValue === "" ? null : Number(heightValue);
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY) ||
        (width !== null && (!Number.isFinite(width) || width < MIN_OBJECT_SIZE)) ||
        (height !== null && (!Number.isFinite(height) || height < MIN_OBJECT_SIZE))) {
        status.textContent = "多選屬性必須是有效數字，寬高至少要 8。";
        return;
    }

    const color = multiColorInput.value;
    if (multiApplyColorInput.checked && !/^#[0-9a-fA-F]{6}$/.test(color)) {
        status.textContent = "請選擇有效的物件顏色。";
        return;
    }
    if (deltaX === 0 && deltaY === 0 && width === null && height === null &&
        !multiApplyColorInput.checked) {
        status.textContent = "請設定位移、尺寸或勾選套用顏色。";
        return;
    }

    const updates = selectedObjects.map((object) => {
        const proposed = cloneObject(object);
        const oldBounds = getObjectBounds(object);
        if (width !== null) proposed.width = width;
        if (height !== null) proposed.height = height;
        setObjectBoundsPosition(
            proposed,
            oldBounds.x + deltaX,
            oldBounds.y + deltaY
        );
        if (multiApplyColorInput.checked) proposed.color = color;
        return proposed;
    });
    const outsideObject = updates.find((object) => {
        const bounds = getObjectBounds(object);
        return object.width < MIN_OBJECT_SIZE || object.height < MIN_OBJECT_SIZE ||
            object.x < 0 || object.y < 0 ||
            object.x + object.width > editorState.level.settings.width ||
            object.y + object.height > editorState.level.settings.height ||
            bounds.x < 0 || bounds.y < 0 ||
            bounds.x + bounds.width > editorState.level.settings.width ||
            bounds.y + bounds.height > editorState.level.settings.height;
    });
    if (outsideObject) {
        status.textContent = `無法套用：物件 ${outsideObject.id} 會超出關卡範圍或尺寸小於 8。`;
        return;
    }

    recordChange();
    for (const update of updates) {
        const object = editorState.level.objects.find((item) => item.id === update.id);
        if (object) Object.assign(object, update);
    }
    status.textContent = `已套用變更至 ${updates.length} 個物件。`;
    updateAndDraw();
});

applyLevelSettingsButton.addEventListener("click", () => {
    const values = {
        width: Number(levelSettingInputs.width.value),
        height: Number(levelSettingInputs.height.value),
        viewport_width: Number(levelSettingInputs.viewport_width.value),
        viewport_height: Number(levelSettingInputs.viewport_height.value),
        tile_size: Number(levelSettingInputs.tile_size.value),
        gravity: Number(levelSettingInputs.gravity.value),
        move_speed: Number(levelSettingInputs.move_speed.value),
        jump_strength: Number(levelSettingInputs.jump_strength.value),
    };
    if (!Number.isInteger(values.width) || values.width < 320 || values.width > 100000 ||
        !Number.isInteger(values.height) || values.height < 320 || values.height > 20000 ||
        !Number.isInteger(values.viewport_width) ||
        values.viewport_width < GAME_CONFIG.minViewportWidth ||
        values.viewport_width > GAME_CONFIG.maxViewportWidth ||
        !Number.isInteger(values.viewport_height) ||
        values.viewport_height < GAME_CONFIG.minViewportHeight ||
        values.viewport_height > GAME_CONFIG.maxViewportHeight ||
        !Number.isInteger(values.tile_size) || values.tile_size < 8 || values.tile_size > 256 ||
        !Number.isFinite(values.gravity) || values.gravity < 0 || values.gravity > 5000 ||
        !Number.isFinite(values.move_speed) || values.move_speed < 50 || values.move_speed > 1000 ||
        !Number.isFinite(values.jump_strength) || values.jump_strength < 100 || values.jump_strength > 1500) {
        status.textContent = "設定超出範圍：關卡寬 320–100000、高 320–20000；遊戲畫面寬 320–1920、高 240–1200；格子 8–256；重力 0–5000；移動速度 50–1000；跳躍力度 100–1500。";
        updateLevelSettingsPanel();
        return;
    }
    const rawViewportWidth = values.viewport_width;
    const rawViewportHeight = values.viewport_height;
    if (editorState.snapToGrid) {
        values.viewport_width = snapViewportDimension(
            values.viewport_width,
            GAME_CONFIG.minViewportWidth,
            GAME_CONFIG.maxViewportWidth,
            editorState.gridWidth
        );
        values.viewport_height = snapViewportDimension(
            values.viewport_height,
            GAME_CONFIG.minViewportHeight,
            GAME_CONFIG.maxViewportHeight,
            editorState.gridWidth
        );
    }
    const outsideObject = editorState.level.objects.find((object) =>
        object.x + object.width > values.width || object.y + object.height > values.height
    );
    if (outsideObject) {
        status.textContent = `無法套用：物件 ${outsideObject.id} 會超出新的關卡範圍。`;
        return;
    }
    recordChange();
    editorState.level.settings = { ...editorState.level.settings, ...values };
    const viewportWasSnapped =
        values.viewport_width !== rawViewportWidth || values.viewport_height !== rawViewportHeight;
    status.textContent = viewportWasSnapped
        ? `已更新遊戲設定；遊戲畫面尺寸已吸附至 ${editorState.gridWidth}px 格線（${values.viewport_width} × ${values.viewport_height} px）。`
        : "已更新遊戲整體數據。";
    updateAndDraw();
});

exportButton.addEventListener("click", () => {
    editorState.level.metadata.name = levelNameInput.value.trim() || "未命名關卡";
    const blob = new Blob(
        [JSON.stringify(editorState.level, null, 2)],
        { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${editorState.level.metadata.name.replace(/[\\\\/:*?"<>|]/g, "_")}.json`;
    link.click();
    URL.revokeObjectURL(url);
    status.textContent = "已匯出 JSON 關卡檔案。";
});

importButton.addEventListener("click", () => importFileInput.click());
importFileInput.addEventListener("change", async () => {
    const file = importFileInput.files?.[0];
    if (!file) return;
    try {
        const imported = validateImportedLevel(JSON.parse(await file.text()));
        recordChange();
        editorState.level = imported;
        levelNameInput.value = imported.metadata.name || "未命名關卡";
        editorState.selectedObjectIds = [];
        status.textContent = `已匯入關卡：${levelNameInput.value}`;
        updateAndDraw();
    } catch (error) {
        status.textContent = `匯入失敗：${error.message}`;
    } finally {
        importFileInput.value = "";
    }
});

testButton.addEventListener("click", () => {
    editorState.level.metadata.name = levelNameInput.value.trim() || "未命名關卡";
    try {
        if (!saveProjectSharedScriptNow()) throw new Error("無法保存同裝置共用程式。");
        validateImportedLevel(editorState.level);
        sessionStorage.setItem("parkour_test_level", JSON.stringify(editorState.level));
        const testUrl = new URL("/game", window.location.origin);
        testUrl.searchParams.set("source", "editor");
        if (editorState.level.id) testUrl.searchParams.set("level", editorState.level.id);
        window.location.href = testUrl.href;
    } catch (error) {
        status.textContent = `無法測試：${error.message}`;
    }
});

async function loadInitialLevel() {
    const levelId = new URLSearchParams(window.location.search).get("level");
    if (levelId) {
        try {
            editorState.level = await getLevel(levelId);
            levelNameInput.value = editorState.level.metadata.name;
            restoreLocalDraft(levelId);
            status.textContent = "已載入關卡；若有較新的本機草稿，已優先還原。";
        } catch (error) {
            status.textContent = `載入失敗：${error.message}`;
            if (!restoreLocalDraft(levelId)) restoreLocalDraft();
        }
    } else if (!restoreLocalDraft()) {
        levelNameInput.value = editorState.level.metadata.name;
        status.textContent = "新關卡已準備好。編輯內容會自動保存到這台裝置。";
    }
    updateAndDraw();
}

loadInitialLevel();

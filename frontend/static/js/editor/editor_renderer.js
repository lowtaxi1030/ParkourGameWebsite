
import { getObjectBounds, getObjectRotation, getObjectStrokeWidth } from "../shared/object_geometry.js";

export function drawEditor(canvas, state) {
    const context = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;

    context.clearRect(0, 0, width, height);
    context.fillStyle = "#101b2b";
    context.fillRect(0, 0, width, height);

    context.save();
    context.translate(
        -state.camera.x * state.camera.zoom,
        -state.camera.y * state.camera.zoom
    );
    context.scale(state.camera.zoom, state.camera.zoom);

    if (state.showGrid) {
        const size = state.gridWidth;
        context.beginPath();
        context.strokeStyle = "rgba(180, 200, 225, 0.13)";
        context.lineWidth = 1 / state.camera.zoom;

        const worldLeft = state.camera.x;
        const worldTop = state.camera.y;
        const worldRight = worldLeft + width / state.camera.zoom;
        const worldBottom = worldTop + height / state.camera.zoom;

        for (let x = Math.floor(worldLeft / size) * size; x <= worldRight; x += size) {
            context.moveTo(x + 0.5, worldTop);
            context.lineTo(x + 0.5, worldBottom);
        }
        for (let y = Math.floor(worldTop / size) * size; y <= worldBottom; y += size) {
            context.moveTo(worldLeft, y + 0.5);
            context.lineTo(worldRight, y + 0.5);
        }
        context.stroke();
    }

    for (const object of state.level.objects) {
        const selected = state.selectedObjectIds.includes(object.id);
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
            context.strokeStyle = object.color || defaultColors.checkpoint;
            context.fillStyle = object.color || defaultColors.checkpoint;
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
        if (selected) {
            context.strokeStyle = "#ffffff";
            context.lineWidth = 1;
            context.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
            context.fillStyle = "#ffffff";
            const handles = [
                [bounds.x, bounds.y],
                [bounds.x + bounds.width / 2, bounds.y],
                [bounds.x + bounds.width, bounds.y],
                [bounds.x, bounds.y + bounds.height / 2],
                [bounds.x + bounds.width, bounds.y + bounds.height / 2],
                [bounds.x, bounds.y + bounds.height],
                [bounds.x + bounds.width / 2, bounds.y + bounds.height],
                [bounds.x + bounds.width, bounds.y + bounds.height],
            ];
            for (const [x, y] of handles) {
                const handleSize = 8 / state.camera.zoom;
                context.fillRect(x - handleSize / 2, y - handleSize / 2, handleSize, handleSize);
                context.strokeStyle = "#0f172a";
                const handleLineWidth = 1 / state.camera.zoom;
                context.lineWidth = handleLineWidth;
                context.strokeRect(
                    x - handleSize / 2 + handleLineWidth / 2,
                    y - handleSize / 2 + handleLineWidth / 2,
                    handleSize - handleLineWidth,
                    handleSize - handleLineWidth
                );
            }
            const zoom = state.camera.zoom;
            const radius = 12 / zoom;
            const handleX = bounds.x + bounds.width + 22 / zoom;
            const handleY = bounds.y + bounds.height / 2;
            context.beginPath();
            context.moveTo(bounds.x + bounds.width, handleY);
            context.lineTo(handleX - radius, handleY);
            context.strokeStyle = "#54d6e8";
            context.lineWidth = 2 / zoom;
            context.stroke();
            context.beginPath();
            context.arc(handleX, handleY, radius, 0, Math.PI * 2);
            context.fillStyle = "#174653";
            context.fill();
            context.strokeStyle = "#54d6e8";
            context.lineWidth = 2 / zoom;
            context.stroke();
            context.fillStyle = "#8df1ff";
            context.font = `${16 / zoom}px system-ui`;
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText("↻", handleX, handleY);
        }
    }
    const viewportWidth = Number(state.level.settings.viewport_width);
    const viewportHeight = Number(state.level.settings.viewport_height);
    if (viewportWidth > 0 && viewportHeight > 0) {
        const frameX = state.camera.x;
        const frameY = state.camera.y;
        const frameGradient = context.createLinearGradient(
            frameX,
            frameY,
            frameX + viewportWidth,
            frameY + viewportHeight
        );
        frameGradient.addColorStop(0, "#f97316");
        frameGradient.addColorStop(1, "#fde047");
        context.fillStyle = "rgba(249, 115, 22, 0.035)";
        context.fillRect(frameX, frameY, viewportWidth, viewportHeight);
        context.strokeStyle = frameGradient;
        context.lineWidth = 4 / state.camera.zoom;
        context.strokeRect(frameX, frameY, viewportWidth, viewportHeight);
        context.fillStyle = "#fde68a";
        context.font = `bold ${16 / state.camera.zoom}px system-ui`;
        context.textAlign = "left";
        context.textBaseline = "top";
        context.fillText(
            `遊戲畫面 ${viewportWidth} × ${viewportHeight}`,
            frameX + 12 / state.camera.zoom,
            frameY + 88 / state.camera.zoom
        );
        const handleSize = 16 / state.camera.zoom;
        const handleInset = 40 / state.camera.zoom;
        context.fillStyle = frameGradient;
        context.fillRect(
            frameX + viewportWidth - handleInset,
            frameY + viewportHeight - handleInset,
            handleSize,
            handleSize
        );
        context.strokeStyle = "#fff7cc";
        context.lineWidth = 2 / state.camera.zoom;
        context.strokeRect(
            frameX + viewportWidth - handleInset,
            frameY + viewportHeight - handleInset,
            handleSize,
            handleSize
        );
    }
    if (state.selectionRect) {
        const { x, y, width: rectWidth, height: rectHeight } = state.selectionRect;
        context.fillStyle = "rgba(84, 214, 232, 0.14)";
        context.fillRect(x, y, rectWidth, rectHeight);
        context.strokeStyle = "#54d6e8";
        context.lineWidth = 1 / state.camera.zoom;
        context.setLineDash([6 / state.camera.zoom, 4 / state.camera.zoom]);
        context.strokeRect(x, y, rectWidth, rectHeight);
        context.setLineDash([]);
    }
    context.restore();

    context.fillStyle = "#aab6c7";
    context.font = "14px system-ui";
    context.fillText(state.level.metadata.name, 24, 28);
    context.fillStyle = "#aab6c7";
    context.font = "14px system-ui";
    context.fillText(
        state.snapToGrid ? "格線吸附：開啟" : "格線吸附：關閉",
        24, 64
    );
}

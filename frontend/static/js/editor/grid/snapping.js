import { snapToGrid } from "../../shared/coordinate.js";

export function applySnapping(position, gridWidth, enabled) {
    if (!enabled) return { ...position };
    return {
        x: snapToGrid(position.x, gridWidth),
        y: snapToGrid(position.y, gridWidth),
    };
}

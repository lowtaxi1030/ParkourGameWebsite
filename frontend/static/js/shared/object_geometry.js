export function getObjectRotation(object) {
    const rotation = Number(object.rotation ?? (object.type === "spike" && object.flipped ? 180 : 0));
    return [0, 90, 180, 270].includes(rotation) ? rotation : 0;
}

export function getObjectBounds(object) {
    const rotation = getObjectRotation(object);
    const isSideways = rotation === 90 || rotation === 270;
    const width = isSideways ? object.height : object.width;
    const height = isSideways ? object.width : object.height;
    return {
        x: object.x + (object.width - width) / 2,
        y: object.y + (object.height - height) / 2,
        width,
        height,
    };
}

export function getObjectStrokeWidth(object) {
    return Math.max(1, Math.sqrt(object.width * object.height) / 10);
}

export function setObjectBoundsPosition(object, x, y) {
    const bounds = getObjectBounds(object);
    object.x = x + (bounds.width - object.width) / 2;
    object.y = y + (bounds.height - object.height) / 2;
}

export function getGridLines(canvasWidth, canvasHeight, gridWidth) {
    const vertical = [];
    const horizontal = [];
    for (let x = 0; x <= canvasWidth; x += gridWidth) vertical.push(x);
    for (let y = 0; y <= canvasHeight; y += gridWidth) horizontal.push(y);
    return { vertical, horizontal };
}

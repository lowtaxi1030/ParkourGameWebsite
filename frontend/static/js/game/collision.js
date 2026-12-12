import { getObjectRotation } from "../shared/object_geometry.js";

function getSpikeVertices(spike) {
    const centerX = spike.x + spike.width / 2;
    const centerY = spike.y + spike.height / 2;
    const angle = getObjectRotation(spike) * Math.PI / 180;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);

    return [
        [-spike.width / 2, spike.height / 2],
        [0, -spike.height / 2],
        [spike.width / 2, spike.height / 2],
    ].map(([x, y]) => ({
        x: centerX + x * cosine - y * sine,
        y: centerY + x * sine + y * cosine,
    }));
}

function project(vertices, axis) {
    let minimum = Infinity;
    let maximum = -Infinity;

    for (const vertex of vertices) {
        const value = vertex.x * axis.x + vertex.y * axis.y;
        minimum = Math.min(minimum, value);
        maximum = Math.max(maximum, value);
    }

    return { minimum, maximum };
}

function projectionsOverlap(first, second, axis) {
    const firstRange = project(first, axis);
    const secondRange = project(second, axis);
    return firstRange.minimum < secondRange.maximum &&
        secondRange.minimum < firstRange.maximum;
}

export function overlapsSpike(rectangle, spike) {
    const rectangleVertices = [
        { x: rectangle.x, y: rectangle.y },
        { x: rectangle.x + rectangle.width, y: rectangle.y },
        { x: rectangle.x + rectangle.width, y: rectangle.y + rectangle.height },
        { x: rectangle.x, y: rectangle.y + rectangle.height },
    ];
    const spikeVertices = getSpikeVertices(spike);
    const axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }];

    for (let index = 0; index < spikeVertices.length; index += 1) {
        const start = spikeVertices[index];
        const end = spikeVertices[(index + 1) % spikeVertices.length];
        axes.push({ x: end.y - start.y, y: start.x - end.x });
    }

    return axes.every((axis) =>
        projectionsOverlap(rectangleVertices, spikeVertices, axis)
    );
}

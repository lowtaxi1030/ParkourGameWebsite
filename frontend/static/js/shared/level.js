import { GAME_CONFIG } from "./config.js";

export function createEmptyLevel() {
    return {
        version: 1,
        shared_script: "",
        metadata: {
            name: "未命名關卡",
            author: "Player",
            description: "",
        },
        settings: {
            width: 3200,
            height: 960,
            viewport_width: GAME_CONFIG.canvasWidth,
            viewport_height: GAME_CONFIG.canvasHeight,
            tile_size: 32,
            gravity: 980,
            move_speed: 300,
            jump_strength: 520,
        },
        objects: [],
    };
}

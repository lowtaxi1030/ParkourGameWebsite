import { deleteLevel, getLevels } from "./api.js";

const list = document.querySelector("#level-list");
const projectScriptEditor = document.querySelector("#project-script-editor");
const projectScriptCount = document.querySelector("#project-script-count");
const projectScriptStatus = document.querySelector("#project-script-status");
const PROJECT_SHARED_SCRIPT_KEY = "parkour_project_shared_script";
const MAX_PROJECT_SCRIPT_LENGTH = 50000;
let projectScriptSaveTimer = null;

try {
    projectScriptEditor.value = localStorage.getItem(PROJECT_SHARED_SCRIPT_KEY) || "";
    projectScriptCount.textContent = `${projectScriptEditor.value.length} / ${MAX_PROJECT_SCRIPT_LENGTH}`;
} catch (error) {
    projectScriptStatus.textContent = "無法讀取這台裝置保存的共用程式。";
}

function saveProjectScript() {
    if (projectScriptSaveTimer !== null) {
        window.clearTimeout(projectScriptSaveTimer);
        projectScriptSaveTimer = null;
    }
    try {
        localStorage.setItem(PROJECT_SHARED_SCRIPT_KEY, projectScriptEditor.value);
        projectScriptStatus.textContent = "已保存到這台裝置；遊戲載入時會執行。";
        return true;
    } catch (error) {
        projectScriptStatus.textContent = "保存失敗，請確認瀏覽器允許保存資料。";
        return false;
    }
}

projectScriptEditor.addEventListener("input", () => {
    projectScriptCount.textContent = `${projectScriptEditor.value.length} / ${MAX_PROJECT_SCRIPT_LENGTH}`;
    projectScriptStatus.textContent = "正在保存……";
    if (projectScriptSaveTimer !== null) window.clearTimeout(projectScriptSaveTimer);
    projectScriptSaveTimer = window.setTimeout(saveProjectScript, 300);
});

projectScriptEditor.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.shiftKey) return;
    event.preventDefault();
    projectScriptEditor.setRangeText(
        "    ",
        projectScriptEditor.selectionStart,
        projectScriptEditor.selectionEnd,
        "end"
    );
    projectScriptEditor.dispatchEvent(new Event("input", { bubbles: true }));
});

window.addEventListener("pagehide", saveProjectScript);
list.addEventListener("click", (event) => {
    const playLink = event.target.closest('a[href^="/game?"]');
    if (playLink && !saveProjectScript()) event.preventDefault();
});

async function renderLevels() {
    try {
        const result = await getLevels();
        if (result.levels.length === 0) {
            list.innerHTML = "<p>目前還沒有關卡。可以先到編輯器建立關卡。</p>";
            return;
        }

        list.replaceChildren();
        for (const level of result.levels) {
            const item = document.createElement("article");
            item.className = "panel";
            const title = document.createElement("h2");
            title.textContent = level.name;
            const author = document.createElement("p");
            author.textContent = `作者：${level.author}`;
            const actions = document.createElement("div");
            actions.className = "actions";
            const play = document.createElement("a");
            play.className = "button";
            play.href = `/game?level=${encodeURIComponent(level.id)}`;
            play.textContent = "開始遊玩";
            const edit = document.createElement("a");
            edit.className = "button secondary";
            edit.href = `/editor?level=${encodeURIComponent(level.id)}`;
            edit.textContent = "編輯";
            actions.append(play, edit);
            if (level.source === "user") {
                const remove = document.createElement("button");
                remove.className = "button danger";
                remove.type = "button";
                remove.textContent = "刪除";
                remove.setAttribute("aria-label", `刪除關卡：${level.name}`);
                remove.addEventListener("click", async () => {
                    if (!window.confirm(`確定要刪除關卡「${level.name}」嗎？此操作無法復原。`)) return;
                    remove.disabled = true;
                    try {
                        await deleteLevel(level.id);
                    } catch (error) {
                        remove.disabled = false;
                        list.textContent = `刪除失敗：${error.message}`;
                        return;
                    }
                    await renderLevels();
                });
                actions.append(remove);
            }
            item.append(title, author, actions);
            list.append(item);
        }
    } catch (error) {
        list.textContent = `載入失敗：${error.message}`;
    }
}

renderLevels();

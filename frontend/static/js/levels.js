import { deleteLevel, getLevels } from "./api.js";

const list = document.querySelector("#level-list");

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

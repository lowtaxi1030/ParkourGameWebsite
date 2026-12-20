# PythonAnywhere 部署

## 1. 上傳專案

把整個專案放到 PythonAnywhere 的家目錄，例如：

`/home/你的帳號/ParkourGameWebsite`

可以用 Bash 的 `git clone`，也可以用 PythonAnywhere 的 Files 頁面上傳檔案。

## 2. 建立 Python 環境

在 PythonAnywhere 建立 Flask 網站，選擇和本機相同的 Python 版本。建立虛擬環境後，在 Bash 執行：

```bash
workon 你的虛擬環境名稱
cd /home/你的帳號/ParkourGameWebsite
pip install -r requirements.txt
```

## 3. 設定 WSGI

在 Web 頁面的 WSGI 設定檔加入專案路徑和應用程式入口：

```python
import sys

project_path = "/home/你的帳號/ParkourGameWebsite"
if project_path not in sys.path:
    sys.path.insert(0, project_path)

from wsgi import application
```

在 Web 頁面的 Virtualenv 欄位填入剛建立的虛擬環境路徑，再按 Reload。

## 4. 確認關卡保存位置

使用者建立的關卡會寫入專案中的 `levels/user/`。PythonAnywhere 免費方案目前提供 512 MiB 個人檔案空間；更新程式時保留這個資料夾，避免刪除使用者關卡。

## 5. HTTPS

使用 PythonAnywhere 提供的 `你的帳號.pythonanywhere.com` 網址即可使用 HTTPS。部署後可直接用瀏覽器開啟 HTTPS 網址確認網站。

## 注意事項

- PythonAnywhere 免費方案目前有一個網站工作程序，免費帳號的網站期限是 1 個月；到期時需依帳號頁面提示續用或升級。
- 「全部專案共用程式碼」存在每位訪客自己的瀏覽器，不會變成所有訪客共用的伺服器程式。
- WSGI 匯入 `wsgi.py` 時不會執行本機用的 `app.run()`。

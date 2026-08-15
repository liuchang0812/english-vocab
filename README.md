# 高频英语词汇学习（静态网页）

纯前端单词学习应用：**浏览 / 闪卡 / 听写 / 复习** 四种模式，覆盖词频最高的
10000 个英语单词（Google 万亿词库 top-10000）。

## 🌐 在线地址

<http://www.liuchang0812.com/english-vocab/>

- **发音**：浏览器内置语音合成（TTS），离线可用
- **释义**：联网时懒加载在线词典（dictionaryapi.dev，已支持跨域），自动缓存
- **进度**：已掌握 / 待复习 存 localStorage，关页面不丢
- 无服务器、无构建步骤、无框架，纯静态文件

## 本地打开

直接双击 `index.html`，或：

```bash
python3 -m http.server 8765
# 访问 http://127.0.0.1:8765/
```

## 发布到 GitHub Pages

1. 在 GitHub 新建一个仓库（如 `english-vocab`），不要勾选自动生成 README
2. 推送本目录：

```bash
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git branch -M main
git push -u origin main
```

3. 仓库 Settings → Pages → **Deploy from a branch** → 选 `main`、目录 `/`（根目录）
4. 访问 `https://<你的用户名>.github.io/<仓库名>/`

## 更新词表数据

词表数据在 `words.js`（由上级目录 `build_web_data.py` 从词频文件生成）。
更新后重新生成并推送即可：

```bash
cd .. && python3 build_web_data.py && cp learn/words.js deploy/words.js
cd deploy && git add words.js && git commit -m "更新词表数据" && git push
```

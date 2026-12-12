# 开始使用 CEL 3.0

## 安装和验证引擎

1. 从[发布页](https://github.com/Qiuizi/CEL/releases/tag/v3.0.0)下载 Windows x64 安装程序。需要 Microsoft Edge WebView2。发行页面提供 SHA-256，可通过 PowerShell 的 Get-FileHash 检查。
2. 从棋馆选棋。同屏双人不依赖引擎。进入「设置 → 棋类引擎」才能设置人机和原生分析。
3. 设置中先验证本机找到的官方引擎。若无引擎，按推荐配置下载或手动指定完整解压的文件；KataGo 另外需要权重和配置文件。[完整配置](engine-setup.md#桌面版)

CEL 3.0 不会重新打包引擎或权重。更新时请保留已配置的引擎目录；若官方文件之前与旧程序放在一起，更新后可用设置中的自检重新连接。

## 回看一局

- 打开「AI 提示」后，为当前局面持续更新候选；再点一次会关闭。
- 拖动棋盘下方的进度条，或点局势图中已分析的一步。回看不改变棋谱；选择「返回对局」继续下。
- 在中国象棋或国际象棋回看时，可以另开「试走分支」。分支保存在本地，与原对局分开。
- 「识图」优先识别 CEL 棋盘截图。它不重建历史着法；核对棋子后再导入。

## 从源码运行桌面版

需要 Node.js、pnpm、Rust stable、Windows C++ Build Tools 与 WebView2。

    pnpm install --frozen-lockfile
    pnpm tauri dev

网页开发可以运行 pnpm dev；浏览器使用的不是完整桌面引擎。

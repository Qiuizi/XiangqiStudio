# 开始使用 CEL

[引擎配置](engine-setup.md#桌面版) · [网页试玩](https://qiuizi.github.io/CEL/play/) · [返回仓库](../README.md)

## 从源码运行桌面版

可以直接[下载 CEL 1.1.0 Windows 安装包](https://github.com/Qiuizi/CEL/releases/tag/v1.1.0)。下列步骤用于从源码运行。

1. 安装 **Node.js 24**、**pnpm 11.9.0**，并按 [Tauri 2 的平台要求](https://v2.tauri.app/start/prerequisites/#windows)配置 Rust 和构建工具。Windows 需要 MSVC C++ 构建工具与 WebView2。
2. 在 PowerShell 或终端运行：

   ```bash
   git clone https://github.com/Qiuizi/CEL.git
   cd CEL
   pnpm install --frozen-lockfile
   pnpm tauri dev
   ```

3. 按[引擎配置指南](engine-setup.md#桌面版)连接官方原生引擎。Stockfish、Rapfi、KataGo 和 Egaroucid 需另下载；KataGo 还需网络和分析配置。中国象棋附历史版 Pikafish，建议改用与权重匹配的最新官方包。

只想改前端或本机预览网页时，安装依赖后运行 `pnpm dev`，不必先装原生引擎。需要自行打包时，用 `pnpm tauri build`；这不会向 GitHub 上传发行包。

## 网页：第一局和第一次分析

1. 打开[棋馆](https://qiuizi.github.io/CEL/play/)，在顶部选择棋种。
2. 同一设备上两人轮流走棋，选「同屏双人」；想让电脑应手，选对应的「人机对弈」。网页版中国象棋要从「开局设置」或「重新开局」里选「人机对弈（内置）」。
3. 想看当前局面，不必切到人机模式：**中国象棋**点「AI 分析 → 开始分析」；**国际象棋**点「分析当前局面」；**五子棋／围棋／黑白棋**点「分析局面」。

国际象棋首次使用 Stockfish.js 会从本站加载约 1.9 MB 的引擎文件；计算在浏览器里完成。五子棋、围棋的网页候选分数用于排序，不是胜率。

## 我已经装了 Xiangqi Studio

[历史发行版 v1.0.0](https://github.com/Qiuizi/CEL/releases/tag/v1.0.0) 是原来的中国象棋程序，不会因为仓库改名而自动升级成 CEL 五棋种版。已安装的旧版可以继续使用；新版可手动下载，不提供自动迁移承诺。

## 从截图继续对弈

在任一棋种页点工具栏的 **识图**，选择截图。图片不上传。先选棋种和行棋方；围棋还要选 9、13 或 19 路。没有裁好的图可以点 **标四角**：象棋、五子棋、围棋对准最外层交点，国际象棋、黑白棋对准八格棋盘外边。然后识别、逐格核对，必要时修正黄框或旋转 180°。确认会替换目标棋种当前局面。

识图优先支持 CEL 的清晰截图，不保证识别斜拍的实体棋盘、其他主题、遮挡或重叠标记。照片不含棋谱，不能推断国际象棋的易位、吃过路兵，或围棋之前的提子与劫历史。五子棋和围棋的导入局面使用内置分析，开新局恢复已选择的引擎。

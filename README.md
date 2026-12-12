<p align="center">
  <img src="public/xiangqi.svg" width="54" height="54" alt="CEL">
</p>

<h1 align="center">CEL · Chess Engine Lab</h1>

<p align="center"><strong>六种棋，一个本地 AI 引擎工作台。</strong></p>
<p align="center">
  <a href="https://github.com/Qiuizi/CEL/releases/download/v3.1.0/CEL-3.1.0-Windows-x64-Setup.exe"><strong>下载 Windows x64</strong></a> ·
  <a href="https://qiuizi.github.io/CEL/">官网</a> ·
  <a href="https://qiuizi.github.io/CEL/play/">网页试玩</a> ·
  <a href="https://github.com/Qiuizi/CEL/releases/tag/v3.1.0">发行说明 / SHA-256</a>
</p>

<img src="docs/images/studio/xiangqi.png" alt="CEL Windows 实拍：中国象棋对局工作台、局势曲线和棋谱" width="1120">

## 三步开局

1. **安装 CEL。** 运行上面的 Windows x64 安装程序。需要 Microsoft Edge WebView2；不需要账号、API Key 或编译。
2. **先下第一局。** 按 `Alt+6` 打开终极井字棋，选「人机」，点中心格。内置 Ninefold 会直接回应，无需另装引擎。
3. **玩其他五种棋。** 双人可直接开局。人机请打开「设置 → 棋类引擎」。如果找到本机官方引擎，点「使用并验证已找到的引擎」。找不到再下载或手动选择完整解压的文件，见[引擎接入说明](docs/engine-setup.md#桌面版)。

开局后打开棋盘旁的「AI 提示」，后续落子会自动更新。拖动棋盘下方的进度条可回看；中国象棋和国际象棋还能另开试走分支，不改原局记录。

## 六种棋的本机引擎

安装包内置 CEL 为终极井字棋编写的 **Ninefold**，**不包含另外五套外部引擎或模型**。设置完成后引擎计算和对局在本机进行。桌面原生模式没有用 Lite 或浏览器启发式搜索代替完整引擎。

| 棋种 | 桌面原生引擎 | 可看什么 |
| --- | --- | --- |
| 中国象棋 | Pikafish · 官方引擎和配套 NNUE | 候选箭头、评价、变化线、复盘与残局 |
| 国际象棋 | Stockfish 19 · 官方原生完整构建 | 从格到格的候选箭头、多变化线分析、PGN 导出 |
| 五子棋 | Rapfi · 15 路自由规则 | 候选落点、变化线和引擎报告的估计胜率 |
| 围棋 | KataGo · 9、13、19 路 | 访问数、估计胜率、预计领先与终局面积计分 |
| 黑白棋 | Egaroucid Console | 合法候选点与预计子差，不冒充胜率 |
| [终极井字棋](docs/ultimate.md) | Ninefold · 内置 Rust 搜索 | 强制落盘、最多四个候选、局面分与已占盘差 |

胜率是引擎对指定局面的估算，不是候选被选中的概率。引擎没报告对应数据时，CEL 不补数字。原五个棋种的识图导入仍为预览功能：支持 CEL 棋盘截图优先，第三方主题和实拍图应核对后再开始分析。

### 3.1 新增：终极井字棋

落在小盘的右上格，对手就得去右上盘。**小盘先连成三个的玩家占盘，但已占盘仍能继续下**，只有目标盘填满才自由选盘。大盘三连即胜。

- 同屏双人或人机，任选 X / O 和三档思考时间。开启「AI 提示」可在棋盘上直接看候选排名。
- 对局和累计比分保存在本机。可悔棋、回看并分析任意一步，或用 JSON 交换棋谱。棋谱保留每一步，以便准确重建小盘归属。
- [在线试玩](https://qiuizi.github.io/CEL/play/?game=ultimate) · [详细规则、引擎与复现方法](docs/ultimate.md)

<img src="docs/images/studio/ultimate.png" alt="终极井字棋实拍：强制落盘、候选排名与已占盘差" width="1120">

| 操作 | 快捷方式 |
| --- | --- |
| 按棋馆顺序切换棋种 | `Alt+1` ～ `Alt+6` |
| 退出棋盘专注模式 | `Esc` |
| 使用回看进度条 | 将焦点移到进度条后按方向键 |
| 缩小、放大或关闭窗口 | 左上角红黄绿按钮 |

### 网页试玩和桌面版有何区别？

[网页试玩](https://qiuizi.github.io/CEL/play/)不需要下载安装。国际象棋使用 Stockfish.js Lite；中国象棋、五子棋、围棋、黑白棋、终极井字棋用浏览器本地计算或轻量搜索。网页不运行原生程序，浏览器内的评分不必然等于原生引擎结果。

## 开发与许可

- [开始使用](docs/getting-started.md) · [完整引擎配置](docs/engine-setup.md) · [开发与 Pages 部署](docs/README.md) · [原生引擎架构](docs/native-engine-lifecycle.md)
- CEL 源码按 [GPL-3.0](LICENSE) 发布。外部引擎和权重各自遵循上游许可，尤其注意 GPL 引擎的再分发要求和 [Pikafish 权重条款](https://www.pikafish.com/en/list.html)。
- 这是未签名的社区 Windows 安装包。可在 [3.1.0 Release](https://github.com/Qiuizi/CEL/releases/tag/v3.1.0) 对照 SHA-256。若 Windows 或组织策略拦截，请先核实来源与哈希，不要关闭系统防护。
- [报告问题](https://github.com/Qiuizi/CEL/issues)时请附 CEL 版本、棋种、引擎版本，以及可复现的走法或局面。

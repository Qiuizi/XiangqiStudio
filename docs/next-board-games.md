# 新棋种与公开引擎候选

建议优先做黑白棋，其次再做军棋。这是上游项目调查，不代表引擎已经接入或跑过棋力测试。

| 棋种 | 方案 | 接入注意事项 |
|---|---|---|
| 黑白棋（Othello / Reversi） | [Egaroucid](https://github.com/Nyanyan/Egaroucid) 的网页/WASM 方案；[Edax](https://github.com/abulmo/edax-reversi) 桌面版 | 网页可以用 Worker；Edax 走 NBoard，不是 UCI。两者属于 GPL 系列许可证，分发时需核对对应版本。 |
| 四国军棋 | MIT [siguo-junqi](https://github.com/BitByBitG/siguo-junqi) 的规则与 Node Bot；[专用 HTTP Bot API](https://github.com/BitByBitG/siguo-junqi/blob/master/BOT_API.md) | 有暗子抽样，但并非通用军棋协议。联机原方案要 Node 服务，GitHub Pages 只能托管前端。网页本地版可先做双人翻翻棋；暗棋 AI 只能读取其玩家可见的信息。 |
| 日本将棋 / 韩国将棋 | [Fairy-Stockfish](https://github.com/fairy-stockfish/Fairy-Stockfish) 和[官方 WASM](https://github.com/fairy-stockfish/fairy-stockfish.wasm) | 将棋可用 USI，韩国将棋可评估 UCI 变体。前端仍须实现升变、打入或变体规则，不能直接套国际象棋棋规。 |

黑白棋的 8×8 棋盘和黑白棋子可复用已有组件；第一版适合做同屏、合法落子提示、自动过手与简单本地对手。外部强引擎可当单独一层接入。

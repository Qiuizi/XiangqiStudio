# CEL 1.1.0 发布准备

## 版本
继续用 1.1.0，前提是现有棋谱、设置和 Windows 升级路径兼容。2.0.0 留给确实需要迁移或不兼容的发行。保留原 1.0.0 下载与说明；这份准备文档不是发布记录。

## 桌面引擎
建议标准安装包保留现有内置能力，完整引擎通过“设置 → 引擎”安装或导入；不在对弈页展示二进制名称、路径或硬件选项。需要离线时再考虑单独的完整引擎包。当前源码的外部配置并不等于安装包已内置完整引擎。

| 棋种 | 完整引擎 | 打包要求 |
| --- | --- | --- |
| 中国象棋 | [Pikafish](https://github.com/official-pikafish/Pikafish/releases) | 程序和 [NNUE 权重条款](https://www.pikafish.com/en/list.html) 分开核对；权重未经授权不可商用 |
| 国际象棋 | [Stockfish](https://github.com/official-stockfish/Stockfish/releases) | 完整官方原生构建，不用网页轻量版代替；保留许可和对应源码入口 |
| 五子棋 | [Rapfi](https://github.com/dhbloo/rapfi/releases) | 随完整权重与配置一起提供，保留各项许可 |
| 围棋 | [KataGo](https://github.com/lightvector/KataGo/releases) | 按硬件选择后端，模型独立下载，按 [权重许可](https://katagotraining.org/network_license/) 保留声明 |
| 黑白棋 | [Egaroucid Console](https://www.egaroucid.nyanyan.dev/en/console/) | 保留原目录和资源，准备低指令集兼容版本，附许可及对应源码入口 |

冻结具体版本与校验值后，再用干净 Windows 验证五个引擎都能返回合法推荐。另测旧版本升级、含空格和中文的安装路径、无网络启动、加载权重和 GPU 失败时的提示。

## 项目目录
- `src/`、`src-tauri/`：桌面软件和游戏逻辑。
- `docs/`：产品官网；`docs/play/` 是网页试玩的构建产物。
- `engines/`：本机引擎及项目内的本地试用包，不提交。
- Cargo incremental、Vite 缓存可重新生成；保留旧发布包、识图样本、棋谱和未提交源码。不要用 `git clean -xfd` 代替定点清理。

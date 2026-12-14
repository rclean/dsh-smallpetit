# DSH 星布谷地（dsh-smallpetit）

让 DeepSeek Harness 帮你把 **smallpetit（星布谷地辅助）** 装好、启动好、设置调好 —— 不用再翻文档找选项。

## 能做什么

| 工具 | 说明 |
| --- | --- |
| `smallpetit_status` | 是否已安装、版本、是否正在运行、首次使用要确认什么 |
| `smallpetit_install` | 自动下载并静默安装最新版（可指定目录） |
| `smallpetit_launch` | 启动 smallpetit，授权页由软件自己处理 |
| `smallpetit_tasks` | 列出面向用户的任务（日常领奖、海岸巡逻自动钓鱼…） |
| `smallpetit_task_options` | 查看某个任务的选项、可选值与当前值 |
| `smallpetit_set_task_option` | 修改任务选项（如“计划钓获条数”“鱼影目标策略”） |
| `smallpetit_set_task_enabled` | 勾选/取消任务 |
| `smallpetit_set_game_keys` | 修改全局游戏键位 |
| `smallpetit_manual` | 读用户手册里的某一节，回答“怎么设置” |

## 安全边界（重要）

- **不接触授权**：卡密、激活、设备绑定全在 smallpetit 自己的授权页里完成，插件不读取、不转发、不修改任何授权数据。
- **不操作游戏**：插件不能开始任务、不能控制鼠标键盘，只负责“安装 + 启动 + 改配置”。
- **不读取游戏内存**：配置读写走的是 smallpetit 自带的 `ai/mcp_server.py`（stdio MCP），只读写它的配置文件。
- **写入有保护**：软件运行时拒绝写入（否则会被内存里的配置覆盖）；每次写入自动备份到 `config/ai-backups/`（保留 20 份）。
- 不含任何游戏内部实现信息；插件只是配置的“遥控器”。

## 使用前提

1. Windows 10/11；
2. 自己的卡密（在 smallpetit 授权页输入）；
3. 修改设置前先关闭 smallpetit。

## 安装

DSH → 设置 → 插件 → 添加插件：

```
dsh-smallpetit
```

或使用插件索引（发现 → 插件索引）添加本插件的 `index.json`。

## 常见流程

```
用户：帮我装一下星布谷地辅助，再把海岸巡逻设成无限、只钓金边鱼
AI：smallpetit_install → smallpetit_launch（提示用户输入卡密）
    → smallpetit_task_options(fishing_coastal)
    → 提示用户关闭软件 → smallpetit_set_task_option × 2
```

## 许可

MIT

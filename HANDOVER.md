# X-Spider-Y 交接文档（创意开发会话）

给接手「创意开发」的智能体阅读。当前会话（2026-12-31）定位为**日常维护**，本仓库 `X_spider_pro` 交由新会话做创意开发。

## 1. 双仓库分工（先读这条）

| 用途 | 仓库 | 说明 |
|---|---|---|
| 日常维护 | `yinhaoxiang/X_Spider` | **不冻结**。3.1.3 之后的日常维护新版本、bug 修复、Release 都继续推送到这里 |
| 创意开发 | `yinhaoxiang/X_spider_pro` | 本仓库，独立于日常维护。以 v3.1.3 源码包为基线，无旧 git 历史 |

**提交前务必确认本次属于哪一类**，不要默认往当前仓库推所有改动。创意开发提交到 `X_spider_pro` 的 `main`；日常维护不要推到 `X_spider_pro`。

基线信息：本仓库 `main` 的 HEAD 为 `8eca0cd`，基线 tag `v3.1.3`，版本号 `3.1.3`。旧仓库 `X_Spider` 的 v3.1.3 及之前历史保持原样；磁盘上目前只有 `X_spider_pro` 这一份工作区，日常维护需在旧仓库另行 clone 或切出工作区。

## 2. 工作区与环境

- 工作区：`C:/Users/yinhaoxiang/Desktop/AIagent/x-spider/X_spider_pro`（Windows 11，Git Bash 用 `/` 路径，PowerShell 管进程）
- 技术栈：Tauri v1 + React 18 + Vite 5 + TypeScript + antd 5 + zustand + pnpm，Rust 侧负责窗口与 aria2c 侧车
- 工具链已就绪：pnpm、Node、Cargo/Rust 均可用；`node_modules` 与 `src-tauri/target/debug` 已安装并**完成首次全量 Rust 编译**（增量编译约 8 秒）
- 项目标识：`package.json` 的 `name` 为 `x-spider-pro`，`version` 为 `3.1.3`；`src-tauri/tauri.conf.json` 的 `productName` 为 `X-Spider-Y`、`identifier` 为 `x-spider`。**不要改 productName / identifier**，否则会与旧版安装冲突或导致用户数据目录变化；关于页与安装包版本号均取自 `package.json`

## 3. 启动与验证

```bash
cd "C:/Users/yinhaoxiang/Desktop/AIagent/x-spider/X_spider_pro"
PATH="/c/Users/yinhaoxiang/.cargo/bin:$PATH" pnpm tauri dev
```

Vite 在 `http://localhost:1420/`，应用窗口 `X-Spider-Y` 启动。静态检查：

```bash
./node_modules/.bin/prettier --check "./src/**/*.{ts,tsx,js,jsx,cjs}"
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint "./src/**/*.{ts,tsx,js,jsx,cjs}"
./node_modules/.bin/vite build
```

pre-commit hook 会跑 `lint-staged && npm run typeCheck`。

## 4. 已知坑

1. **dev 强关后 aria2c 残留导致下次编译失败**：`tauri-build` 删除并复制 `src-tauri/target/debug/aria2c.exe` 时，若残留的 `aria2c.exe` 仍占用该文件，Windows 报 `os error 5 拒绝访问`。清理后重跑：
   ```powershell
   Get-Process aria2c -ErrorAction SilentlyContinue | Stop-Process -Force
   ```
   清理前可用 `aria2.tellActive` 确认无进行中下载；正常关闭窗口时 `src/utils/aria2.ts:164` 的 `child.kill()` 会回收侧车。
2. **github.com 443 偶发重置**：`git push` 可能报 `Connection was reset`，而 `api.github.com` 通常稳定。可稍后重试 `git fetch/push`，或用 GitHub Data API 兜底；空仓库首次推送需先用 Contents API 建首个 commit 才能调用 Git Data API。
3. **GitHub 凭据**：走 Windows 凭据管理器（`git credential fill`），不打印、不落盘；临时脚本使用后立即删除。

## 5. v3.1.3 已实现功能（基线）

- 主页「收藏」弹出 `FavoriteAddModal`，可选目标收藏夹或新建；取消收藏行为不变。
- 切换标签页保留滚动位置与临时 UI 状态（`src/hooks/usePageMemory.ts`）：外层滚动容器按路由恢复；收藏页内层列表单独恢复并记住折叠状态与展开的下载设置卡片；关注页记住搜索词、筛选与已加载条数。
- 收藏页关键词搜索：即时过滤本地收藏，命中昵称 / X号 / 简介；简介来源为 `FavoriteAccount.description` 优先、缺失时用关注缓存按 id / X号补全，卡片也显示解析后的简介。搜索态只显示有命中的收藏夹并临时强制展开，不改写原折叠记忆；全选、批量下载（未选中时）、批量移动、取消收藏均只作用于当前命中结果。
- 关注页关键词搜索：命中昵称 / X号 / 简介，支持 `@` 前缀；筛选「全部 / 已收藏 / 未收藏」与「已选 / 全选当前 / 清空选择 / 加入收藏夹」在同一行两端对齐。
- 拼音搜索：`pinyin-pro` 的 `match`，由 `src/utils/keyword-search.ts` 统一封装，原文匹配优先，仅纯字母（含空格）关键词且原文未命中时才对**昵称**做拼音匹配；两页搜索框均占整行。
- 简介采集：`getUser`（`src/twitter/api.ts`）从 `legacy` 返回 `description`；`TwitterUser` / `FavoriteAccount` 增加可选 `description`；`addFavorite` / `addFavorites` / `mergeUserIntoFavorite` 写入并保留简介；关注页批量加入时带上简介。主页 `syncFavoriteUser` 会顺带刷新已收藏项的简介。

**已知限制**：存量收藏的简介需重新收藏或访问主页刷新后才能搜到；拼音只搜昵称，中英混杂关键词（如「圣sheng」）不触发拼音；日文假名、生僻字、人名特殊读音可能不准；`match` 默认行为下纯英文昵称也会按首字母缩写命中。

## 6. 关键文件索引

- 页面：`src/pages/{Homepage,Favorites,Following,DownloadManagement,Settings,About}.tsx`
- 状态：`src/stores/{favorites,following,homepage,route,settings,app-state}.ts`
- 搜索：`src/utils/keyword-search.ts`；页面记忆：`src/hooks/usePageMemory.ts`
- 收藏组件：`src/components/favorites/*`（含 `FavoriteAddModal`、`FavoriteFolderCard`、`FavoriteBatchBar`）
- 数据结构：`src/interfaces/{FavoriteAccount,FollowingUser,TwitterUser}.ts`
- 采集与侧车：`src/twitter/api.ts`、`src/utils/aria2.ts`
- 打包配置：`src-tauri/tauri.conf.json`、`package.json`、`pnpm-lock.yaml`

## 7. 发版口径（若需要）

用户说「推送并打 tag 吧，然后打 release 并更新」时，按既有 A 方案执行：

1. 升 `package.json` 版本号（关于页与 Tauri 打包都从这里取），提交并推送 `main`；
2. 打 annotated tag `v<version>` 并推送；
3. `pnpm tauri build` 生成 `X-Spider-Y_<version>_x64-setup.exe`；
4. 创建正式 Release（非草稿/非预发布），附中文更新说明并上传安装包；令牌取自 Windows 凭据管理器，临时脚本用完删除。

构建日志中 `SignTool Error: No signature found` 是未配置签名证书的提示，与既往版本一致，不影响安装。

## 8. 与用户的协作约定

- **改完代码必须主动自查 bug**：不要默认自己写的代码是对的。功能改完、类型检查/构建通过后，还要以「代码质量审查员」视角复核本次改动，逐条推演边界与交互组合，列出可能产生 bug 的点并修掉，不能因为功能验证通过就交付；报告里区分「已修复」与「确认无问题 / 已知限制」。
- **先验证再提交**：功能改完通常启动 `pnpm tauri dev` 让用户实际验证，确认后再提交、打 tag、发版；dev 结束前清理残留的 `X-Spider-Y` / `aria2c` 进程。
- **发版前确认仓库**：本仓库用于创意开发，日常维护请走 `yinhaoxiang/X_Spider`。

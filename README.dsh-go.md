# dsh-purge for dsh-go

这是 `dsh-purge` 面向 **dsh-go Android 本地引擎**的移植版。安装包名仍为 `dsh-purge`，移植版本号为 `1.1.72-dshgo.7`。

## 来源与基线

- 上游项目：[YuJunZhiXue/dsh-purge](https://github.com/YuJunZhiXue/dsh-purge)
- 代码基线：[mmparko/dsh-purge](https://github.com/mmparko/dsh-purge) 的 `v1.1.71`。原仓库地址 `https://github.com/mmparko/dsh-purge` 在当前环境中可正常访问，它是上游的镜像/转存仓库。
- 本移植版在上游 `v1.1.71` 的基础上，同时保留了本机版本的三处工作目录文案兼容调整。
- 原项目思路、代码、提示词和界面归原作者与上游贡献者所有，遵循原仓库 [MIT License](LICENSE) 与署名要求。

本仓库的 GitHub 地址：[0suhuabinggan0/dsh-purge-dsh-go](https://github.com/0suhuabinggan0/dsh-purge-dsh-go)。

## 适配目标

- 目标宿主：**dsh-go**，Android 应用内运行 DSH 引擎的本地模式。
- 目标 DSH 引擎：`0.3.0-rc.2`（dsh-go 内置引擎的版本）。
- 保留功能：宿主文件补丁、提示词与规则管理、技能、预设、红队演练面板及原有路由。
- 兼容性同步：已并入上游桌面端针对 DSH `0.4.0-rc.1` 的提示词装配修复（动态身份开关、`presentation.sections` 合并及 `host-clean` 判定），同时保留 DSH `0.2.2-rc.1`、`0.3.0-rc.2` 的旧装配分支。
- dsh-go 适配：识别 Android PRoot 引擎环境；不修改 shell 启动 shim；不主动杀进程或重拉引擎；应用、更新和清理需要重启时改为提示用户，在 dsh-go 里手动停止并重新启动引擎。
- Windows 桌面专属的 asar 解包、EXE 接管和桌面更新握手在 dsh-go 中不适用，相关代码只在对应平台分支执行。

> **注意**：本插件会改写 dsh-go 引擎目录中已安装的 DSH 包文件，并在 `$DSH_HOME` 下保存配置。这不是普通主题插件，安装和使用前请阅读 [原项目说明](README.zh-CN.md)。首次在手机上安装前，建议先了解如何重启引擎以及卸载插件。

## 手机安装（Android）

1. 在手机上打开 GitHub Release，下载 `dsh-purge-dsh-go.tgz`。这是通过 `npm pack` 生成的 npm 插件包，**dsh-go 本地导入只接受 `.tgz`**，不要导入 `.zip` 或解压后的文件夹。
2. 打开 dsh-go，进入 **设置 › 插件 › 已安装**。
3. 在本机 Android 本地引擎连接下，点 **从本地文件导入 / Import from local file**，选择刚下载的 `.tgz`。
4. 确认包名为 `dsh-purge`、版本为 `1.1.72-dshgo.7`，并确认安装目标是本机后开始安装。
5. 安装完成后，如果界面提示需要重启引擎，点 **重启引擎 / Restart engine**。
6. 进入插件详情启用 `dsh-purge`，打开插件面板，在「清洗」里点「应用」写入补丁。
7. 补丁应用后，按界面提示**手动重启 dsh-go 引擎**。重启后再开始新对话，让提示词规则生效。

说明：

- dsh-go 对同名的本地导入包会拒绝覆盖。升级前需要先在插件详情中卸载旧版，再导入新版 `.tgz`。
- 本地导入包的大小上限为压缩后 32 MB、解压后 128 MB；本插件体积远小于这两个限制。
- 以上为 dsh-go 官方插件文档中的本地导入路径；若你的 dsh-go 版本界面文字略有不同，以「设置 › 插件 › 已安装」里的本地导入按钮为准。

## 应用补丁后如何让改动生效

dsh-go 由 Flutter 应用管理引擎进程，外层的停止/重启和进程监督不属于 DSH Web 的普通子进程。本移植版不会调用原桌面/Web 版的自杀式重启逻辑，而是返回「需要手动重启引擎」的提示。

在 dsh-go 中停止并重新启动引擎后再使用插件。这样做的原因是引擎已加载的补丁文件需要重新启动才会生效，强行让插件自己拉起另一个引擎进程会与 dsh-go 的管理逻辑冲突。

### 默认身份

使用插件内置默认提示词时，运行时会在注入文本的 `</project_instructions>` 前补充姓名绑定：`小码酱（Little Code Sauce）`。该补充只影响本轮发送给模型的提示词，不修改 `$DSH_HOME/prompt-inject.md`；你在插件里自定义的提示词、规则、技能和预设内容保持原样。红队模式与自定义提示词不会被强制追加这段绑定。

## 更新方式

### 手动更新（推荐、最稳定）

1. 打开本仓库的 [最新 Release](https://github.com/0suhuabinggan0/dsh-purge-dsh-go/releases/latest)。
2. 下载最新版 `dsh-purge-dsh-go.tgz`，可对照 `SHA256SUMS.txt` 检查文件完整性。
3. 在 dsh-go 中先卸载旧版 `dsh-purge`。
4. 再从本地文件导入新版 `.tgz`，并按提示重启引擎、重新应用补丁。

> 直接覆盖安装同名插件会被 dsh-go 拒绝，所以手动更新采用「卸载旧版 → 导入新版」的顺序。卸载插件不会删除你的旧配置与备份文件。

### 插件内检查更新

插件保留了「检测更新 / 自动更新」逻辑，更新源已指向本仓库 `0suhuabinggan0/dsh-purge-dsh-go`，默认跟踪 `main`。在 dsh-go 上更新后不会自行重启引擎，会提示你手动重启。若手机网络无法正常访问 GitHub 下载文件，请直接使用上面的手动更新方式。

## 卸载与还原

- 在 dsh-go 的插件详情中卸载 `dsh-purge`，按提示重启引擎。
- 如果之前已经「应用」过宿主补丁，可先回到插件面板执行还原，或使用原项目提供的还原流程清理已写入引擎文件的补丁与本机备份（原项目会将改动前的文件保存在同目录的 `.dshpurge.bak` 文件中）。
- 只卸载插件并不会自动回滚已经改写的 DSH 引擎文件；需要完全恢复原始行为时，请先还原补丁或按 dsh-go 官方方式重装/更新引擎。

## 兼容性与验证范围

- 已在 Windows 上对同版本 `DSH 0.3.0-rc.2` 的 npm 宿主做了隔离加载测试，并通过实际发出的 Anthropic 协议 HTTP 请求体核对系统提示词：默认提示词与 `小码酱（Little Code Sauce）` 姓名绑定均进入主对话请求，标题生成等辅助请求不带业务提示词。
- dsh-go 的 Android 引擎含 Android 原生绑定，当前 Windows 自动测试环境只能核验同版本 JS 宿主及打包内容，**真机上的完整 UI 交互、引擎重启后的提示词效果和演练面板体验需要实际安装确认**。
- 本移植版面向 dsh-go Android 本地引擎，不面向 iOS 或远端 Host。dsh-go 官方文档也说明本地文件导入仅支持 Android 本地引擎。
- 原版 README 中关于 `dsh web` 与 Windows 桌面 EXE 的旧适配说明仍然描述上游版本；在 dsh-go 上请以本文档为准。

## 开发与自测

仓库中仅新增/调整了适配所需的少量文件和测试：

- `lib/surface.js`：增加 `dsh-go` 宿主识别。
- `lib/dsh-go.js`：手动重启提示与适配器。
- `lib/host.js`、`lib/core.js`、`lib/index.js`：接入 dsh-go 适配分支，禁止自动杀进程/重拉。
- `package.json`：更新移植版本、仓库地址、安装元数据与测试脚本。
- `tests/dsh-go.test.mjs`：检测、适配器、版本信息测试。

运行测试：

```powershell
npm test
```

打包发布文件：

```powershell
npm pack
```

## 许可与致谢

本项目沿用上游 [MIT License](LICENSE)。特别感谢原项目作者小杨与 [YuJunZhiXue/dsh-purge](https://github.com/YuJunZhiXue/dsh-purge)，以及镜像仓库 [mmparko/dsh-purge](https://github.com/mmparko/dsh-purge) 提供可用的 `v1.1.71` 基线。

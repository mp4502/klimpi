<!--
SPDX-FileCopyrightText: The Klimpi Authors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 本地开发

日常任务流程、代码分层、移动端验收、测试与提交规范见
[开发流程与规范](CONTRIBUTING.md)。本文维护本机环境与命令，不代替官方完整 CI。

项目为 React 19、React Router 8、TypeScript 6、Vite 8 应用，主要功能在浏览器运行，
开发无需数据库、后端服务或 API 密钥。可选分析配置见 `.env.example`，默认不启用。

## Windows 启动

Node 版本固定在 `.node-version`，依赖按 `package-lock.json` 安装。
本机的便携 Node 位于 `.local/node-v24.22.2-win-x64/`；启动入口优先使用它，
否则使用系统 Node（24.15+ 的 24 系列或 26+）。便携版来自 Node 官方发行文件，
安装时已核对官方 SHA256 清单。`.local/` 已在本机 `.git/info/exclude` 中忽略。
新克隆需自行安装对应 Node；不提交运行时、日志、浏览器缓存或环境变量文件。
本机仓库已设置 `core.autocrlf=input`，文本检出保持 LF，避免 Windows 换行转换导致
格式或文本断言失败。新克隆时使用 `git -c core.autocrlf=input clone <官方仓库地址>`，
并在仓库内执行 `git config --local core.autocrlf input`，使后续同步也保留 LF。

在仓库根目录运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task install
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1
```

打开 <http://localhost:5173/zh/>。默认监听 `0.0.0.0:5173`，方便同一局域网的手机访问
`http://电脑的局域网IP:5173/zh/`。手机与电脑需互通且防火墙放行此端口。
仅限本机可加 `-ListenAddress 127.0.0.1`，更换端口用 `-Port 5174`。
端口被占用会直接报错，不会悄悄换端口。前台启动用 Ctrl+C 停止。
本次服务在后台运行，日志为 `.local/dev.stdout.log` 和 `.local/dev.stderr.log`。
停止本次后台实例可运行（先核实记录的 PID 仍对应此启动脚本）：

```powershell
$launcherId = [int](Get-Content .local/dev-launcher.pid)
$launcher = Get-CimInstance Win32_Process -Filter "ProcessId=$launcherId"
if ($launcher.CommandLine -like "*$PWD\dev\windows.ps1*") {
    taskkill /PID $launcherId /T /F
}
```

开发服务支持热更新。修改翻译 JSON 后，停止服务并执行 `-Task dev` 重新生成消息。
消息生成会重写 `app/paraglide`；不要同时运行安装、多个消息生成任务或构建。
构建还会临时切换生成消息的语言，因此构建前须停止开发服务和测试。

局域网 HTTP 可用于页面布局和普通触摸检查。Web MIDI、麦克风、Service Worker 等
安全上下文功能，需要在设备上使用受信任的 HTTPS；桌面 `localhost` 有浏览器例外。
真机还需验证音频解锁、切后台再返回、旋转及硬件接入，模拟器不能代替这些检查。

## 一键部署到局域网 Linux 测试机

在仓库根目录运行下面的命令。它会把当前工作区的代码和未提交改动一起部署。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task deploy
```

部署使用独立目录构建所有语言，开发服务可以继续运行。上传通过 SSH，服务器校验包的
SHA-256 后切换 `/srv/klimpi/current`，并通过 Nginx 检查中文首页、乐谱路由及脚本文件。
验收失败会自动恢复上一版。已打开的页面仍可请求旧版带哈希的脚本，历次成功版本保留在
`/srv/klimpi/releases`，供需要时回退。

本机已在 `.local/lan-deploy.json` 配置 `target`（`用户名@主机`，SSH 端口为 22），并在
`.local/lan-deploy.known_hosts` 保存服务器主机密钥。默认使用本机 `~/.ssh/id_rsa`，
也可在配置里用 `identityFile` 指定已有私钥路径。`helpLocales` 配置要生成帮助截图的
语言，本机配置为中英文，使用已安装的 Playwright Chromium。这些配置只保存在本机。
该命令更新已经由 Nginx 托管的测试站点，SSH 用户需能通过 `sudo -n` 写入站点目录。

## 检查与移动端入口

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task lint
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task typecheck
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task test
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task arch
```

首次运行浏览器测试需安装锁定 Playwright 对应的浏览器。
入口默认把浏览器放在 `.local/browsers`；已有 `PLAYWRIGHT_BROWSERS_PATH` 时尊重其值：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task browsers
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task mobile
```

现有 `browser-mobile` 项目以 390×844、触屏和粗指针运行四组测试：
`keyboard.mobile.test.tsx`、`earSequence.mobile.test.tsx`、
`mobileProfile.mobile.test.tsx`、`scoreViewer.mobile.test.tsx`。
该组件测试没有完整 Tailwind 样式，布局仍应通过完整页面检查。
移动端回归至少覆盖 320/360/390px 竖屏及横屏、中文和长文本语言、键盘多指按压及滑动、
练习/试听切换、全屏退出、设置面板、无 MIDI/拒绝权限、无网络及存储失败。

组件预览用 `-Task storybook`（默认端口 6006）。后续本地生产构建和窄屏检查入口如下
（本次未执行生产构建）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task build -Locale zh
$env:Path = "$PWD\.local\node-v24.22.2-win-x64;$env:Path"
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\.local\browsers"
npm run widths
```

Windows 构建入口绕过上游使用 POSIX 赋值语法的 `postbuild`，在 finally 中恢复消息编译，
默认只预渲染中文，输出位于 `build/client`。其他语言用 `-Locale` 指定。
`widths` 检查当前单语言产物的 320/360/390px 溢出；发布前还应覆盖最长文本语言，
官方全语言发布继续使用上游 CI。架构分层与依赖方向见 `ARCHITECTURE.md`。
`dev/check-architecture.mjs` 通过当前 Node 直接启动已安装的 dependency-cruiser CLI，
兼容 Windows，继续保留源码覆盖率门槛和所有依赖分层规则。
全局能力检查统一使用正斜杠路径，避免 Windows 路径与适配器允许列表不匹配产生误报；
静态预览服务器按 URL 规范处理请求路径，文件查找仍使用系统路径。

## 保留官方更新

`origin` 保持指向 `https://github.com/metio/klimpi.git`，`main` 用作官方跟踪分支；
开发分支 `codex/mobile-development` 跟踪 `fork/codex/mobile-development`。
`fork` 是个人私有仓库 `https://github.com/mp4502/klimpi.git` 在本地的远端名称。
尽量通过独立组件、hooks、适配器和小提交实现功能，减少对公共配置和生成文件的改动。

需要更新时，先停止开发服务并提交工作区改动，再执行：

```powershell
git fetch origin --prune
git switch main
git merge --ff-only origin/main
git switch codex/mobile-development
git merge origin/main
powershell -NoProfile -ExecutionPolicy Bypass -File .\dev\windows.ps1 -Task install
```

发生冲突时解决后执行 `git add`、`git commit`，再重新安装并运行类型、相关测试和架构检查；
要取消本次合并用 `git merge --abort`。同步后也检查官方 Node 要求是否变化。
`npm ci` 必须在停止服务和测试后执行，避免运行中的进程读取被替换的依赖。
不要在 `main` 上积累定制改动，也不要把 `node_modules`、`app/paraglide`、构建输出提交。

用 `git remote -v` 核对两个远端的地址。在开发分支上执行
`git push fork codex/mobile-development`，将定制改动推送到私有仓库。
从私有仓库重新克隆时，使用 `git clone -o fork https://github.com/mp4502/klimpi.git`，
进入项目目录后用 `git remote add origin https://github.com/metio/klimpi.git`
和 `git fetch origin` 恢复官方上游，再用 `git branch --track main origin/main` 建立官方跟踪分支。

## 已验证的开发基线

- 锁文件依赖安装、类型检查、Lint 和架构检查通过。
- `browser-mobile` 的 4 个文件、15 项测试通过。
- 完整 Node 单测首轮为 649 个文件、9196 项测试，其中 9191 项通过。
  其余 5 项为 Windows URL 路径及检出换行问题，修正后对涉及的两组测试复测，15 项全部通过；
  没有再次运行整个 Node 套件。
- 中文首页、钢琴、设置、音乐和创作页，在 320×740、360×800、390×844、844×390、
  1280×800 下共 25 次页面检查通过，无页面运行错误和横向溢出。
- 尚未进行真机音频/MIDI、完整桌面浏览器、Storybook 截图及生产构建验证。
- 开发模式日志仍有主题 `data-palette` 的 hydration 属性提示，可作为后续排查项；
  本轮页面加载和尺寸检查通过。

# opencode-project-favbar

**One-click project tabs in the OpenCode TUI sidebar: click a project folder and a new Windows Terminal tab opens there running OpenCode.**
**在 OpenCode TUI 侧边栏常驻你的工程收藏列表：点击某个工程，立即在当前 Windows Terminal 窗口顶部新增一个标签页，并在该目录运行 opencode。**

A TUI plugin for [OpenCode](https://opencode.ai) V2 on Windows. It reads a plain-text project list, renders a **Project-Favorites** section in the session sidebar, and on click switches to the existing Windows Terminal tab titled with the project folder name — or, if none exists, opens a new tab with `wt.exe -w 0 new-tab` running `opencode` in that directory (Git Bash).

一个面向 [OpenCode](https://opencode.ai) V2 的 TUI 插件（Windows）：读取纯文本工程清单，在会话侧边栏常驻 **Project-Favorites** 分组；点击工程名时，如果已存在标题为该工程文件夹名的 Windows Terminal 标签页就切换并激活它，否则通过 `wt.exe -w 0 new-tab` 在当前窗口顶部新建标签页，并在 Git Bash 中进入目标工程目录运行 `opencode`。

## Features / 功能

- 📁 Persistent **Project-Favorites** section in the session sidebar / 会话侧边栏常驻 **Project-Favorites** 工程收藏列表
- ▾/▸ Click the **Project-Favorites** title to fold or expand the section; the folded state is saved across restarts / 点击 **Project-Favorites** 标题可折叠或展开整个收藏区域，折叠状态跨重启保留
- 🪟 Click a project → switch to the existing Windows Terminal tab with that folder name; if none exists, a new tab appears at the top of the current Windows Terminal window, running `opencode` in that directory / 点击工程名 → 已有同名 Windows Terminal 标签页则切换过去；没有则在当前窗口顶部新增标签页，并在该目录运行 `opencode`
- 📂 Choose the project list file from the sidebar (or `/projectfile`): the entered path is validated immediately (must exist and be a file) and remembered across restarts — no hard-coded path in the config / 在侧栏（或 `/projectfile`）选择工程清单文件：输入后立即校验路径存在且是文件，并跨重启记住；配置里不写死路径
- 📝 Plain-text project list: one directory per line, `#` comments; blank lines and invalid paths are ignored; the folder name is used as the display name / 纯文本工程清单：每行一个目录，支持 `#` 注释，忽略空行与无效路径，显示名取文件夹名
- 🔄 Auto-refreshes the list file every 5 seconds — no restart needed / 每 5 秒自动刷新清单文件，无需重启
- 🟢 Highlights the project that matches the current session directory in green (`●`) / 当前会话所在工程以绿色 `●` 高亮显示
- ⌨ Keyboard alternatives: `/projects`, `/projectfile`, or the command palette / 键盘备选：`/projects`、`/projectfile` 或命令面板
- 🌐 Bilingual UI: follows the system language, or force `zh` / `en` via the `language` option / 中英文界面：默认跟随系统语言，可用 `language` 选项强制指定

## Requirements / 运行要求

- Windows 10/11
- [Windows Terminal](https://aka.ms/terminal) (`wt.exe` available; the Microsoft Store install provides `%LOCALAPPDATA%\Microsoft\WindowsApps\wt.exe`)
- Git for Windows (`C:\Program Files\Git\bin\bash.exe`)
- OpenCode V2, with `opencode` available inside Git Bash
- Windows PowerShell 5.1 (bundled with Windows) for the UI Automation tab lookup; if it fails, the plugin falls back to opening a new tab / 需要 Windows 自带的 PowerShell 5.1 用 UI Automation 查找标签页；失败时回退为直接新建标签页
- The session sidebar must be visible — OpenCode hides it automatically on narrow terminals / 需要会话侧边栏可见（终端过窄时 OpenCode 会自动隐藏）

## Install / 安装

**From GitHub:**

```sh
opencode plugin add github:JerryYung/opencode-project-favbar
```

**Local copy / 本地安装：** copy `package.json`, `tui.ts` and `i18n.ts` to `~/.config/opencode/plugins/opencode-project-favbar`, then register it in `~/.config/opencode/cli.json` / 将 `package.json`、`tui.ts`、`i18n.ts` 复制到 `~/.config/opencode/plugins/opencode-project-favbar`，然后在 `cli.json` 中注册：

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "plugins": ["./plugins/opencode-project-favbar"]
}
```

Restart OpenCode (or reload configuration) after installing. / 安装后重启 OpenCode（或重新加载配置）。

## Usage / 使用

1. On first use the sidebar shows **Choose list file…**. Click it (or run `/projectfile`), then enter the path of your project list file. The path is checked immediately — it must exist and be a file — and is remembered for next time. / 首次使用时侧栏显示 **选择清单文件…**。点击它（或运行 `/projectfile`），输入工程清单文件路径；路径会立即校验（必须存在且是文件），并记住以备下次使用。
2. The **Project-Favorites** section then lists the valid project directories from that file. Click the list-file line at any time to enter a different file. Click the **Project-Favorites** title to fold or expand the section; the folded state is remembered. / 随后 **Project-Favorites** 分组会列出该文件中所有有效工程目录。随时点击清单文件那一行可以输入另一个文件。点击 **Project-Favorites** 标题可折叠或展开该分组，折叠状态会被记住。
3. **Click a project name** — if a Windows Terminal tab titled with that folder name already exists, it is selected and brought to the foreground; otherwise a new tab is added to the top of the current Windows Terminal window and runs `opencode` in that directory (Git Bash). / **点击工程名**：如果已存在标题为该文件夹名的 Windows Terminal 标签页，就切换并激活它；否则在当前 Windows Terminal 窗口顶部新增标签页，在 Git Bash 中进入该目录并运行 `opencode`。
4. Keyboard alternatives: run `/projectfile` to choose the list file, `/projects` to pick a project, or use the command palette (`Ctrl+P`). / 键盘方式：运行 `/projectfile` 选择清单文件，运行 `/projects` 选择工程，或使用命令面板（`Ctrl+P`）。

## Project list format / 工程清单格式

```text
# One project directory per line. Lines starting with # are ignored.
D:\06_M700\Software\Power_Monitor
D:\06_M700\Software\PC_Software
# D:\06_M700\Software\MCU_Boot
```

- Each non-empty, non-comment line is a directory path (surrounding quotes are stripped). / 每个非空非注释行是一个目录路径（自动去掉首尾成对引号）。
- Relative paths are resolved against the OpenCode process directory; absolute paths are recommended. / 相对路径按 OpenCode 进程目录解析，建议写绝对路径。
- Paths that do not exist or are not directories are skipped. Duplicates are removed. / 不存在或不是目录的路径会被跳过，重复路径会去重。
- The display name is the last folder name of the path. / 显示名取路径最后一级文件夹名。

## Configuration / 配置

No list-file path is configured in `cli.json`; the chosen file and the folded state are stored in the plugin's OpenCode storage and reused on the next start. / 清单文件路径不写在 `cli.json` 中；所选清单文件和折叠状态都保存在插件的 OpenCode storage 中，下次启动继续使用。

`cli.json` → `plugins`:

| Option / 选项 | Type / 类型 | Default / 默认 | Description / 说明 |
| --- | --- | --- | --- |
| `language` | `"zh"` \| `"en"` | auto / 跟随系统 | UI language for hints and errors (the sidebar title is always `Project-Favorites`) / 提示与错误文案语言（侧栏标题固定为 `Project-Favorites`） |

## How it works / 工作原理

- The list-file path is entered in the sidebar prompt (or `/projectfile`), checked with `stat` (must exist and be a file; surrounding quotes are stripped and `~` is expanded), then saved with `context.storage.store` and re-read immediately. / 清单文件路径通过侧栏输入框（或 `/projectfile`）输入，先用 `stat` 校验（必须存在且是文件；会去掉首尾成对引号并展开 `~`），再保存到 `context.storage.store` 并立即重新读取。
- Clicking the sidebar title toggles the `collapsed` flag in the same storage; when folded only the `▸ Project-Favorites` title remains. / 点击侧栏标题会在同一 storage 中切换 `collapsed` 标志；折叠后只保留 `▸ Project-Favorites` 标题。
- Polls the list file every 5 seconds (read-only) and re-checks the directories. / 每 5 秒轮询清单文件（只读）并校验目录是否存在。
- On click it first looks for an existing Windows Terminal tab whose title matches the folder name (trimmed, case-insensitive) using Windows UI Automation (`powershell.exe -EncodedCommand` in a hidden window). A match in the foreground Windows Terminal window wins, then any other Windows Terminal window. If found, the tab is selected (`SelectionItemPattern.Select()`) and its window is brought to the foreground. / 点击时先用 Windows UI Automation 查找标题等于文件夹名的已打开 Windows Terminal 标签页（忽略首尾空白与大小写，通过隐藏窗口里的 `powershell.exe -EncodedCommand` 执行）；优先前台 Windows Terminal 窗口中的匹配，其次其他 Windows Terminal 窗口。找到则选中该标签页并把窗口置前。
- When no matching tab exists it runs: / 未找到匹配标签页时执行：

```text
wt.exe -w 0 new-tab --title <folder name> --suppressApplicationTitle -d <project path> bash.exe --login -i -c "opencode && exec bash -i"
```

- `wt.exe -w 0` targets the current Windows Terminal window; the inner command is the same as a per-project double-click launcher. / `wt.exe -w 0` 指定当前 Windows Terminal 窗口；命令内容与“双击打开工程标签页”的启动脚本一致。

## Known limitations / 已知限制

- Windows only; requires Windows Terminal and Git for Windows. Clicking on other platforms shows an error toast. / 仅支持 Windows，且需要 Windows Terminal 与 Git for Windows；其他平台点击只会提示错误。
- When OpenCode is not running inside Windows Terminal, `wt.exe -w 0` follows Windows Terminal's own window selection rules. / 如果 OpenCode 不是运行在 Windows Terminal 中，`wt.exe -w 0` 会按 Windows Terminal 自身的窗口选择规则打开。
- Tab matching is by exact title (trimmed, case-insensitive) against the folder name; a tab that was renamed or whose title changed will not match, and a new tab opens instead. / 标签页按标题与文件夹名精确匹配（忽略首尾空白与大小写）；被手动改名或标题变化的标签页不会匹配，会改为新建标签页。
- If several tabs share the same title, the first match in the foreground Windows Terminal window is selected, otherwise the first match in another Windows Terminal window. / 同名标签页有多个时，优先切换前台 Windows Terminal 窗口中的第一个，否则切换其他 Windows Terminal 窗口中的第一个。
- Tab lookup requires Windows PowerShell 5.1 (bundled with Windows); if UI Automation fails, the plugin falls back to creating a new tab. / 标签页查找依赖 Windows 自带的 PowerShell 5.1；UI Automation 失败时会回退为直接新建标签页。
- The sidebar section is visible only when the session sidebar is visible. / 侧边栏隐藏时（窄终端）不可见。
- Only works in the interactive TUI; not in `opencode run`. / 仅交互式 TUI 生效，`opencode run` 无效。

## License / 许可证

[MIT](LICENSE)

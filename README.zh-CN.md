# opencode-project-favbar

[English](README.md) | **简体中文**

**在 OpenCode TUI 侧边栏常驻你的工程收藏列表：点击某个工程，立即在当前 Windows Terminal 窗口顶部新增一个标签页，并在该目录运行 opencode。**

一个面向 [OpenCode](https://opencode.ai) V2 的 TUI 插件（Windows）：读取纯文本工程清单，在会话侧边栏常驻 **Project-Favorites** 分组；点击工程名时，如果已存在标题为该工程显示名（清单中可选的自定义名称，未写则取文件夹名）的 Windows Terminal 标签页就切换并激活它，否则通过 `wt.exe -w 0 new-tab` 在当前窗口顶部新建标签页，并在 Git Bash 中进入目标工程目录运行 `opencode`。

## 特性

- 📁 会话侧边栏常驻 **Project-Favorites** 工程收藏列表
- ▾/▸ 点击 **Project-Favorites** 标题可折叠或展开整个收藏区域，折叠状态跨重启保留
- 🪟 点击工程名 → 已有同名（标签页标题为工程显示名）的 Windows Terminal 标签页则切换过去；没有则在当前窗口顶部新增标签页，并在该目录运行 `opencode`
- 📂 点击侧栏清单行（或 `/projectfile`）弹出清单文件弹窗：可直接输入/修改路径并回车确定，也可点 **选择文件…** 弹出 Windows 系统文件选择窗口；校验存在且是文件后跨重启记住；配置里不写死路径
- ➕ 点击侧栏 **＋ 收藏当前工程**（或 `/projectadd`）：把当前会话所在目录以纯路径追加到清单文件；已在清单中不重复添加，子目录按新工程添加
- 🖥 未选择清单文件或已保存的清单文件丢失时，点击收藏会自动在桌面使用/创建默认清单文件 `opencode-prj-path.txt` 并记住它
- 📝 纯文本工程清单：每行一个工程，支持 `#` 注释，忽略空行与无效路径；每行可写「路径」或「显示名 路径」（显示名支持中英文和空格，省略显示名时取文件夹名）
- 🔄 每 5 秒自动刷新清单文件，无需重启
- 🟢 当前会话所在工程以绿色 `●` 高亮显示
- ⌨ 键盘备选：`/projects`、`/projectadd`、`/projectfile` 或命令面板
- 🌐 中英文界面：默认跟随系统语言，可用 `language` 选项强制指定

## 运行要求

- Windows 10/11
- [Windows Terminal](https://aka.ms/terminal)（提供 `wt.exe`；Microsoft Store 版本位于 `%LOCALAPPDATA%\Microsoft\WindowsApps\wt.exe`）
- Git for Windows（`C:\Program Files\Git\bin\bash.exe`）
- OpenCode V2（已在 2.7.0 测试），且 Git Bash 中可运行 `opencode`
- Windows 自带的 PowerShell 5.1，用于通过 UI Automation 查找标签页，以及弹出系统文件选择窗口；UI Automation 失败时回退为直接新建标签页，文件选择窗口不可用时回退为手动输入路径
- 需要会话侧边栏可见（终端过窄时 OpenCode 会自动隐藏）

## 安装

**从 GitHub 安装：**

```sh
opencode plugin add github:JerryYung/opencode-project-favbar
```

**本地安装：** 将 `package.json`、`tui.ts`、`i18n.ts` 复制到 `~/.config/opencode/plugins/opencode-project-favbar`，然后在 `~/.config/opencode/cli.json` 中注册：

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "plugins": ["./plugins/opencode-project-favbar"]
}
```

安装后重启 OpenCode（或重新加载配置）。

## 使用

1. 首次使用时侧栏显示 **选择清单文件…**。点击它（或运行 `/projectfile`）会弹出清单文件弹窗：在输入框中输入或修改路径后回车/点 **确定**，或点 **选择文件…** 弹出 Windows 文件选择窗口选择工程清单文件；路径会立即校验（必须存在且是文件）并记住。也可以跳过这一步，直接点击 **＋ 收藏当前工程**：没有清单文件时会在桌面使用/创建默认清单文件 `opencode-prj-path.txt`。
2. 随后 **Project-Favorites** 分组会列出该文件中所有有效工程目录。随时点击清单文件那一行可以重新打开弹窗输入或选择另一个文件。点击 **Project-Favorites** 标题可折叠或展开该分组，折叠状态会被记住。
3. **点击工程名**：如果已存在标题为该工程显示名的 Windows Terminal 标签页，就切换并激活它；否则在当前 Windows Terminal 窗口顶部新增标签页，在 Git Bash 中进入该目录并运行 `opencode`。
4. **点击 ＋ 收藏当前工程**：把当前会话所在目录以纯路径追加到清单文件末尾并立即刷新；目录已在清单中时不重复添加（Windows 下忽略大小写），子目录按新工程添加。
5. 键盘方式：运行 `/projectadd` 收藏当前工程，运行 `/projectfile` 弹窗选择清单文件，运行 `/projects` 选择工程，或使用命令面板（`Ctrl+P`）。

## 工程清单格式

```text
# One project per line. Lines starting with # are ignored.
D:\06_M700\Software\Power_Monitor
电源板工程 D:\06_M700\Software\Power_Monitor
Power Monitor D:\06_M700\Software\PC_Software
# D:\06_M700\Software\MCU_Boot
```

- 每个非空非注释行可以是「目录路径」或「显示名 目录路径」（自动去掉首尾成对引号）。
- 可选的显示名支持中英文和空格，取路径起点特征（`D:\`、`C:/`、`\\`、`~/`、`/`、`./`、`../`）之前的文本；未写显示名时取路径最后一级文件夹名。
- 没有显示名时，整行若本身是有效目录就按路径处理，因此含空格的路径与以前一样可用。相对路径按 OpenCode 进程目录解析，建议写绝对路径（有显示名时相对路径需以 `./` 或 `../` 开头）。
- 不存在或不是目录的路径会被跳过，重复路径会去重。
- 显示名同时用于侧栏条目名称和 Windows Terminal 标签页标题。

## 配置

清单文件路径不写在 `cli.json` 中；所选清单文件和折叠状态都保存在插件的 OpenCode storage 中，下次启动继续使用。

`cli.json` → `plugins`：

| 选项 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `language` | `"zh"` \| `"en"` | 跟随系统 | 提示与错误文案语言（侧栏标题固定为 `Project-Favorites`） |

## 工作原理

- 点击侧栏清单行（或 `/projectfile`）打开自定义清单文件弹窗（TUI 内输入框 + 确定 / 选择文件… / 取消，`Esc` 或取消关闭）：输入框中直接输入路径回车即校验，校验失败在弹窗内显示错误；点“选择文件…”弹出 Windows 系统文件选择窗口（`powershell.exe -STA` 调 `System.Windows.Forms.OpenFileDialog`），选中后填回输入框并校验保存。校验通过后用 `stat` 确认存在且是文件，保存到 `context.storage.store` 并立即重新读取；取消不会改动设置，系统文件选择窗口不可用（非 Windows 或 PowerShell 失败）时在弹窗内提示并继续手动输入。
- 点击侧栏标题会在同一 storage 中切换 `collapsed` 标志；折叠后只保留 `▸ Project-Favorites` 标题。
- 点击 **＋ 收藏当前工程**（或 `/projectadd`）：取当前会话的 `location.directory`（取不到时回退到插件启动位置），若清单文件未设置或已丢失，则用 `[Environment]::GetFolderPath('Desktop')` 解析桌面目录（兼容 OneDrive 重定向）并在桌面使用/创建 `opencode-prj-path.txt`，写回 storage；随后以纯路径 `appendFile` 追加到清单末尾（保留原内容、BOM 与换行风格），已存在同一目录时不写入，写入后立即刷新侧栏。
- 每 5 秒轮询清单文件（只读）并校验目录是否存在。
- 点击时先用 Windows UI Automation 查找标题等于显示名的已打开 Windows Terminal 标签页（忽略首尾空白与大小写，通过隐藏窗口里的 `powershell.exe -EncodedCommand` 执行）；优先前台 Windows Terminal 窗口中的匹配，其次其他 Windows Terminal 窗口。找到则选中该标签页并把窗口置前。
- 未找到匹配标签页时执行：

```text
wt.exe -w 0 new-tab --title <display name> --suppressApplicationTitle -d <project path> bash.exe --login -i -c "opencode && exec bash -i"
```

- `wt.exe -w 0` 指定当前 Windows Terminal 窗口；命令内容与“双击打开工程标签页”的启动脚本一致。

## 已知限制

- 仅支持 Windows，且需要 Windows Terminal 与 Git for Windows；其他平台点击只会提示错误。
- 如果 OpenCode 不是运行在 Windows Terminal 中，`wt.exe -w 0` 会按 Windows Terminal 自身的窗口选择规则打开。
- 标签页按标题与显示名精确匹配（忽略首尾空白与大小写）；被手动改名或标题变化的标签页不会匹配，会改为新建标签页。
- 同名标签页有多个时，优先切换前台 Windows Terminal 窗口中的第一个，否则切换其他 Windows Terminal 窗口中的第一个。
- 标签页查找依赖 Windows 自带的 PowerShell 5.1；UI Automation 失败时会回退为直接新建标签页。
- 侧边栏隐藏时（窄终端）不可见。
- 点 **选择文件…** 弹出的是 Windows 系统弹窗；终端全屏时会暂时切出到桌面，非 Windows 平台或弹窗不可用时可直接在输入框中手动输入路径。
- 仅交互式 TUI 生效，`opencode run` 无效。

## 许可证

[MIT](LICENSE)

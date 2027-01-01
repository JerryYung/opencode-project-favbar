# opencode-project-favbar

[English](README.md) | **简体中文**

**在 OpenCode TUI 侧边栏常驻你的工程收藏列表：点击某个工程，立即在当前 Windows Terminal 窗口顶部新增一个标签页，并在该目录运行 opencode。**

一个面向 [OpenCode](https://opencode.ai) V2 的 TUI 插件（Windows）：读取纯文本工程清单，在会话侧边栏常驻 **Project-Favorites** 分组；点击工程名时，如果已存在标题为该工程显示名（清单中可选的自定义名称，未写则取文件夹名）的 Windows Terminal 标签页就切换并激活它，否则通过 `wt.exe -w 0 new-tab` 在当前窗口顶部新建标签页，并在 Git Bash 中进入目标工程目录运行 `opencode`。

## 特性

- 📁 会话侧边栏常驻 **Project-Favorites** 工程收藏列表
- ▾/▸ 点击 **Project-Favorites** 标题可折叠或展开整个收藏区域，折叠状态跨重启保留
- 🪟 点击工程名 → 已有同名（标签页标题为工程显示名）的 Windows Terminal 标签页则切换过去；没有则在当前窗口顶部新增标签页，并在该目录运行 `opencode`
- 📂 在侧栏（或 `/projectfile`）选择工程清单文件：输入后立即校验路径存在且是文件，并跨重启记住；配置里不写死路径
- 📝 纯文本工程清单：每行一个工程，支持 `#` 注释，忽略空行与无效路径；每行可写「路径」或「显示名 路径」（显示名支持中英文和空格，省略显示名时取文件夹名）
- 🔄 每 5 秒自动刷新清单文件，无需重启
- 🟢 当前会话所在工程以绿色 `●` 高亮显示
- ⌨ 键盘备选：`/projects`、`/projectfile` 或命令面板
- 🌐 中英文界面：默认跟随系统语言，可用 `language` 选项强制指定

## 运行要求

- Windows 10/11
- [Windows Terminal](https://aka.ms/terminal)（提供 `wt.exe`；Microsoft Store 版本位于 `%LOCALAPPDATA%\Microsoft\WindowsApps\wt.exe`）
- Git for Windows（`C:\Program Files\Git\bin\bash.exe`）
- OpenCode V2（已在 2.7.0 测试），且 Git Bash 中可运行 `opencode`
- Windows 自带的 PowerShell 5.1，用于通过 UI Automation 查找标签页；失败时回退为直接新建标签页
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

1. 首次使用时侧栏显示 **选择清单文件…**。点击它（或运行 `/projectfile`），输入工程清单文件路径；路径会立即校验（必须存在且是文件），并记住以备下次使用。
2. 随后 **Project-Favorites** 分组会列出该文件中所有有效工程目录。随时点击清单文件那一行可以输入另一个文件。点击 **Project-Favorites** 标题可折叠或展开该分组，折叠状态会被记住。
3. **点击工程名**：如果已存在标题为该工程显示名的 Windows Terminal 标签页，就切换并激活它；否则在当前 Windows Terminal 窗口顶部新增标签页，在 Git Bash 中进入该目录并运行 `opencode`。
4. 键盘方式：运行 `/projectfile` 选择清单文件，运行 `/projects` 选择工程，或使用命令面板（`Ctrl+P`）。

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

- 清单文件路径通过侧栏输入框（或 `/projectfile`）输入，先用 `stat` 校验（必须存在且是文件；会去掉首尾成对引号并展开 `~`），再保存到 `context.storage.store` 并立即重新读取。
- 点击侧栏标题会在同一 storage 中切换 `collapsed` 标志；折叠后只保留 `▸ Project-Favorites` 标题。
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
- 仅交互式 TUI 生效，`opencode run` 无效。

## 许可证

[MIT](LICENSE)

/**
 * project-favbar：在会话侧边栏常驻“Project-Favorites”工程收藏列表，鼠标单击即可在当前 Windows Terminal 窗口顶部新增一个标签页，并在该工程目录运行 opencode。
 *
 * 工程清单来自用户选择的纯文本文件（路径保存在插件 storage 中，首次使用需在侧栏点击输入），
 * 每行一个工程条目，# 开头为注释；条目支持“显示名 路径”（显示名可含中英文和空格）
 * 或仅写路径；未写显示名时取目录的最后一级文件夹名，不存在或不是目录的路径会被忽略。
 * 清单每 5 秒轮询一次。
 *
 * 点击某个工程时，如果 Windows Terminal 中已存在标题等于工程显示名的标签页，
 * 则直接切换并激活该标签页；否则通过 wt.exe -w 0 new-tab 在当前窗口顶部新建标签页，
 * 标签标题为工程显示名；标签页内用 Git Bash 进入工程目录并运行 opencode。
 *
 * 点击 Project-Favorites 标题可折叠/展开整个收藏区域，折叠状态保存在插件 storage 中。
 *
 * 界面文案支持中英文：默认跟随系统语言，也可通过 options.language 强制
 * 指定（"zh" / "en"），翻译表见 i18n.ts。侧栏标题固定为 "Project-Favorites"。
 */
import { Plugin } from "@opencode/plugin/tui"
import type { Context } from "@opencode/plugin/tui/context"
import { createSignal } from "solid-js"
import { createElement, insert, setProp, type JSX } from "@opentui/solid"
import type { MouseEvent } from "@opentui/core"
import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { resolveLanguage, translations } from "./i18n"

type Entry = { path: string; name: string }
type State = { status: "unselected" | "loading" | "ready" | "missing" | "error"; entries: Entry[] }
type FileError = "empty" | "notFound" | "notFile"

/** 取路径最后一级目录名，兼容 Windows 反斜杠与末尾分隔符。 */
function folderName(path: string): string {
  const parts = path.split(/[\\/]+/).filter((part) => part.length > 0)
  return parts[parts.length - 1] ?? path
}

/** 去掉成对引号，允许清单里写带引号的路径。 */
function unquote(line: string): string {
  if (line.length >= 2 && ((line.startsWith('"') && line.endsWith('"')) || (line.startsWith("'") && line.endsWith("'")))) {
    return line.slice(1, -1).trim()
  }
  return line
}

/** 判断路径是否存在且为目录。 */
async function isDirectory(path: string): Promise<boolean> {
  try {
    const info = await stat(path)
    return info.isDirectory()
  } catch {
    return false
  }
}

/**
 * 解析清单中的一行工程条目；无效行返回 undefined。
 * 支持两种写法：仅路径（显示名取最后一级文件夹名），或“显示名 路径”
 * （显示名在路径起点特征之前，可含中英文和空格）。
 * 路径起点特征：盘符绝对路径（D:\ / C:/）、UNC（\\）、家目录（~/）、根路径（/）、./ 或 ../。
 */
async function parseEntry(line: string): Promise<Entry | undefined> {
  const trimmed = line.trim()
  if (trimmed.length === 0 || trimmed.startsWith("#")) return undefined
  // 1. 整行作为一个路径：兼容原本无描述的写法，路径本身也可含空格
  const whole = unquote(trimmed)
  if (whole.length > 0) {
    const wholeFull = expandPath(whole)
    if (await isDirectory(wholeFull)) return { path: wholeFull, name: folderName(whole) }
  }
  // 2. 按路径起点特征切分为“显示名 + 路径”，描述可含中英文、空格甚至斜杠
  const pattern = /(?:[A-Za-z]:[\\/]|[\\/]{2}|~[\\/]|\/|\.\.?[\\/])/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(trimmed)) !== null) {
    let start = match.index
    const before = start > 0 ? trimmed[start - 1] : ""
    const beforeQuote = start > 1 ? trimmed[start - 2] : ""
    // 路径起点必须在行首、空白后，或空白后的成对引号后
    const quoted = (before === '"' || before === "'") && (start === 1 || /\s/.test(beforeQuote))
    const boundary = start === 0 || /\s/.test(before) || quoted
    if (!boundary) continue
    if (quoted) start -= 1
    const description = trimmed.slice(0, start).trim()
    const rawPath = unquote(trimmed.slice(start).trim())
    if (rawPath.length === 0) continue
    const full = expandPath(rawPath)
    if (!(await isDirectory(full))) continue
    return { path: full, name: description.length > 0 ? description : folderName(rawPath) }
  }
  return undefined
}

/** 解析清单文本为工程列表；忽略注释、空行、重复项和无效目录。 */
async function loadEntries(text: string): Promise<Entry[]> {
  const seen = new Set<string>()
  const entries: Entry[] = []
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const entry = await parseEntry(line)
    if (!entry) continue
    const key = process.platform === "win32" ? entry.path.toLowerCase() : entry.path
    if (seen.has(key)) continue
    seen.add(key)
    entries.push(entry)
  }
  return entries
}

/** 展开开头的 ~ 并解析为规范化的绝对路径（统一斜杠并去掉末尾分隔符）。 */
function expandPath(value: string): string {
  const trimmed = value.trim()
  const expanded = trimmed === "~" || trimmed.startsWith("~/") || trimmed.startsWith("~\\")
    ? join(homedir(), trimmed.slice(1))
    : trimmed
  return resolve(expanded)
}

/** 校验用户输入的清单文件路径：展开 ~、去掉引号，并要求存在且是文件。 */
async function validateListFile(value: string): Promise<{ path: string } | { error: FileError }> {
  const trimmed = unquote(value.trim())
  if (trimmed.length === 0) return { error: "empty" }
  const full = expandPath(trimmed)
  try {
    const info = await stat(full)
    if (!info.isFile()) return { error: "notFile" }
  } catch {
    return { error: "notFound" }
  }
  return { path: full }
}

/** 查找 Windows Terminal 与 Git Bash 的可执行文件路径；找不到时回退到 PATH 中的命令名。 */
function resolveExecutables(): { wt: string; bash: string } {
  const find = (paths: Array<string | undefined>, fallback: string) =>
    paths.find((path): path is string => typeof path === "string" && existsSync(path)) ?? fallback
  return {
    wt: find(
      [process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Microsoft", "WindowsApps", "wt.exe") : undefined],
      "wt.exe",
    ),
    bash: find(
      [process.env.ProgramFiles ? join(process.env.ProgramFiles, "Git", "bin", "bash.exe") : undefined],
      "bash.exe",
    ),
  }
}

/** 执行外部命令并返回标准输出；wt.exe 启动新标签页后会立即退出。 */
function runCommand(file: string, args: string[], env?: Record<string, string | undefined>): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(file, args, { windowsHide: true, env, encoding: "utf8" }, (error, stdout) => {
      if (error) rejectPromise(error)
      else resolvePromise(String(stdout))
    })
  })
}

/**
 * 按标题查找并切换 Windows Terminal 标签页的 UI Automation 脚本（PowerShell 5.1）。
 * 环境变量 PROJECT_FAVBAR_TITLE 传入目标标题；找到并切换输出 found，否则输出 not-found。
 * 优先当前前台 Windows Terminal 窗口中的匹配标签，其次任意 Windows Terminal 窗口。
 */
const SWITCH_TAB_SCRIPT = `
$ErrorActionPreference = 'Stop'
$title = $env:PROJECT_FAVBAR_TITLE
if ([string]::IsNullOrWhiteSpace($title)) { Write-Output 'not-found'; exit 0 }
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class ProjectFavbarWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
}
"@
try {
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $winCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')
  $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $winCond)
  if ($wins.Count -eq 0) { Write-Output 'not-found'; exit 0 }
  $fgPtr = [ProjectFavbarWin32]::GetForegroundWindow()
  $fg = $fgPtr.ToInt64()
  $tabCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)
  $selPattern = [System.Windows.Automation.SelectionItemPattern]::Pattern
  $wanted = $title.Trim()
  $match = $null
  $matchWindow = $null
  $fallbackTab = $null
  $fallbackWindow = $null
  foreach ($w in $wins) {
    $tabs = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, $tabCond)
    foreach ($t in $tabs) {
      $name = $t.Current.Name
      if ($null -ne $name -and $name.Trim() -ieq $wanted) {
        if (([long]$w.Current.NativeWindowHandle) -eq $fg) { $match = $t; $matchWindow = $w; break }
        if ($null -eq $fallbackTab) { $fallbackTab = $t; $fallbackWindow = $w }
      }
    }
    if ($null -ne $match) { break }
  }
  if ($null -eq $match) { $match = $fallbackTab; $matchWindow = $fallbackWindow }
  if ($null -eq $match) { Write-Output 'not-found'; exit 0 }
  $hwnd = [IntPtr]$matchWindow.Current.NativeWindowHandle
  $pattern = $match.GetCurrentPattern($selPattern)
  if (-not $pattern.Current.IsSelected) {
    $pattern.Select()
    if ([ProjectFavbarWin32]::IsIconic($hwnd)) { [void][ProjectFavbarWin32]::ShowWindow($hwnd, 9) }
    [void][ProjectFavbarWin32]::SetForegroundWindow($hwnd)
  }
  Write-Output 'found'
} catch {
  Write-Output 'not-found'
}
exit 0
`

/** 供 OpenTUI 使用的元素工厂（与官方 TUI 插件的命令式写法一致）。 */
function element(tag: string, props: Record<string, unknown>, children: JSX.Element[] = []): JSX.Element {
  const node = createElement(tag)
  for (const [key, value] of Object.entries(props)) if (value !== undefined) setProp(node, key, value)
  for (const child of children) insert(node, child)
  return node as unknown as JSX.Element
}

/** 比较两个目录是否相同（Windows 大小写不敏感）。 */
function sameDirectory(a: string | undefined, b: string): boolean {
  if (!a) return false
  const left = resolve(a)
  const right = resolve(b)
  return process.platform === "win32"
    ? left.toLowerCase() === right.toLowerCase()
    : left === right
}

export default Plugin.define({
  id: "project-favbar",
  async setup(context: Context) {
    // 语言：显式配置优先，其次跟随系统语言（见 i18n.ts）。
    const t = translations[resolveLanguage((context.options as { language?: unknown } | undefined)?.language)]
    const [settings, updateSettings] = context.storage.store<{ file: string; collapsed: boolean }>("settings", {
      initial: { file: "", collapsed: false },
    })
    const [state, setState] = createSignal<State>({ status: "unselected", entries: [] })
    let disposed = false
    let refreshing = false
    let launching = false
    const { wt, bash } = resolveExecutables()

    const currentFile = () => settings.file.trim()

    const notify = (message: string) =>
      context.ui.toast.show({ title: t.toastTitle, message, variant: "warning", duration: 4000 })

    /** 切换收藏列表的折叠状态并持久化到插件 storage。 */
    async function toggleCollapsed() {
      if (disposed) return
      try {
        await updateSettings((draft) => {
          draft.collapsed = !draft.collapsed
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        notify(t.saveFailed(message))
      }
    }

    /** 读取并校验清单；未选择文件、文件不存在或读取失败时给出对应状态。 */
    async function refresh() {
      if (disposed || refreshing) return
      const file = currentFile()
      if (!file) {
        if (!disposed) setState({ status: "unselected", entries: [] })
        return
      }
      refreshing = true
      try {
        let text: string
        try {
          text = await readFile(file, "utf8")
        } catch (error) {
          const code = typeof error === "object" && error !== null && "code" in error
            ? (error as { code?: unknown }).code
            : undefined
          if (!disposed) setState({ status: code === "ENOENT" ? "missing" : "error", entries: [] })
          return
        }
        try {
          const entries = await loadEntries(text)
          if (!disposed) setState({ status: "ready", entries })
        } catch {
          if (!disposed) setState({ status: "error", entries: [] })
        }
      } finally {
        refreshing = false
      }
    }

    /** 弹出输入框让用户输入工程清单文件路径；同步校验存在且为文件后保存并立即刷新。 */
    async function chooseListFile() {
      if (disposed) return
      if (context.keymap.mode.current() !== "base") {
        notify(t.dialogBusy)
        return
      }
      let initial = settings.file.trim()
      let error = ""
      while (!disposed) {
        const input = await context.ui.dialog.prompt({
          title: t.promptTitle,
          description: error || t.promptDescription,
          placeholder: t.promptPlaceholder,
          value: initial,
        })
        if (input === undefined) return
        const result = await validateListFile(input)
        if ("path" in result) {
          try {
            await updateSettings((draft) => {
              draft.file = result.path
            })
          } catch (updateError) {
            const message = updateError instanceof Error ? updateError.message : String(updateError)
            notify(t.saveFailed(message))
            return
          }
          await refresh()
          return
        }
        error = result.error === "empty"
          ? t.pathEmpty
          : result.error === "notFound"
            ? t.pathNotFound(input.trim())
            : t.pathNotFile(input.trim())
        notify(error)
        initial = input
      }
    }

    /** 通过 Windows UI Automation 按标题切换已打开的 Windows Terminal 标签页；找到并切换返回 true。 */
    async function switchIfExists(title: string): Promise<boolean> {
      if (process.platform !== "win32") return false
      try {
        const encoded = Buffer.from(SWITCH_TAB_SCRIPT, "utf16le").toString("base64")
        const stdout = await runCommand(
          "powershell.exe",
          ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
          { ...process.env, PROJECT_FAVBAR_TITLE: title },
        )
        return stdout.split(/\r?\n/).some((line) => line.trim() === "found")
      } catch {
        return false
      }
    }

    /** 已有同名 Windows Terminal 标签页则切换过去，否则在当前窗口顶部新建标签页运行 opencode。 */
    async function openProject(entry: Entry) {
      if (disposed || launching) return
      if (context.keymap.mode.current() !== "base") {
        notify(t.dialogBusy)
        return
      }
      launching = true
      try {
        if (await switchIfExists(entry.name)) return
        await runCommand(wt, [
          "-w", "0",
          "new-tab",
          "--title", entry.name,
          "--suppressApplicationTitle",
          "-d", entry.path,
          bash,
          "--login", "-i", "-c", "opencode && exec bash -i",
        ])
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        notify(t.openFailed(message.length > 200 ? `${message.slice(0, 200)}…` : message))
      } finally {
        launching = false
      }
    }

    /** 侧边栏视图：可折叠标题 + 清单文件入口 + 工程行；当前会话所在工程以绿色 ● 标出。 */
    function render(input: { sessionID: string }): JSX.Element {
      const container = createElement("box")
      setProp(container, "id", "project-favbar.sidebar")
      setProp(container, "width", "100%")
      setProp(container, "flexDirection", "column")
      setProp(container, "marginTop", 1)
      insert(container, () => {
        const textColor = context.theme.text.base
        const muted = context.theme.text.muted
        // 当前会话所在工程使用主题的成功色（绿色）高亮
        const activeColor = context.theme.text.feedback.success.base
        const collapsed = settings.collapsed === true
        const current = state()
        const file = currentFile()
        const currentDirectory = context.data.session.get(input.sessionID)?.location?.directory
        const text = (value: string, fg = textColor) => element("text", { fg, wrapMode: "none", overflow: "hidden" }, [value])
        // 点击标题行切换折叠状态，箭头指示当前是展开（▾）还是折叠（▸）
        const titleEntry = element("box", {
          id: "project-favbar.title",
          width: "100%",
          flexDirection: "column",
          onMouseUp: (event: MouseEvent) => {
            if (event.button !== 0) return
            event.stopPropagation()
            void toggleCollapsed()
          },
        }, [text(`${collapsed ? "▸" : "▾"} ${t.title}`, textColor)])
        if (collapsed) return [titleEntry]
        const fileEntry = element("box", {
          id: "project-favbar.file",
          width: "100%",
          flexDirection: "column",
          onMouseUp: (event: MouseEvent) => {
            if (event.button !== 0) return
            event.stopPropagation()
            void chooseListFile()
          },
        }, [text(file ? t.listFile(folderName(file)) : t.chooseFile, muted)])
        let body: JSX.Element[]
        if (current.status === "unselected") {
          body = [text(t.noFileHint, muted)]
        } else if (current.status === "loading") {
          body = [text(t.loading, muted)]
        } else if (current.status === "missing") {
          body = [text(t.fileMissing, muted)]
        } else if (current.status === "error") {
          body = [text(t.readFailed, muted)]
        } else if (current.entries.length === 0) {
          body = [text(t.emptyHint, muted)]
        } else {
          body = current.entries.map((entry) => {
            const active = sameDirectory(currentDirectory, entry.path)
            return element("box", {
              id: `project-favbar.row.${encodeURIComponent(entry.path)}`,
              width: "100%",
              flexDirection: "column",
              onMouseUp: (event: MouseEvent) => {
                if (event.button !== 0) return
                event.stopPropagation()
                void openProject(entry)
              },
            }, [text(`${active ? "●" : " "} ${entry.name}`, active ? activeColor : muted)])
          })
        }
        return [titleEntry, fileEntry, ...body]
      })
      return container as unknown as JSX.Element
    }

    const unregister = context.ui.slot({ append: "sidebar.content", render })

    // 键盘备选：/projects 打开工程列表；/projectfile 输入清单文件路径。
    context.keymap.layer(() => ({
      commands: [
        {
          id: "project-favbar.open",
          title: t.commandTitle,
          group: t.title,
          palette: true,
          slash: { name: "projects" },
          enabled: () => state().status === "ready" && state().entries.length > 0,
          run: async () => {
            if (context.keymap.mode.current() !== "base") return
            const target = await context.ui.dialog.select({
              title: t.dialogTitle,
              options: state().entries.map((entry) => ({
                title: entry.name,
                description: entry.path,
                value: entry.path,
              })),
            })
            const entry = target !== undefined ? state().entries.find((item) => item.path === target) : undefined
            if (entry && !disposed) void openProject(entry)
          },
        },
        {
          id: "project-favbar.file",
          title: t.commandFileTitle,
          group: t.title,
          palette: true,
          slash: { name: "projectfile" },
          run: async () => {
            if (context.keymap.mode.current() !== "base") return
            await chooseListFile()
          },
        },
      ],
    }))

    // 每 5 秒轮询清单文件，兼容 Windows 上的原子替换写入；只读不写。
    const timer = setInterval(() => void refresh(), 5000)
    timer.unref?.()
    await refresh()

    return () => {
      disposed = true
      clearInterval(timer)
      unregister()
    }
  },
})

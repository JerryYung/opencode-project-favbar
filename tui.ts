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
 * 点击“＋ 收藏当前工程”会把当前会话所在目录以纯路径追加到清单文件末尾
 * （已在清单中则不重复添加；子目录按新工程添加）。没有清单文件或清单文件
 * 丢失时，会在桌面使用/创建默认清单文件 opencode-prj-path.txt 并保存到 storage。
 * 点击清单文件那一行会弹出清单文件弹窗：可在输入框中输入路径，或点“选择文件…”
 * 再弹出 Windows 系统文件选择窗口选择清单文件。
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
import { appendFile, readFile, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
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

/** 桌面默认清单文件名；未指定清单文件或已保存的清单文件丢失时在桌面使用/创建该文件。 */
const DEFAULT_LIST_FILENAME = "opencode-prj-path.txt"

/** 桌面目录缓存，避免重复调用 PowerShell；模块加载后只解析一次。 */
let cachedDesktopDirectory: string | undefined

/** 转义 PowerShell 单引号字符串中的单引号。 */
function escapePowershellSingleQuoted(value: string): string {
  return value.replace(/'/g, "''")
}

/**
 * 生成调用 Windows 系统打开文件对话框的 PowerShell 脚本。
 * 选中文件时向标准输出写入文件路径的 UTF-8 Base64，取消时输出为空。
 */
function build_file_picker_script(options: { title: string; filter: string; initialDirectory: string }): string {
  const title = escapePowershellSingleQuoted(options.title)
  const filter = escapePowershellSingleQuoted(options.filter)
  const initial = escapePowershellSingleQuoted(options.initialDirectory)
  return `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.Title = '${title}'
$dialog.Filter = '${filter}'
$dialog.CheckFileExists = $true
$dialog.Multiselect = $false
$dialog.RestoreDirectory = $true
$initial = '${initial}'
if ($initial.Length -gt 0 -and (Test-Path -LiteralPath $initial -PathType Container)) { $dialog.InitialDirectory = $initial }
$result = $dialog.ShowDialog()
if ($result -eq [System.Windows.Forms.DialogResult]::OK -and -not [string]::IsNullOrWhiteSpace($dialog.FileName)) {
  [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($dialog.FileName)))
}
`
}

/**
 * 弹出 Windows 系统文件选择窗口；非 Windows 或调用失败时返回 unavailable。
 * @retval selected=用户选中文件；cancelled=用户取消；unavailable=无法弹出系统窗口
 */
async function pick_file_with_dialog(options: {
  title: string
  filter: string
  initialDirectory: string
}): Promise<{ status: "selected"; path: string } | { status: "cancelled" } | { status: "unavailable" }> {
  if (process.platform !== "win32") return { status: "unavailable" }
  try {
    const encoded = Buffer.from(build_file_picker_script(options), "utf16le").toString("base64")
    const stdout = await runCommand("powershell.exe", [
      "-NoLogo", "-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded,
    ])
    const value = stdout.trim()
    if (value.length === 0) return { status: "cancelled" }
    const selected = Buffer.from(value, "base64").toString("utf8")
    if (selected.length === 0) return { status: "cancelled" }
    return { status: "selected", path: selected }
  } catch {
    return { status: "unavailable" }
  }
}

/**
 * 解析桌面目录：Windows 下优先用系统 API 获取真实桌面（兼容 OneDrive 重定向），
 * 失败或非 Windows 时回退到用户目录下的 Desktop。
 */
async function resolve_desktop_directory(): Promise<string> {
  if (cachedDesktopDirectory) return cachedDesktopDirectory
  const fallback = join(homedir(), "Desktop")
  if (process.platform === "win32") {
    try {
      const stdout = await runCommand("powershell.exe", [
        "-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
        "[Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([Environment]::GetFolderPath('Desktop'))))",
      ])
      const encoded = stdout.trim()
      const decoded = encoded.length > 0 ? Buffer.from(encoded, "base64").toString("utf8") : ""
      if (decoded.length > 0 && await isDirectory(decoded)) {
        cachedDesktopDirectory = decoded
        return decoded
      }
    } catch {
      // 解析失败时回退到用户目录下的 Desktop
    }
  }
  cachedDesktopDirectory = fallback
  return fallback
}

/**
 * 提取清单一行中可能的路径候选（不检查目录是否存在），用于去重。
 * 覆盖“整行作为路径”和“显示名 + 路径”两种写法。
 */
function line_path_candidates(line: string): string[] {
  const trimmed = line.trim()
  if (trimmed.length === 0 || trimmed.startsWith("#")) return []
  const candidates: string[] = []
  const whole = unquote(trimmed)
  if (whole.length > 0) candidates.push(expandPath(whole))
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
    const rawPath = unquote(trimmed.slice(start).trim())
    if (rawPath.length === 0) continue
    candidates.push(expandPath(rawPath))
  }
  return candidates
}

/** 按点分路径读取主题颜色 token，路径缺失时返回回退颜色。 */
function theme_color(theme: unknown, path: string, fallback: unknown): unknown {
  let node: any = theme
  for (const key of path.split(".")) {
    if (node === undefined || node === null) return fallback
    node = node[key]
  }
  return node ?? fallback
}

/** 判断清单文本中是否已有该目录条目（Windows 下大小写不敏感）。 */
function manifest_contains_directory(text: string, directory: string): boolean {
  const normalize = (value: string) => {
    const full = resolve(value)
    return process.platform === "win32" ? full.toLowerCase() : full
  }
  const wanted = normalize(directory)
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (line_path_candidates(line).some((candidate) => normalize(candidate) === wanted)) return true
  }
  return false
}

/**
 * 把目录作为纯路径追加到清单文件末尾，不重写原有内容（保留 BOM 与换行风格）。
 * 清单中已存在该目录（Windows 下大小写不敏感）时返回 exists，不写入。
 */
async function append_project_path(file: string, directory: string): Promise<"added" | "exists"> {
  const target = resolve(directory)
  let text = ""
  try {
    text = await readFile(file, "utf8")
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined
    if (code !== "ENOENT") throw error
  }
  if (manifest_contains_directory(text, target)) return "exists"
  const eol = text.includes("\r\n") || (text.length === 0 && process.platform === "win32") ? "\r\n" : "\n"
  const prefix = text.length > 0 && !text.endsWith("\n") ? eol : ""
  await appendFile(file, `${prefix}${target}${eol}`, "utf8")
  return "added"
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
    let adding = false
    let picking = false
    let listFileDialogClose: (() => void) | undefined
    let currentSessionID: string | undefined
    const { wt, bash } = resolveExecutables()

    const currentFile = () => settings.file.trim()

    const notify = (message: string) =>
      context.ui.toast.show({ title: t.toastTitle, message, variant: "warning", duration: 4000 })

    /** 以成功样式弹出 toast 提示。 */
    const notifySuccess = (message: string) =>
      context.ui.toast.show({ title: t.toastTitle, message, variant: "success", duration: 4000 })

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

    /**
     * 确保存在可用的清单文件：已有设置且文件存在则直接用；
     * 未设置或文件已丢失时，在桌面使用/创建默认清单文件并写回设置。
     */
    async function ensure_list_file(): Promise<{ path: string; created: boolean }> {
      const existing = currentFile()
      if (existing) {
        try {
          const info = await stat(existing)
          if (info.isFile()) return { path: existing, created: false }
        } catch {
          // 已保存的清单文件丢失或不可访问，回退到桌面默认清单
        }
      }
      const desktop = await resolve_desktop_directory()
      if (!(await isDirectory(desktop))) throw new Error(t.desktopNotFound(desktop))
      const path = join(desktop, DEFAULT_LIST_FILENAME)
      let created = false
      try {
        const info = await stat(path)
        if (!info.isFile()) throw new Error(t.pathNotFile(path))
      } catch (error) {
        const code = typeof error === "object" && error !== null && "code" in error
          ? (error as { code?: unknown }).code
          : undefined
        if (code !== "ENOENT") throw error
        // 桌面没有默认清单文件时创建空文件；已存在时保持原内容不变
        await appendFile(path, "", "utf8")
        created = true
      }
      if (existing !== path) {
        await updateSettings((draft) => {
          draft.file = path
        })
      }
      return { path, created }
    }

    /** 取当前工程目录：优先侧栏当前会话所在目录，取不到时回退到插件启动位置。 */
    function current_project_directory(): string | undefined {
      const sessionDirectory = currentSessionID
        ? context.data.session.get(currentSessionID)?.location?.directory
        : undefined
      return sessionDirectory || context.location?.directory
    }

    /** 把当前工程目录以纯路径追加到清单文件末尾；写入后立即刷新侧栏。 */
    async function add_current_project() {
      if (disposed || adding) return
      if (context.keymap.mode.current() !== "base") {
        notify(t.dialogBusy)
        return
      }
      adding = true
      try {
        const directory = current_project_directory()
        if (!directory || !(await isDirectory(directory))) {
          notify(t.noProjectDirectory)
          return
        }
        const file = await ensure_list_file()
        const result = await append_project_path(file.path, directory)
        await refresh()
        if (result === "exists") {
          notify(t.addExists)
        } else if (file.created) {
          notifySuccess(t.addSuccessDefault(folderName(directory), file.path))
        } else {
          notifySuccess(t.addSuccess(folderName(directory)))
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        notify(t.addFailed(message))
      } finally {
        adding = false
      }
    }

    /**
     * 打开“选择工程清单文件”弹窗：输入框可直接输入或修改路径并回车确定，
     * 下方提供“确定 / 选择文件… / 取消”按钮；点“选择文件…”再弹出 Windows 系统文件选择窗口。
     */
    function open_list_file_dialog() {
      if (disposed || picking) return
      if (context.keymap.mode.current() !== "base") {
        notify(t.dialogBusy)
        return
      }
      picking = true
      let inputValue = currentFile()
      let busy = false
      let inputNode: ReturnType<typeof createElement> | undefined
      let errorNode: ReturnType<typeof createElement> | undefined

      let closed = false

      /** 复位弹窗状态（可重复调用）。 */
      const cleanup = () => {
        if (closed) return
        closed = true
        picking = false
        listFileDialogClose = undefined
        inputNode = undefined
        errorNode = undefined
      }

      /** 关闭弹窗并复位状态。 */
      const close = () => {
        cleanup()
        context.ui.dialog.clear()
      }

      /** 在弹窗错误行显示提示（空串表示清空）。 */
      const set_error_message = (message: string) => {
        if (errorNode) setProp(errorNode, "content", message)
      }

      /** 校验并保存路径；成功后关闭弹窗并刷新侧栏，失败时在弹窗内显示错误。 */
      async function save_path(candidate: string): Promise<void> {
        const trimmed = candidate.trim()
        const result = await validateListFile(trimmed)
        if ("error" in result) {
          set_error_message(result.error === "empty"
            ? t.pathEmpty
            : result.error === "notFound"
              ? t.pathNotFound(trimmed)
              : t.pathNotFile(trimmed))
          return
        }
        try {
          await updateSettings((draft) => {
            draft.file = result.path
          })
        } catch (updateError) {
          const message = updateError instanceof Error ? updateError.message : String(updateError)
          set_error_message(t.saveFailed(message))
          return
        }
        close()
        await refresh()
      }

      /** 按回车或点“确定”：校验并保存输入框中的路径。 */
      async function submit() {
        if (busy || disposed) return
        busy = true
        try {
          await save_path(inputValue)
        } finally {
          busy = false
        }
      }

      /** 点“选择文件…”：先弹 Windows 系统文件选择窗口，选中后填回输入框并保存。 */
      async function browse() {
        if (busy || disposed) return
        busy = true
        try {
          set_error_message("")
          const raw = unquote(inputValue.trim())
          let initial = ""
          if (raw.length > 0) {
            const candidate = expandPath(raw)
            if (await isDirectory(candidate)) {
              initial = candidate
            } else {
              const parent = dirname(candidate)
              if (await isDirectory(parent)) initial = parent
            }
          }
          if (!initial) initial = await resolve_desktop_directory()
          const picked = await pick_file_with_dialog({
            title: t.pickTitle,
            filter: t.pickFilter,
            initialDirectory: initial,
          })
          if (disposed) return
          if (picked.status === "unavailable") {
            set_error_message(t.pickUnavailable)
            return
          }
          if (picked.status === "cancelled") return
          inputValue = picked.path
          if (inputNode) setProp(inputNode, "value", picked.path)
          await save_path(picked.path)
        } finally {
          busy = false
        }
      }

      const textColor = context.theme.text.base
      const muted = context.theme.text.muted
      // 按钮配色：确定=成功绿，选择文件…=信息青蓝，取消=错误红
      // 注意：部分主题（如 opencode-classic）的 text.action.destructive.base 是中性暗色，
      // 在深色弹窗背景上几乎不可见，所以优先用 feedback 语义色。
      const confirmColor = theme_color(context.theme, "text.feedback.success.base", textColor)
      const browseColor = theme_color(
        context.theme,
        "text.feedback.info.base",
        theme_color(context.theme, "text.action.primary.base", textColor),
      )
      const cancelColor = theme_color(
        context.theme,
        "text.feedback.error.base",
        theme_color(context.theme, "text.action.destructive.base", textColor),
      )
      const text = (value: string, fg: unknown = textColor) => element("text", { fg, wrapMode: "none", overflow: "hidden" }, [value])
      const button = (label: string, color: unknown, onPress: () => void) =>
        element("box", {
          marginRight: 1,
          onMouseUp: (event: MouseEvent) => {
            if (event.button !== 0) return
            event.stopPropagation()
            onPress()
          },
        }, [text(` ${label} `, color)])

      /** 构建弹窗视图：标题、说明、路径输入框、错误行和按钮行。 */
      const render_dialog = (): JSX.Element => {
        const container = createElement("box")
        setProp(container, "flexDirection", "column")
        setProp(container, "width", "100%")
        // 弹窗四周留白，避免中文/按钮贴着边框
        setProp(container, "paddingTop", 1)
        setProp(container, "paddingBottom", 1)
        setProp(container, "paddingLeft", 2)
        setProp(container, "paddingRight", 2)
        const title = text(t.promptTitle, textColor)
        // 说明文字按弹窗宽度自动换行，避免长文案被截断
        const description = element("text", { fg: muted, width: "100%", wrapMode: "word" }, [t.promptDescription])
        const input = createElement("input")
        setProp(input, "width", "100%")
        setProp(input, "focused", true)
        setProp(input, "value", inputValue)
        setProp(input, "placeholder", t.promptPlaceholder)
        setProp(input, "onInput", (value: string) => {
          inputValue = value
        })
        setProp(input, "onSubmit", () => {
          void submit()
        })
        inputNode = input
        errorNode = createElement("text")
        setProp(errorNode, "fg", textColor)
        setProp(errorNode, "width", "100%")
        setProp(errorNode, "wrapMode", "word")
        setProp(errorNode, "content", "")
        const buttons = element("box", { flexDirection: "row" }, [
          button(t.dialogConfirm, confirmColor, () => void submit()),
          button(t.pickButton, browseColor, () => void browse()),
          button(t.dialogCancel, cancelColor, () => close()),
        ])
        for (const child of [title, description, input as unknown as JSX.Element, errorNode as unknown as JSX.Element, buttons]) {
          insert(container, child)
        }
        return container as unknown as JSX.Element
      }

      context.ui.dialog.show(render_dialog, () => cleanup())
      context.ui.dialog.set({ size: "medium", centered: true })
      listFileDialogClose = close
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

    /** 侧边栏视图：可折叠标题 + 清单文件入口 + 收藏按钮 + 工程行；当前会话所在工程以绿色 ● 标出。 */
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
        // “＋ 收藏当前工程”使用紫色与普通工程/清单一行的弱化色区分
        const addColor = "#bd93f9"
        const collapsed = settings.collapsed === true
        const current = state()
        const file = currentFile()
        // 记录当前侧栏会话，供“收藏当前工程”和响应式重渲染后仍能取到会话目录
        currentSessionID = input.sessionID
        const currentDirectory = context.data.session.get(input.sessionID)?.location?.directory
        const text = (value: string, fg: unknown = textColor) => element("text", { fg, wrapMode: "none", overflow: "hidden" }, [value])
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
            open_list_file_dialog()
          },
        }, [text(file ? t.listFile(folderName(file)) : t.chooseFile, muted)])
        const addEntry = element("box", {
          id: "project-favbar.add",
          width: "100%",
          flexDirection: "column",
          onMouseUp: (event: MouseEvent) => {
            if (event.button !== 0) return
            event.stopPropagation()
            void add_current_project()
          },
        }, [text(t.addCurrent, addColor)])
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
        return [titleEntry, fileEntry, addEntry, ...body]
      })
      return container as unknown as JSX.Element
    }

    const unregister = context.ui.slot({ append: "sidebar.content", render })

    // 键盘备选：/projects 打开工程列表；/projectadd 收藏当前工程；/projectfile 弹窗选择清单文件。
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
          id: "project-favbar.add",
          title: t.commandAddTitle,
          group: t.title,
          palette: true,
          slash: { name: "projectadd" },
          run: async () => {
            if (context.keymap.mode.current() !== "base") return
            await add_current_project()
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
            open_list_file_dialog()
          },
        },
      ],
    }))

    // 清单文件弹窗显示时，Esc 关闭弹窗（未显示时不拦截 Esc）。
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "project-favbar.filedialog.cancel",
          title: t.dialogCancel,
          group: t.title,
          bind: "escape",
          enabled: () => listFileDialogClose !== undefined,
          run: () => {
            listFileDialogClose?.()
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

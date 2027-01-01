# opencode-project-favbar

**English** | [简体中文](README.zh-CN.md)

**One-click project tabs in the OpenCode TUI sidebar: click a project folder and a new Windows Terminal tab opens there running OpenCode.**

A TUI plugin for [OpenCode](https://opencode.ai) V2 on Windows. It reads a plain-text project list, renders a **Project-Favorites** section in the session sidebar, and on click switches to the existing Windows Terminal tab titled with the project display name (an optional custom name from the list, or the folder name) — or, if none exists, opens a new tab with `wt.exe -w 0 new-tab` running `opencode` in that directory (Git Bash).

## Features

- 📁 Persistent **Project-Favorites** section in the session sidebar
- ▾/▸ Click the **Project-Favorites** title to fold or expand the section; the folded state is saved across restarts
- 🪟 Click a project → switch to the existing Windows Terminal tab with that display name; if none exists, a new tab appears at the top of the current Windows Terminal window, running `opencode` in that directory
- 📂 Choose the project list file from the sidebar (or `/projectfile`): the entered path is validated immediately (must exist and be a file) and remembered across restarts — no hard-coded path in the config
- 📝 Plain-text project list: one project per line, `#` comments; blank lines and invalid paths are ignored; each line can be a path or `<display name> <path>` (the display name supports Chinese/English and spaces; when omitted, the folder name is used)
- 🔄 Auto-refreshes the list file every 5 seconds — no restart needed
- 🟢 Highlights the project that matches the current session directory in green (`●`)
- ⌨ Keyboard alternatives: `/projects`, `/projectfile`, or the command palette
- 🌐 Bilingual UI: follows the system language, or force `zh` / `en` via the `language` option

## Requirements

- Windows 10/11
- [Windows Terminal](https://aka.ms/terminal) (`wt.exe` available; the Microsoft Store install provides `%LOCALAPPDATA%\Microsoft\WindowsApps\wt.exe`)
- Git for Windows (`C:\Program Files\Git\bin\bash.exe`)
- OpenCode V2 (tested on 2.7.0), with `opencode` available inside Git Bash
- Windows PowerShell 5.1 (bundled with Windows) for the UI Automation tab lookup; if it fails, the plugin falls back to opening a new tab
- The session sidebar must be visible — OpenCode hides it automatically on narrow terminals

## Install

**From GitHub:**

```sh
opencode plugin add github:JerryYung/opencode-project-favbar
```

**Local copy:** copy `package.json`, `tui.ts` and `i18n.ts` to `~/.config/opencode/plugins/opencode-project-favbar`, then register it in `~/.config/opencode/cli.json`:

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "plugins": ["./plugins/opencode-project-favbar"]
}
```

Restart OpenCode (or reload configuration) after installing.

## Usage

1. On first use the sidebar shows **Choose list file…**. Click it (or run `/projectfile`), then enter the path of your project list file. The path is checked immediately — it must exist and be a file — and is remembered for next time.
2. The **Project-Favorites** section then lists the valid project directories from that file. Click the list-file line at any time to enter a different file. Click the **Project-Favorites** title to fold or expand the section; the folded state is remembered.
3. **Click a project name** — if a Windows Terminal tab titled with that display name already exists, it is selected and brought to the foreground; otherwise a new tab is added to the top of the current Windows Terminal window and runs `opencode` in that directory (Git Bash).
4. Keyboard alternatives: run `/projectfile` to choose the list file, `/projects` to pick a project, or use the command palette (`Ctrl+P`).

## Project list format

```text
# One project per line. Lines starting with # are ignored.
D:\06_M700\Software\Power_Monitor
电源板工程 D:\06_M700\Software\Power_Monitor
Power Monitor D:\06_M700\Software\PC_Software
# D:\06_M700\Software\MCU_Boot
```

- Each non-empty, non-comment line is either a directory path or `<display name> <directory path>` (surrounding quotes are stripped).
- The optional display name may contain Chinese/English characters and spaces; it is the text before the path start (`D:\`, `C:/`, `\\`, `~/`, `/`, `./`, `../`). If omitted, the last folder name of the path is used.
- Without a display name, a line that is itself a valid directory is treated as a path, so paths containing spaces work as before. Relative paths are resolved against the OpenCode process directory; absolute paths are recommended (prefix a relative path with `./` or `../` when a display name precedes it).
- Paths that do not exist or are not directories are skipped. Duplicates are removed.
- The display name is used for the sidebar row and the Windows Terminal tab title.

## Configuration

No list-file path is configured in `cli.json`; the chosen file and the folded state are stored in the plugin's OpenCode storage and reused on the next start.

`cli.json` → `plugins`:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `language` | `"zh"` \| `"en"` | auto | UI language for hints and errors (the sidebar title is always `Project-Favorites`) |

## How it works

- The list-file path is entered in the sidebar prompt (or `/projectfile`), checked with `stat` (must exist and be a file; surrounding quotes are stripped and `~` is expanded), then saved with `context.storage.store` and re-read immediately.
- Clicking the sidebar title toggles the `collapsed` flag in the same storage; when folded only the `▸ Project-Favorites` title remains.
- Polls the list file every 5 seconds (read-only) and re-checks the directories.
- On click it first looks for an existing Windows Terminal tab whose title matches the display name (trimmed, case-insensitive) using Windows UI Automation (`powershell.exe -EncodedCommand` in a hidden window). A match in the foreground Windows Terminal window wins, then any other Windows Terminal window. If found, the tab is selected (`SelectionItemPattern.Select()`) and its window is brought to the foreground.
- When no matching tab exists it runs:

```text
wt.exe -w 0 new-tab --title <display name> --suppressApplicationTitle -d <project path> bash.exe --login -i -c "opencode && exec bash -i"
```

- `wt.exe -w 0` targets the current Windows Terminal window; the inner command is the same as a per-project double-click launcher.

## Known limitations

- Windows only; requires Windows Terminal and Git for Windows. Clicking on other platforms shows an error toast.
- When OpenCode is not running inside Windows Terminal, `wt.exe -w 0` follows Windows Terminal's own window selection rules.
- Tab matching is by exact title (trimmed, case-insensitive) against the display name; a tab that was renamed or whose title changed will not match, and a new tab opens instead.
- If several tabs share the same title, the first match in the foreground Windows Terminal window is selected, otherwise the first match in another Windows Terminal window.
- Tab lookup requires Windows PowerShell 5.1 (bundled with Windows); if UI Automation fails, the plugin falls back to creating a new tab.
- The sidebar section is visible only when the session sidebar is visible.
- Only works in the interactive TUI; not in `opencode run`.

## License

[MIT](LICENSE)

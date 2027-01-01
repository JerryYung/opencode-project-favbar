/**
 * 语言包模块
 *
 * [功能]: 根据 options.language 或系统语言返回当前语言与翻译表
 * [注意]: 侧栏标题固定为 "Project-Favorites"，不随语言变化
 * [位置]: 由 tui.ts 使用
 */
export type Language = "zh" | "en"

export type Translation = {
    /** 侧栏标题（固定英文） */
    title: string
    // 状态提示
    loading: string
    emptyHint: string
    fileMissing: string
    readFailed: string
    // 提示与错误
    dialogBusy: string
    openFailed: (message: string) => string
    toastTitle: string
    // 清单文件选择
    noFileHint: string
    chooseFile: string
    listFile: (name: string) => string
    promptTitle: string
    promptDescription: string
    promptPlaceholder: string
    pathEmpty: string
    pathNotFound: (path: string) => string
    pathNotFile: (path: string) => string
    saveFailed: (message: string) => string
    // 收藏当前工程
    addCurrent: string
    addSuccess: (name: string) => string
    addSuccessDefault: (name: string, file: string) => string
    addExists: string
    addFailed: (message: string) => string
    noProjectDirectory: string
    desktopNotFound: (path: string) => string
    // 清单文件弹窗选择
    pickTitle: string
    pickFilter: string
    pickButton: string
    pickUnavailable: string
    dialogConfirm: string
    dialogCancel: string
    // 命令与对话框
    commandTitle: string
    commandAddTitle: string
    commandFileTitle: string
    dialogTitle: string
}

// ============================================================================
// 语言检测
// ============================================================================
/**
 * 检测用户系统语言
 * 优先使用 Intl API，其次环境变量，默认英文
 */
function detectLanguage(): Language {
    // 1. 优先使用 Intl API，最可靠
    try {
        const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale
        if (intlLocale.startsWith("zh"))
            return "zh"
    }
    catch {
        // Intl API 不可用，继续用环境变量
    }
    // 2. 环境变量兜底
    const lang = process.env.LANG || process.env.LC_ALL || process.env.LANGUAGE || ""
    if (lang.startsWith("zh"))
        return "zh"
    // 3. 默认英文
    return "en"
}

/**
 * 解析界面语言：显式配置（options.language）优先，其次跟随系统语言。
 * @param option 插件 options.language（"zh" | "en" | 空则自动）
 */
export function resolveLanguage(option: unknown): Language {
    if (option === "zh" || option === "en")
        return option
    return detectLanguage()
}

// ============================================================================
// 翻译定义
// ============================================================================
export const translations: Record<Language, Translation> = {
    zh: {
        title: "Project-Favorites",
        loading: "加载中…",
        emptyHint: "暂无工程，请编辑清单文件",
        fileMissing: "找不到工程清单文件",
        readFailed: "无法读取工程清单",
        dialogBusy: "请先关闭当前对话框再打开工程。",
        openFailed: (message) => `无法新建标签页：${message}`,
        toastTitle: "Project-Favorites",
        noFileHint: "未选择工程清单文件，点击上方输入或选择文件，或点击“＋ 收藏当前工程”",
        chooseFile: "选择清单文件…",
        listFile: (name) => `清单：${name}`,
        promptTitle: "选择工程清单文件",
        promptDescription: "输入清单文件路径（每行一个工程目录，支持 # 注释；可写 显示名 路径，省略显示名则用文件夹名）",
        promptPlaceholder: "例如 C:\\Users\\me\\Desktop\\opencode_path.txt",
        pathEmpty: "路径不能为空",
        pathNotFound: (path) => `文件不存在：${path}`,
        pathNotFile: (path) => `不是文件：${path}`,
        saveFailed: (message) => `无法保存清单路径：${message}`,
        addCurrent: "＋ 收藏当前工程",
        addSuccess: (name) => `已收藏：${name}`,
        addSuccessDefault: (name, file) => `已收藏：${name}（已创建默认清单文件 ${file}）`,
        addExists: "当前工程已在收藏中",
        addFailed: (message) => `收藏失败：${message}`,
        noProjectDirectory: "找不到当前工程目录，无法收藏",
        desktopNotFound: (path) => `找不到桌面目录：${path}`,
        pickTitle: "选择工程清单文件",
        pickFilter: "文本文件 (*.txt)|*.txt|所有文件 (*.*)|*.*",
        pickButton: "选择文件…",
        pickUnavailable: "无法打开系统文件选择窗口，请直接输入路径",
        dialogConfirm: "确定",
        dialogCancel: "取消",
        commandTitle: "打开收藏的工程",
        commandAddTitle: "收藏当前工程",
        commandFileTitle: "选择工程清单文件",
        dialogTitle: "Project-Favorites",
    },
    en: {
        title: "Project-Favorites",
        loading: "Loading…",
        emptyHint: "No projects yet. Edit the list file.",
        fileMissing: "Project list file not found",
        readFailed: "Cannot read the project list",
        dialogBusy: "Close the current dialog before opening a project.",
        openFailed: (message) => `Could not open a new terminal tab: ${message}`,
        toastTitle: "Project-Favorites",
        noFileHint: "No list file selected. Click above to enter or choose a file, or click \"+ Add current project\".",
        chooseFile: "Choose list file…",
        listFile: (name) => `List: ${name}`,
        promptTitle: "Select project list file",
        promptDescription: "Enter the list file path (one project per line, # comments; write \"Name Path\" or just the path)",
        promptPlaceholder: "e.g. C:\\Users\\me\\Desktop\\opencode_path.txt",
        pathEmpty: "Path cannot be empty",
        pathNotFound: (path) => `File not found: ${path}`,
        pathNotFile: (path) => `Not a file: ${path}`,
        saveFailed: (message) => `Could not save the list file path: ${message}`,
        addCurrent: "+ Add current project",
        addSuccess: (name) => `Added: ${name}`,
        addSuccessDefault: (name, file) => `Added: ${name} (created default list file ${file})`,
        addExists: "Current project is already in favorites",
        addFailed: (message) => `Could not add project: ${message}`,
        noProjectDirectory: "Cannot find the current project directory",
        desktopNotFound: (path) => `Desktop directory not found: ${path}`,
        pickTitle: "Select project list file",
        pickFilter: "Text files (*.txt)|*.txt|All files (*.*)|*.*",
        pickButton: "Choose file…",
        pickUnavailable: "Could not open the system file dialog. Please enter the path directly.",
        dialogConfirm: "OK",
        dialogCancel: "Cancel",
        commandTitle: "Open a favorite project",
        commandAddTitle: "Add current project",
        commandFileTitle: "Select project list file",
        dialogTitle: "Project-Favorites",
    },
}

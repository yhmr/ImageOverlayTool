import ael
import ael.ref
import ael.impl

# ===========================================================================
# Main-process local invariants
# ===========================================================================

ael.Invariant("local_file_protocol_image_only_get") {
    category = "security"
    title = "local-file:// serves only existing allowed image files over GET"
    statement = "The local-file:// handler rejects non-GET requests (405), POSIX host components or non-absolute paths (400), non-allowlisted extensions (403), and missing/non-file targets (404)."
    scope = [ref.component("main_ipc")]
}

impl.Bind(ref.invariant("local_file_protocol_image_only_get")) {
    verified_by = [impl.file("tests/unit/main/ipc/protocol.spec.ts")]
}

ael.Invariant("clipboard_cache_managed_deletion_only") {
    category = "safety"
    title = "Clipboard cache cleanup deletes only managed cache files"
    statement = "deleteClipboardCacheFileIfManaged verifies the normalized path lies inside userData/clipboard-cache before unlinking, preventing accidental deletion of arbitrary user files."
    scope = [ref.component("main_services")]
}

impl.Bind(ref.invariant("clipboard_cache_managed_deletion_only")) {
    verified_by = [
        impl.file("tests/unit/main/services/clipboardCacheService.spec.ts"),
        impl.file("tests/integration/main/clipboardCacheService.int-test.ts"),
    ]
}

ael.Invariant("restored_window_position_visible") {
    category = "safety"
    title = "Restored window coordinates stay inside a visible display workArea"
    statement = "Saved window positions are validated against connected display workAreas and clamped into the best overlapping or primary workArea so windows never open off-screen."
    scope = [ref.component("main_core"), ref.component("main_repositories")]
}

impl.Bind(ref.invariant("restored_window_position_visible")) {
    verified_by = [
        impl.file("tests/unit/main/utils/resolveVisibleWindowPosition.spec.ts"),
        impl.file("tests/unit/main/repositories/WindowRepository.spec.ts"),
    ]
}

ael.Invariant("scene_click_through_requires_always_on_top") {
    category = "consistency"
    title = "Scene clickThrough is disabled unless alwaysOnTop is true"
    statement = "When a Scene or startup option requests clickThrough=true while alwaysOnTop=false, clickThrough is forced to false and a warning is emitted."
    scope = [ref.component("main_repositories"), ref.component("main_bootstrap")]
}

impl.Bind(ref.invariant("scene_click_through_requires_always_on_top")) {
    verified_by = [
        impl.file("tests/integration/main/sceneLaunchIntent.int-test.ts"),
        impl.file("tests/unit/main/bootstrap/startupLaunch.spec.ts"),
    ]
}

ael.Invariant("scene_fallback_on_invalid_input") {
    category = "safety"
    title = "Invalid Scene input aborts cleanly without crashing startup"
    statement = "Malformed JSON, unsupported scene version, undefined path alias, or missing referenced image rejects scene loading with explicit errors so bootstrap falls back to normal startup."
    scope = [ref.component("main_repositories"), ref.component("main_bootstrap")]
}

impl.Bind(ref.invariant("scene_fallback_on_invalid_input")) {
    verified_by = [
        impl.file("tests/unit/main/repositories/sceneSchema.spec.ts"),
        impl.file("tests/integration/main/sceneLaunchIntent.int-test.ts"),
    ]
}

# ===========================================================================
# Main-process components (layered DAG under parent `main`)
# ===========================================================================

ael.Component("main_core") {
    parent = ref.component("main")
    runtime = "electron_main"
    title = "Main Process Core Utilities"
    statement = "Shared main-process logger and pure display-workArea window positioning utilities."
    preserves = [ref.invariant("restored_window_position_visible")]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use Point and Size geometry types."
        },
        ael.Use(ref.component("electron_runtime")) {
            purpose = "Configure electron-log file/console transport via Electron app paths."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("main_repositories")) {
            reason = "Main core utilities sit at the base of the main-process DAG and must not depend on repositories."
        },
        ael.Forbid(ref.component("main_services")) {
            reason = "Main core utilities must not depend on higher-level domain services."
        },
        ael.Forbid(ref.component("main_windows")) {
            reason = "Main core utilities must not depend on BrowserWindow controllers."
        },
        ael.Forbid(ref.component("main_ipc")) {
            reason = "Main core utilities must not depend on IPC handlers."
        },
        ael.Forbid(ref.component("main_bootstrap")) {
            reason = "Main core utilities must not depend back on app bootstrap or entrypoint."
        },
    ]
}

ael.Operation(ref.component("main_core"), "resolve_visible_window_position") {
    title = "Resolve visible window position"
    statement = "Validates a persisted window rectangle against connected display workAreas and clamps off-screen or non-finite coordinates into a visible workArea."
    effects = { forbids = ["io", "blocking"] }
    preserves = [ref.invariant("restored_window_position_visible")]
    post = [
        "Returned coordinates place the window top-left inside a valid display workArea."
    ]
}

impl.Bind(ref.component("main_core")) {
    owns = [
        impl.glob("src/main/logger.ts"),
        impl.glob("src/main/utils/**"),
    ]
    code = [impl.symbol("resolveVisibleWindowPosition", file="src/main/utils/resolveVisibleWindowPosition.ts")]
    verified_by = [
        impl.file("tests/unit/main/logger.spec.ts"),
        impl.file("tests/unit/main/utils/resolveVisibleWindowPosition.spec.ts"),
        impl.file("tests/unit/main/utils/calcCenterPosition.spec.ts"),
    ]
}

impl.Bind(ref.component("main_core").operation("resolve_visible_window_position")) {
    code = [impl.symbol("resolveVisibleWindowPosition", file="src/main/utils/resolveVisibleWindowPosition.ts")]
    verified_by = [impl.file("tests/unit/main/utils/resolveVisibleWindowPosition.spec.ts")]
}

# ---------------------------------------------------------------------------

ael.Component("main_repositories") {
    parent = ref.component("main")
    runtime = "electron_main"
    title = "Main Persistence and Schema Repositories"
    statement = "Persistent electron-store repositories (settings, window geometry), project file I/O, and schema validation/resolution for .iot projects and Scene Input v1."
    implements = [
        ref.interface("scene_input_v1"),
        ref.interface("project_file_format"),
    ]
    satisfies = [ref.requirement("persistent_project_and_config")]
    preserves = [
        ref.invariant("restored_window_position_visible"),
        ref.invariant("scene_click_through_requires_always_on_top"),
        ref.invariant("scene_fallback_on_invalid_input"),
    ]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use AppConfig, ProjectFile, SceneFile, LaunchIntent, and geometry types."
        },
        ael.Use(ref.component("i18n")) {
            purpose = "Normalize persisted UI language codes."
        },
        ael.Use(ref.component("main_core")) {
            purpose = "Clamp restored window coordinates to visible display workAreas."
        },
        ael.Use(ref.component("electron_runtime")) {
            purpose = "Query connected display workAreas from Electron screen API."
        },
        ael.Use(ref.component("node_os_apis")) {
            purpose = "Read and write project (.iot) and scene (.scene.json) files on disk."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("main_services")) {
            reason = "Persistence and schema validation layer must stay decoupled from higher-level services."
        },
        ael.Forbid(ref.component("main_windows")) {
            reason = "Repositories must not depend on BrowserWindow lifecycle controllers."
        },
        ael.Forbid(ref.component("main_ipc")) {
            reason = "Repositories must not depend on IPC transport handlers."
        },
        ael.Forbid(ref.component("main_bootstrap")) {
            reason = "Repositories must not depend back on CLI or app bootstrap."
        },
    ]
}

ael.State(ref.component("main_repositories"), "app_config_store") {
    form = "store"
    persistence = "disk"
    access = "owner_only"
    concurrency = "single_owner"
    title = "Electron-Store Application Config"
    statement = "Persisted JSON store holding window bounds, maximized flags, canvas background color, color presets, and UI language."
    preserves = [ref.invariant("restored_window_position_visible")]
}

ael.Operation(ref.component("main_repositories"), "load_and_resolve_scene") {
    interface = ref.interface("scene_input_v1")
    title = "Load, validate, and resolve Scene Input v1"
    statement = "Reads a .scene.json file, validates strict v1.0.0 schema, resolves @alias/relative image paths, and produces normalized LaunchIntent with warnings."
    effects = ["io"]
    preserves = [
        ref.invariant("scene_click_through_requires_always_on_top"),
        ref.invariant("scene_fallback_on_invalid_input"),
    ]
    errors = {
        InvalidSceneSchema = "Thrown when JSON parsing fails, version != 1.0.0, or schema fields are invalid."
        UnresolvedSceneAsset = "Thrown when an @alias is undefined or any referenced image file does not exist."
    }
}

ael.Operation(ref.component("main_repositories"), "parse_and_migrate_project") {
    interface = ref.interface("project_file_format")
    title = "Parse and migrate .iot project file"
    statement = "Validates project JSON version and normalizes window, canvas, images, filters, and dimension lines into a typed ProjectFile."
    effects = { forbids = ["io", "blocking"] }
    errors = {
        UnsupportedProjectVersion = "Thrown when project file version is missing or unsupported."
    }
}

ael.Operation(ref.component("main_repositories"), "get_window_position_and_size") {
    title = "Load clamped window bounds"
    statement = "Reads persisted window bounds from app_config_store and clamps off-screen coordinates via resolve_visible_window_position."
    reads = [ref.component("main_repositories").state("app_config_store")]
    calls = [ref.component("main_core").operation("resolve_visible_window_position")]
    preserves = [ref.invariant("restored_window_position_visible")]
}

impl.Bind(ref.component("main_repositories")) {
    owns = [impl.glob("src/main/repositories/**")]
    code = [
        impl.symbol("WindowRepository", file="src/main/repositories/WindowRepository.ts"),
        impl.symbol("SettingsRepository", file="src/main/repositories/SettingsRepository.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/repositories/WindowRepository.spec.ts"),
        impl.file("tests/unit/main/repositories/ProjectRepository.spec.ts"),
        impl.file("tests/integration/main/repositoryBranches.int-test.ts"),
    ]
}

impl.Bind(ref.component("main_repositories").operation("load_and_resolve_scene")) {
    code = [
        impl.symbol("loadResolvedSceneFileFromPath", file="src/main/repositories/sceneLoader.ts"),
        impl.symbol("parseSceneFile", file="src/main/repositories/sceneSchema.ts"),
        impl.symbol("resolveLaunchIntentFromScene", file="src/main/repositories/launchIntent.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/repositories/sceneSchema.spec.ts"),
        impl.file("tests/integration/main/sceneLaunchIntent.int-test.ts"),
    ]
}

impl.Bind(ref.component("main_repositories").operation("parse_and_migrate_project")) {
    code = [impl.symbol("parseAndMigrateProjectFile", file="src/main/repositories/projectSchema.ts")]
    verified_by = [impl.file("tests/unit/main/repositories/projectSchema.spec.ts")]
}

impl.Bind(ref.component("main_repositories").operation("get_window_position_and_size")) {
    code = [impl.symbol("WindowRepository::getWindowPositionAndSize", file="src/main/repositories/WindowRepository.ts")]
    verified_by = [impl.file("tests/unit/main/repositories/WindowRepository.spec.ts")]
}

# ---------------------------------------------------------------------------

ael.Component("main_services") {
    parent = ref.component("main")
    runtime = "electron_main"
    title = "Main Domain Services"
    statement = "Main-process domain services for materializing project clipboard images, capturing windows, and managing the bounded disk clipboard cache."
    preserves = [ref.invariant("clipboard_cache_managed_deletion_only")]
    uses = [
        ael.Use(ref.component("main_core")) {
            purpose = "Log filesystem/capture diagnostics."
        },
        ael.Use(ref.component("electron_runtime")) {
            purpose = "Resolve userData cache path and capture BrowserWindow frames."
        },
        ael.Use(ref.component("node_os_apis")) {
            purpose = "Persist, materialize, and evict clipboard cache image files on disk."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("main_windows")) {
            reason = "Domain services must not depend on BrowserWindow lifecycle controllers."
        },
        ael.Forbid(ref.component("main_ipc")) {
            reason = "Domain services must stay decoupled from IPC transport handlers."
        },
        ael.Forbid(ref.component("main_bootstrap")) {
            reason = "Domain services must not depend back on app bootstrap."
        },
    ]
}

ael.State(ref.component("main_services"), "clipboard_cache") {
    form = "cache"
    persistence = "disk"
    access = "owner_only"
    invalidation = "Evicts cache files older than 7 days first, then deletes oldest remaining files until total size <= 512 MiB."
    title = "Managed Clipboard Image Disk Cache"
    statement = "PNG files saved from clipboard paste operations under userData/clipboard-cache."
    preserves = [ref.invariant("clipboard_cache_managed_deletion_only")]
}

ael.Operation(ref.component("main_services"), "delete_managed_clipboard_cache") {
    title = "Delete managed clipboard cache file"
    statement = "Unlinks a file only after verifying its normalized absolute path resides inside userData/clipboard-cache."
    writes = [ref.component("main_services").state("clipboard_cache")]
    effects = ["io"]
    preserves = [ref.invariant("clipboard_cache_managed_deletion_only")]
    post = [
        "Paths outside userData/clipboard-cache are ignored without touching the filesystem."
    ]
}

ael.Operation(ref.component("main_services"), "cleanup_clipboard_cache") {
    title = "Evict expired and oversized clipboard cache files"
    statement = "Removes clipboard cache files older than 7 days and trims oldest files until cache usage is at or below 512 MiB."
    reads = [ref.component("main_services").state("clipboard_cache")]
    writes = [ref.component("main_services").state("clipboard_cache")]
    calls = [ref.component("main_services").operation("delete_managed_clipboard_cache")]
    effects = ["io"]
    preserves = [ref.invariant("clipboard_cache_managed_deletion_only")]
}

ael.Operation(ref.component("main_services"), "materialize_project_cache_images") {
    title = "Materialize clipboard cache images on project save"
    statement = "Copies managed clipboard cache images alongside a saved project so project files remain self-contained across cache evictions."
    reads = [ref.component("main_services").state("clipboard_cache")]
    effects = ["io"]
    preserves = [ref.invariant("clipboard_cache_managed_deletion_only")]
}

impl.Bind(ref.component("main_services")) {
    owns = [impl.glob("src/main/services/**")]
    code = [
        impl.symbol("ProjectService", file="src/main/services/ProjectService.ts"),
        impl.symbol("saveClipboardImageToCache", file="src/main/services/clipboardCacheService.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/services/ProjectService.spec.ts"),
        impl.file("tests/unit/main/services/clipboardCacheService.spec.ts"),
        impl.file("tests/unit/main/services/captureService.spec.ts"),
    ]
}

impl.Bind(ref.component("main_services").operation("delete_managed_clipboard_cache")) {
    code = [
        impl.symbol("isManagedClipboardCachePath", file="src/main/services/clipboardCacheService.ts"),
        impl.symbol("deleteClipboardCacheFileIfManaged", file="src/main/services/clipboardCacheService.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/services/clipboardCacheService.spec.ts"),
        impl.file("tests/integration/main/clipboardCacheService.int-test.ts"),
    ]
}

impl.Bind(ref.component("main_services").operation("cleanup_clipboard_cache")) {
    code = [impl.symbol("cleanupClipboardCache", file="src/main/services/clipboardCacheService.ts")]
    verified_by = [impl.file("tests/integration/main/clipboardCacheService.int-test.ts")]
}

impl.Bind(ref.component("main_services").operation("materialize_project_cache_images")) {
    code = [impl.symbol("ProjectService::materializeCacheImages", file="src/main/services/ProjectService.ts")]
    verified_by = [impl.file("tests/integration/main/projectCacheLifecycle.int-test.ts")]
}

# ---------------------------------------------------------------------------

ael.Component("main_windows") {
    parent = ref.component("main")
    runtime = "electron_main"
    title = "Main Window Management"
    statement = "Creates and coordinates BrowserWindows (main, image settings, dimension settings, splash), enforces sandbox webPreferences, manages unsaved-changes prompts, and broadcasts IPC events."
    preserves = [ref.invariant("sandboxed_renderer_isolation")]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use LaunchIntent, AppControlCommand, and IPC event channels."
        },
        ael.Use(ref.component("i18n")) {
            purpose = "Localize unsaved-changes confirmation dialog."
        },
        ael.Use(ref.component("main_core")) {
            purpose = "Log lifecycle events and compute default window positions."
        },
        ael.Use(ref.component("main_repositories")) {
            purpose = "Load and persist window bounds on creation and close."
        },
        ael.Use(ref.component("electron_runtime")) {
            purpose = "Instantiate and manage BrowserWindow, dialog, shell, and globalShortcut."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("main_ipc")) {
            reason = "Window controllers are invoked by IPC handlers and must not depend back on IPC registration."
        },
        ael.Forbid(ref.component("main_bootstrap")) {
            reason = "Window controllers must not depend back on app bootstrap or CLI routing."
        },
    ]
}

ael.Operation(ref.component("main_windows"), "create_main_window") {
    title = "Create sandboxed main BrowserWindow"
    statement = "Loads clamped window bounds, creates the transparent frameless main BrowserWindow with sandboxed webPreferences, wires external link opening and unsaved-changes close guard."
    calls = [ref.component("main_repositories").operation("get_window_position_and_size")]
    preserves = [ref.invariant("sandboxed_renderer_isolation")]
    post = [
        "BrowserWindow has contextIsolation=true, nodeIntegration=false, sandbox=true, webSecurity=true.",
        "Closing with unsaved changes prompts the user unless the app is quitting."
    ]
}

impl.Bind(ref.component("main_windows")) {
    owns = [impl.glob("src/main/windows/**")]
    code = [
        impl.symbol("WindowManager", file="src/main/windows/windowManager.ts"),
        impl.symbol("MainWindowLifecycle", file="src/main/windows/mainWindowLifecycle.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/windows/windowManager.spec.ts"),
        impl.file("tests/unit/main/windows/broadcast.spec.ts"),
        impl.file("tests/unit/main/windows/windowShortcutManager.spec.ts"),
    ]
}

impl.Bind(ref.component("main_windows").operation("create_main_window")) {
    code = [impl.symbol("MainWindowLifecycle::createMainWindow", file="src/main/windows/mainWindowLifecycle.ts")]
    verified_by = [impl.file("tests/unit/main/windows/windowManager.spec.ts")]
}

# ---------------------------------------------------------------------------

ael.Component("main_ipc") {
    parent = ref.component("main")
    runtime = "electron_main"
    title = "Main IPC and Protocol Handlers"
    statement = "Registers ipcMain handlers for config, project, window, settings sync, clipboard, capture, license, logging, and implements the local-file:// protocol."
    implements = [
        ref.interface("ipc_electron_api"),
        ref.interface("local_file_protocol"),
    ]
    preserves = [ref.invariant("local_file_protocol_image_only_get")]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Bind handlers to shared IPC channel constants and payload types."
        },
        ael.Use(ref.component("i18n")) {
            purpose = "Localize main-process file/settings dialog labels."
        },
        ael.Use(ref.component("main_core")) {
            purpose = "Log IPC handler and protocol errors."
        },
        ael.Use(ref.component("main_repositories")) {
            purpose = "Read/write settings, window state, projects, and scenes."
        },
        ael.Use(ref.component("main_services")) {
            purpose = "Invoke capture, project cache materialization, and clipboard cache operations."
        },
        ael.Use(ref.component("main_windows")) {
            purpose = "Coordinate window visibility, focus, and cross-window broadcasts."
        },
        ael.Use(ref.component("electron_runtime")) {
            purpose = "Register ipcMain handlers and Electron custom protocols."
        },
        ael.Use(ref.component("node_os_apis")) {
            purpose = "Inspect local files for protocol responses, license bundles, and config import/export."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("main_bootstrap")) {
            reason = "IPC handlers are wired by bootstrap and must not depend back on CLI or startup orchestration."
        },
    ]
}

ael.Operation(ref.component("main_ipc"), "register_local_file_protocol") {
    interface = ref.interface("local_file_protocol")
    title = "Register local-file:// privileged scheme"
    statement = "Registers local-file as a standard secure scheme before app.whenReady with supportFetchAPI=false and bypassCSP=false."
    pre = ["Called before Electron app.whenReady resolves."]
    preserves = [ref.invariant("local_file_protocol_image_only_get")]
}

ael.Operation(ref.component("main_ipc"), "setup_local_file_protocol") {
    interface = ref.interface("local_file_protocol")
    title = "Handle local-file:// image requests"
    statement = "Validates GET method, absolute hostless POSIX / drive-qualified Windows path, allowlisted image extension, and regular-file stat before serving via net.fetch."
    effects = ["io"]
    preserves = [ref.invariant("local_file_protocol_image_only_get")]
    errors = {
        MethodNotAllowed = "HTTP 405 when request.method !== GET."
        BadRequest = "HTTP 400 when URL fails parsing, contains a POSIX host, or is not absolute."
        Forbidden = "HTTP 403 when file extension is outside ALLOWED_LOCAL_FILE_EXTENSIONS."
        NotFound = "HTTP 404 when target does not exist or is not a regular file."
    }
}

impl.Bind(ref.component("main_ipc")) {
    owns = [impl.glob("src/main/ipc/**")]
    code = [
        impl.symbol("registerLocalResourceProtocol", file="src/main/ipc/protocol.ts"),
        impl.symbol("setupProtocolHandler", file="src/main/ipc/protocol.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/ipc/protocol.spec.ts"),
        impl.file("tests/unit/main/ipc/appConfig.spec.ts"),
        impl.file("tests/unit/main/ipc/project.spec.ts"),
        impl.file("tests/integration/main/projectIpcRoundTrip.int-test.ts"),
    ]
}

impl.Bind(ref.component("main_ipc").operation("register_local_file_protocol")) {
    code = [impl.symbol("registerLocalResourceProtocol", file="src/main/ipc/protocol.ts")]
    verified_by = [impl.file("tests/unit/main/ipc/protocol.spec.ts")]
}

impl.Bind(ref.component("main_ipc").operation("setup_local_file_protocol")) {
    code = [impl.symbol("setupProtocolHandler", file="src/main/ipc/protocol.ts")]
    verified_by = [impl.file("tests/unit/main/ipc/protocol.spec.ts")]
}

# ---------------------------------------------------------------------------

ael.Component("main_bootstrap") {
    parent = ref.component("main")
    runtime = "electron_main"
    title = "Main Bootstrap and CLI"
    statement = "Application entrypoint, CLI argument/subcommand router, CLI Result Contract v1 formatting, single-instance lock, second-instance control dispatch, and IPC wiring."
    implements = [ref.interface("cli_result_contract_v1")]
    satisfies = [ref.requirement("cli_and_scene_automation")]
    preserves = [
        ref.invariant("scene_click_through_requires_always_on_top"),
        ref.invariant("scene_fallback_on_invalid_input"),
    ]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use LaunchIntent, AppControlCommand, and image format constants."
        },
        ael.Use(ref.component("i18n")) {
            purpose = "Initialize main-process translation language at startup."
        },
        ael.Use(ref.component("main_core")) {
            purpose = "Initialize logging level and log startup/CLI diagnostics."
        },
        ael.Use(ref.component("main_repositories")) {
            purpose = "Instantiate repositories and validate/load scenes on startup or validate-scene."
        },
        ael.Use(ref.component("main_services")) {
            purpose = "Wire ProjectService and schedule clipboard cache cleanup at startup."
        },
        ael.Use(ref.component("main_windows")) {
            purpose = "Create WindowManager and dispatch startup/second-instance commands to windows."
        },
        ael.Use(ref.component("main_ipc")) {
            purpose = "Register local-file:// protocol and all ipcMain handler modules."
        },
        ael.Use(ref.component("electron_runtime")) {
            purpose = "Manage Electron app lifecycle and single-instance lock."
        },
        ael.Use(ref.component("node_os_apis")) {
            purpose = "Resolve CLI file inputs and write command result files."
        },
    ]
}

ael.Operation(ref.component("main_bootstrap"), "resolve_startup_launch_plan") {
    title = "Resolve startup launch plan"
    statement = "Translates startup CLI arguments, project/image paths, or .scene.json inputs into a StartupLaunchPlan with warnings."
    calls = [ref.component("main_repositories").operation("load_and_resolve_scene")]
    effects = ["io"]
    preserves = [
        ref.invariant("scene_click_through_requires_always_on_top"),
        ref.invariant("scene_fallback_on_invalid_input"),
    ]
}

ael.Operation(ref.component("main_bootstrap"), "resolve_cli_route") {
    interface = ref.interface("cli_result_contract_v1")
    title = "Route startup and second-instance CLI arguments"
    statement = "Classifies process argv into help, scene-template, validate-scene, startup, or control routes and reports parse failures with standardized stages."
}

impl.Bind(ref.component("main_bootstrap")) {
    owns = [
        impl.glob("src/main/index.ts"),
        impl.glob("src/main/bootstrap/**"),
    ]
    code = [
        impl.symbol("resolveStartupCliRoute", file="src/main/bootstrap/cliRouter.ts"),
        impl.symbol("resolveStartupLaunchPlan", file="src/main/bootstrap/startupLaunch.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/index.spec.ts"),
        impl.file("tests/unit/main/bootstrap/cliRouter.spec.ts"),
        impl.file("tests/unit/main/bootstrap/startupLaunch.spec.ts"),
        impl.file("tests/unit/main/bootstrap/singleInstance.spec.ts"),
    ]
}

impl.Bind(ref.component("main_bootstrap").operation("resolve_startup_launch_plan")) {
    code = [impl.symbol("resolveStartupLaunchPlan", file="src/main/bootstrap/startupLaunch.ts")]
    verified_by = [impl.file("tests/unit/main/bootstrap/startupLaunch.spec.ts")]
}

impl.Bind(ref.component("main_bootstrap").operation("resolve_cli_route")) {
    code = [
        impl.symbol("resolveStartupCliRoute", file="src/main/bootstrap/cliRouter.ts"),
        impl.symbol("resolveSecondInstanceCliRoute", file="src/main/bootstrap/cliRouter.ts"),
    ]
    verified_by = [impl.file("tests/unit/main/bootstrap/cliRouter.spec.ts")]
}

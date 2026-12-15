import ael
import ael.ref
import ael.impl

# ===========================================================================
# Renderer-local invariant
# ===========================================================================

ael.Invariant("system_mutation_excludes_undo_history") {
    category = "consistency"
    title = "Project load, reset, and remote sync bypass undo history"
    statement = "System-driven store mutations (loadProject, resetAll, remote cross-window sync) pause Zundo temporal tracking via runAsSystemMutation and tag sync origin so remote updates neither pollute Undo nor echo back over IPC."
    scope = [ref.component("renderer_store"), ref.component("renderer_services")]
}

impl.Bind(ref.invariant("system_mutation_excludes_undo_history")) {
    verified_by = [
        impl.file("tests/unit/renderer/store/useAppStore.spec.ts"),
        impl.file("tests/unit/renderer/services/syncBroadcaster.spec.ts"),
        impl.file("tests/unit/renderer/hooks/useBroadcastProjectData.spec.ts"),
    ]
}

# ===========================================================================
# Renderer components (layered DAG under parent `renderer`)
# ===========================================================================

ael.Component("renderer_ui_lib") {
    parent = ref.component("renderer")
    runtime = "electron_renderer"
    title = "Renderer Shared UI Primitives and Pure Utilities"
    statement = "Reusable Radix/Tailwind UI primitives, image/dimension factories, anchor geometry math, and pixel/filter processing utilities."
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use domain types (ImageSet, Point, Size, Unit) and shared transform constants."
        },
        ael.Use(ref.component("react_ui_runtime")) {
            purpose = "Render reusable React UI primitives."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("renderer_store")) {
            reason = "Shared UI primitives and pure math/factory utilities must remain decoupled from the Zustand app store."
        },
        ael.Forbid(ref.component("renderer_services")) {
            reason = "Shared UI primitives and utilities must stay free of IPC side effects."
        },
        ael.Forbid(ref.component("renderer_hooks")) {
            reason = "Base UI primitives and utilities sit below stateful cross-window hooks."
        },
        ael.Forbid(ref.component("renderer_main_window")) {
            reason = "Shared UI primitives must not depend on main-window feature components."
        },
        ael.Forbid(ref.component("renderer_image_settings")) {
            reason = "Shared UI primitives must not depend on image-settings feature components."
        },
        ael.Forbid(ref.component("renderer_dimension_settings")) {
            reason = "Shared UI primitives must not depend on dimension-settings feature components."
        },
        ael.Forbid(ref.component("renderer_splash")) {
            reason = "Shared UI primitives must not depend on the splash window."
        },
    ]
}

impl.Bind(ref.component("renderer_ui_lib")) {
    owns = [
        impl.glob("src/renderer/components/**"),
        impl.glob("src/renderer/factories/**"),
        impl.glob("src/renderer/utils/**"),
        impl.glob("src/renderer/constants.ts"),
    ]
    code = [
        impl.symbol("calculateAnchorScale", file="src/renderer/utils/anchorUtils.ts"),
        impl.symbol("resetTransformation", file="src/renderer/utils/anchorUtils.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/renderer/utils/anchorUtils.spec.ts"),
        impl.file("tests/unit/renderer/utils/imageProcessing.spec.ts"),
        impl.file("tests/unit/renderer/factories/imageSetFactory.spec.ts"),
    ]
}

# ---------------------------------------------------------------------------

ael.Component("renderer_store") {
    parent = ref.component("renderer")
    runtime = "electron_renderer"
    title = "Renderer State Store"
    statement = "Zustand + Zundo application state store, domain slices, selectors, and temporal history pause/clear utilities."
    preserves = [ref.invariant("system_mutation_excludes_undo_history")]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Store typed ProjectFile, ImageSet, DimensionLine, and AppConfig domain models."
        },
        ael.Use(ref.component("renderer_ui_lib")) {
            purpose = "Use pure anchor geometry helpers and imageSet factory defaults during state actions."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("renderer_services")) {
            reason = "Zustand state store must stay pure in-memory state decoupled from IPC side effects."
        },
        ael.Forbid(ref.component("renderer_hooks")) {
            reason = "Store slices and selectors must not depend on React orchestration hooks."
        },
        ael.Forbid(ref.component("renderer_main_window")) {
            reason = "Store must not depend on main-window UI components."
        },
        ael.Forbid(ref.component("renderer_image_settings")) {
            reason = "Store must not depend on image-settings UI components."
        },
        ael.Forbid(ref.component("renderer_dimension_settings")) {
            reason = "Store must not depend on dimension-settings UI components."
        },
        ael.Forbid(ref.component("renderer_splash")) {
            reason = "Store must not depend on splash UI."
        },
    ]
}

ael.State(ref.component("renderer_store"), "app_state") {
    form = "model"
    persistence = "memory"
    access = "shared_read"
    concurrency = "single_owner"
    title = "Renderer Zustand Application State"
    statement = "In-memory window state (imageSets, dimensionLines, unit/unitFactor, windowColor, canvas view, selection, sync origin) with Zundo undo/redo history capped at 50 snapshots."
    preserves = [ref.invariant("system_mutation_excludes_undo_history")]
}

ael.Operation(ref.component("renderer_store"), "run_system_mutation") {
    title = "Run non-undoable system state mutation"
    statement = "Pauses Zundo temporal tracking while applying loadProject, resetAll, or remote IPC sync mutations."
    writes = [ref.component("renderer_store").state("app_state")]
    effects = { forbids = ["io", "blocking"] }
    preserves = [ref.invariant("system_mutation_excludes_undo_history")]
}

impl.Bind(ref.component("renderer_store")) {
    owns = [impl.glob("src/renderer/store/**")]
    code = [impl.symbol("AppState", file="src/renderer/store/useAppStore.ts")]
    verified_by = [
        impl.file("tests/unit/renderer/store/useAppStore.spec.ts"),
        impl.file("tests/unit/renderer/store/selectors/selectors.spec.ts"),
    ]
}

impl.Bind(ref.component("renderer_store").operation("run_system_mutation")) {
    code = [
        impl.symbol("runAsSystemMutation", file="src/renderer/store/temporalHistory.ts"),
        impl.symbol("clearTemporalHistory", file="src/renderer/store/temporalHistory.ts"),
    ]
    verified_by = [impl.file("tests/unit/renderer/store/useAppStore.spec.ts")]
}

# ---------------------------------------------------------------------------

ael.Component("renderer_services") {
    parent = ref.component("renderer")
    runtime = "electron_renderer"
    title = "Renderer IPC and Sync Services"
    statement = "Testable IIPCService wrapper around window.electronAPI, cross-window state sync broadcaster, and React IpcServiceProvider context."
    consumes = [ref.interface("ipc_electron_api")]
    preserves = [ref.invariant("system_mutation_excludes_undo_history")]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use shared IPC contract and payload types."
        },
        ael.Use(ref.component("renderer_store")) {
            purpose = "Type-reference AppState snapshot fields for cross-window sync broadcasting."
        },
        ael.Use(ref.component("react_ui_runtime")) {
            purpose = "Provide IpcServiceProvider React context."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("renderer_hooks")) {
            reason = "IPC/sync service layer is consumed by hooks and must not depend back on hooks."
        },
        ael.Forbid(ref.component("renderer_main_window")) {
            reason = "IPC/sync services must stay decoupled from main-window UI."
        },
        ael.Forbid(ref.component("renderer_image_settings")) {
            reason = "IPC/sync services must stay decoupled from image-settings UI."
        },
        ael.Forbid(ref.component("renderer_dimension_settings")) {
            reason = "IPC/sync services must stay decoupled from dimension-settings UI."
        },
        ael.Forbid(ref.component("renderer_splash")) {
            reason = "IPC/sync services must stay decoupled from splash UI."
        },
    ]
}

ael.Operation(ref.component("renderer_services"), "broadcast_project_sync") {
    interface = ref.interface("ipc_electron_api")
    title = "Broadcast local project state deltas to sibling windows"
    statement = "Diffs consecutive ProjectSyncSnapshots and emits IPC updates only for changes whose origin is local, avoiding cross-window echo loops."
    reads = [ref.component("renderer_store").state("app_state")]
    preserves = [ref.invariant("system_mutation_excludes_undo_history")]
}

impl.Bind(ref.component("renderer_services")) {
    owns = [
        impl.glob("src/renderer/services/**"),
        impl.glob("src/renderer/providers/**"),
    ]
    code = [
        impl.symbol("getIPCService", file="src/renderer/services/ipcService.ts"),
        impl.symbol("createSyncBroadcaster", file="src/renderer/services/sync/syncBroadcaster.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/renderer/services/ipcService.spec.ts"),
        impl.file("tests/unit/renderer/services/ipcContract.spec.ts"),
        impl.file("tests/unit/renderer/services/syncBroadcaster.spec.ts"),
    ]
}

impl.Bind(ref.component("renderer_services").operation("broadcast_project_sync")) {
    code = [
        impl.symbol("createSyncBroadcaster", file="src/renderer/services/sync/syncBroadcaster.ts"),
        impl.symbol("toProjectSyncSnapshot", file="src/renderer/services/sync/syncBroadcaster.ts"),
    ]
    verified_by = [impl.file("tests/unit/renderer/services/syncBroadcaster.spec.ts")]
}

# ---------------------------------------------------------------------------

ael.Component("renderer_hooks") {
    parent = ref.component("renderer")
    runtime = "electron_renderer"
    title = "Renderer Cross-Window Hooks"
    statement = "Shared React hooks coordinating project data sync broadcast/receive/request, drag-and-drop image loading, image file status checks, and window capture."
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use shared image format constants and local-file URL helpers."
        },
        ael.Use(ref.component("renderer_ui_lib")) {
            purpose = "Create ImageSet entities for dropped images."
        },
        ael.Use(ref.component("renderer_store")) {
            purpose = "Subscribe to and update Zustand app state across windows."
        },
        ael.Use(ref.component("renderer_services")) {
            purpose = "Invoke IIPCService and SyncBroadcaster for cross-window synchronization."
        },
        ael.Use(ref.component("react_ui_runtime")) {
            purpose = "Compose React lifecycle hooks."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("renderer_main_window")) {
            reason = "Cross-window hooks are shared by multiple windows and must not depend on main-window internals."
        },
        ael.Forbid(ref.component("renderer_image_settings")) {
            reason = "Cross-window hooks must not depend on image-settings internals."
        },
        ael.Forbid(ref.component("renderer_dimension_settings")) {
            reason = "Cross-window hooks must not depend on dimension-settings internals."
        },
        ael.Forbid(ref.component("renderer_splash")) {
            reason = "Cross-window hooks must not depend on splash UI."
        },
    ]
}

impl.Bind(ref.component("renderer_hooks")) {
    owns = [impl.glob("src/renderer/hooks/**")]
    code = [impl.symbol("useBroadcastProjectData", file="src/renderer/hooks/useBroadcastProjectData.ts")]
    verified_by = [
        impl.file("tests/unit/renderer/hooks/useBroadcastProjectData.spec.ts"),
        impl.file("tests/unit/renderer/hooks/useProjectDataSyncHooks.spec.ts"),
        impl.file("tests/unit/renderer/hooks/useImageDrop.spec.ts"),
        impl.file("tests/unit/renderer/hooks/useCapture.spec.ts"),
    ]
}

# ---------------------------------------------------------------------------

ael.Component("renderer_main_window") {
    parent = ref.component("renderer")
    runtime = "electron_renderer"
    title = "Main Window UI"
    statement = "Primary transparent overlay canvas window with Konva stage, perspective transform, dimension line drawing, dialogs, menus, shortcuts, and project commands."
    satisfies = [ref.requirement("multi_window_overlay_editing")]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use shared domain models, IPC types, and URL helpers."
        },
        ael.Use(ref.component("i18n")) {
            purpose = "Initialize i18next and translate menus, dialogs, and controls."
        },
        ael.Use(ref.component("renderer_ui_lib")) {
            purpose = "Use shared UI primitives, factories, and anchor/image utilities."
        },
        ael.Use(ref.component("renderer_store")) {
            purpose = "Read and mutate Zustand/Zundo canvas and project state."
        },
        ael.Use(ref.component("renderer_services")) {
            purpose = "Invoke main-process file, project, window, and settings operations via IIPCService."
        },
        ael.Use(ref.component("renderer_hooks")) {
            purpose = "Use cross-window sync, capture, and image-drop hooks."
        },
        ael.Use(ref.component("react_ui_runtime")) {
            purpose = "Render React UI and Konva/react-konva canvas layers."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("renderer_image_settings")) {
            reason = "Main window communicates with the image settings window solely through IPC state sync."
        },
        ael.Forbid(ref.component("renderer_dimension_settings")) {
            reason = "Main window communicates with the dimension settings window solely through IPC state sync."
        },
        ael.Forbid(ref.component("renderer_splash")) {
            reason = "Main window must not import splash screen code."
        },
    ]
}

ael.Operation(ref.component("renderer_main_window"), "project_command_service") {
    title = "Project save/load/new command orchestration"
    statement = "Orchestrates project open, save, save-as, clipboard-cache materialization, and dirty-state resets between IIPCService and renderer_store."
    reads = [ref.component("renderer_store").state("app_state")]
}

impl.Bind(ref.component("renderer_main_window")) {
    owns = [impl.glob("src/renderer/main-window/**")]
    code = [impl.symbol("createProjectCommandService", file="src/renderer/main-window/services/projectCommandService.ts")]
    verified_by = [
        impl.file("tests/unit/renderer/main-window/services/projectCommandService.spec.ts"),
        impl.file("tests/unit/renderer/workflows/projectWorkflow.spec.tsx"),
    ]
}

impl.Bind(ref.component("renderer_main_window").operation("project_command_service")) {
    code = [impl.symbol("createProjectCommandService", file="src/renderer/main-window/services/projectCommandService.ts")]
    verified_by = [impl.file("tests/unit/renderer/main-window/services/projectCommandService.spec.ts")]
}

# ---------------------------------------------------------------------------

ael.Component("renderer_image_settings") {
    parent = ref.component("renderer")
    runtime = "electron_renderer"
    title = "Image Settings Window UI"
    statement = "Independent window for layer reordering, opacity, scale, rotation, lock/visibility, and image filter controls."
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use ImageSet, AppConfig window min-size, and transform constants."
        },
        ael.Use(ref.component("i18n")) {
            purpose = "Initialize i18next and normalize window language."
        },
        ael.Use(ref.component("renderer_ui_lib")) {
            purpose = "Use shared Radix UI controls and anchor math utilities."
        },
        ael.Use(ref.component("renderer_store")) {
            purpose = "Read and edit synchronized imageSets and selection state."
        },
        ael.Use(ref.component("renderer_services")) {
            purpose = "Read language/window settings and broadcast image edits via IIPCService."
        },
        ael.Use(ref.component("renderer_hooks")) {
            purpose = "Run cross-window project sync and drag-and-drop image loading hooks."
        },
        ael.Use(ref.component("renderer_main_window")) {
            purpose = "Reuses WindowResizeHandles component currently located under main-window/components."
        },
        ael.Use(ref.component("react_ui_runtime")) {
            purpose = "Render React settings UI."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("renderer_dimension_settings")) {
            reason = "Independent Electron windows must not import sibling settings windows directly."
        },
        ael.Forbid(ref.component("renderer_splash")) {
            reason = "Image settings window must not import splash UI."
        },
    ]
}

impl.Bind(ref.component("renderer_image_settings")) {
    owns = [impl.glob("src/renderer/image-settings/**")]
    code = [impl.symbol("useImageListItemActions", file="src/renderer/image-settings/hooks/useImageListItemActions.ts")]
    verified_by = [
        impl.file("tests/unit/renderer/image-settings/hooks/useImageListItemActions.spec.ts"),
        impl.file("tests/unit/renderer/image-settings/components/ImageList.spec.tsx"),
    ]
}

# ---------------------------------------------------------------------------

ael.Component("renderer_dimension_settings") {
    parent = ref.component("renderer")
    runtime = "electron_renderer"
    title = "Dimension Settings Window UI"
    statement = "Independent window for dimension line unit, resolution factor, and line list settings."
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Use DimensionLine, Unit, and AppConfig window min-size types."
        },
        ael.Use(ref.component("i18n")) {
            purpose = "Initialize i18next and normalize window language."
        },
        ael.Use(ref.component("renderer_ui_lib")) {
            purpose = "Use shared Radix UI controls."
        },
        ael.Use(ref.component("renderer_store")) {
            purpose = "Read and mutate synchronized dimensionLines, unit, and unitFactor."
        },
        ael.Use(ref.component("renderer_services")) {
            purpose = "Load language and coordinate window actions via IIPCService."
        },
        ael.Use(ref.component("renderer_hooks")) {
            purpose = "Run cross-window project data sync hooks."
        },
        ael.Use(ref.component("renderer_main_window")) {
            purpose = "Reuses WindowResizeHandles component currently located under main-window/components."
        },
        ael.Use(ref.component("react_ui_runtime")) {
            purpose = "Render React dimension settings UI."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("renderer_image_settings")) {
            reason = "Independent Electron windows must not import sibling settings windows directly."
        },
        ael.Forbid(ref.component("renderer_splash")) {
            reason = "Dimension settings window must not import splash UI."
        },
    ]
}

impl.Bind(ref.component("renderer_dimension_settings")) {
    owns = [impl.glob("src/renderer/dimension-settings/**")]
    code = [impl.symbol("DimensionLineSettingsPanel", file="src/renderer/dimension-settings/components/DimensionLineSettingsPanel.tsx")]
    verified_by = [impl.file("tests/unit/renderer/dimension-settings/components/DimensionLineSettingsPanel.spec.tsx")]
}

# ---------------------------------------------------------------------------

ael.Component("renderer_splash") {
    parent = ref.component("renderer")
    runtime = "electron_renderer"
    title = "Splash Screen UI"
    statement = "Minimal startup splash screen window isolated from application state and IPC."
    uses = [
        ael.Use(ref.component("react_ui_runtime")) {
            purpose = "Mount minimal React splash view."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("renderer_store")) {
            reason = "Splash screen is a minimal startup shell and must not load the Zustand application store."
        },
        ael.Forbid(ref.component("renderer_services")) {
            reason = "Splash screen must stay decoupled from IPC and sync services."
        },
        ael.Forbid(ref.component("renderer_hooks")) {
            reason = "Splash screen must not pull in cross-window hooks."
        },
        ael.Forbid(ref.component("renderer_main_window")) {
            reason = "Splash screen must not depend on main-window UI."
        },
        ael.Forbid(ref.component("renderer_image_settings")) {
            reason = "Splash screen must not depend on image-settings UI."
        },
        ael.Forbid(ref.component("renderer_dimension_settings")) {
            reason = "Splash screen must not depend on dimension-settings UI."
        },
    ]
}

impl.Bind(ref.component("renderer_splash")) {
    owns = [impl.glob("src/renderer/splash/**")]
    code = [impl.symbol("Splash", file="src/renderer/splash/main.tsx")]
}

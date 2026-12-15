import ael
import ael.ref
import ael.impl

# ===========================================================================
# External runtime / framework boundaries
# ===========================================================================

ael.Component("electron_runtime") {
    external = True
    title = "Electron Runtime"
    statement = "Electron main and preload runtime APIs (BrowserWindow, ipcMain, ipcRenderer, contextBridge, protocol, screen, app)."
}

impl.Bind(ref.component("electron_runtime")) {
    packages = ["electron", "@electron-toolkit/utils"]
}

ael.Component("node_os_apis") {
    external = True
    title = "Node OS and Filesystem APIs"
    statement = "Node.js filesystem and child-process APIs available only in the privileged main process."
}

impl.Bind(ref.component("node_os_apis")) {
    packages = [
        "fs",
        "fs/promises",
        "node:fs",
        "node:fs/promises",
        "child_process",
        "node:child_process",
    ]
}

ael.Component("react_ui_runtime") {
    external = True
    title = "React and Konva UI Runtime"
    statement = "Browser/React/Konva rendering libraries restricted to renderer UI processes."
}

impl.Bind(ref.component("react_ui_runtime")) {
    packages = ["react", "react-dom", "react-dom/client", "react-konva", "konva"]
}

# ===========================================================================
# System-level Requirements & Constraints
# ===========================================================================

ael.Requirement("multi_window_overlay_editing") {
    title = "Multi-window synchronized image overlay editing"
    statement = "Users overlay, transform, filter, and measure multiple images on a transparent desktop canvas while independent settings windows stay synchronized in real time."
}

ael.Requirement("cli_and_scene_automation") {
    title = "CLI startup, Scene Input v1, and running-instance control"
    statement = "External callers launch ImageOverlayTool with .scene.json or startup flags, validate scenes with machine-readable JSON results, and control a running instance via second-instance CLI routing."
}

ael.Requirement("persistent_project_and_config") {
    title = "Persistent project files and application preferences"
    statement = "Projects (.iot) and user settings (window geometry, background color, presets, language) persist across sessions with safe schema normalization and display-bounds clamping."
}

ael.Constraint("electron_sandbox_isolation") {
    category = "security"
    title = "Sandboxed renderer isolation"
    statement = "All renderer BrowserWindows run with contextIsolation=true, nodeIntegration=false, sandbox=true, and webSecurity=true; privileged OS operations cross only the typed preload contextBridge."
    scope = [ref.component("main"), ref.component("preload"), ref.component("renderer")]
}

ael.Constraint("local_file_custom_protocol") {
    category = "security"
    title = "Local image loading via restricted local-file:// protocol"
    statement = "Because webSecurity=true blocks direct file:// reads from renderers, local images are served exclusively through the main-process local-file:// protocol with GET-only and image-extension allowlist checks."
    scope = [ref.component("main_ipc"), ref.component("shared")]
}

# ===========================================================================
# Cross-process Interfaces
# ===========================================================================

ael.Interface("ipc_electron_api") {
    mechanism = "api"
    title = "Typed Electron IPC API (window.electronAPI)"
    statement = "Request/response InvokeContract and pub/sub EventContract surface bridging main IPC handlers, preload contextBridge, and renderer IIPCService."
    compatibility = "Internal cross-process contract; main handlers, preload bridge, and renderer IIPCService must stay aligned via src/shared/ipc."
    preserves = [ref.invariant("sandboxed_renderer_isolation")]
}

impl.Bind(ref.interface("ipc_electron_api")) {
    code = [
        impl.symbol("defineInvokeContract", file="src/shared/ipc/contract.ts"),
        impl.symbol("defineEventContract", file="src/shared/ipc/contract.ts"),
        impl.symbol("invokeByContract", file="src/shared/ipc/contract.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/preload/index.spec.ts"),
        impl.file("tests/unit/renderer/services/ipcContract.spec.ts"),
        impl.file("tests/unit/renderer/services/ipcService.spec.ts"),
    ]
}

ael.Interface("local_file_protocol") {
    mechanism = "wire"
    title = "local-file:// Custom Resource Protocol"
    statement = "Privileged Electron protocol serving local image files to the sandboxed renderer without disabling webSecurity."
    compatibility = "local-file:///abs/path on POSIX and local-file://C:/path on Windows; GET only; image extension allowlist."
    preserves = [ref.invariant("local_file_protocol_image_only_get")]
}

impl.Bind(ref.interface("local_file_protocol")) {
    code = [
        impl.symbol("registerLocalResourceProtocol", file="src/main/ipc/protocol.ts"),
        impl.symbol("setupProtocolHandler", file="src/main/ipc/protocol.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/ipc/protocol.spec.ts"),
        impl.file("tests/unit/shared/utils/localFileUrl.spec.ts"),
    ]
}

ael.Interface("scene_input_v1") {
    mechanism = "format"
    title = "Scene Input v1 (.scene.json)"
    statement = "Versioned JSON startup scene schema (version 1.0.0) supporting window flags, canvas state, image path aliases, images, and dimension lines."
    compatibility = "Strict version 1.0.0; unsupported versions or invalid paths abort scene loading and fall back to normal startup."
    preserves = [
        ref.invariant("scene_click_through_requires_always_on_top"),
        ref.invariant("scene_fallback_on_invalid_input"),
    ]
}

impl.Bind(ref.interface("scene_input_v1")) {
    code = [
        impl.symbol("parseSceneFile", file="src/main/repositories/sceneSchema.ts"),
        impl.symbol("loadResolvedSceneFileFromPath", file="src/main/repositories/sceneLoader.ts"),
        impl.symbol("resolveLaunchIntentFromScene", file="src/main/repositories/launchIntent.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/repositories/sceneSchema.spec.ts"),
        impl.file("tests/integration/main/sceneLaunchIntent.int-test.ts"),
    ]
}

ael.Interface("project_file_format") {
    mechanism = "format"
    title = "Project File Format (.iot)"
    statement = "Versioned JSON project persistence schema validated and migrated before loading into renderer state."
    compatibility = "Validated via parseAndMigrateProjectFile with explicit supported version checks."
}

impl.Bind(ref.interface("project_file_format")) {
    code = [
        impl.symbol("parseAndMigrateProjectFile", file="src/main/repositories/projectSchema.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/repositories/projectSchema.spec.ts"),
        impl.file("tests/integration/main/projectPersistence.int-test.ts"),
    ]
}

ael.Interface("cli_result_contract_v1") {
    mechanism = "wire"
    title = "CLI Result Contract v1"
    statement = "Machine-readable JSON result envelope ({ok, code, message, warnings, data}) and standardized exit codes (0, 2, 3, 4) for CLI commands."
    compatibility = "v1 envelope and exit code mapping per docs/specs/cli-result-contract-v1.md."
}

impl.Bind(ref.interface("cli_result_contract_v1")) {
    code = [
        impl.symbol("createCliSuccessResult", file="src/main/bootstrap/cliResult.ts"),
        impl.symbol("createCliErrorResult", file="src/main/bootstrap/cliResult.ts"),
        impl.symbol("stringifyCliJsonResult", file="src/main/bootstrap/cliResult.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/main/bootstrap/cliResult.spec.ts"),
        impl.file("tests/unit/main/bootstrap/controlCommandResult.spec.ts"),
    ]
}

# ===========================================================================
# Cross-cutting Security & Architectural Invariants and Decisions
# ===========================================================================

ael.Invariant("sandboxed_renderer_isolation") {
    category = "security"
    title = "Renderer remains sandboxed and reaches OS only via preload IPC"
    statement = "BrowserWindows enforce contextIsolation=true, nodeIntegration=false, sandbox=true, webSecurity=true, and preload exposes only the whitelisted window.electronAPI bridge."
    scope = [ref.component("main_windows"), ref.component("preload"), ref.component("renderer")]
}

impl.Bind(ref.invariant("sandboxed_renderer_isolation")) {
    verified_by = [
        impl.file("tests/unit/main/windows/windowManager.spec.ts"),
        impl.file("tests/unit/preload/index.spec.ts"),
    ]
}

ael.Decision("typed_ipc_via_shared_contracts") {
    title = "Centralize IPC channels and payload contracts in src/shared/ipc"
    statement = "Main IPC handlers, preload contextBridge wrappers, and renderer IIPCService all import shared InvokeContract/EventContract definitions from src/shared/ipc."
    rationale = "Keeping channel names and payload types in a runtime-agnostic shared module prevents drift across the main/preload/renderer process boundary and allows unit testing renderers with MockIPCService."
    governs = [
        ref.component("shared"),
        ref.component("preload"),
        ref.component("main_ipc"),
        ref.component("renderer_services"),
    ]
    rejected_alternatives = {
        direct_window_electron_api_in_components = "Calling window.electronAPI directly from React components couples UI logic to Electron globals and makes unit testing brittle."
        node_integration_in_renderer = "Enabling nodeIntegration in renderers bypasses Electron sandboxing and violates desktop security isolation."
    }
}

ael.Decision("custom_local_file_protocol_with_allowlist") {
    title = "Serve local images through allowlisted local-file:// protocol"
    statement = "Register a privileged local-file:// protocol restricted to GET requests and image file extensions rather than disabling webSecurity."
    rationale = "Preserves BrowserWindow webSecurity=true while allowing Konva/HTML images to display user-selected local image files."
    governs = [ref.component("main_ipc"), ref.interface("local_file_protocol")]
    rejected_alternatives = {
        disable_web_security = "Setting webSecurity=false exposes the renderer to arbitrary local file and cross-origin reads."
    }
}

# ===========================================================================
# Cross-process Shared Contracts & Localization
# ===========================================================================

ael.Component("shared") {
    runtime = "runtime_agnostic_ts"
    title = "Shared Contracts and Domain Types"
    statement = "Pure cross-process IPC channel/contract definitions, domain types, constants, and local-file URL helpers shared by main, preload, and renderer."
    forbids = [
        ael.Forbid(ref.component("main")) {
            per = [ref.decision("typed_ipc_via_shared_contracts")]
            reason = "Shared contracts must remain runtime-agnostic and never depend on Electron main-process modules."
        },
        ael.Forbid(ref.component("preload")) {
            per = [ref.decision("typed_ipc_via_shared_contracts")]
            reason = "Shared contracts are consumed by preload, never vice versa."
        },
        ael.Forbid(ref.component("renderer")) {
            per = [ref.decision("typed_ipc_via_shared_contracts")]
            reason = "Shared contracts must remain independent of browser/React renderer code."
        },
        ael.Forbid(ref.component("i18n")) {
            reason = "Shared domain types and IPC contracts must not depend on localization libraries."
        },
        ael.Forbid(ref.component("electron_runtime")) {
            per = [ref.decision("typed_ipc_via_shared_contracts")]
            reason = "Shared contracts must stay pure TypeScript free of Electron runtime imports."
        },
        ael.Forbid(ref.component("node_os_apis")) {
            per = [ref.decision("typed_ipc_via_shared_contracts")]
            reason = "Shared code is imported by sandboxed renderers and must never pull in Node filesystem or child_process APIs."
        },
        ael.Forbid(ref.component("react_ui_runtime")) {
            per = [ref.decision("typed_ipc_via_shared_contracts")]
            reason = "Shared code is imported by main and preload and must never depend on React or Konva."
        },
    ]
}

impl.Bind(ref.component("shared")) {
    owns = [impl.glob("src/shared/**")]
    code = [
        impl.symbol("defineInvokeContract", file="src/shared/ipc/contract.ts"),
        impl.symbol("defineEventContract", file="src/shared/ipc/contract.ts"),
    ]
    verified_by = [
        impl.file("tests/unit/shared/constants/imageFormats.spec.ts"),
        impl.file("tests/unit/shared/utils/localFileUrl.spec.ts"),
    ]
}

ael.Component("i18n") {
    runtime = "shared_i18n"
    title = "Internationalization Resources"
    statement = "Translation catalogs (en, ja, zh), supported language normalization, renderer i18next setup, and main-process translator."
    forbids = [
        ael.Forbid(ref.component("main")) {
            reason = "Localization resources are shared across processes and must not depend on main-process modules."
        },
        ael.Forbid(ref.component("preload")) {
            reason = "Localization resources must not depend on preload scripts."
        },
        ael.Forbid(ref.component("renderer")) {
            reason = "Localization resources are imported by main and renderer and must not depend on renderer application modules."
        },
        ael.Forbid(ref.component("electron_runtime")) {
            reason = "Localization resources must stay independent of Electron runtime APIs."
        },
        ael.Forbid(ref.component("node_os_apis")) {
            reason = "Localization resources are bundled into the renderer and must not import Node OS APIs."
        },
    ]
}

impl.Bind(ref.component("i18n")) {
    owns = [impl.glob("src/i18n/**")]
    code = [impl.symbol("normalizeLanguage", file="src/i18n/languages.ts")]
    verified_by = [
        impl.file("tests/unit/i18n/languages.spec.ts"),
        impl.file("tests/unit/i18n/mainI18n.spec.ts"),
        impl.file("tests/unit/i18n/translationConsistency.spec.ts"),
    ]
}

# ===========================================================================
# Electron Preload Bridge
# ===========================================================================

ael.Component("preload") {
    runtime = "electron_preload"
    title = "Preload Context Bridge"
    statement = "Sandboxed preload script exposing the typed window.electronAPI bridge over Electron contextBridge."
    implements = [ref.interface("ipc_electron_api")]
    preserves = [ref.invariant("sandboxed_renderer_isolation")]
    uses = [
        ael.Use(ref.component("shared")) {
            purpose = "Import typed IPC channel and contract definitions."
        },
        ael.Use(ref.component("electron_runtime")) {
            purpose = "Expose window.electronAPI via contextBridge and forward calls over ipcRenderer."
        },
    ]
    forbids = [
        ael.Forbid(ref.component("main")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Preload runs in renderer preload context and must share only src/shared contracts, never main-process modules."
        },
        ael.Forbid(ref.component("renderer")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Preload exposes APIs upward to renderer and must not import React renderer UI modules."
        },
        ael.Forbid(ref.component("node_os_apis")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Sandboxed preload must stay a thin IPC bridge without direct filesystem or child_process access."
        },
        ael.Forbid(ref.component("react_ui_runtime")) {
            reason = "Preload is a non-UI bridge and must not import React or Konva."
        },
    ]
}

ael.Operation(ref.component("preload"), "invoke_ipc_contract") {
    interface = ref.interface("ipc_electron_api")
    title = "Invoke typed IPC contract from preload"
    statement = "Dispatches a typed request/response IPC call from the preload bridge to ipcRenderer.invoke."
    preserves = [ref.invariant("sandboxed_renderer_isolation")]
}

impl.Bind(ref.component("preload")) {
    owns = [impl.glob("src/preload/**")]
    code = [impl.file("src/preload/index.ts")]
    verified_by = [impl.file("tests/unit/preload/index.spec.ts")]
}

impl.Bind(ref.component("preload").operation("invoke_ipc_contract")) {
    code = [
        impl.symbol("invokeIpcContract", file="src/preload/ipc/client.ts"),
        impl.symbol("onIpcEventContract", file="src/preload/ipc/client.ts"),
    ]
    verified_by = [impl.file("tests/unit/preload/index.spec.ts")]
}

# ===========================================================================
# Parent Container Components: Main Process & Renderer Process
# ===========================================================================

ael.Component("main") {
    runtime = "electron_main"
    title = "Electron Main Process"
    statement = "Privileged Electron main process managing app bootstrap, CLI routing, IPC handlers, custom protocols, windows, domain services, and persistence."
    satisfies = [
        ref.requirement("cli_and_scene_automation"),
        ref.requirement("persistent_project_and_config"),
    ]
    forbids = [
        ael.Forbid(ref.component("renderer")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Main process runs in Node/Electron and must never import browser/React renderer code."
        },
        ael.Forbid(ref.component("preload")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Main process communicates with preload via Electron IPC and shared contracts, never direct imports."
        },
        ael.Forbid(ref.component("react_ui_runtime")) {
            reason = "Main process is headless Node/Electron and must not import React or Konva."
        },
    ]
}

ael.Component("renderer") {
    runtime = "electron_renderer"
    title = "Electron Renderer Process"
    statement = "Sandboxed React/Konva UI process across main canvas, image settings, dimension settings, and splash windows."
    satisfies = [ref.requirement("multi_window_overlay_editing")]
    preserves = [ref.invariant("sandboxed_renderer_isolation")]
    forbids = [
        ael.Forbid(ref.component("main")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Sandboxed renderer must never import privileged main-process modules directly; communicate via IPC."
        },
        ael.Forbid(ref.component("preload")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Renderer must access IPC through window.electronAPI / renderer_services, not direct preload imports."
        },
        ael.Forbid(ref.component("electron_runtime")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Renderer runs with nodeIntegration=false and sandbox=true; importing electron directly breaks isolation and runtime execution."
        },
        ael.Forbid(ref.component("node_os_apis")) {
            per = [ref.constraint("electron_sandbox_isolation")]
            reason = "Sandboxed renderer cannot access Node filesystem or child_process APIs; delegate OS I/O to main via IPC."
        },
    ]
}

# ===========================================================================
# Key Multi-Component Flows
# ===========================================================================

ael.Flow("scene_startup_launch_flow") {
    mode = "pipeline"
    title = "CLI / Scene startup launch flow"
    trigger = "Process starts with CLI arguments or a .scene.json file path."
    satisfies = [ref.requirement("cli_and_scene_automation")]
    preserves = [
        ref.invariant("scene_click_through_requires_always_on_top"),
        ref.invariant("scene_fallback_on_invalid_input"),
    ]
    statement = "Routes startup CLI arguments, loads and validates Scene Input v1, resolves launch intent constraints, and creates the main window."
    steps = [
        ael.Step(ref.component("main_bootstrap").operation("resolve_startup_launch_plan")) {
            action = "Parse startup CLI args and resolve target file or .scene.json path."
        },
        ael.Step(ref.component("main_repositories").operation("load_and_resolve_scene")) {
            action = "Parse strict v1.0.0 scene JSON, resolve aliases/paths, and enforce clickThrough requires alwaysOnTop."
        },
        ael.Step(ref.component("main_windows").operation("create_main_window")) {
            action = "Create sandboxed main BrowserWindow clamped into visible display workArea and apply launch intent."
        },
    ]
}

ael.Flow("cross_window_state_sync_flow") {
    mode = "reconcile"
    title = "Cross-window project state synchronization flow"
    trigger = "Local user edits imageSets, dimensionLines, unit, or selection in main or settings window."
    satisfies = [ref.requirement("multi_window_overlay_editing")]
    preserves = [ref.invariant("system_mutation_excludes_undo_history")]
    statement = "Broadcasts local Zustand state deltas through renderer_services and preload IPC so main and sibling settings windows stay synchronized without undo-history loops."
    steps = [
        ael.Step(ref.component("renderer_services").operation("broadcast_project_sync")) {
            action = "Compare current AppState snapshot and emit only local-origin changes via IIPCService."
        },
        ael.Step(ref.component("preload").operation("invoke_ipc_contract")) {
            action = "Forward typed IPC sync calls across contextBridge to main process."
        },
        ael.Step(ref.component("renderer_store").operation("run_system_mutation")) {
            action = "Apply remote updates in sibling windows with Zundo undo recording paused."
        },
    ]
}

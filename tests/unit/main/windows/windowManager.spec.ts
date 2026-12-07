import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const {
    mockIs,
    mockPlatform,
    appMock,
    shellMock,
    dialogMock,
    screenMock,
    browserWindowState,
} =
    vi.hoisted(() => {
        const mockIs = {
            dev: false,
        };
        const mockPlatform = {
            isMacOS: false,
            isWindows: true,
            isLinux: false,
        };

        const appMock = {
            quit: vi.fn(),
            on: vi.fn(),
            whenReady: vi.fn().mockResolvedValue(undefined),
            isPackaged: false,
            commandLine: {
                appendSwitch: vi.fn(),
            },
            requestSingleInstanceLock: vi.fn().mockReturnValue(true),
        };

        const shellMock = {
            openExternal: vi.fn(),
        };

        const dialogMock = {
            showOpenDialog: vi.fn(),
            showMessageBoxSync: vi.fn().mockReturnValue(1),
        };

        const primaryDisplay = {
            workArea: { x: 0, y: 0, width: 1920, height: 1080 },
            workAreaSize: { width: 1920, height: 1080 },
        };

        const screenMock = {
            getPrimaryDisplay: vi.fn(() => primaryDisplay),
            getAllDisplays: vi.fn(() => [primaryDisplay]),
        };

        const windows: MockWindow[] = [];
        const windowOptionsHistory: unknown[] = [];

        const createMockWindow = (options?: unknown) => {
            const listeners: Record<string, Listener[]> = {};
            const webContentsListeners: Record<string, Listener[]> = {};
            let isVisible = true;
            let isDestroyed = false;

            const on = vi.fn((event: string, handler: Listener) => {
                if (!listeners[event]) listeners[event] = [];
                listeners[event].push(handler);
            });
            const webContentsOn = vi.fn((event: string, handler: Listener) => {
                if (!webContentsListeners[event]) {
                    webContentsListeners[event] = [];
                }
                webContentsListeners[event].push(handler);
            });
            const emitWebContents = (event: string, ...args: unknown[]) => {
                [...(webContentsListeners[event] ?? [])].forEach((h) =>
                    h(...args)
                );
            };
            const off = (event: string, handler: Listener) => {
                listeners[event] = (listeners[event] ?? []).filter(
                    (h) => h !== handler
                );
            };
            const once = vi.fn((event: string, handler: Listener) => {
                const wrapped: Listener = (...args: unknown[]) => {
                    off(event, wrapped);
                    handler(...args);
                };
                on(event, wrapped);
            });
            const emit = (event: string, ...args: unknown[]) => {
                [...(listeners[event] ?? [])].forEach((h) => h(...args));
            };

            const windowMock: MockWindow = {
                isDestroyed: vi.fn(() => isDestroyed),
                isVisible: vi.fn(() => isVisible),
                webContents: {
                    send: vi.fn(),
                    id: windows.length + 1,
                    setWindowOpenHandler: vi.fn(),
                    on: webContentsOn,
                    openDevTools: vi.fn(),
                    __emit: emitWebContents,
                },
                on,
                once,
                loadURL: vi.fn(),
                loadFile: vi.fn(),
                getPosition: vi.fn<() => [number, number]>(() => [100, 200]),
                setPosition: vi.fn<(x: number, y: number) => void>(),
                getSize: vi.fn<() => [number, number]>(() => [800, 600]),
                isMaximized: vi.fn(() => false),
                maximize: vi.fn(),
                setResizable: vi.fn(),
                getNormalBounds: vi.fn(() => ({
                    x: 100,
                    y: 200,
                    width: 800,
                    height: 600,
                })),
                show: vi.fn(() => {
                    isVisible = true;
                    emit("show");
                }),
                hide: vi.fn(() => {
                    isVisible = false;
                }),
                focus: vi.fn(),
                close: vi.fn(() => {
                    const closeEvent = { preventDefault: vi.fn() };
                    emit("close", closeEvent);
                    if (closeEvent.preventDefault.mock.calls.length === 0) {
                        isDestroyed = true;
                        emit("closed");
                    }
                }),
                destroy: vi.fn(() => {
                    isDestroyed = true;
                }),
                __emit: emit,
                __constructorOptions: options,
                __setVisible: (value: boolean) => {
                    isVisible = value;
                },
                __setDestroyed: (value: boolean) => {
                    isDestroyed = value;
                },
                __resetListeners: () => {
                    Object.keys(listeners).forEach((event) => {
                        delete listeners[event];
                    });
                },
            };

            return windowMock;
        };

        const resetWindows = () => {
            windows.splice(0, windows.length);
            windowOptionsHistory.splice(0, windowOptionsHistory.length);
        };

        return {
            mockIs,
            mockPlatform,
            appMock,
            shellMock,
            dialogMock,
            screenMock,
            browserWindowState: {
                windows,
                createMockWindow,
                resetWindows,
                windowOptionsHistory,
            },
        };
    });

vi.mock("electron", () => {
    class MockBrowserWindow {
        constructor(options?: unknown) {
            const win = browserWindowState.createMockWindow(options);
            browserWindowState.windows.push(win);
            browserWindowState.windowOptionsHistory.push(options);
            return win;
        }
        static fromWebContents() {
            return browserWindowState.windows[0] ?? null;
        }
    }

    return {
        BrowserWindow: MockBrowserWindow,
        app: appMock,
        shell: shellMock,
        screen: screenMock,
        globalShortcut: {
            register: vi.fn(),
            unregisterAll: vi.fn(),
        },
        ipcMain: {
            handle: vi.fn(),
        },
        Menu: {
            setApplicationMenu: vi.fn(),
        },
        dialog: dialogMock,
    };
});

vi.mock("@electron-toolkit/utils", () => ({
    is: mockIs,
    platform: mockPlatform,
}));
vi.mock("@/i18n/mainI18n", () => ({
    tUnsavedChanges: (key: string) => key,
}));

import { WindowManager } from "@/main/windows/windowManager";
import { IWindowRepository } from "@/main/repositories/WindowRepository";
import type { IWindowShortcutManager } from "@/main/windows/windowShortcutManager";
import { DEFAULT_WINDOW_COLOR_PRESETS } from "@/shared/types/AppConfig";
import type { AppControlCommand } from "@/shared/types/AppControlCommand";
import type { LaunchIntent } from "@/shared/types/LaunchIntent";
import type { BrowserWindow as ElectronBrowserWindow } from "electron";

type Listener = (...args: unknown[]) => void;
type MockWindow = {
    isDestroyed: () => boolean;
    isVisible: () => boolean;
    webContents: {
        send: (...args: unknown[]) => void;
        id: number;
        setWindowOpenHandler: (
            handler: (details: { url: string }) => { action: "allow" | "deny" }
        ) => void;
        on: (event: string, handler: Listener) => void;
        openDevTools: (options?: { mode: "detach" }) => void;
        __emit: (event: string, ...args: unknown[]) => void;
    };
    on: (event: string, handler: Listener) => void;
    once: (event: string, handler: Listener) => void;
    loadURL: (url: string) => void;
    loadFile: (filePath: string) => void;
    getPosition: () => [number, number];
    setPosition: (x: number, y: number) => void;
    getSize: () => [number, number];
    isMaximized: () => boolean;
    maximize: () => void;
    setResizable: (value: boolean) => void;
    getNormalBounds: () => {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    show: () => void;
    hide: () => void;
    focus: () => void;
    close: () => void;
    destroy: () => void;
    __emit: (event: string, ...args: unknown[]) => void;
    __constructorOptions: unknown;
    __setVisible: (value: boolean) => void;
    __setDestroyed: (value: boolean) => void;
    __resetListeners: () => void;
};

const requireWindow = (window: unknown, label: string): MockWindow => {
    if (!window) {
        throw new Error(`${label} should be created`);
    }
    return window as MockWindow;
};

const asBrowserWindow = (window: MockWindow): ElectronBrowserWindow =>
    window as unknown as ElectronBrowserWindow;

describe("WindowManager", () => {
    let windowManager: WindowManager;
    let mockWindowRepository: IWindowRepository;

    beforeEach(() => {
        vi.clearAllMocks();
        browserWindowState.resetWindows();
        mockIs.dev = false;
        mockPlatform.isMacOS = false;
        mockPlatform.isWindows = true;
        mockPlatform.isLinux = false;
        appMock.isPackaged = false;
        delete process.env["ELECTRON_RENDERER_URL"];

        mockWindowRepository = {
            loadWindowColor: vi.fn(),
            saveWindowColor: vi.fn(),
            loadWindowColorPresets: vi
                .fn()
                .mockReturnValue([...DEFAULT_WINDOW_COLOR_PRESETS]),
            saveWindowColorPresets: vi.fn(),
            getWindowPositionAndSize: vi.fn().mockReturnValue({
                pos: { x: 0, y: 0 },
                size: { width: 800, height: 600 },
                isMaximized: false,
            }),
            saveWindowPositionAndSize: vi.fn(),
            getImageSettingsWindowPositionAndSize: vi.fn().mockReturnValue({
                pos: { x: 0, y: 0 },
                size: { width: 300, height: 400 },
            }),
            saveImageSettingsWindowPositionAndSize: vi.fn(),
            getDimensionSettingsWindowPositionAndSize: vi.fn().mockReturnValue({
                pos: { x: 40, y: 40 },
                size: { width: 460, height: 560 },
            }),
            saveDimensionSettingsWindowPositionAndSize: vi.fn(),
        };
        windowManager = new WindowManager(mockWindowRepository);
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("creates windows with resize-friendly options on Windows", () => {
        windowManager.createMainWindow();
        windowManager.createImageSettingsWindow();

        const mainOptions = browserWindowState.windowOptionsHistory[0] as Record<
            string,
            unknown
        >;
        const settingsOptions = browserWindowState.windowOptionsHistory[1] as Record<
            string,
            unknown
        >;

        expect(mainOptions.frame).toBe(false);
        expect(mainOptions.transparent).toBe(true);
        expect(mainOptions.resizable).toBe(true);
        expect(mainOptions.thickFrame).toBe(true);
        expect(
            (mainOptions.webPreferences as Record<string, unknown>).sandbox
        ).toBe(true);
        expect(mainOptions).not.toHaveProperty("titleBarStyle");

        expect(settingsOptions.frame).toBe(false);
        expect(settingsOptions.transparent).toBe(true);
        expect(settingsOptions.resizable).toBe(true);
        expect(settingsOptions.minWidth).toBe(400);
        expect(settingsOptions.minHeight).toBe(500);
        expect(settingsOptions.thickFrame).toBe(true);
        expect(
            (settingsOptions.webPreferences as Record<string, unknown>).sandbox
        ).toBe(true);
        expect(settingsOptions).not.toHaveProperty("titleBarStyle");
    });

    it("creates windows with macOS title bar style and without Windows thick frame", () => {
        mockPlatform.isMacOS = true;
        mockPlatform.isWindows = false;

        windowManager.createMainWindow();
        windowManager.createImageSettingsWindow();
        windowManager.createDimensionSettingsWindow();

        const mainOptions = browserWindowState.windowOptionsHistory[0] as Record<
            string,
            unknown
        >;
        const imageOptions = browserWindowState.windowOptionsHistory[1] as Record<
            string,
            unknown
        >;
        const dimensionOptions =
            browserWindowState.windowOptionsHistory[2] as Record<string, unknown>;

        expect(mainOptions.titleBarStyle).toBe("hidden");
        expect(mainOptions).not.toHaveProperty("thickFrame");
        expect(imageOptions.titleBarStyle).toBe("hidden");
        expect(imageOptions).not.toHaveProperty("thickFrame");
        expect(dimensionOptions.titleBarStyle).toBe("hidden");
        expect(dimensionOptions).not.toHaveProperty("thickFrame");
    });

    it("openFile sends IPC message if window exists and visible", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        windowManager.openFile("test.png");

        expect(mainWindow.webContents.send).toHaveBeenCalledWith("file:open", {
            filePath: "test.png",
            ext: ".png",
        });
    });

    it("applyLaunchIntent sends IPC message if window exists and visible", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        const launchIntent: LaunchIntent = {
            window: {
                alwaysOnTop: true,
                clickThrough: true,
            },
            images: [],
        };

        windowManager.applyLaunchIntent(launchIntent);

        expect(mainWindow.webContents.send).toHaveBeenCalledWith(
            "launchIntent:apply",
            launchIntent
        );
    });

    it("applyAppControlCommand sends IPC message if window exists and visible", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        const command: AppControlCommand = {
            kind: "set-opacity",
            opacity: 0.5,
        };

        windowManager.applyAppControlCommand(command);

        expect(mainWindow.webContents.send).toHaveBeenCalledWith(
            "appControlCommand:apply",
            command
        );
    });

    it("openFile pends file if window not ready, and sends it when ready", () => {
        windowManager.openFile("test.png");
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");

        mainWindow.__emit("ready-to-show");

        expect(mainWindow.show).toHaveBeenCalled();
        expect(mainWindow.webContents.send).toHaveBeenCalledWith("file:open", {
            filePath: "test.png",
            ext: ".png",
        });
    });

    it("applyLaunchIntent pends intent if window not ready and sends it when ready", () => {
        const launchIntent: LaunchIntent = {
            images: [
                {
                    path: "C:/tmp/sample.png",
                },
            ],
        };

        windowManager.applyLaunchIntent(launchIntent);
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");

        mainWindow.__emit("ready-to-show");

        expect(mainWindow.show).toHaveBeenCalled();
        expect(mainWindow.webContents.send).toHaveBeenCalledWith(
            "launchIntent:apply",
            launchIntent
        );
    });

    it("applyAppControlCommand pends command if window not ready and sends it when ready", () => {
        const command: AppControlCommand = {
            kind: "add-image",
            imagePath: "C:/tmp/sample.png",
            opacity: 0.8,
        };

        windowManager.applyAppControlCommand(command);
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");

        mainWindow.__emit("ready-to-show");

        expect(mainWindow.show).toHaveBeenCalled();
        expect(mainWindow.webContents.send).toHaveBeenCalledWith(
            "appControlCommand:apply",
            command
        );
    });

    it("openFile pends file if window exists but hidden, and sends it when shown", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        mainWindow.__setVisible(false);

        windowManager.openFile("hidden.png");
        expect(mainWindow.webContents.send).not.toHaveBeenCalledWith("file:open", {
            filePath: "hidden.png",
            ext: ".png",
        });

        mainWindow.__setVisible(true);
        mainWindow.__emit("show");

        expect(mainWindow.webContents.send).toHaveBeenCalledWith("file:open", {
            filePath: "hidden.png",
            ext: ".png",
        });
    });

    it("registers deny-by-default window open handler and will-navigate guard for main window", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        const setWindowOpenHandler = vi.mocked(
            mainWindow.webContents.setWindowOpenHandler
        );
        expect(setWindowOpenHandler).toHaveBeenCalledWith(expect.any(Function));
        const [handler] = setWindowOpenHandler.mock.lastCall ?? [];
        if (typeof handler !== "function") {
            throw new Error("window open handler should be registered");
        }

        expect(handler({ url: "https://example.com" })).toEqual({ action: "deny" });
        expect(shellMock.openExternal).toHaveBeenCalledWith("https://example.com");

        shellMock.openExternal.mockClear();
        expect(handler({ url: "file:///tmp/a.txt" })).toEqual({ action: "deny" });
        expect(handler({ url: "javascript:alert(1)" })).toEqual({ action: "deny" });
        expect(handler({ url: "about:blank" })).toEqual({ action: "deny" });
        expect(shellMock.openExternal).not.toHaveBeenCalled();

        const blockedNavEvent = { preventDefault: vi.fn() };
        mainWindow.webContents.__emit(
            "will-navigate",
            blockedNavEvent,
            "https://evil.example.com"
        );
        expect(blockedNavEvent.preventDefault).toHaveBeenCalledTimes(1);

        const blockedFileEvent = { preventDefault: vi.fn() };
        mainWindow.webContents.__emit(
            "will-navigate",
            blockedFileEvent,
            "file:///etc/passwd"
        );
        expect(blockedFileEvent.preventDefault).toHaveBeenCalledTimes(1);
    });

    it("registers deny-all window open handler and will-navigate guards on splash and settings windows", async () => {
        const launchPromise = windowManager.launchMainWindow();
        const splashWindow = requireWindow(browserWindowState.windows[0], "splash window");
        splashWindow.__emit("ready-to-show");
        await launchPromise;

        const imageSettingsWindow = requireWindow(
            windowManager.createImageSettingsWindow(),
            "image settings window"
        );
        const dimensionSettingsWindow = requireWindow(
            windowManager.createDimensionSettingsWindow(),
            "dimension settings window"
        );

        for (const win of [
            splashWindow,
            imageSettingsWindow,
            dimensionSettingsWindow,
        ]) {
            const setWindowOpenHandler = vi.mocked(
                win.webContents.setWindowOpenHandler
            );
            expect(setWindowOpenHandler).toHaveBeenCalledWith(expect.any(Function));
            const [handler] = setWindowOpenHandler.mock.lastCall ?? [];
            if (typeof handler !== "function") {
                throw new Error("window open handler should be registered");
            }

            expect(handler({ url: "https://example.com" })).toEqual({ action: "deny" });
            expect(handler({ url: "file:///tmp/evil.html" })).toEqual({ action: "deny" });
            expect(shellMock.openExternal).not.toHaveBeenCalled();

            const navEvent = { preventDefault: vi.fn() };
            win.webContents.__emit(
                "will-navigate",
                navEvent,
                "https://evil.example.com"
            );
            expect(navEvent.preventDefault).toHaveBeenCalledTimes(1);
        }
    });

    it("allows same-route reload on will-navigate in dev mode and blocks other origins", () => {
        mockIs.dev = true;
        process.env["ELECTRON_RENDERER_URL"] = "http://localhost:5173";

        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");

        const allowedEvent = { preventDefault: vi.fn() };
        mainWindow.webContents.__emit(
            "will-navigate",
            allowedEvent,
            "http://localhost:5173/main-window/"
        );
        expect(allowedEvent.preventDefault).not.toHaveBeenCalled();

        const blockedOriginEvent = { preventDefault: vi.fn() };
        mainWindow.webContents.__emit(
            "will-navigate",
            blockedOriginEvent,
            "http://evil.example.com/main-window/"
        );
        expect(blockedOriginEvent.preventDefault).toHaveBeenCalledTimes(1);
    });

    it("toggles image settings window visibility and persists bounds when hidden", () => {
        expect(windowManager.toggleImageSettingsWindow()).toBe(true);
        const settingsWindow = requireWindow(windowManager.getImageSettingsWindow(), "image settings window");
        settingsWindow.__setVisible(true);

        expect(windowManager.toggleImageSettingsWindow()).toBe(false);
        expect(settingsWindow.hide).toHaveBeenCalledTimes(1);
        expect(
            mockWindowRepository.saveImageSettingsWindowPositionAndSize
        ).toHaveBeenCalledWith([100, 200], [800, 600]);

        settingsWindow.__setVisible(false);
        expect(windowManager.toggleImageSettingsWindow()).toBe(true);
        expect(settingsWindow.show).toHaveBeenCalled();
        expect(settingsWindow.focus).toHaveBeenCalled();
    });

    it("toggles dimension settings window visibility and persists bounds when hidden", () => {
        expect(windowManager.toggleDimensionSettingsWindow()).toBe(true);
        const settingsWindow = requireWindow(windowManager.getDimensionSettingsWindow(), "dimension settings window");
        settingsWindow.__setVisible(true);

        expect(windowManager.toggleDimensionSettingsWindow()).toBe(false);
        expect(settingsWindow.hide).toHaveBeenCalledTimes(1);
        expect(
            mockWindowRepository.saveDimensionSettingsWindowPositionAndSize
        ).toHaveBeenCalledWith([100, 200], [800, 600]);
        expect(settingsWindow.webContents.send).toHaveBeenCalledWith(
            "interactionMode:updated",
            "default"
        );

        settingsWindow.__setVisible(false);
        expect(windowManager.toggleDimensionSettingsWindow()).toBe(true);
        expect(settingsWindow.show).toHaveBeenCalled();
        expect(settingsWindow.focus).toHaveBeenCalled();
    });

    it("prevents image settings close while app is running", () => {
        windowManager.createMainWindow();
        windowManager.createImageSettingsWindow();
        const settingsWindow = requireWindow(windowManager.getImageSettingsWindow(), "image settings window");
        const event = { preventDefault: vi.fn() };

        settingsWindow.__emit("close", event);

        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(settingsWindow.hide).toHaveBeenCalledTimes(1);
    });

    it("prevents dimension settings close while app is running and resets interaction mode", () => {
        windowManager.createMainWindow();
        windowManager.createDimensionSettingsWindow();
        const settingsWindow = requireWindow(windowManager.getDimensionSettingsWindow(), "dimension settings window");
        const event = { preventDefault: vi.fn() };

        settingsWindow.__emit("close", event);

        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(settingsWindow.hide).toHaveBeenCalledTimes(1);
        expect(settingsWindow.webContents.send).toHaveBeenCalledWith(
            "interactionMode:updated",
            "default"
        );
    });

    it("allows image settings close during app quit", () => {
        windowManager.createMainWindow();
        windowManager.createImageSettingsWindow();
        windowManager.willQuit();
        const settingsWindow = requireWindow(windowManager.getImageSettingsWindow(), "image settings window");
        const event = { preventDefault: vi.fn() };

        settingsWindow.__emit("close", event);

        expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it("closes all windows and destroys image settings window", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        windowManager.createImageSettingsWindow();
        const settingsWindow = requireWindow(windowManager.getImageSettingsWindow(), "image settings window");

        windowManager.closeAllWindows();

        expect(settingsWindow.destroy).toHaveBeenCalledTimes(1);
        expect(mainWindow.close).toHaveBeenCalledTimes(1);
    });

    it("closes all windows and destroys dimension settings window", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        windowManager.createDimensionSettingsWindow();
        const dimensionWindow = requireWindow(windowManager.getDimensionSettingsWindow(), "dimension settings window");

        windowManager.closeAllWindows();

        expect(dimensionWindow.destroy).toHaveBeenCalledTimes(1);
        expect(windowManager.getDimensionSettingsWindow()).toBeNull();
        expect(mainWindow.close).toHaveBeenCalledTimes(1);
    });

    it("delegates shortcut registration to injected manager", () => {
        const shortcutManager: IWindowShortcutManager = {
            registerToggleAlwaysOnTopMode: vi.fn(),
            registerToggleClickThroughMode: vi.fn(),
            unregisterAll: vi.fn(),
        };
        windowManager = new WindowManager(mockWindowRepository, shortcutManager);

        windowManager.registerShortcuts();

        expect(
            shortcutManager.registerToggleAlwaysOnTopMode
        ).toHaveBeenCalledTimes(1);
        expect(
            shortcutManager.registerToggleClickThroughMode
        ).toHaveBeenCalledTimes(1);
    });

    it("sends always-on-top shortcut event to main window when global shortcut fires", () => {
        let registeredAlwaysOnTopCallback: (() => void) | null = null;
        const shortcutManager: IWindowShortcutManager = {
            registerToggleAlwaysOnTopMode: vi.fn((callback: () => void) => {
                registeredAlwaysOnTopCallback = callback;
            }),
            registerToggleClickThroughMode: vi.fn(),
            unregisterAll: vi.fn(),
        };
        windowManager = new WindowManager(mockWindowRepository, shortcutManager);
        const mainWindow = requireWindow(
            windowManager.createMainWindow(),
            "main window"
        );

        windowManager.registerShortcuts();
        expect(registeredAlwaysOnTopCallback).toBeTypeOf("function");

        if (typeof registeredAlwaysOnTopCallback !== "function") {
            throw new Error("registeredAlwaysOnTopCallback should be set");
        }
        const alwaysOnTopCallback = registeredAlwaysOnTopCallback as () => void;
        alwaysOnTopCallback();

        expect(mainWindow.webContents.send).toHaveBeenCalledWith(
            "alwaysOnTop:shortcutTriggered"
        );
    });

    it("sends click-through shortcut event to main window when global shortcut fires", () => {
        let registeredClickThroughCallback: (() => void) | null = null;
        const shortcutManager: IWindowShortcutManager = {
            registerToggleAlwaysOnTopMode: vi.fn(),
            registerToggleClickThroughMode: vi.fn((callback: () => void) => {
                registeredClickThroughCallback = callback;
            }),
            unregisterAll: vi.fn(),
        };
        windowManager = new WindowManager(mockWindowRepository, shortcutManager);
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");

        windowManager.registerShortcuts();
        expect(registeredClickThroughCallback).toBeTypeOf("function");

        if (typeof registeredClickThroughCallback !== "function") {
            throw new Error("registeredClickThroughCallback should be set");
        }
        const clickThroughCallback = registeredClickThroughCallback as () => void;
        clickThroughCallback();

        expect(mainWindow.webContents.send).toHaveBeenCalledWith(
            "clickThrough:shortcutTriggered"
        );
    });

    it("does not send shortcut events when main window is missing or destroyed", () => {
        let registeredAlwaysOnTopCallback: (() => void) | null = null;
        let registeredClickThroughCallback: (() => void) | null = null;
        const shortcutManager: IWindowShortcutManager = {
            registerToggleAlwaysOnTopMode: vi.fn((callback: () => void) => {
                registeredAlwaysOnTopCallback = callback;
            }),
            registerToggleClickThroughMode: vi.fn((callback: () => void) => {
                registeredClickThroughCallback = callback;
            }),
            unregisterAll: vi.fn(),
        };
        windowManager = new WindowManager(mockWindowRepository, shortcutManager);
        windowManager.registerShortcuts();

        if (typeof registeredAlwaysOnTopCallback !== "function") {
            throw new Error("registeredAlwaysOnTopCallback should be set");
        }
        if (typeof registeredClickThroughCallback !== "function") {
            throw new Error("registeredClickThroughCallback should be set");
        }
        const alwaysOnTopCallback = registeredAlwaysOnTopCallback as () => void;
        const clickThroughCallback = registeredClickThroughCallback as () => void;
        alwaysOnTopCallback();
        clickThroughCallback();

        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        mainWindow.__setDestroyed(true);
        alwaysOnTopCallback();
        clickThroughCallback();

        expect(mainWindow.webContents.send).not.toHaveBeenCalled();
    });

    it("delegates shortcut unregistration to injected manager", () => {
        const shortcutManager: IWindowShortcutManager = {
            registerToggleAlwaysOnTopMode: vi.fn(),
            registerToggleClickThroughMode: vi.fn(),
            unregisterAll: vi.fn(),
        };
        windowManager = new WindowManager(mockWindowRepository, shortcutManager);

        windowManager.unregisterShortcuts();

        expect(shortcutManager.unregisterAll).toHaveBeenCalledTimes(1);
    });

    it("cleanup unregisters shortcuts and closes all windows", () => {
        const shortcutManager: IWindowShortcutManager = {
            registerToggleAlwaysOnTopMode: vi.fn(),
            registerToggleClickThroughMode: vi.fn(),
            unregisterAll: vi.fn(),
        };
        windowManager = new WindowManager(mockWindowRepository, shortcutManager);
        const closeAllSpy = vi.spyOn(windowManager, "closeAllWindows");

        windowManager.cleanup();

        expect(shortcutManager.unregisterAll).toHaveBeenCalledTimes(1);
        expect(closeAllSpy).toHaveBeenCalledTimes(1);
    });

    it("opens DevTools only in local development mode", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        mockIs.dev = true;
        process.env["ELECTRON_RENDERER_URL"] = "http://localhost:5173";

        windowManager.openDevTools(asBrowserWindow(mainWindow));
        expect(mainWindow.webContents.openDevTools).toHaveBeenCalledWith({
            mode: "detach",
        });

        vi.mocked(mainWindow.webContents.openDevTools).mockClear();
        appMock.isPackaged = true;
        windowManager.openDevTools(asBrowserWindow(mainWindow));
        expect(mainWindow.webContents.openDevTools).not.toHaveBeenCalled();
    });

    it("launchMainWindow skips splash when configured", async () => {
        const window = await windowManager.launchMainWindow({ skipSplash: true });

        expect(window).toBe(windowManager.getMainWindow());
        expect(browserWindowState.windows).toHaveLength(1);
    });

    it("launchMainWindow waits for splash ready event", async () => {
        const launchPromise = windowManager.launchMainWindow();
        const splashWindow = browserWindowState.windows[0];

        expect(splashWindow).toBeTruthy();
        splashWindow.__emit("ready-to-show");

        const mainWindow = await launchPromise;
        expect(splashWindow.show).toHaveBeenCalledTimes(1);
        expect(mainWindow).toBe(windowManager.getMainWindow());
        expect(browserWindowState.windows).toHaveLength(2);
    });

    it("uses loadURL for splash and main windows in dev mode", async () => {
        mockIs.dev = true;
        process.env["ELECTRON_RENDERER_URL"] = "http://localhost:5173";

        const launchPromise = windowManager.launchMainWindow();
        const splashWindow = browserWindowState.windows[0];

        expect(splashWindow.loadURL).toHaveBeenCalledWith(
            "http://localhost:5173/splash/"
        );

        splashWindow.__emit("ready-to-show");
        const mainWindow = await launchPromise;

        expect(mainWindow.loadURL).toHaveBeenCalledWith(
            "http://localhost:5173/main-window/"
        );
    });

    it("delays main window show while splash minimum duration is not reached", async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2024-01-01T00:00:00.000Z"));
        vi.mocked(mockWindowRepository.getWindowPositionAndSize).mockReturnValue({
            pos: { x: 0, y: 0 },
            size: { width: 800, height: 600 },
            isMaximized: true,
        });

        const launchPromise = windowManager.launchMainWindow();
        const splashWindow = browserWindowState.windows[0];
        splashWindow.__emit("ready-to-show");
        const mainWindow = requireWindow(await launchPromise, "main window");

        vi.setSystemTime(new Date("2024-01-01T00:00:00.500Z"));
        mainWindow.__emit("ready-to-show");

        expect(mainWindow.show).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1000);

        expect(mainWindow.maximize).toHaveBeenCalledTimes(1);
        expect(mainWindow.setResizable).toHaveBeenCalledWith(true);
        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(splashWindow.destroy).toHaveBeenCalledTimes(1);
    });

    it("shows main window after splash delay without maximizing when state is not maximized", async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2024-01-01T00:00:00.000Z"));
        vi.mocked(mockWindowRepository.getWindowPositionAndSize).mockReturnValue({
            pos: { x: 0, y: 0 },
            size: { width: 800, height: 600 },
            isMaximized: false,
        });

        const launchPromise = windowManager.launchMainWindow();
        const splashWindow = browserWindowState.windows[0];
        splashWindow.__emit("ready-to-show");
        const mainWindow = requireWindow(await launchPromise, "main window");

        vi.setSystemTime(new Date("2024-01-01T00:00:00.700Z"));
        mainWindow.__emit("ready-to-show");
        vi.advanceTimersByTime(800);

        expect(mainWindow.maximize).not.toHaveBeenCalled();
        expect(mainWindow.setResizable).not.toHaveBeenCalled();
        expect(mainWindow.show).toHaveBeenCalledTimes(1);
        expect(splashWindow.destroy).toHaveBeenCalledTimes(1);
    });

    it("destroySplashWindow destroys splash only when available", async () => {
        const launchPromise = windowManager.launchMainWindow();
        const splashWindow = browserWindowState.windows[0];
        splashWindow.__emit("ready-to-show");
        await launchPromise;

        windowManager.destroySplashWindow();
        windowManager.destroySplashWindow();

        expect(splashWindow.destroy).toHaveBeenCalledTimes(1);
    });

    it("persists normal bounds and isMaximized=true when closing maximized window", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");

        // Simulate maximized state
        vi.mocked(mainWindow.isMaximized).mockReturnValue(true);
        vi.mocked(mainWindow.getNormalBounds).mockReturnValue({
            x: 50,
            y: 50,
            width: 900,
            height: 700,
        });

        // Trigger close event properly
        const event = { preventDefault: vi.fn() };
        mainWindow.__emit("close", event);

        expect(
            mockWindowRepository.saveWindowPositionAndSize
        ).toHaveBeenCalledWith([50, 50], [900, 700], true);
    });

    it("restores maximized state on creation", () => {
        // Mock repository to return isMaximized=true
        vi.mocked(mockWindowRepository.getWindowPositionAndSize).mockReturnValue({
            pos: { x: 0, y: 0 },
            size: { width: 800, height: 600 },
            isMaximized: true,
        });

        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        // Trigger ready-to-show to execute restore logic
        mainWindow.__emit("ready-to-show");

        expect(mainWindow.maximize).toHaveBeenCalled();
        expect(mainWindow.setResizable).toHaveBeenCalledWith(true);
        expect(mainWindow.show).toHaveBeenCalled();
    });

    it("uses loadURL for image and dimension settings windows in dev mode", () => {
        mockIs.dev = true;
        process.env["ELECTRON_RENDERER_URL"] = "http://localhost:5173";

        const imageWindow = requireWindow(windowManager.createImageSettingsWindow(), "image settings window");
        const dimensionWindow = requireWindow(windowManager.createDimensionSettingsWindow(), "dimension settings window");

        expect(imageWindow.loadURL).toHaveBeenCalledWith(
            "http://localhost:5173/image-settings/"
        );
        expect(dimensionWindow.loadURL).toHaveBeenCalledWith(
            "http://localhost:5173/dimension-settings/"
        );
    });

    it("focuses existing image and dimension settings windows when create is called again", () => {
        const imageWindow = requireWindow(windowManager.createImageSettingsWindow(), "image settings window");
        const dimensionWindow = requireWindow(windowManager.createDimensionSettingsWindow(), "dimension settings window");

        const imageWindowAgain = windowManager.createImageSettingsWindow();
        const dimensionWindowAgain = windowManager.createDimensionSettingsWindow();

        expect(imageWindowAgain).toBe(imageWindow);
        expect(dimensionWindowAgain).toBe(dimensionWindow);
        expect(imageWindow.focus).toHaveBeenCalledTimes(1);
        expect(dimensionWindow.focus).toHaveBeenCalledTimes(1);
    });

    it("shows settings windows when ready-to-show event is emitted", () => {
        const imageWindow = requireWindow(windowManager.createImageSettingsWindow(), "image settings window");
        const dimensionWindow = requireWindow(windowManager.createDimensionSettingsWindow(), "dimension settings window");

        imageWindow.__emit("ready-to-show");
        dimensionWindow.__emit("ready-to-show");

        expect(imageWindow.show).toHaveBeenCalledTimes(1);
        expect(dimensionWindow.show).toHaveBeenCalledTimes(1);
    });

    it("prevents main close when project is dirty and user cancels discard", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        windowManager.setProjectDirty(true);
        dialogMock.showMessageBoxSync.mockReturnValue(0);
        const event = { preventDefault: vi.fn() };

        mainWindow.__emit("close", event);

        expect(dialogMock.showMessageBoxSync).toHaveBeenCalledTimes(1);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(
            mockWindowRepository.saveWindowPositionAndSize
        ).not.toHaveBeenCalled();
    });

    it("allows main close when project is dirty and user confirms discard", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        windowManager.setProjectDirty(true);
        dialogMock.showMessageBoxSync.mockReturnValue(1);
        const event = { preventDefault: vi.fn() };

        mainWindow.__emit("close", event);

        expect(dialogMock.showMessageBoxSync).toHaveBeenCalledTimes(1);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(mockWindowRepository.saveWindowPositionAndSize).toHaveBeenCalledWith(
            [100, 200],
            [800, 600],
            false
        );
    });

    it("allows dimension settings close during app quit", () => {
        windowManager.createMainWindow();
        windowManager.createDimensionSettingsWindow();
        windowManager.willQuit();
        const settingsWindow = requireWindow(windowManager.getDimensionSettingsWindow(), "dimension settings window");
        const event = { preventDefault: vi.fn() };

        settingsWindow.__emit("close", event);

        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(settingsWindow.hide).not.toHaveBeenCalled();
    });

    it("closes child windows when main window is closed", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");
        const imageWindow = requireWindow(windowManager.createImageSettingsWindow(), "image settings window");
        const dimensionWindow = requireWindow(windowManager.createDimensionSettingsWindow(), "dimension settings window");

        mainWindow.__emit("closed");

        expect(imageWindow.close).toHaveBeenCalledTimes(1);
        expect(dimensionWindow.close).toHaveBeenCalledTimes(1);
        expect(windowManager.getMainWindow()).toBeNull();
    });

    it("ignores close event when main window reference is already cleared", () => {
        const mainWindow = requireWindow(windowManager.createMainWindow(), "main window");

        mainWindow.__emit("closed");
        const event = { preventDefault: vi.fn() };
        mainWindow.__emit("close", event);

        expect(mockWindowRepository.saveWindowPositionAndSize).not.toHaveBeenCalled();
        expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it("getAllWindows includes main, image, dimension, and splash windows", async () => {
        const launchPromise = windowManager.launchMainWindow();
        const splashWindow = browserWindowState.windows[0];
        splashWindow.__emit("ready-to-show");
        const mainWindow = await launchPromise;
        const imageWindow = windowManager.createImageSettingsWindow();
        const dimensionWindow = windowManager.createDimensionSettingsWindow();

        const windows = windowManager.getAllWindows();

        expect(windows).toContain(mainWindow);
        expect(windows).toContain(imageWindow);
        expect(windows).toContain(dimensionWindow);
        expect(windows).toContain(splashWindow);
    });

    it("getAllWindows excludes destroyed dimension settings window", () => {
        const mainWindow = windowManager.createMainWindow();
        const imageWindow = windowManager.createImageSettingsWindow();
        const dimensionWindow = requireWindow(windowManager.createDimensionSettingsWindow(), "dimension settings window");

        dimensionWindow.__setDestroyed(true);
        const windows = windowManager.getAllWindows();

        expect(windows).toContain(mainWindow);
        expect(windows).toContain(imageWindow);
        expect(windows).not.toContain(dimensionWindow);
    });

    it("repositions off-screen image settings window into primary workArea when re-shown", () => {
        windowManager.createImageSettingsWindow();
        const settingsWindow = requireWindow(
            windowManager.getImageSettingsWindow(),
            "image settings window"
        );
        settingsWindow.__setVisible(false);
        vi.mocked(settingsWindow.getPosition).mockReturnValue([2400, 150]);
        vi.mocked(settingsWindow.getSize).mockReturnValue([400, 500]);

        expect(windowManager.toggleImageSettingsWindow()).toBe(true);

        expect(settingsWindow.setPosition).toHaveBeenCalledWith(1520, 150);
        expect(settingsWindow.show).toHaveBeenCalledTimes(1);
        expect(settingsWindow.focus).toHaveBeenCalledTimes(1);
    });

    it("repositions off-screen dimension settings window into primary workArea when re-shown", () => {
        windowManager.createDimensionSettingsWindow();
        const settingsWindow = requireWindow(
            windowManager.getDimensionSettingsWindow(),
            "dimension settings window"
        );
        settingsWindow.__setVisible(false);
        vi.mocked(settingsWindow.getPosition).mockReturnValue([-1000, 200]);
        vi.mocked(settingsWindow.getSize).mockReturnValue([460, 560]);

        expect(windowManager.toggleDimensionSettingsWindow()).toBe(true);

        expect(settingsWindow.setPosition).toHaveBeenCalledWith(0, 200);
        expect(settingsWindow.show).toHaveBeenCalledTimes(1);
        expect(settingsWindow.focus).toHaveBeenCalledTimes(1);
    });

    it("keeps on-screen settings window position unchanged when re-shown", () => {
        windowManager.createImageSettingsWindow();
        const settingsWindow = requireWindow(
            windowManager.getImageSettingsWindow(),
            "image settings window"
        );
        settingsWindow.__setVisible(false);
        vi.mocked(settingsWindow.getPosition).mockReturnValue([100, 200]);
        vi.mocked(settingsWindow.getSize).mockReturnValue([400, 500]);

        expect(windowManager.toggleImageSettingsWindow()).toBe(true);

        expect(settingsWindow.setPosition).not.toHaveBeenCalled();
    });
});


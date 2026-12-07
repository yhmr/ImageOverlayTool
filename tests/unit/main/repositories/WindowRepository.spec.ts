import type Store from "electron-store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkArea } from "@/main/utils/resolveVisibleWindowPosition";

const screenMockState = vi.hoisted(() => {
    const defaultWorkArea: WorkArea = {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };

    const state = {
        primaryWorkArea: { ...defaultWorkArea },
        allWorkAreas: [{ ...defaultWorkArea }],
    };

    return {
        state,
        reset: () => {
            state.primaryWorkArea = { ...defaultWorkArea };
            state.allWorkAreas = [{ ...defaultWorkArea }];
        },
        screenMock: {
            getPrimaryDisplay: vi.fn(() => ({
                workArea: state.primaryWorkArea,
                workAreaSize: {
                    width: state.primaryWorkArea.width,
                    height: state.primaryWorkArea.height,
                },
            })),
            getAllDisplays: vi.fn(() =>
                state.allWorkAreas.map((workArea) => ({
                    workArea,
                    workAreaSize: {
                        width: workArea.width,
                        height: workArea.height,
                    },
                }))
            ),
        },
    };
});

vi.mock("electron", () => ({
    screen: screenMockState.screenMock,
}));

import { WindowRepository } from "@/main/repositories/WindowRepository";
import {
    DEFAULT_DIMENSION_SETTINGS_WINDOW_SIZE,
    DEFAULT_IMAGE_SETTINGS_WINDOW_SIZE,
    DEFAULT_MAIN_WINDOW_SIZE,
    type AppConfig,
} from "@/shared/types/AppConfig";

class InMemoryStore {
    private data: Record<string, unknown> = {};

    public get<R>(key: string, fallback?: R): R {
        const value = key.split(".").reduce<unknown>((current, segment) => {
            if (
                current &&
                typeof current === "object" &&
                segment in (current as Record<string, unknown>)
            ) {
                return (current as Record<string, unknown>)[segment];
            }
            return undefined;
        }, this.data);
        return (value === undefined ? fallback : value) as R;
    }

    public set(key: string, value: unknown): void {
        const segments = key.split(".");
        let cursor: Record<string, unknown> = this.data;

        for (const segment of segments.slice(0, -1)) {
            const next = cursor[segment];
            if (!next || typeof next !== "object") {
                cursor[segment] = {};
            }
            cursor = cursor[segment] as Record<string, unknown>;
        }

        cursor[segments[segments.length - 1]] = value;
    }
}

const asElectronStore = (store: InMemoryStore): Store<AppConfig> =>
    store as unknown as Store<AppConfig>;

describe("WindowRepository", () => {
    let store: InMemoryStore;
    let repository: WindowRepository;

    beforeEach(() => {
        vi.clearAllMocks();
        screenMockState.reset();
        store = new InMemoryStore();
        repository = new WindowRepository(asElectronStore(store));
    });

    it("restores valid saved position for main, image settings, and dimension settings windows", () => {
        repository.saveWindowPositionAndSize([120, 180], [900, 700], false);
        repository.saveImageSettingsWindowPositionAndSize(
            [300, 100],
            [420, 520]
        );
        repository.saveDimensionSettingsWindowPositionAndSize(
            [600, 200],
            [480, 580]
        );

        expect(repository.getWindowPositionAndSize()).toEqual({
            pos: { x: 120, y: 180 },
            size: { width: 900, height: 700 },
            isMaximized: false,
        });
        expect(repository.getImageSettingsWindowPositionAndSize()).toEqual({
            pos: { x: 300, y: 100 },
            size: { width: 420, height: 520 },
        });
        expect(repository.getDimensionSettingsWindowPositionAndSize()).toEqual({
            pos: { x: 600, y: 200 },
            size: { width: 480, height: 580 },
        });
    });

    it("preserves valid saved position on a connected secondary display", () => {
        screenMockState.state.allWorkAreas = [
            { x: 0, y: 0, width: 1920, height: 1080 },
            { x: 1920, y: 0, width: 1920, height: 1080 },
        ];
        repository.saveImageSettingsWindowPositionAndSize(
            [2100, 150],
            [400, 500]
        );

        const loaded = repository.getImageSettingsWindowPositionAndSize();

        expect(loaded).toEqual({
            pos: { x: 2100, y: 150 },
            size: { width: 400, height: 500 },
        });
    });

    it("clamps off-screen saved positions into primary workArea for all three windows", () => {
        repository.saveWindowPositionAndSize([2600, 200], [800, 600], true);
        repository.saveImageSettingsWindowPositionAndSize(
            [-1400, 120],
            [400, 500]
        );
        repository.saveDimensionSettingsWindowPositionAndSize(
            [2200, 1400],
            [460, 560]
        );

        expect(repository.getWindowPositionAndSize()).toEqual({
            pos: { x: 1120, y: 200 },
            size: { width: 800, height: 600 },
            isMaximized: true,
        });
        expect(repository.getImageSettingsWindowPositionAndSize()).toEqual({
            pos: { x: 0, y: 120 },
            size: { width: 400, height: 500 },
        });
        expect(repository.getDimensionSettingsWindowPositionAndSize()).toEqual({
            pos: { x: 1460, y: 520 },
            size: { width: 460, height: 560 },
        });
    });

    it("validates image and dimension settings positions against minimum clamped window size", () => {
        repository.saveImageSettingsWindowPositionAndSize(
            [1800, 1000],
            [10, 20]
        );
        repository.saveDimensionSettingsWindowPositionAndSize(
            [1700, 900],
            [50, 50]
        );

        expect(repository.getImageSettingsWindowPositionAndSize()).toEqual({
            pos: { x: 1520, y: 580 },
            size: DEFAULT_IMAGE_SETTINGS_WINDOW_SIZE,
        });
        expect(repository.getDimensionSettingsWindowPositionAndSize()).toEqual({
            pos: { x: 1460, y: 520 },
            size: DEFAULT_DIMENSION_SETTINGS_WINDOW_SIZE,
        });
    });

    it("uses primary workArea offset for default positions when stored values are missing or invalid", () => {
        screenMockState.state.primaryWorkArea = {
            x: 60,
            y: 25,
            width: 1860,
            height: 1055,
        };
        screenMockState.state.allWorkAreas = [
            screenMockState.state.primaryWorkArea,
        ];
        store.set("window.pos", [Number.NaN, 100]);
        store.set("window.size", [-10, 0]);
        store.set("imageSettingsWindow.pos", undefined);
        store.set("dimensionSettingsWindow.pos", [10, 10]);

        expect(repository.getWindowPositionAndSize()).toEqual({
            pos: { x: 590, y: 252 },
            size: DEFAULT_MAIN_WINDOW_SIZE,
            isMaximized: false,
        });
        expect(repository.getImageSettingsWindowPositionAndSize()).toEqual({
            pos: { x: 60, y: 25 },
            size: DEFAULT_IMAGE_SETTINGS_WINDOW_SIZE,
        });
        expect(repository.getDimensionSettingsWindowPositionAndSize()).toEqual({
            pos: { x: 60, y: 25 },
            size: DEFAULT_DIMENSION_SETTINGS_WINDOW_SIZE,
        });
    });
});

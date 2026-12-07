import { describe, expect, it } from "vitest";
import {
    isWindowWithinWorkArea,
    resolveVisibleWindowPosition,
    type WorkArea,
} from "@/main/utils/resolveVisibleWindowPosition";

describe("isWindowWithinWorkArea", () => {
    const primaryWorkArea: WorkArea = {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };

    it("returns true when window is fully inside workArea", () => {
        expect(
            isWindowWithinWorkArea(
                { x: 100, y: 200 },
                { width: 800, height: 600 },
                primaryWorkArea
            )
        ).toBe(true);
    });

    it("returns true when window touches exact boundaries of workArea", () => {
        expect(
            isWindowWithinWorkArea(
                { x: 0, y: 0 },
                { width: 400, height: 500 },
                primaryWorkArea
            )
        ).toBe(true);
        expect(
            isWindowWithinWorkArea(
                { x: 1520, y: 580 },
                { width: 400, height: 500 },
                primaryWorkArea
            )
        ).toBe(true);
    });

    it("returns false when any edge extends outside workArea", () => {
        expect(
            isWindowWithinWorkArea(
                { x: -1, y: 0 },
                { width: 400, height: 500 },
                primaryWorkArea
            )
        ).toBe(false);
        expect(
            isWindowWithinWorkArea(
                { x: 0, y: -1 },
                { width: 400, height: 500 },
                primaryWorkArea
            )
        ).toBe(false);
        expect(
            isWindowWithinWorkArea(
                { x: 1521, y: 0 },
                { width: 400, height: 500 },
                primaryWorkArea
            )
        ).toBe(false);
        expect(
            isWindowWithinWorkArea(
                { x: 0, y: 581 },
                { width: 400, height: 500 },
                primaryWorkArea
            )
        ).toBe(false);
    });

    it("returns false when coordinates are not finite", () => {
        expect(
            isWindowWithinWorkArea(
                { x: Number.NaN, y: 100 },
                { width: 400, height: 500 },
                primaryWorkArea
            )
        ).toBe(false);
        expect(
            isWindowWithinWorkArea(
                { x: Number.POSITIVE_INFINITY, y: 100 },
                { width: 400, height: 500 },
                primaryWorkArea
            )
        ).toBe(false);
    });
});

describe("resolveVisibleWindowPosition", () => {
    const primaryWorkArea: WorkArea = {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };

    it("preserves valid position inside primary display workArea", () => {
        const result = resolveVisibleWindowPosition(
            { x: 120, y: 240 },
            { width: 400, height: 500 },
            [primaryWorkArea],
            primaryWorkArea
        );

        expect(result).toEqual({ x: 120, y: 240 });
    });

    it("preserves valid position inside secondary display on the right", () => {
        const secondaryRight: WorkArea = {
            x: 1920,
            y: 0,
            width: 1920,
            height: 1080,
        };

        const result = resolveVisibleWindowPosition(
            { x: 2100, y: 150 },
            { width: 400, height: 500 },
            [primaryWorkArea, secondaryRight],
            primaryWorkArea
        );

        expect(result).toEqual({ x: 2100, y: 150 });
    });

    it("preserves valid position inside secondary display with negative coordinates", () => {
        const secondaryLeft: WorkArea = {
            x: -1920,
            y: 0,
            width: 1920,
            height: 1080,
        };

        const result = resolveVisibleWindowPosition(
            { x: -1600, y: 100 },
            { width: 400, height: 500 },
            [primaryWorkArea, secondaryLeft],
            primaryWorkArea
        );

        expect(result).toEqual({ x: -1600, y: 100 });
    });

    it("clamps position from disconnected right display into primary display workArea", () => {
        const result = resolveVisibleWindowPosition(
            { x: 2400, y: 200 },
            { width: 400, height: 500 },
            [primaryWorkArea],
            primaryWorkArea
        );

        expect(result).toEqual({ x: 1520, y: 200 });
    });

    it("clamps position from disconnected left display into primary display workArea", () => {
        const result = resolveVisibleWindowPosition(
            { x: -1200, y: 200 },
            { width: 400, height: 500 },
            [primaryWorkArea],
            primaryWorkArea
        );

        expect(result).toEqual({ x: 0, y: 200 });
    });

    it("clamps position above top edge so frameless drag bar stays inside workArea", () => {
        const result = resolveVisibleWindowPosition(
            { x: 300, y: -40 },
            { width: 400, height: 500 },
            [primaryWorkArea],
            primaryWorkArea
        );

        expect(result).toEqual({ x: 300, y: 0 });
    });

    it("clamps position overflowing right and bottom edges after resolution decrease", () => {
        const result = resolveVisibleWindowPosition(
            { x: 1850, y: 900 },
            { width: 400, height: 500 },
            [primaryWorkArea],
            primaryWorkArea
        );

        expect(result).toEqual({ x: 1520, y: 580 });
    });

    it("clamps partially off-screen position on connected secondary display into that secondary display", () => {
        const secondaryRight: WorkArea = {
            x: 1920,
            y: 0,
            width: 1920,
            height: 1080,
        };

        const result = resolveVisibleWindowPosition(
            { x: 3550, y: 100 },
            { width: 400, height: 500 },
            [primaryWorkArea, secondaryRight],
            primaryWorkArea
        );

        expect(result).toEqual({ x: 3440, y: 100 });
    });

    it("respects non-zero workArea origin such as top menu bar or left taskbar", () => {
        const offsetPrimary: WorkArea = {
            x: 64,
            y: 25,
            width: 1856,
            height: 1055,
        };

        const result = resolveVisibleWindowPosition(
            { x: 0, y: 0 },
            { width: 400, height: 500 },
            [offsetPrimary],
            offsetPrimary
        );

        expect(result).toEqual({ x: 64, y: 25 });
    });

    it("aligns top-left to workArea origin when window is larger than workArea", () => {
        const smallWorkArea: WorkArea = {
            x: 0,
            y: 25,
            width: 1280,
            height: 700,
        };

        const result = resolveVisibleWindowPosition(
            { x: 500, y: 500 },
            { width: 1600, height: 900 },
            [smallWorkArea],
            smallWorkArea
        );

        expect(result).toEqual({ x: 0, y: 25 });
    });

    it("centers on primary workArea when saved coordinates are non-finite", () => {
        const offsetPrimary: WorkArea = {
            x: 100,
            y: 40,
            width: 1800,
            height: 1000,
        };

        const result = resolveVisibleWindowPosition(
            { x: Number.NaN, y: Number.POSITIVE_INFINITY },
            { width: 800, height: 600 },
            [offsetPrimary],
            offsetPrimary
        );

        expect(result).toEqual({ x: 600, y: 240 });
    });

    it("falls back to primary workArea when workAreas list is empty", () => {
        const result = resolveVisibleWindowPosition(
            { x: 2500, y: 300 },
            { width: 400, height: 500 },
            [],
            primaryWorkArea
        );

        expect(result).toEqual({ x: 1520, y: 300 });
    });
});

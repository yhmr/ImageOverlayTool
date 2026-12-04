/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { ImageListItemControls } from "@/renderer/image-settings/components/ImageListItemControls";
import type { ImageSet } from "@/shared/types/ImageSet";

vi.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

vi.mock("@/renderer/image-settings/components/TransparencyControl", () => ({
    TransparencyControl: ({ disabled }: { disabled?: boolean }) => (
        <button
            data-testid="mock-transparency-control"
            disabled={Boolean(disabled)}
        >
            transparency
        </button>
    ),
}));

vi.mock("@/renderer/image-settings/components/ScaleControl", () => ({
    ScaleControl: ({ disabled }: { disabled?: boolean }) => (
        <button data-testid="mock-scale-control" disabled={Boolean(disabled)}>
            scale
        </button>
    ),
}));

vi.mock("@/renderer/image-settings/components/RotationControl", () => ({
    RotationControl: ({ disabled }: { disabled?: boolean }) => (
        <button
            data-testid="mock-rotation-control"
            disabled={Boolean(disabled)}
        >
            rotation
        </button>
    ),
}));

vi.mock("@/renderer/image-settings/components/FilterControl", () => ({
    FilterControl: ({ disabled }: { disabled?: boolean }) => (
        <button data-testid="mock-filter-control" disabled={Boolean(disabled)}>
            filter
        </button>
    ),
}));

const createImageSet = (overrides: Partial<ImageSet> = {}): ImageSet => ({
    id: "image-1",
    path: "local-file://C:/sample.png",
    sourceType: "cache",
    transparency: 0.5,
    rotation: 15,
    initAnchorPos: {
        lt: { x: 0, y: 0 },
        rt: { x: 10, y: 0 },
        rb: { x: 10, y: 10 },
        lb: { x: 0, y: 10 },
    },
    currentAnchorPos: {
        lt: { x: 0, y: 0 },
        rt: { x: 10, y: 0 },
        rb: { x: 10, y: 10 },
        lb: { x: 0, y: 10 },
    },
    locked: false,
    visible: true,
    filters: {
        binarization: { enabled: false, threshold: 128 },
        hsv: { enabled: false, h: 0, s: 0, v: 0 },
    },
    ...overrides,
});

const defaultProps = {
    isMissing: false,
    isCacheImage: true,
    imageScale: 1,
    filters: {
        binarization: { enabled: false, threshold: 128 },
        hsv: { enabled: false, h: 0, s: 0, v: 0 },
    },
    onRelinkMissingImage: vi.fn(),
    onChangeTransparency: vi.fn(),
    onChangeScale: vi.fn(),
    onChangeRotation: vi.fn(),
    onResetTransformation: vi.fn(),
    onChangeFilters: vi.fn(),
    onSaveCacheImageAs: vi.fn(),
};

describe("ImageListItemControls", () => {
    it("disables edit controls when imageSet.locked is true", () => {
        render(
            <ImageListItemControls
                {...defaultProps}
                imageSet={createImageSet({ locked: true })}
            />
        );

        expect(
            (
                screen.getByTestId(
                    "mock-transparency-control"
                ) as HTMLButtonElement
            ).disabled
        ).toBe(true);
        expect(
            (screen.getByTestId("mock-scale-control") as HTMLButtonElement)
                .disabled
        ).toBe(true);
        expect(
            (screen.getByTestId("mock-rotation-control") as HTMLButtonElement)
                .disabled
        ).toBe(true);
        expect(
            (
                screen.getByTestId(
                    "settings.image-item.reset-transformation"
                ) as HTMLButtonElement
            ).disabled
        ).toBe(true);
        expect(
            (screen.getByTestId("mock-filter-control") as HTMLButtonElement)
                .disabled
        ).toBe(true);
        expect(
            (
                screen.getByTestId(
                    "settings.image-item.save-cache-image-as"
                ) as HTMLButtonElement
            ).disabled
        ).toBe(false);
    });

    it("enables edit controls when imageSet.locked is false", () => {
        render(
            <ImageListItemControls
                {...defaultProps}
                imageSet={createImageSet({ locked: false })}
            />
        );

        expect(
            (
                screen.getByTestId(
                    "mock-transparency-control"
                ) as HTMLButtonElement
            ).disabled
        ).toBe(false);
        expect(
            (screen.getByTestId("mock-scale-control") as HTMLButtonElement)
                .disabled
        ).toBe(false);
        expect(
            (screen.getByTestId("mock-rotation-control") as HTMLButtonElement)
                .disabled
        ).toBe(false);
        expect(
            (
                screen.getByTestId(
                    "settings.image-item.reset-transformation"
                ) as HTMLButtonElement
            ).disabled
        ).toBe(false);
        expect(
            (screen.getByTestId("mock-filter-control") as HTMLButtonElement)
                .disabled
        ).toBe(false);
    });
});

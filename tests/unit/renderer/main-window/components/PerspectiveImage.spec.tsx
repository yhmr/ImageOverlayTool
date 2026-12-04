/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import type { KonvaEventObject } from "konva/lib/Node";

import { PerspectiveImage } from "@/renderer/main-window/components/PerspectiveImage";
import type { ImageSet } from "@/shared/types/ImageSet";

const capturedProps: {
    onClick?: (e: KonvaEventObject<MouseEvent | TouchEvent>) => void;
    onMouseDown?: (e: KonvaEventObject<MouseEvent | TouchEvent>) => void;
} = {};

vi.mock("react-konva", () => ({
    Image: (props: {
        onClick?: (e: KonvaEventObject<MouseEvent | TouchEvent>) => void;
        onMouseDown?: (e: KonvaEventObject<MouseEvent | TouchEvent>) => void;
    }) => {
        capturedProps.onClick = props.onClick;
        capturedProps.onMouseDown = props.onMouseDown;
        return <div data-testid="konva-image" />;
    },
}));

vi.mock("@/renderer/main-window/hooks/usePerspectiveCanvas", () => ({
    usePerspectiveCanvas: () => ({
        canvas: {} as HTMLCanvasElement,
        pos: { x: 0, y: 0, offsetX: 0, offsetY: 0, left: 0, top: 0 },
        renderTrigger: 1,
    }),
}));

const imageSet: ImageSet = {
    id: "img-1",
    path: "local-file://C:/test.png",
    transparency: 0,
    rotation: 0,
    initAnchorPos: null,
    currentAnchorPos: null,
    locked: false,
};

const createKonvaEvent = (button: number) =>
    ({
        evt: { button } as MouseEvent,
        cancelBubble: false,
    }) as unknown as KonvaEventObject<MouseEvent | TouchEvent>;

describe("PerspectiveImage", () => {
    beforeEach(() => {
        capturedProps.onClick = undefined;
        capturedProps.onMouseDown = undefined;
    });

    it("stops bubbling on left mousedown and selects on click in default mode", () => {
        const onSelect = vi.fn();
        render(
            <PerspectiveImage
                image={{} as HTMLImageElement}
                imageSet={imageSet}
                onSelect={onSelect}
                isDimensionMode={false}
            />
        );

        const leftMouseDown = createKonvaEvent(0);
        capturedProps.onMouseDown?.(leftMouseDown);
        expect(leftMouseDown.cancelBubble).toBe(true);

        const rightMouseDown = createKonvaEvent(2);
        capturedProps.onMouseDown?.(rightMouseDown);
        expect(rightMouseDown.cancelBubble).toBe(false);

        const clickEvent = createKonvaEvent(0);
        capturedProps.onClick?.(clickEvent);
        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(clickEvent.cancelBubble).toBe(true);
    });

    it("skips cancelBubble and selection during dimension mode so lines can start on images", () => {
        const onSelect = vi.fn();
        render(
            <PerspectiveImage
                image={{} as HTMLImageElement}
                imageSet={imageSet}
                onSelect={onSelect}
                isDimensionMode={true}
            />
        );

        const leftMouseDown = createKonvaEvent(0);
        capturedProps.onMouseDown?.(leftMouseDown);
        expect(leftMouseDown.cancelBubble).toBe(false);

        const clickEvent = createKonvaEvent(0);
        capturedProps.onClick?.(clickEvent);
        expect(onSelect).not.toHaveBeenCalled();
        expect(clickEvent.cancelBubble).toBe(false);
    });
});

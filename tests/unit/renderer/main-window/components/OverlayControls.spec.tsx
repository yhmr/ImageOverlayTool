/**
 * @vitest-environment happy-dom
 */
import React, { forwardRef, useImperativeHandle } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import type Konva from "konva";

import { OverlayControls } from "@/renderer/main-window/components/OverlayControls";
import type { ImageSet } from "@/shared/types/ImageSet";

interface MockNodeHandle {
    draggable: ReturnType<typeof vi.fn>;
    isDragging: ReturnType<typeof vi.fn>;
    stopDrag: ReturnType<typeof vi.fn>;
    points: ReturnType<typeof vi.fn>;
    scaleX: ReturnType<typeof vi.fn>;
    scaleY: ReturnType<typeof vi.fn>;
    x: ReturnType<typeof vi.fn>;
    y: ReturnType<typeof vi.fn>;
}

const createMockNode = (): MockNodeHandle => ({
    draggable: vi.fn(),
    isDragging: vi.fn(() => false),
    stopDrag: vi.fn(),
    points: vi.fn(),
    scaleX: vi.fn(),
    scaleY: vi.fn(),
    x: vi.fn(() => 0),
    y: vi.fn(() => 0),
});

let lineNode: MockNodeHandle;
let circleNodes: MockNodeHandle[];
let capturedLineProps: {
    draggable?: boolean;
    onMouseDown?: () => void;
    onDragStart?: (e: Konva.KonvaEventObject<DragEvent>) => void;
    onDragEnd?: (e: Konva.KonvaEventObject<DragEvent>) => void;
} = {};

vi.mock("konva", () => ({
    default: {
        dragButtons: [1, 2],
    },
}));

vi.mock("react-konva", () => ({
    Line: forwardRef(function MockLine(props: any, ref) {
        capturedLineProps = props;
        useImperativeHandle(ref, () => lineNode, []);
        return <div data-testid="overlay-line" />;
    }),
    Circle: forwardRef(function MockCircle(_props: any, ref) {
        const node = createMockNode();
        circleNodes.push(node);
        useImperativeHandle(ref, () => node, []);
        return <div data-testid="overlay-circle" />;
    }),
}));

const createImageSet = (overrides: Partial<ImageSet> = {}): ImageSet => ({
    id: "img-1",
    path: "local-file://C:/test.png",
    transparency: 0,
    rotation: 0,
    initAnchorPos: {
        lt: { x: 0, y: 0 },
        rt: { x: 100, y: 0 },
        rb: { x: 100, y: 100 },
        lb: { x: 0, y: 100 },
    },
    currentAnchorPos: {
        lt: { x: 0, y: 0 },
        rt: { x: 100, y: 0 },
        rb: { x: 100, y: 100 },
        lb: { x: 0, y: 100 },
    },
    locked: false,
    ...overrides,
});

describe("OverlayControls", () => {
    beforeEach(() => {
        lineNode = createMockNode();
        circleNodes = [];
        capturedLineProps = {};
    });

    it("resets draggable(false) and stops dragging when imageSet.locked changes to true", () => {
        const onUpdateAnchor = vi.fn();
        const { rerender, queryAllByTestId } = render(
            <OverlayControls
                imageSet={createImageSet({ locked: false })}
                onUpdateAnchor={onUpdateAnchor}
            />
        );

        expect(capturedLineProps.draggable).toBe(false);
        expect(queryAllByTestId("overlay-circle")).toHaveLength(4);

        // Unlocked: mousedown enables dragging on line and circles
        capturedLineProps.onMouseDown?.();
        expect(lineNode.draggable).toHaveBeenLastCalledWith(true);

        // Simulate locking while dragging
        lineNode.isDragging.mockReturnValue(true);
        rerender(
            <OverlayControls
                imageSet={createImageSet({ locked: true })}
                onUpdateAnchor={onUpdateAnchor}
            />
        );

        expect(lineNode.stopDrag).toHaveBeenCalledTimes(1);
        expect(lineNode.draggable).toHaveBeenLastCalledWith(false);
        expect(queryAllByTestId("overlay-circle")).toHaveLength(0);

        // Locked: mousedown does not re-enable dragging and dragEnd does not update anchors
        lineNode.draggable.mockClear();
        capturedLineProps.onMouseDown?.();
        expect(lineNode.draggable).not.toHaveBeenCalledWith(true);

        const dragEvent = {
            target: {
                x: vi.fn(() => 20),
                y: vi.fn(() => 30),
            },
        } as unknown as Konva.KonvaEventObject<DragEvent>;
        capturedLineProps.onDragStart?.(dragEvent);
        capturedLineProps.onDragEnd?.(dragEvent);
        expect(onUpdateAnchor).not.toHaveBeenCalled();
    });
});

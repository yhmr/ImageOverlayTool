import React, { useRef, useCallback, useLayoutEffect } from "react";
import Konva from "konva";
import { Circle, Line } from "react-konva";
import type { ImageSet } from "../../../shared/types/ImageSet";
import type { AnchorPos } from "../../../shared/types/AnchorPos";
import { useImageAnchor } from "../hooks/useImageAnchor";
import { rotateAnchorPos } from "../../utils/anchorUtils";
import {
    ANCHOR_RADIUS,
    ANCHOR_STROKE_COLOR,
    ANCHOR_FILL_COLOR,
    OVERLAY_STROKE_COLOR,
    OVERLAY_STROKE_WIDTH,
    LOCKED_OVERLAY_STROKE_COLOR,
} from "../../constants";

interface OverlayControlsProps {
    imageSet: ImageSet;
    onUpdateAnchor: (anchorPos: AnchorPos) => void;
}

export const OverlayControls = ({
    imageSet,
    onUpdateAnchor,
}: OverlayControlsProps) => {
    "use no memo";

    // アンカーとラインのRef
    const ltRef = useRef<Konva.Circle>(null);
    const lbRef = useRef<Konva.Circle>(null);
    const rtRef = useRef<Konva.Circle>(null);
    const rbRef = useRef<Konva.Circle>(null);
    const lineRef = useRef<Konva.Line>(null);

    // ドラッグ時の座標補正を行うラッパー
    const onUpdateAnchorWrapper = useCallback(
        (newAnchors: AnchorPos) => {
            // useImageAnchorは「コールバックで新しいアンカーセット全体」を返してくる。
            // 計算結果は回転後の座標系に基づいている可能性があるため、必要に応じて逆回転させて元の座標系に戻す。

            if (imageSet.rotation) {
                const corrected = rotateAnchorPos(
                    newAnchors,
                    -imageSet.rotation
                );
                onUpdateAnchor(corrected);
            } else {
                onUpdateAnchor(newAnchors);
            }
        },
        [imageSet.rotation, onUpdateAnchor]
    );

    const { onDragStart, onDragEnd } = useImageAnchor({
        imageSet,
        onUpdateAnchor: onUpdateAnchorWrapper,
    });

    // 選択時の処理（ドラッグ有効化など）
    const onMouseDown = useCallback(() => {
        if (imageSet.locked) return;

        // ドラッグボタンを上書きし、ドラッグ有効化
        Konva.dragButtons = [0];
        if (lineRef.current) lineRef.current.draggable(true);
        if (ltRef.current) ltRef.current.draggable(true);
        if (lbRef.current) lbRef.current.draggable(true);
        if (rtRef.current) rtRef.current.draggable(true);
        if (rbRef.current) rbRef.current.draggable(true);
    }, [imageSet.locked]);

    const handleLineDragStart = useCallback(
        (e: Konva.KonvaEventObject<DragEvent>) => {
            if (imageSet.locked) return;
            onDragStart(e);
        },
        [imageSet.locked, onDragStart]
    );

    const handleLineDragEnd = useCallback(
        (e: Konva.KonvaEventObject<DragEvent>) => {
            if (imageSet.locked) return;
            onDragEnd(e);
        },
        [imageSet.locked, onDragEnd]
    );

    const circleDragHandler = useCallback(() => {
        if (imageSet.locked) return;
        if (ltRef.current && lbRef.current && rtRef.current && rbRef.current) {
            onUpdateAnchorWrapper({
                lt: {
                    x: ltRef.current.x(),
                    y: ltRef.current.y(),
                },
                lb: {
                    x: lbRef.current.x(),
                    y: lbRef.current.y(),
                },
                rt: {
                    x: rtRef.current.x(),
                    y: rtRef.current.y(),
                },
                rb: {
                    x: rbRef.current.x(),
                    y: rbRef.current.y(),
                },
            });
        }
    }, [imageSet.locked, onUpdateAnchorWrapper]);

    // ロック状態変更時にドラッグ可否を確実にリセットする
    useLayoutEffect(() => {
        const nodes = [
            lineRef.current,
            ltRef.current,
            lbRef.current,
            rtRef.current,
            rbRef.current,
        ];
        for (const node of nodes) {
            if (!node) continue;
            if (imageSet.locked && node.isDragging?.()) {
                node.stopDrag?.();
            }
            node.draggable(false);
        }
    }, [imageSet.locked]);

    // アンカー位置の同期
    useLayoutEffect(() => {
        if (imageSet.currentAnchorPos) {
            // 表示用に回転させたアンカーを計算
            const displayedAnchors = imageSet.rotation
                ? rotateAnchorPos(imageSet.currentAnchorPos, imageSet.rotation)
                : imageSet.currentAnchorPos;

            if (
                ltRef.current &&
                lbRef.current &&
                rtRef.current &&
                rbRef.current
            ) {
                const apply = (
                    ref: Konva.Circle,
                    pos: { x: number; y: number }
                ) => {
                    ref.x(pos.x);
                    ref.y(pos.y);
                };
                apply(ltRef.current, displayedAnchors.lt);
                apply(lbRef.current, displayedAnchors.lb);
                apply(rtRef.current, displayedAnchors.rt);
                apply(rbRef.current, displayedAnchors.rb);
            }
            if (lineRef.current) {
                // ラインの頂点を更新
                lineRef.current.points([
                    displayedAnchors.lt.x,
                    displayedAnchors.lt.y,
                    displayedAnchors.lb.x,
                    displayedAnchors.lb.y,
                    displayedAnchors.rb.x,
                    displayedAnchors.rb.y,
                    displayedAnchors.rt.x,
                    displayedAnchors.rt.y,
                    displayedAnchors.lt.x,
                    displayedAnchors.lt.y,
                ]);
                // 内部変換をリセット
                lineRef.current.scaleX(1);
                lineRef.current.scaleY(1);
                lineRef.current.x(0);
                lineRef.current.y(0);
            }
        }
    }, [imageSet]);

    const strokeColor = imageSet.locked
        ? LOCKED_OVERLAY_STROKE_COLOR
        : OVERLAY_STROKE_COLOR;

    return (
        <>
            <Line
                ref={lineRef}
                draggable={false}
                closed={true}
                stroke={strokeColor}
                strokeWidth={OVERLAY_STROKE_WIDTH}
                onMouseDown={onMouseDown}
                onDragStart={handleLineDragStart}
                onDragEnd={handleLineDragEnd}
            />
            {!imageSet.locked && (
                <>
                    <Circle
                        draggable={false} // onMouseDownでtrueにする
                        onMouseDown={onMouseDown}
                        onDragEnd={circleDragHandler}
                        ref={ltRef}
                        radius={ANCHOR_RADIUS}
                        stroke={ANCHOR_STROKE_COLOR}
                        fill={ANCHOR_FILL_COLOR}
                    />
                    <Circle
                        draggable={false}
                        onMouseDown={onMouseDown}
                        onDragEnd={circleDragHandler}
                        ref={lbRef}
                        radius={ANCHOR_RADIUS}
                        stroke={ANCHOR_STROKE_COLOR}
                        fill={ANCHOR_FILL_COLOR}
                    />
                    <Circle
                        draggable={false}
                        onMouseDown={onMouseDown}
                        onDragEnd={circleDragHandler}
                        ref={rtRef}
                        radius={ANCHOR_RADIUS}
                        stroke={ANCHOR_STROKE_COLOR}
                        fill={ANCHOR_FILL_COLOR}
                    />
                    <Circle
                        draggable={false}
                        onMouseDown={onMouseDown}
                        onDragEnd={circleDragHandler}
                        ref={rbRef}
                        radius={ANCHOR_RADIUS}
                        stroke={ANCHOR_STROKE_COLOR}
                        fill={ANCHOR_FILL_COLOR}
                    />
                </>
            )}
        </>
    );
};

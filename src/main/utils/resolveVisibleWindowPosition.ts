import type { Point } from "../../shared/types/Point";
import type { Size } from "../../shared/types/Size";
import { calcCenterPosition } from "./calcCenterPosition";

export interface WorkArea {
    x: number;
    y: number;
    width: number;
    height: number;
}

const isFinitePoint = (pos: Point): boolean =>
    Number.isFinite(pos.x) && Number.isFinite(pos.y);

const normalizeZero = (value: number): number => (value === 0 ? 0 : value);

/**
 * ウィンドウ矩形が指定されたディスプレイの workArea 内に収まっているか判定する
 */
export function isWindowWithinWorkArea(
    pos: Point,
    size: Size,
    workArea: WorkArea
): boolean {
    if (!isFinitePoint(pos)) {
        return false;
    }

    return (
        pos.x >= workArea.x &&
        pos.y >= workArea.y &&
        pos.x + size.width <= workArea.x + workArea.width &&
        pos.y + size.height <= workArea.y + workArea.height
    );
}

/**
 * ウィンドウ矩形と workArea の重なり面積を計算する
 */
function calcIntersectionArea(
    pos: Point,
    size: Size,
    workArea: WorkArea
): number {
    const overlapWidth =
        Math.min(pos.x + size.width, workArea.x + workArea.width) -
        Math.max(pos.x, workArea.x);
    const overlapHeight =
        Math.min(pos.y + size.height, workArea.y + workArea.height) -
        Math.max(pos.y, workArea.y);

    if (overlapWidth <= 0 || overlapHeight <= 0) {
        return 0;
    }

    return overlapWidth * overlapHeight;
}

/**
 * ウィンドウ位置を指定 workArea 内に収まるようクランプする
 * ウィンドウが workArea より大きい場合は左上を workArea 原点に揃えてドラッグ領域を確保する
 */
function clampPositionToWorkArea(
    pos: Point,
    size: Size,
    workArea: WorkArea
): Point {
    const maxX = Math.max(workArea.x, workArea.x + workArea.width - size.width);
    const maxY = Math.max(
        workArea.y,
        workArea.y + workArea.height - size.height
    );

    const clampedX = Math.round(Math.min(Math.max(pos.x, workArea.x), maxX));
    const clampedY = Math.round(Math.min(Math.max(pos.y, workArea.y), maxY));

    return {
        x: normalizeZero(clampedX),
        y: normalizeZero(clampedY),
    };
}

/**
 * ウィンドウ位置がいずれかのディスプレイの workArea 内に収まっているか検証し、
 * 収まらない場合は表示可能な位置へ補正して返す
 */
export function resolveVisibleWindowPosition(
    pos: Point,
    size: Size,
    workAreas: readonly WorkArea[],
    primaryWorkArea: WorkArea
): Point {
    const candidates = workAreas.length > 0 ? workAreas : [primaryWorkArea];

    if (
        candidates.some((workArea) =>
            isWindowWithinWorkArea(pos, size, workArea)
        )
    ) {
        return { x: pos.x, y: pos.y };
    }

    if (!isFinitePoint(pos)) {
        const [offsetX, offsetY] = calcCenterPosition(
            { width: primaryWorkArea.width, height: primaryWorkArea.height },
            size
        );
        return clampPositionToWorkArea(
            {
                x: primaryWorkArea.x + offsetX,
                y: primaryWorkArea.y + offsetY,
            },
            size,
            primaryWorkArea
        );
    }

    let targetWorkArea = primaryWorkArea;
    let bestIntersectionArea = 0;

    for (const workArea of candidates) {
        const area = calcIntersectionArea(pos, size, workArea);
        if (area > bestIntersectionArea) {
            bestIntersectionArea = area;
            targetWorkArea = workArea;
        }
    }

    return clampPositionToWorkArea(pos, size, targetWorkArea);
}

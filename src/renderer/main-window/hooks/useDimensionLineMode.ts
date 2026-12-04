import {
    useCallback,
    useEffect,
    RefObject,
    useMemo,
    useRef,
    useState,
} from "react";
import Konva from "konva";
import { KonvaEventObject } from "konva/lib/Node";
import { useAppStore } from "../../store/useAppStore";
import {
    selectAddDimensionLine,
    selectDimensionLines,
    selectInteractionMode,
    selectSelectedDimensionLineId,
    selectSetInteractionMode,
    selectSetSelectedDimensionLineId,
    selectUnit,
    selectUnitFactor,
    selectUpdateDimensionLine,
} from "../../store/selectors";
import { DimensionLine } from "../../../shared/types/DimensionLine";
import { MIN_DIMENSION_LINE_DISTANCE } from "../../constants";
import { useDimensionKeyboard } from "./useDimensionKeyboard";
import { DIMENSION_LINE_COLOR_DEFAULT } from "../../../shared/constants/dimensionLine";
import { isDimensionInteractionMode } from "../../../shared/types/InteractionMode";

const isStageOrImageTarget = (target: Konva.Node): boolean => {
    if (target.getType() === "Stage") {
        return true;
    }
    const className =
        typeof target.getClassName === "function"
            ? target.getClassName()
            : undefined;
    return className === "Image";
};

export const useDimensionLineMode = (
    stageRef: RefObject<Konva.Stage | null>
) => {
    const dimensionLines = useAppStore(selectDimensionLines);
    const unitFactor = useAppStore(selectUnitFactor);
    const unit = useAppStore(selectUnit);
    const addDimensionLine = useAppStore(selectAddDimensionLine);
    const updateDimensionLine = useAppStore(selectUpdateDimensionLine);
    const interactionMode = useAppStore(selectInteractionMode);
    const setInteractionMode = useAppStore(selectSetInteractionMode);
    const selectedDimensionLineId = useAppStore(selectSelectedDimensionLineId);
    const setSelectedDimensionLineId = useAppStore(
        selectSetSelectedDimensionLineId
    );

    const [draftLine, setDraftLine] = useState<DimensionLine | null>(null);
    const draftLineRef = useRef<DimensionLine | null>(null);

    const isDimensionMode = isDimensionInteractionMode(interactionMode);
    const isDimensionAddMode = interactionMode === "dimension_add";
    const isDimensionSelectMode = interactionMode === "dimension_select";

    const setDimensionModeEnabled = useCallback(
        (enabled: boolean) => {
            setInteractionMode(enabled ? "dimension_add" : "default");
        },
        [setInteractionMode]
    );

    const getStagePointerPos = useCallback(() => {
        const stage = stageRef.current;
        if (!stage) return null;
        const pos = stage.getPointerPosition();
        if (!pos) return null;
        const transform = stage.getAbsoluteTransform().copy();
        transform.invert();
        return transform.point(pos);
    }, [stageRef]);

    const onStageMouseDown = useCallback(
        (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
            if (!isStageOrImageTarget(e.target)) return;
            if (!("button" in e.evt) || e.evt.button !== 0) return;

            if (isDimensionSelectMode) {
                setSelectedDimensionLineId(null);
                return;
            }

            if (!isDimensionAddMode) return;

            const pos = getStagePointerPos();
            if (!pos) return;

            const id = crypto.randomUUID();
            const nextDraftLine: DimensionLine = {
                id,
                start: pos,
                end: pos,
                color: DIMENSION_LINE_COLOR_DEFAULT,
                showUnitLabel: true,
            };
            draftLineRef.current = nextDraftLine;
            setDraftLine(nextDraftLine);
            setSelectedDimensionLineId(null);
        },
        [
            isDimensionAddMode,
            isDimensionSelectMode,
            getStagePointerPos,
            setSelectedDimensionLineId,
        ]
    );

    const onStageMouseMove = useCallback(() => {
        const current = draftLineRef.current;
        if (!current) return;

        const pos = getStagePointerPos();
        if (!pos) return;

        const updated: DimensionLine = { ...current, end: pos };
        draftLineRef.current = updated;
        setDraftLine(updated);
    }, [getStagePointerPos]);

    const onMouseUp = useCallback(() => {
        const currentDraft = draftLineRef.current;
        if (!currentDraft) return;
        draftLineRef.current = null;
        setDraftLine(null);

        const dx = currentDraft.end.x - currentDraft.start.x;
        const dy = currentDraft.end.y - currentDraft.start.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist >= MIN_DIMENSION_LINE_DISTANCE) {
            addDimensionLine(currentDraft);
            setInteractionMode("dimension_select");
            setSelectedDimensionLineId(currentDraft.id);
        } else {
            setInteractionMode("dimension_add");
            setSelectedDimensionLineId(null);
        }
    }, [addDimensionLine, setInteractionMode, setSelectedDimensionLineId]);

    // ウィンドウ外での mouseup / blur でも描画中ドラフトが残留しないようにする
    const isDrawingDraft = draftLine !== null;
    useEffect(() => {
        if (!isDrawingDraft) return;

        const handleWindowMouseUp = () => {
            onMouseUp();
        };

        const handleWindowBlur = () => {
            draftLineRef.current = null;
            setDraftLine(null);
        };

        window.addEventListener("mouseup", handleWindowMouseUp);
        window.addEventListener("blur", handleWindowBlur);
        return () => {
            window.removeEventListener("mouseup", handleWindowMouseUp);
            window.removeEventListener("blur", handleWindowBlur);
        };
    }, [isDrawingDraft, onMouseUp]);

    const renderedDimensionLines = useMemo(() => {
        if (!draftLine) {
            return dimensionLines;
        }
        return [...dimensionLines, draftLine];
    }, [dimensionLines, draftLine]);

    // キーボードイベント処理は専用フックに委譲
    useDimensionKeyboard();

    return {
        isDimensionMode,
        isDimensionAddMode,
        isDimensionSelectMode,
        setDimensionModeEnabled,
        selectedDimensionLineId,
        setSelectedDimensionLineId,
        dimensionLines: renderedDimensionLines,
        unitFactor,
        unit,
        updateDimensionLine,
        onMouseDown: onStageMouseDown,
        onMouseMove: onStageMouseMove,
        onMouseUp,
    };
};

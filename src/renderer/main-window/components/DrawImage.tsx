import React, { useEffect, useLayoutEffect, useRef } from "react";

import useImage from "use-image";

import { ImageSet } from "../../../shared/types/ImageSet";

import { PerspectiveImage } from "./PerspectiveImage";

interface DrawImageProps {
    imageSet: ImageSet;
    onInitImage: (image: HTMLImageElement) => void;
    onSelect: () => void;
    isDimensionMode?: boolean;
}
export const DrawImage = (props: DrawImageProps) => {
    const { imageSet, onInitImage, onSelect, isDimensionMode = false } = props;

    // 画像
    const [image] = useImage(imageSet.path);

    const onInitImageRef = useRef(onInitImage);

    useEffect(() => {
        onInitImageRef.current = onInitImage;
    }, [onInitImage]);

    // 画像読み込み後、未初期化のアンカーのみ初期化する
    useLayoutEffect(() => {
        if (image && (!imageSet.initAnchorPos || !imageSet.currentAnchorPos)) {
            onInitImageRef.current(image);
        }
    }, [image, imageSet.initAnchorPos, imageSet.currentAnchorPos]);

    return (
        <>
            {image && image !== undefined && (
                <PerspectiveImage
                    image={image}
                    imageSet={imageSet}
                    onSelect={onSelect}
                    isDimensionMode={isDimensionMode}
                />
            )}
        </>
    );
};

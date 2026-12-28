"use client";

import { useEffect } from "react";
import { prefetchImages, type PrefetchImageInput } from "@/lib/imagePrefetch";

/**
 * Warms image URLs at low priority during browser idle time. Renders nothing,
 * so it can sit inside server or client components beside the images it warms.
 */
export default function PrefetchImages({ images }: { images: (PrefetchImageInput | null | undefined)[] }) {
    const key = JSON.stringify(images);
    useEffect(() => {
        prefetchImages(JSON.parse(key) as PrefetchImageInput[]);
    }, [key]);
    return null;
}

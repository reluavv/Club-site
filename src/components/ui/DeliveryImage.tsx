import Image, { getImageProps, type ImageProps } from "next/image";
import manifest from "@/lib/bundledImages.json";

const bundled = manifest as Record<string, { width: number; file: string }[]>;

export default function DeliveryImage({ src, alt, unoptimized, ...props }: ImageProps) {
    // Dynamic, private, external and already size-selected URLs stay untouched.
    const variants = !unoptimized && typeof src === "string" && Object.hasOwn(bundled, src) ? bundled[src] : undefined;
    if (!variants) {
        const eligible = typeof src !== "string" || /^\/(?:images|avatars)\/(?:[\w-]+\/)*[\w.-]+$/.test(src);
        return <Image {...props} src={src} alt={alt} unoptimized={unoptimized || !eligible} />;
    }

    const { priority, preload, loading, fetchPriority, sizes, ...rest } = props;
    const critical = priority || preload;
    const { props: image } = getImageProps({ ...rest, src, alt, unoptimized: true,
        loading: critical ? "eager" : loading, fetchPriority: critical ? "high" : fetchPriority });
    const displaySizes = sizes ?? (props.width ? `${props.width}px` : "100vw");
    return <picture>
        <source type="image/webp" sizes={displaySizes} srcSet={variants.map(({ width, file }) => `/images/prebuilt/${file} ${width}w`).join(", ")} />
        {/* eslint-disable-next-line @next/next/no-img-element -- prebuilt responsive variants; original is the native picture fallback */}
        <img {...image} />
    </picture>;
}

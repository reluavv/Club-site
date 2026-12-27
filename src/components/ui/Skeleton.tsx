export function Block({ className }: { className: string }) {
    return <div aria-hidden="true" className={`skel ${className}`} />;
}

export function SkeletonText({ lines = 3, className = "" }: { lines?: number; className?: string }) {
    return (
        <div className={`space-y-2 ${className}`} aria-hidden="true">
            {Array.from({ length: lines }).map((_, i) => (
                <Block key={i} className={`h-4 ${i === lines - 1 ? "w-4/6" : "w-full"}`} />
            ))}
        </div>
    );
}

import { NextResponse } from "next/server";

import { getAdminContext } from "@/lib/serverAuthz";
import { getStorageConfig } from "@/lib/objectStorage";

/**
 * Read-only capability check so the gallery UI can offer the object-store
 * upload path only when the server is actually configured for it. Reveals no
 * credential material — just the provider name, a boolean, and any missing
 * variable names.
 */
export async function GET(request: Request) {
    const ctx = await getAdminContext(request);
    if (!ctx) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    if (!ctx.isAdmin) return NextResponse.json({ error: "Admins only." }, { status: 403 });

    const config = getStorageConfig();
    const images = Boolean(process.env.UPLOADTHING_TOKEN);
    return NextResponse.json({
        storageConfigured: images || config !== null,
        videoConfigured: config !== null,
        imageConfigured: images,
        missingKeys: images || config ? [] : ['UPLOADTHING_TOKEN', 'B2_S3_ENDPOINT'],
    }, { headers: { "Cache-Control": "private, no-store" } });
}

import { MAX_GALLERY_UPLOAD_BYTES, sniffMedia } from "@/lib/objectStorage";

const MAX_FORM_BYTES = MAX_GALLERY_UPLOAD_BYTES + 64 * 1024;
const MAX_IMAGE_PIXELS = 64 * 1024 * 1024;

export class MediaUploadError extends Error {
    status: number;
    constructor(message: string, status = 400) {
        super(message);
        this.status = status;
    }
}

/** Count actual bytes before the multipart parser buffers them, even without Content-Length. */
export async function readMediaForm(request: Request, field?: "eventId" | "path") {
    const length = request.headers.get("content-length");
    const contentType = request.headers.get("content-type") ?? "";
    const tooLarge = () => new MediaUploadError("Upload exceeds the 25 MB file limit.", 413);
    if (length !== null && !/^\d+$/.test(length)) throw new MediaUploadError("Invalid upload size.");
    if (Number(length) > MAX_FORM_BYTES) throw tooLarge();
    if (!request.body || !/^multipart\/form-data\s*;/i.test(contentType)) {
        throw new MediaUploadError("Expected a multipart upload.");
    }
    let bytes = 0;
    const limited = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
            bytes += chunk.byteLength;
            if (bytes > MAX_FORM_BYTES) throw tooLarge();
            controller.enqueue(chunk);
        },
    }));
    let form: FormData;
    try {
        form = await new Response(limited, { headers: { "Content-Type": contentType } }).formData();
    } catch {
        if (bytes > MAX_FORM_BYTES) throw tooLarge();
        throw new MediaUploadError("Invalid multipart upload.");
    }
    const file = form.get("file");
    const value = field ? form.get(field) : "";
    if (!(file instanceof File) || typeof value !== "string" || Array.from(form.keys()).length !== (field ? 2 : 1)) {
        throw new MediaUploadError("Invalid upload fields. Provide exactly one file.");
    }
    if (!file.size) throw new MediaUploadError("The selected file is empty.");
    if (file.size > MAX_GALLERY_UPLOAD_BYTES) throw tooLarge();
    return { file, value };
}

/** Check container structure before invoking a video processor; no codec promises here. */
function isMp4(data: Buffer) {
    let movie = false;
    let media = false;
    for (let offset = 0; offset + 8 <= data.length;) {
        const type = data.toString("latin1", offset + 4, offset + 8);
        let size = data.readUInt32BE(offset);
        if (size === 1) {
            if (offset + 16 > data.length || data.readUInt32BE(offset + 8) !== 0) return false;
            size = data.readUInt32BE(offset + 12);
            if (size < 16) return false;
        } else if (size === 0) size = data.length - offset;
        if (size < 8 || size > data.length - offset) return false;
        if (type === "moov" && size > 8) movie = true;
        if (type === "mdat" && size > 8) media = true;
        if (movie && media) return true;
        offset += size;
    }
    return false;
}

/** Walk GIF container blocks without decoding pixels or changing animation bytes. */
function validGif(data: Buffer) {
    if (data.length < 14 || !/^GIF8[79]a$/.test(data.toString('ascii', 0, 6))) return false;
    const width = data.readUInt16LE(6), height = data.readUInt16LE(8);
    if (!width || !height || width * height > MAX_IMAGE_PIXELS) return false;
    let offset = 13 + ((data[10] & 128) ? 3 * (2 << (data[10] & 7)) : 0);
    let frames = 0;
    const blocks = () => {
        while (offset < data.length) {
            const size = data[offset++];
            if (!size) return true;
            offset += size;
        }
        return false;
    };
    while (offset < data.length) {
        switch (data[offset++]) {
            case 0x3b: return frames > 0 && offset === data.length;
            case 0x21:
                if (offset++ >= data.length || !blocks()) return false;
                break;
            case 0x2c: {
                if (offset + 10 > data.length) return false;
                const w = data.readUInt16LE(offset + 4), h = data.readUInt16LE(offset + 6);
                if (!w || !h || data.readUInt16LE(offset) + w > width || data.readUInt16LE(offset + 2) + h > height ||
                    ++frames * width * height > MAX_IMAGE_PIXELS) return false;
                const packed = data[offset + 8];
                offset += 9 + ((packed & 128) ? 3 * (2 << (packed & 7)) : 0);
                if (offset + 1 >= data.length || data[offset] < 2 || data[offset] > 8 || !data[++offset] || !blocks()) return false;
                break;
            }
            default: return false;
        }
    }
    return false;
}

/** Magic bytes are a classifier, not enough on their own to admit a file. */
export async function sniffMediaUpload(data: Buffer) {
    const detected = sniffMedia(data, "");
    if (!detected) return null;
    if (detected.contentType === "image/gif") return validGif(data) ? detected : null;
    if (detected.type === "pdf") {
        return /^%PDF-[12]\.\d/.test(data.toString("latin1", 0, 8)) && data.subarray(-1024).includes("%%EOF") ? detected : null;
    }
    if (detected.contentType === "video/webm") {
        return data.subarray(0, 256).includes("webm") && data.includes(Buffer.from([0x18, 0x53, 0x80, 0x67])) ? detected : null;
    }
    if (detected.contentType === "video/mp4") {
        if (data.length < 16 || data.readUInt32BE() < 16 || data.readUInt32BE() > data.length) return null;
        const brands = data.subarray(8, Math.min(data.readUInt32BE(), 256));
        if (!brands.includes("avif") && !brands.includes("avis")) return isMp4(data) ? detected : null;
        // AVIF and MP4 both use ISO BMFF; an AVIF must never be handed to FFmpeg as MP4.
        detected.type = "image";
        detected.contentType = "image/avif";
    }
    try {
        const sharp = (await import("sharp")).default;
        const image = sharp(data, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: "error" });
        const meta = await image.metadata();
        const format = meta.format === "heif" && meta.compression === "av1" ? "avif" : meta.format;
        if (`image/${format}` !== detected.contentType || !meta.width || !meta.height) return null;
        if (meta.width * meta.height * (meta.pages ?? 1) > MAX_IMAGE_PIXELS) return null;
        // Decode a bounded preview: metadata alone can succeed on a truncated image.
        await image.resize(1, 1).raw().toBuffer();
        return detected;
    } catch {
        return null;
    }
}

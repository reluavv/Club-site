// Exception messages can contain document paths, request values, credentials,
// or provider payloads. Keep only known diagnostic fragments; never log the
// original exception, stack header, gRPC metadata, or request body.
const safeMessages = [
    /Failed to initialize Google Cloud Firestore client with the available credentials/i,
    /Invalid FIREBASE_ADMIN_KEY environment variable/i,
    /FIRESTORE_DATABASE_ID is required/i,
    /Firebase app named .*? already exists/i,
    /Firestore transactions require all reads to be executed before all writes/i,
    /Cannot use "undefined" as a Firestore value/i,
    /Couldn't serialize object of type "(?:FieldValue|Timestamp|DocumentReference|GeoPoint)"/i,
    /Cannot (?:read|set) properties of (?:undefined|null)/i,
    /is not a function\b/i,
    /Invalid (?:time value|language tag|time zone)/i,
    /(?:UNAUTHENTICATED|PERMISSION_DENIED|FAILED_PRECONDITION|DEADLINE_EXCEEDED|UNAVAILABLE|INVALID_ARGUMENT|ABORTED|NOT_FOUND|RESOURCE_EXHAUSTED|ALREADY_EXISTS)\b/,
    /\binvalid_grant\b/i,
    /\b(?:ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND)\b/,
];

export function safeErrorDetails(error: unknown) {
    const failure = error instanceof Error ? error : undefined;
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    const name = failure?.name;
    const message = failure?.message ?? (typeof error === 'string' ? error : '');
    const failedCall = /is not a function\b/.test(message) && message.match(/\b(getAdminContext|verifyAuthToken|checkRateLimit|canHackopoly|unref|increment|hasOwn|getAdminFirestore|verifyIdToken|resolveRolePermissions|includes)\b(?=[)\s]* is not a function)/)?.[1];
    return {
        code: typeof code === 'number' && Number.isInteger(code) ? code
            : typeof code === 'string' && /^(?:(?:app|auth|firestore)\/[a-z-]{1,48}|E[A-Z]{2,24}|ERR_[A-Z_]{2,48})$/.test(code) ? code
            : name && /^(?:Type|Range|Reference|Syntax|Firebase|FirebaseFirestore)?Error$/.test(name) ? name : 'UNKNOWN',
        message: failedCall ? `${failedCall} is not a function` : safeMessages.map(pattern => message.match(pattern)?.[0]).filter(Boolean).map(fragment =>
            fragment!.startsWith('Firebase app named') ? 'Firebase app already exists' : fragment).join('; ') || '[unrecognized exception message withheld]',
        stack: (failure?.stack ?? '').split('\n').slice(1, 13).flatMap(frame => {
            const match = frame.match(/(?:^\s*at\s+|[(/\\])((?:[\w.-]+\.)?(?:[cm]?[jt]sx?)):(\d+):(\d+)\)?\s*$/);
            return match ? [`${match[1]}:${match[2]}:${match[3]}`] : [];
        }),
    };
}
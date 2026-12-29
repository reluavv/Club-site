import { initializeApp, getApps, cert, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

/**
 * Server-side Firebase Admin SDK initialization.
 *
 * Uses a service account key stored as a base64-encoded JSON string
 * in the FIREBASE_ADMIN_KEY environment variable.
 *
 * Fallback: If FIREBASE_ADMIN_KEY is not set, initializes with
 * project ID only (works on GCP-hosted environments with default credentials).
 *
 * Database ID: Uses FIRESTORE_DATABASE_ID env var. Required — no silent fallback to (default).
 */

let adminApp: App;

function getAdminApp(): App {
    if (adminApp) return adminApp;

    const existingApp = getApps().find(app => app.name === '[DEFAULT]');
    if (existingApp) {
        adminApp = existingApp;
        return adminApp;
    }
    const encodedKey = process.env.FIREBASE_ADMIN_KEY;

    if (encodedKey) {
        try {
            const serviceAccount = JSON.parse(
                Buffer.from(encodedKey, 'base64').toString('utf-8')
            );
            adminApp = initializeApp({
                credential: cert(serviceAccount),
                projectId: serviceAccount.project_id,
            });
        } catch {
            console.error('Firebase Admin credentials could not be loaded.');
            throw new Error('Invalid FIREBASE_ADMIN_KEY environment variable');
        }
    } else {
        // Fallback for environments with default credentials (GCP)
        adminApp = initializeApp({
            projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        });
    }

    return adminApp;
}

// Database ID for Admin SDK — required, no silent fallback to (default)
function getDatabaseId(): string {
    const id = process.env.FIRESTORE_DATABASE_ID;
    if (!id || id.trim() === "") {
        throw new Error("FIRESTORE_DATABASE_ID is required. Set it in .env.local (e.g., default-clone).");
    }
    return id.trim();
}

// Lazy-initialized exports
export function getAdminAuth() {
    // Firestore accepts only ADC or a service-account credential. Keep the
    // inert emulator Auth token on a separate app, never on the Firestore app.
    if (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === 'demo-relu' &&
        process.env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9197' &&
        process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8197') {
        const name = 'relu-local-auth';
        const app = getApps().find(app => app.name === name) ?? initializeApp({ projectId: 'demo-relu', credential: {
            getAccessToken: async () => ({ access_token: 'owner', expires_in: 3600 }),
        } }, name);
        return getAuth(app);
    }
    return getAuth(getAdminApp());
}

export function getAdminFirestore() {
    return getFirestore(getAdminApp(), getDatabaseId());
}

export function getAdminStorageBucket() {
    const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
    if (!bucket) throw new Error('Firebase Storage bucket is not configured');
    return getStorage(getAdminApp()).bucket(bucket);
}

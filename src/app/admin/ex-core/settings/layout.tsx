import type { Metadata } from 'next';
import { adminMetadata } from '@/lib/seo';

export const metadata: Metadata = adminMetadata('/ex-core/settings');

export default function WorkspaceRouteLayout({ children }: { children: React.ReactNode }) {
    return children;
}

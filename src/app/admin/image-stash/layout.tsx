import type { Metadata } from 'next';
import { adminMetadata } from '@/lib/seo';

export const metadata: Metadata = adminMetadata('/image-stash');

export default function WorkspaceRouteLayout({ children }: { children: React.ReactNode }) {
    return children;
}

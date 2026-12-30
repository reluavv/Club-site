import type { Metadata } from 'next';
import { adminMetadata } from '@/lib/seo';

export const metadata: Metadata = adminMetadata('/profile');

export default function WorkspaceRouteLayout({ children }: { children: React.ReactNode }) {
    return children;
}

import type { Metadata } from 'next';
import { appMetadata } from '@/lib/seo';

export const metadata: Metadata = appMetadata('/forms/[id]');

export default function FormRouteLayout({ children }: { children: React.ReactNode }) {
    return children;
}

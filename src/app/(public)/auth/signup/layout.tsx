import type { Metadata } from 'next';
import { appMetadata } from '@/lib/seo';

export const metadata: Metadata = appMetadata('/auth/signup');

export default function Layout({ children }: { children: React.ReactNode }) {
    return children;
}

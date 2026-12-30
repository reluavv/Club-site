import type { Metadata } from 'next';
import { appMetadata } from '@/lib/seo';

export const metadata: Metadata = appMetadata('/forms');

export default function FormsLayout({ children }: { children: React.ReactNode }) {
    return children;
}

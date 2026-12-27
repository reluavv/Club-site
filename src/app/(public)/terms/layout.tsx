import { publicMetadata } from '@/lib/seo';

export const metadata = publicMetadata('/terms');

export default function Layout({ children }: { children: React.ReactNode }) {
    return children;
}
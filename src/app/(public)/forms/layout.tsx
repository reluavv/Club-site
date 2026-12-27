import type { Metadata } from 'next';
import { privateRobots } from '@/lib/seo';

export const metadata: Metadata = {
    title: 'Forms and Registration',
    description: 'Find open ReLU registrations and forms.',
    robots: privateRobots,
};

export default function FormsLayout({ children }: { children: React.ReactNode }) {
    return children;
}

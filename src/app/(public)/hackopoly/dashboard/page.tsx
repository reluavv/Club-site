import { redirect } from 'next/navigation';
import { editionPath } from '@/lib/hackopoly/logic';
import { publicDiscovery } from '@/lib/hackopoly/public';

export const dynamic = 'force-dynamic';
export default async function LegacyDashboard() {
    const data = await publicDiscovery().catch(() => null);
    redirect(data?.active ? `${editionPath(data.active.code)}/dashboard` : '/hackopoly');
}

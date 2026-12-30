import OrganiserHub from '@/components/hackopoly/OrganiserHub';
import { id } from '@/lib/hackopoly/model';

export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ edition?: string; view?: string }> }) {
    const params = await searchParams;
    const edition = id.safeParse(params.edition);
    return <OrganiserHub section="scores" initialId={edition.success ? edition.data : ''} initialView={params.view === 'standings' ? 'standings' : ''} />;
}

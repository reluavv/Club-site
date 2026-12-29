import OrganiserHub from '@/components/hackopoly/OrganiserHub';
import { id } from '@/lib/hackopoly/model';

export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ edition?: string }> }) {
    const edition = id.safeParse((await searchParams).edition);
    return <OrganiserHub section="statements" initialId={edition.success ? edition.data : ''} />;
}

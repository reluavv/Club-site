import { homepageBanner } from '@/lib/hackopoly/public';
import { json } from '@/lib/hackopoly/server';

export async function GET() {
    return json(await homepageBanner().catch(() => null));
}

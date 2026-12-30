import { Timestamp } from 'firebase-admin/firestore';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { canShareDelivery, DELIVERY_VARY, PRIVATE_NO_STORE } from '@/lib/cachePolicy';
import { publicRead } from '@/lib/publicRead';
import { sitemapXml } from '@/lib/sitemapXml';

export const dynamic = 'force-dynamic';

const readSitemap = publicRead(async () => {
    const snapshot = await getAdminFirestore().collection('events')
        .select('publication', 'title', 'image', 'updatedAt', 'createdAt', 'hackopolyCode').get();
    return sitemapXml(snapshot.docs.filter(doc => !doc.get('hackopolyCode')).map(doc => {
        const row = doc.data();
        return {
            id: doc.id, publication: row.publication, title: row.title,
            image: typeof row.image === 'string' ? row.image : undefined,
            updatedAt: row.updatedAt instanceof Timestamp ? row.updatedAt.toDate() : undefined,
            createdAt: row.createdAt instanceof Timestamp ? row.createdAt.toDate() : undefined,
        };
    }));
});

export async function GET(request: Request) {
    if (process.env.VERCEL || process.env.RELU_NOINDEX === '1' || process.env.NEXT_PUBLIC_RELU_PREVIEW === 'readonly') {
        return new Response(null, { status: 404, headers: {
            'Cache-Control': PRIVATE_NO_STORE, 'X-Robots-Tag': 'noindex, nofollow',
        } });
    }
    try {
        const xml = await readSitemap();
        return new Response(xml, { headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': canShareDelivery(request) && !new URL(request.url).search &&
                !['rsc', 'next-router-state-tree', 'next-router-prefetch', 'next-router-segment-prefetch'].some(h => request.headers.has(h))
                ? 'public, max-age=300, s-maxage=300' : PRIVATE_NO_STORE,
            Vary: DELIVERY_VARY,
        } });
    } catch {
        console.warn('Public sitemap event inventory unavailable.');
        return new Response('Sitemap temporarily unavailable', { status: 503, headers: {
            'Cache-Control': PRIVATE_NO_STORE, 'Retry-After': '300',
        } });
    }
}

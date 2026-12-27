import { MetadataRoute } from 'next';
import { APP_METADATA } from '@/lib/constants';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: '*',
            allow: '/',
            // Let crawlers read page-level noindex on account and form URLs.
            disallow: ['/api/', '/api$'],
        },
        sitemap: `${APP_METADATA.SITE_URL}/sitemap.xml`,
    };
}

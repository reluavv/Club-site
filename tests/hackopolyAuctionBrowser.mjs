import assert from 'node:assert/strict';

export async function smokeAuctionRoom({ origin, code, user, domain, cto, editionId }) {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const tab = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', reducedMotion: 'reduce' });
        tab.setDefaultTimeout(45000);
        tab.setDefaultNavigationTimeout(90000);
        const errors = [];
        tab.on('pageerror', error => errors.push(error.message));
        const path = `/hackopoly/editions/${code}/auction`;
        await tab.goto(`${origin}/auth/login?redirect=${encodeURIComponent(path)}`);
        await tab.getByLabel('Email', { exact: true }).fill(user.email);
        await tab.getByLabel('Password', { exact: true }).fill(user.password);
        await tab.getByRole('button', { name: 'Sign in', exact: true }).click();
        await tab.waitForURL(`${origin}${path}`);
        await tab.getByRole('heading', { name: 'Live auction', exact: true }).waitFor();
        await tab.getByText('Live connection', { exact: true }).waitFor();
        await tab.getByRole('heading', { name: `${domain}-0 · Your position` }).waitFor();
        await tab.getByRole('heading', { name: 'Statement order and capacity' }).waitFor();
        await tab.getByRole('heading', { name: 'Private fallback rankings' }).waitFor();
        assert.ok(await tab.getByRole('button', { name: 'Place bid' }).isDisabled(), 'Prepare must not start accepting bids');
        assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const host = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        host.setDefaultTimeout(45000);
        host.setDefaultNavigationTimeout(90000);
        host.on('pageerror', error => errors.push(error.message));
        await host.goto(`${origin}/auth/login`);
        await host.getByLabel('Email', { exact: true }).fill(cto.email);
        await host.getByLabel('Password', { exact: true }).fill(cto.password);
        await host.getByRole('button', { name: 'Sign in', exact: true }).click();
        await host.getByRole('link', { name: 'Hackopoly', exact: true }).click();
        await host.getByLabel('Current workspace edition').selectOption(editionId);
        await host.getByRole('navigation', { name: 'Hackopoly workspace' }).getByRole('link', { name: 'Auction', exact: true }).click();
        await host.getByLabel('Auction domain').selectOption(domain);
        await host.getByText('Live connection', { exact: true }).waitFor();
        assert.equal(await host.getByRole('button', { name: 'Finalise remaining allocations' }).count(), 0);
        await host.getByRole('button', { name: 'Prepare next round' }).click();
        await host.getByRole('button', { name: 'Open five-second bidding' }).waitFor();
        await tab.getByText('Preparation', { exact: true }).waitFor();
        assert.ok(await tab.getByRole('button', { name: 'Place bid' }).isDisabled());
        assert.deepEqual(errors, []);
        console.log('Chrome auction smoke: mobile captain and desktop host saw the same preparation state; host preview worked, early finalisation was hidden, and bidding stayed closed.');
    } finally { await browser.close(); }
}

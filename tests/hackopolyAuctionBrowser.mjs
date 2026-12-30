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
        await tab.getByRole('heading', { name: 'Your bid', exact: true }).waitFor();
        await tab.getByText('Live bids and auction details', { exact: true }).click();
        await tab.getByRole('heading', { name: 'Statement order and capacity' }).waitFor();
        await tab.getByRole('heading', { name: 'Rank your backup choices' }).waitFor();
        const increments = tab.getByRole('group', { name: 'Bid increments' }).getByRole('button');
        assert.equal(await increments.count(), 5);
        assert.equal(await tab.getByRole('spinbutton').count(), 0);
        for (let i = 0; i < 5; i++) {
            assert.equal(await increments.nth(i).getAttribute('aria-label'), `+${i + 1}: bid ${i + 10} points`);
            assert.ok(await increments.nth(i).isDisabled(), 'Preparation must not accept bids');
        }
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
        await host.getByRole('button', { name: 'Open 10-second bidding' }).waitFor();
        await tab.getByText('Preparation', { exact: true }).waitFor();
        assert.ok(await increments.first().isDisabled());
        const hostClock = host.getByLabel('Time remaining', { exact: true });
        const captainClock = tab.getByLabel('Time remaining', { exact: true });
        await host.getByRole('button', { name: 'Open 10-second bidding' }).click();
        await Promise.all([hostClock.waitFor(), captainClock.waitFor()]);
        const opening = tab.getByRole('button', { name: 'Take an opening slot · 10 pts' });
        assert.ok(await opening.isEnabled());
        await tab.getByRole('heading', { name: 'Provisional winners' }).waitFor();
        const [hostSeconds, captainSeconds] = (await Promise.all([hostClock.textContent(), captainClock.textContent()])).map(Number);
        assert.ok(hostSeconds > 5 && hostSeconds <= 10 && captainSeconds > 5 && captainSeconds <= 10);
        assert.ok(Math.abs(hostSeconds - captainSeconds) < 1, `Clocks diverged: ${hostSeconds}s vs ${captainSeconds}s`);
        await hostClock.waitFor({ state: 'hidden', timeout: 20000 });
        await captainClock.waitFor({ state: 'hidden' });
        await host.getByRole('button', { name: 'Prepare next round' }).click();
        await host.getByRole('button', { name: 'Open 10-second bidding' }).waitFor();
        await tab.evaluate(() => window.scrollTo(0, 0));
        await tab.getByRole('link', { name: 'Team dashboard' }).click();
        await tab.getByRole('heading', { name: 'Open the auction room' }).waitFor();
        await tab.getByText('available points', { exact: false }).first().waitFor();
        await tab.setViewportSize({ width: 1440, height: 900 });
        await tab.emulateMedia({ colorScheme: 'dark' });
        await tab.goto(`${origin}/hackopoly/editions/${code}/leaderboard`);
        await tab.getByRole('heading', { name: 'Leaderboard', exact: true }).waitFor();
        await tab.getByText('Live rankings aren’t available right now.', { exact: true }).waitFor();
        assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        console.log('Chrome auction smoke: mobile captain and desktop host saw the same preparation state; preparation kept bidding closed, both views agreed on the 10-second countdown, and the idle round settled automatically.');
    } finally { await browser.close(); }
}

export async function smokePublishedResults({ origin, code, user }) {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
        page.setDefaultTimeout(45000);
        const path = `/hackopoly/editions/${code}/leaderboard`;
        await page.goto(`${origin}/auth/login?redirect=${encodeURIComponent(path)}`);
        await page.getByLabel('Email', { exact: true }).fill(user.email);
        await page.getByLabel('Password', { exact: true }).fill(user.password);
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.getByRole('heading', { name: 'Results', exact: true }).waitFor();
        await page.getByRole('heading', { name: 'Final score' }).waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        console.log('Chrome participant results: published private score rendered after sign-in at mobile width.');
    } finally { await browser.close(); }
}

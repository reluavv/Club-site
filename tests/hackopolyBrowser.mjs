import assert from 'node:assert/strict';

export async function smokeRegistration({ origin, eventId, eventName, user, cto, code }) {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const page = await mobile.newPage();
        const errors = [];
        const observe = tab => {
            tab.on('pageerror', error => errors.push(error.message));
            tab.on('console', event => { if (event.type() === 'error' && /hydrat|Minified React/i.test(event.text())) errors.push(event.text()); });
        };
        observe(page);
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
        page.setDefaultTimeout(30000);
        page.setDefaultNavigationTimeout(90000);
        const landing = await page.goto(`${origin}/hackopoly`, { waitUntil: 'domcontentloaded' });
        assert.equal(landing.status(), 200);
        const publicRegister = page.getByRole('link', { name: 'Register your team', exact: true });
        await publicRegister.waitFor();
        assert.equal(await publicRegister.getAttribute('data-primary'), 'true');
        await page.getByRole('link', { name: 'Edition details', exact: true }).click();
        await page.getByRole('heading', { name: eventName, exact: true }).waitFor();
        assert.equal(await publicRegister.getAttribute('href'), `/hackopoly/editions/${code}/register`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        const cta = page.getByRole('link', { name: 'Register your team' });
        await cta.waitFor({ state: 'visible' });
        const registerPath = `/hackopoly/editions/${code}/register`;
        assert.equal(await cta.getAttribute('href'), registerPath);
        assert.equal(await page.locator('.hk-banner').evaluate(element => getComputedStyle(element).colorScheme), 'light');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await cta.focus();
        await page.keyboard.press('Enter');
        await page.getByRole('heading', { name: `${eventName} registration`, exact: true }).waitFor();
        await page.getByRole('button', { name: 'Sign in to register' }).click();
        await page.waitForURL(url => url.pathname === '/auth/login' && url.searchParams.get('redirect') === registerPath);
        await page.getByLabel('Email', { exact: true }).fill(user.email);
        await page.getByLabel('Password', { exact: true }).fill(user.password);
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.getByRole('heading', { name: `${eventName} registration`, exact: true }).waitFor();
        await page.goto(`${origin}/events?event=${eventId}`);
        await page.getByRole('heading', { name: 'Events & workshops' }).waitFor();
        assert.equal(await page.getByRole('heading', { name: eventName, exact: true }).count(), 0);
        await mobile.close();
        const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        desktop.setDefaultTimeout(30000);
        desktop.setDefaultNavigationTimeout(90000);
        observe(desktop);
        await desktop.emulateMedia({ colorScheme: 'dark' });
        await desktop.goto(`${origin}/hackopoly/editions/${code}`);
        await desktop.getByRole('heading', { name: 'Synthetic A', exact: true }).waitFor();
        assert.equal(await desktop.locator('.hk-shell').evaluate(element => getComputedStyle(element).colorScheme), 'dark');
        await desktop.goto(`${origin}/auth/login`);
        await desktop.getByLabel('Email', { exact: true }).fill(cto.email);
        await desktop.getByLabel('Password', { exact: true }).fill(cto.password);
        await desktop.getByRole('button', { name: 'Sign in', exact: true }).click();
        await desktop.getByRole('link', { name: 'Hackopoly', exact: true }).click();
        await desktop.getByRole('heading', { name: 'Hackopoly · Overview' }).waitFor();
        await desktop.getByLabel('Current workspace edition').selectOption({ label: `${code} · Synthetic A (Upcoming)` });
        await desktop.getByRole('heading', { name: `Synthetic A · ${code}`, exact: true }).waitFor();
        await desktop.getByRole('heading', { name: 'Edition workflow', exact: true }).waitFor();
        const wizard = desktop.locator('details').filter({ has: desktop.getByText('New or duplicate edition', { exact: true }) });
        await wizard.locator('summary').click();
        await wizard.getByLabel('Edition code', { exact: false }).fill(`W-${code}`);
        await wizard.getByLabel('Edition title').fill('Wizard smoke draft');
        await wizard.getByRole('button', { name: 'Continue', exact: true }).click();
        await wizard.getByLabel('Event starts (IST)', { exact: true }).fill('2028-01-15T09:00');
        assert.equal(await wizard.getByLabel('Event ends (IST)', { exact: true }).inputValue(), '2028-01-16T09:00');
        await wizard.getByRole('button', { name: 'Continue', exact: true }).click();
        await wizard.getByRole('button', { name: 'Create draft', exact: true }).click();
        await desktop.getByRole('heading', { name: `Wizard smoke draft · W-${code}`, exact: true }).waitFor();
        await desktop.getByRole('button', { name: 'Delete unused draft', exact: true }).click();
        await desktop.getByRole('dialog').getByRole('button', { name: 'Delete unused draft and registration event' }).click();
        await desktop.getByText('Edition deleted.', { exact: true }).first().waitFor();
        assert.deepEqual(errors, []);
        console.log('Chrome light/dark smoke passed: mobile registration and login return, hidden event listing, approved admin workspace, IST wizard and draft deletion.');
    } finally { await browser.close(); }
}

export async function smokePurchase({ origin, code, user, balance }) {
    const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const tab = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', reducedMotion: 'reduce' });
        tab.setDefaultTimeout(30000);
        tab.setDefaultNavigationTimeout(90000);
        const errors = [];
        tab.on('pageerror', error => errors.push(error.message));
        tab.on('console', event => { if (event.type() === 'error' && /hydrat|Minified React/i.test(event.text())) errors.push(event.text()); });
        const dashboard = `/hackopoly/editions/${code}/dashboard`;
        await tab.goto(`${origin}/auth/login?redirect=${encodeURIComponent(dashboard)}`);
        await tab.getByLabel('Email', { exact: true }).fill(user.email);
        await tab.getByLabel('Password', { exact: true }).fill(user.password);
        await tab.getByRole('button', { name: 'Sign in', exact: true }).click();
        await tab.getByRole('navigation', { name: 'Edition team tools' }).getByRole('link', { name: 'Statements' }).click();
        await tab.getByRole('complementary', { name: 'Bidding status' }).getByText('Purchases open').waitFor();
        const deed = tab.getByRole('article').filter({ has: tab.getByRole('heading', { name: 'Synthetic TWO', exact: true }) });
        await deed.getByText('Read full statement').click();
        await deed.getByText('Synthetic statement body.', { exact: true }).waitFor();
        await deed.getByRole('button', { name: 'Buy statement' }).click();
        const dialog = tab.getByRole('dialog');
        await dialog.getByText(/Balance after:/).waitFor();
        const write = tab.waitForResponse(response => new URL(response.url()).pathname === '/api/hackopoly/purchase' && response.request().method() === 'POST');
        await dialog.getByRole('button', { name: 'Buy statement' }).click();
        const response = await write;
        assert.equal(response.status(), 200);
        const receipt = await response.json();
        await deed.getByText('Assigned to your team').waitFor();
        const wallet = tab.getByLabel('Points wallet');
        await wallet.getByText(String(balance - 110), { exact: true }).waitFor();
        assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        console.log('Chrome gameplay passed: signed-in mobile dashboard, market, full statement, confirmation, allocation and wallet update.');
        return receipt.purchaseId;
    } finally { await browser.close(); }
}

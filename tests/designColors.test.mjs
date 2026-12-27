import test from 'node:test';
import assert from 'node:assert/strict';
import { DESIGN_COLORS, parseDesignColors } from '../src/lib/designColors.ts';

test('design color preferences merge valid saved hex values and ignore malformed data', () => {
    assert.deepEqual(parseDesignColors(null), { ...DESIGN_COLORS });
    const saved = parseDesignColors(JSON.stringify({
        '--color-bg': '#A1B2C3',
        '--color-accent': 'not-a-color',
        '--unknown': '#ffffff',
    }));
    assert.equal(saved['--color-bg'], '#a1b2c3');
    assert.equal(saved['--color-accent'], DESIGN_COLORS['--color-accent']);
    assert.equal('--unknown' in saved, false);
    for (const invalid of ['{', '[]', 'null', '"#ffffff"']) {
        assert.deepEqual(parseDesignColors(invalid), { ...DESIGN_COLORS });
    }
});

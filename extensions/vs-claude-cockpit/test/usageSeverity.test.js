'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseUsage, usageSeverity } = require('../src/data/usage');

const NOW = new Date(2026, 11, 4, 18, 0).getTime();
const make = (five, week) => parseUsage(JSON.stringify({
	five_hour_pct: five, seven_day_pct: week, at: NOW / 1000,
	five_hour_resets_at: NOW / 1000 + 3600, seven_day_resets_at: NOW / 1000 + 86400 * 2,
}), NOW);
const brief = (five, week) => { const s = usageSeverity(make(five, week)); return { level: s.level, background: s.background, high: s.tooltip.split('\n').filter(l => / is at /.test(l)).map(l => l.split(' is at ')[0]) }; };

test('usageSeverity: neutral below 80, orange from 80, red from 95, either limit counts, tooltip names the high limits', () => {
	assert.deepStrictEqual({
		low: brief(79, 10),
		warnFive: brief(80, 10),
		warnWeek: brief(10, 94),
		errWeek: brief(10, 95),
		errFive: brief(100, 85),
		both: brief(85, 81),
		noData: usageSeverity({ ok: false, message: 'No usage file' }),
		tip: usageSeverity(make(96, 10)).tooltip.split('\n')[0],
	}, {
		low: { level: 'neutral', background: undefined, high: [] },
		warnFive: { level: 'warning', background: 'statusBarItem.warningBackground', high: ['5-hour limit'] },
		warnWeek: { level: 'warning', background: 'statusBarItem.warningBackground', high: ['Weekly limit'] },
		errWeek: { level: 'error', background: 'statusBarItem.errorBackground', high: ['Weekly limit'] },
		errFive: { level: 'error', background: 'statusBarItem.errorBackground', high: ['5-hour limit', 'Weekly limit'] },
		both: { level: 'warning', background: 'statusBarItem.warningBackground', high: ['5-hour limit', 'Weekly limit'] },
		noData: { level: 'neutral', background: undefined, tooltip: 'No usage file' },
		tip: '5-hour limit is at 96%, resets at ' + make(96, 10).fiveReset,
	});
});

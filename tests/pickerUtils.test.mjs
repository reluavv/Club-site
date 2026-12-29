import test from 'node:test';
import assert from 'node:assert/strict';
import {
    addMonths,
    buildCalendarCells,
    daysInMonth,
    formatDateTimeDisplay,
    formatTimeDisplay,
    getDateValidationError,
    getTimeValidationError,
    isDateDisabled,
    isMonthOutOfRange,
    isValidIsoDate,
    isValidTime24,
    joinDateTimeLocal,
    parseIsoDate,
    partsToTime24,
    shiftIsoDate,
    splitDateTimeLocal,
    time24ToParts,
} from '../src/lib/pickerUtils.ts';

test('ISO date validation rejects impossible calendar dates', () => {
    assert.ok(isValidIsoDate('2026-02-28'));
    assert.equal(isValidIsoDate('2026-02-29'), false); // non-leap year
    assert.ok(isValidIsoDate('2024-02-29')); // leap year
    assert.ok(isValidIsoDate('2000-02-29'));
    assert.equal(isValidIsoDate('1900-02-29'), false); // century non-leap
    assert.equal(isValidIsoDate('2026-13-01'), false);
    assert.equal(isValidIsoDate('2026-00-10'), false);
    assert.equal(isValidIsoDate('2026-1-5'), false);
    assert.equal(isValidIsoDate(''), false);
    assert.equal(isValidIsoDate(null), false);
    assert.deepEqual(parseIsoDate('2026-07-13'), { year: 2026, month: 7, day: 13 });
});

test('calendar grid covers whole weeks starting Sunday with adjacent month days marked', () => {
    // July 2026 starts on Wednesday (getUTCDay() === 3)
    const cells = buildCalendarCells(2026, 7);
    assert.equal(cells.length % 7, 0);
    assert.equal(cells.length, 35);
    assert.equal(cells[0].iso, '2026-06-28');
    assert.equal(cells[0].inMonth, false);
    assert.equal(cells[3].iso, '2026-07-01');
    assert.equal(cells[3].inMonth, true);
    assert.equal(cells.at(-1).iso, '2026-08-01');
    assert.equal(cells.at(-1).inMonth, false);
    assert.equal(daysInMonth(2024, 2), 29);
    assert.equal(daysInMonth(2026, 2), 28);
});

test('month and day arithmetic handles year and month boundaries without UTC shifts', () => {
    assert.deepEqual(addMonths(2026, 1, -1), { year: 2025, month: 12 });
    assert.deepEqual(addMonths(2026, 12, 1), { year: 2027, month: 1 });
    assert.deepEqual(addMonths(2024, 3, -14), { year: 2023, month: 1 });
    assert.equal(shiftIsoDate('2024-02-28', 1), '2024-02-29');
    assert.equal(shiftIsoDate('2024-03-01', -1), '2024-02-29');
    assert.equal(shiftIsoDate('2025-12-31', 1), '2026-01-01');
});

test('date bounds and validation messages match native required/min/max expectations', () => {
    assert.equal(isDateDisabled('2026-05-09', '2026-05-10', undefined), true);
    assert.equal(isDateDisabled('2026-05-10', '2026-05-10', undefined), false);
    assert.equal(isDateDisabled('2026-05-11', undefined, '2026-05-10'), true);
    assert.equal(isMonthOutOfRange(2026, 4, '2026-05-10', undefined), true);
    assert.equal(isMonthOutOfRange(2026, 5, '2026-05-10', undefined), false);

    assert.ok(getDateValidationError('', { required: true }));
    assert.equal(getDateValidationError('', { required: false }), '');
    assert.ok(getDateValidationError('2026-05-09', { min: '2026-05-10' }));
    assert.ok(getDateValidationError('2026-05-11', { max: '2026-05-10' }));
    assert.equal(getDateValidationError('2026-05-10', { min: '2026-05-10', max: '2026-05-10' }), '');
});

test('time 12-hour conversions and HH:mm output round-trip accurately', () => {
    assert.equal(isValidTime24('00:00'), true);
    assert.equal(isValidTime24('23:59'), true);
    assert.equal(isValidTime24('24:00'), false);
    assert.equal(isValidTime24('9:00'), false);

    assert.equal(formatTimeDisplay('00:00'), '12:00 AM');
    assert.equal(formatTimeDisplay('12:00'), '12:00 PM');
    assert.equal(formatTimeDisplay('13:05'), '01:05 PM');
    assert.equal(formatTimeDisplay('14:30'), '02:30 PM');
    assert.equal(formatTimeDisplay('14:30', false), '14:30');

    assert.equal(partsToTime24({ hour: '12', minute: '00', period: 'AM' }), '00:00');
    assert.equal(partsToTime24({ hour: '12', minute: '00', period: 'PM' }), '12:00');
    assert.equal(partsToTime24({ hour: '01', minute: '30', period: 'PM' }), '13:30');
    assert.equal(partsToTime24({ hour: '23', minute: '15', period: 'AM' }, false), '23:15');

    assert.deepEqual(time24ToParts('00:15'), { hour: '12', minute: '15', period: 'AM' });
    assert.deepEqual(time24ToParts('23:45'), { hour: '11', minute: '45', period: 'PM' });

    assert.equal(getTimeValidationError('', { required: true }), 'Please select a time.');
    assert.ok(getTimeValidationError('10:00', { min: '11:00' }));
    assert.ok(getTimeValidationError('15:00', { max: '14:30' }));
    assert.equal(getTimeValidationError('11:30', { min: '11:00', max: '14:30' }), '');
});

test('datetime-local strings split, join and format cleanly', () => {
    assert.deepEqual(splitDateTimeLocal('2026-07-13T14:30'), { date: '2026-07-13', time: '14:30' });
    assert.deepEqual(splitDateTimeLocal('2026-07-13 14:30'), { date: '2026-07-13', time: '14:30' });
    assert.deepEqual(splitDateTimeLocal('bad'), { date: '', time: '' });
    assert.equal(joinDateTimeLocal('2026-07-13', '14:30'), '2026-07-13T14:30');
    assert.equal(joinDateTimeLocal('2026-07-13', ''), '2026-07-13T00:00');
    assert.equal(joinDateTimeLocal('', '14:30'), '');
    assert.equal(formatDateTimeDisplay('2026-07-13T14:30'), '2026-07-13 · 02:30 PM');
});

/**
 * Pure date/time helpers for the custom picker components.
 *
 * Date strings are civil `YYYY-MM-DD` values and time strings are 24-hour
 * `HH:mm` values, matching the values previously produced by native inputs.
 * Calendar math uses UTC getters with an explicit year fix so time zones and
 * years 0–99 can never shift a chosen day.
 */

export const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
] as const;

export const MONTH_NAMES_SHORT = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

export const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

export function pad2(value: number): string {
    return String(value).padStart(2, "0");
}

function makeUtcDate(year: number, month: number, day: number): Date {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year >= 0 && year < 100) date.setUTCFullYear(year);
    return date;
}

function fromUtcDate(date: Date): { year: number; month: number; day: number } {
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function isLeapYear(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Month is 1-based (1–12). */
export function daysInMonth(year: number, month: number): number {
    if (month === 2) return isLeapYear(year) ? 29 : 28;
    return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 30;
}

export function parseIsoDate(value: unknown): { year: number; month: number; day: number } | null {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split("-").map(Number);
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
    return { year, month, day };
}

export function isValidIsoDate(value: unknown): value is string {
    return parseIsoDate(value) !== null;
}

export function formatIsoDate(year: number, month: number, day: number): string {
    return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

/** Today's date in the viewer's local time zone (never UTC-shifted). */
export function getTodayIso(now: Date = new Date()): string {
    return formatIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function formatTimeOfDay(date: Date = new Date()): string {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatDateLong(iso: string): string {
    const parsed = parseIsoDate(iso);
    if (!parsed) return iso;
    return `${parsed.day} ${MONTH_NAMES[parsed.month - 1]} ${parsed.year}`;
}

export interface CalendarCell {
    iso: string;
    day: number;
    year: number;
    month: number; // 1-based
    inMonth: boolean;
}

/** Six-or-fewer Sunday-first weeks covering the given 1-based month. */
export function buildCalendarCells(year: number, month: number): CalendarCell[] {
    const first = makeUtcDate(year, month, 1);
    const offset = first.getUTCDay();
    const cursor = makeUtcDate(year, month, 1 - offset);
    const count = offset + daysInMonth(year, month);
    const total = Math.ceil(count / 7) * 7;
    const cells: CalendarCell[] = [];
    for (let i = 0; i < total; i++) {
        const parts = fromUtcDate(cursor);
        cells.push({
            iso: formatIsoDate(parts.year, parts.month, parts.day),
            day: parts.day,
            year: parts.year,
            month: parts.month,
            inMonth: parts.month === month && parts.year === year,
        });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return cells;
}

/** Add months to a 1-based month; returns a normalized 1-based month. */
export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
    const index = year * 12 + (month - 1) + delta;
    const nextYear = Math.floor(index / 12);
    const nextMonth = (index % 12 + 12) % 12 + 1;
    return { year: Math.max(1, nextYear), month: nextMonth };
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
    const parts = parseIsoDate(iso) ?? parseIsoDate(getTodayIso())!;
    const date = makeUtcDate(parts.year, parts.month, parts.day + deltaDays);
    return formatIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function isDateDisabled(iso: string, min?: string, max?: string): boolean {
    if (!isValidIsoDate(iso)) return true;
    if (min && isValidIsoDate(min) && iso < min) return true;
    if (max && isValidIsoDate(max) && iso > max) return true;
    return false;
}

/** True when an entire (year, month) lies outside [min, max]. */
export function isMonthOutOfRange(year: number, month: number, min?: string, max?: string): boolean {
    const first = formatIsoDate(year, month, 1);
    const last = formatIsoDate(year, month, daysInMonth(year, month));
    if (min && isValidIsoDate(min) && last < min) return true;
    if (max && isValidIsoDate(max) && first > max) return true;
    return false;
}

export function isValidTime24(value: unknown): value is string {
    return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export interface TimeParts {
    hour: string; // "01"–"12" when hour12, else "00"–"23"
    minute: string; // "00"–"59"
    period: "AM" | "PM";
}

export function time24ToParts(value: string, fallback?: { hour: number; minute: number }, hour12 = true): TimeParts {
    const valid = parseTimeValue(value) ?? (fallback
        ? { hour24: Math.max(0, Math.min(23, fallback.hour)), minute: Math.max(0, Math.min(59, fallback.minute)) }
        : { hour24: 12, minute: 0 });
    return {
        hour: hour12 ? pad2(valid.hour24 % 12 === 0 ? 12 : valid.hour24 % 12) : pad2(valid.hour24),
        minute: pad2(valid.minute),
        period: valid.hour24 < 12 ? "AM" : "PM",
    };
}

function parseTimeValue(value: unknown): { hour24: number; minute: number } | null {
    if (!isValidTime24(value)) return null;
    return { hour24: Number(value.slice(0, 2)), minute: Number(value.slice(3, 5)) };
}

export function partsToTime24(parts: TimeParts, hour12 = true): string {
    const minute = Number(parts.minute);
    if (hour12) {
        const h12 = Number(parts.hour);
        const hour24 = (h12 % 12) + (parts.period === "PM" ? 12 : 0);
        return `${pad2(hour24)}:${pad2(minute)}`;
    }
    return `${pad2(Number(parts.hour))}:${pad2(minute)}`;
}

/** Minima-style display ("02:30 PM"), or "14:30" when hour12 is false. */
export function formatTimeDisplay(value: string, hour12 = true): string {
    const parsed = parseTimeValue(value);
    if (!parsed) return "";
    if (!hour12) return value;
    const h12 = parsed.hour24 % 12 === 0 ? 12 : parsed.hour24 % 12;
    return `${pad2(h12)}:${pad2(parsed.minute)} ${parsed.hour24 < 12 ? "AM" : "PM"}`;
}

export function isTimeOutOfRange(value: string, min?: string, max?: string): boolean {
    if (!isValidTime24(value)) return true;
    if (min && isValidTime24(min) && value < min) return true;
    if (max && isValidTime24(max) && value > max) return true;
    return false;
}

/** Accepts datetime-local strings ("YYYY-MM-DDTHH:mm" or with a space). */
export function splitDateTimeLocal(value: string): { date: string; time: string } {
    if (typeof value !== "string" || !value) return { date: "", time: "" };
    const match = value.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
    if (!match) return { date: "", time: "" };
    return {
        date: isValidIsoDate(match[1]) ? match[1] : "",
        time: isValidTime24(match[2]) ? match[2] : "",
    };
}

export function joinDateTimeLocal(date: string, time: string): string {
    if (!isValidIsoDate(date)) return "";
    const safeTime = isValidTime24(time) ? time : "00:00";
    return `${date}T${safeTime}`;
}

export function formatDateTimeDisplay(value: string, hour12 = true): string {
    const { date, time } = splitDateTimeLocal(value);
    if (!date && !time) return "";
    if (date && time) return `${date} · ${formatTimeDisplay(time, hour12)}`;
    return date || formatTimeDisplay(time, hour12);
}

export function getTimeValidationError(
    value: string,
    options: { required?: boolean; min?: string; max?: string; requiredMessage?: string },
): string {
    if (!value) return options.required ? (options.requiredMessage || "Please select a time.") : "";
    if (!isValidTime24(value)) return "Enter a valid time.";
    if (options.min && isValidTime24(options.min) && value < options.min) {
        return `Time must be ${formatTimeDisplay(options.min) || options.min} or later.`;
    }
    if (options.max && isValidTime24(options.max) && value > options.max) {
        return `Time must be ${formatTimeDisplay(options.max) || options.max} or earlier.`;
    }
    return "";
}

export function getDateValidationError(
    value: string,
    options: { required?: boolean; min?: string; max?: string; requiredMessage?: string },
): string {
    if (!value) return options.required ? (options.requiredMessage || "Please select a date.") : "";
    if (!isValidIsoDate(value)) return "Choose a valid calendar date.";
    if (options.min && isValidIsoDate(options.min) && value < options.min) {
        return `Date must be on or after ${formatDateLong(options.min)}.`;
    }
    if (options.max && isValidIsoDate(options.max) && value > options.max) {
        return `Date must be on or before ${formatDateLong(options.max)}.`;
    }
    return "";
}

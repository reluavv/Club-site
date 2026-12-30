const key = 'relu:pending-event-registration';
const valid = (id: string | null): id is string => Boolean(id && /^[\w-]{1,200}$/.test(id));
import { hackopolyReturn } from './hackopoly/returnPath';
export function rememberEventRegistration(id: string | null, returnPath?: string) {
    if (!valid(id)) return;
    try { sessionStorage.setItem(key, returnPath && hackopolyReturn(returnPath) ? returnPath : id); } catch { /* optional browser storage */ }
}
export function takeEventRegistration() {
    try {
        const id = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        return hackopolyReturn(id) ?? (valid(id) ? `/events?event=${encodeURIComponent(id)}` : null);
    } catch { return null; }
}

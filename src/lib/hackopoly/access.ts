export const HACKOPOLY_PERMISSIONS = ['hackopoly.view', 'hackopoly.manage', 'hackopoly.judge'] as const;
export function isHackopolyPermission(value: unknown): value is typeof HACKOPOLY_PERMISSIONS[number] {
    return HACKOPOLY_PERMISSIONS.some(id => id === value);
}
export function canHackopoly(account: { isCTO: boolean; permissions: readonly string[] }, action: 'view' | 'manage' | 'judge') {
    return account.isCTO || (action === 'view' ? HACKOPOLY_PERMISSIONS.some(id => account.permissions.includes(id)) : account.permissions.includes(`hackopoly.${action}`));
}

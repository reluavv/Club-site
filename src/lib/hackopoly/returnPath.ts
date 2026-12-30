/** Match complete known paths only, not prefixes, encoded separators or query strings. */
export function hackopolyReturn(value: string | null) {
    return value && /^\/hackopoly\/editions\/[A-Z0-9][A-Z0-9-]{0,23}\/(?:dashboard|invite|auction|register|statements|leaderboard)$/.test(value) ? value : null;
}

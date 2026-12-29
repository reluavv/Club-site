export const rules = {
    domains: [{ id: 'build', name: 'Build', description: '' }, { id: 'design', name: 'Design', description: '' }], startingPoints: 200,
    priceStep: 20, priceCap: 200, priceFreeTeams: 1, interestMinutes: 15, purchaseMinutes: 10, maxInterests: 3, allowInterestWithdrawal: true,
    requireInterestToBuy: true, maxPurchases: 2, statementCapacity: 1, actors: 'leader', sharedWallet: false, boardStart: 0,
    battle: { attackerWins: [15, -5], challengedWins: [-10, 15], attacksPerTeam: 1, maxTimesChallenged: 2, categories: ['Synthetic'], restoreUnplayedVoid: false },
    weights: { idea: 20, final: 65, board: 15 }, allowExternal: true, invitesEnabled: false, collegeDomains: ['av.students.amrita.edu'],
    teamMinSize: 2, teamMaxSize: 4, maxTeams: 4, pricingRuleId: 'linear-interest', pricingRuleVersion: 1, showCounts: true,
    leaderboardVisible: true, tiePolicy: 'shared-rank', equalBoardPolicy: 'full-credit',
};

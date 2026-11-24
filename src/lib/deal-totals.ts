/** Historical deals in another or unknown currency must never be summed as BRL. */
export function isBrlDeal(deal: { currency?: string | null }): boolean {
  return deal.currency === 'BRL';
}

export function sumBrlDeals(deals: readonly { currency?: string | null; value: number | null }[]): number {
  return deals.reduce((sum, deal) => sum + (isBrlDeal(deal) ? Number(deal.value || 0) : 0), 0);
}

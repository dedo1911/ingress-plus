export const STATUS_RANK = { none: 0, visited: 1, captured: 2 }

export const STATUS_LABEL = {
  none: 'Not Visited',
  visited: 'Visited',
  captured: 'Captured'
}

export const normalizeStatus = (status) =>
  status === 'visited' || status === 'captured' ? status : 'none'

// Captured implies visited, so both count toward visited totals and overlays.
export const isVisitedStatus = (status) =>
  status === 'visited' || status === 'captured'

export const isCapturedStatus = (status) => status === 'captured'

export const maxStatus = (a, b) =>
  STATUS_RANK[a] >= STATUS_RANK[b] ? a : b

// Card-level display state for the signed-in Agent's Visited / Captured row:
// show x/n counts only when at least one individual Portal has status visited
// or captured, and highlight each label green when (no counts) the Van's own
// user_nl_letters status satisfies it or (counts shown) all n Portals do.
export const getCardCounterState = (progress, portalCount) => {
  const showCounts = progress.portalsVisited > 0
  const visitedComplete = showCounts
    ? portalCount > 0 && progress.portalsVisited >= portalCount
    : isVisitedStatus(progress.letterStatus)
  const capturedComplete = showCounts
    ? portalCount > 0 && progress.portalsCaptured >= portalCount
    : isCapturedStatus(progress.letterStatus)

  return { showCounts, visitedComplete, capturedComplete }
}

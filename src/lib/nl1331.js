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

export function formatCatalogCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? `${value} listed` : 'Unavailable'
}

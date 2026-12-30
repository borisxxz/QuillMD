// Only a column's side is carried across the export sanitization boundary.
// Milkdown renders unspecified columns as left aligned as well.
export function cellAlign(cell) {
  if (!/^T[DH]$/.test(cell.tagName)) return ''
  const side = (cell.style.textAlign || cell.getAttribute('align') || '').toLowerCase()
  if (side === 'center' || side === 'right') return side
  return side === 'left' && cell.closest('[dir]')?.dir === 'rtl' ? 'left' : ''
}

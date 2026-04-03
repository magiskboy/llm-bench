export function printElementById(elementId: string) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  const element = document.getElementById(elementId)
  if (!element) return false

  element.classList.add('print-report-active')

  const cleanup = () => {
    element.classList.remove('print-report-active')
    window.removeEventListener('afterprint', cleanup)
  }

  window.addEventListener('afterprint', cleanup)
  window.print()
  window.setTimeout(cleanup, 1000)
  return true
}

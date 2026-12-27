/** Opens the browser's print dialog for a document without leaving the page. */
export function printHtml(html: string): void {
  const frame = document.createElement('iframe')
  frame.className = 'print-frame'
  frame.title = 'Print'
  frame.onload = () => {
    const target = frame.contentWindow
    if (!target) return
    target.addEventListener('afterprint', () => frame.remove())
    target.print()
  }
  frame.srcdoc = html
  document.body.append(frame)
}

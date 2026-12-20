const palette = ['#4f46c7', '#0f766e', '#b45309', '#be185d', '#1d4ed8', '#7e22ce']

export function collaboratorColor(id: string) {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return palette[hash % palette.length]
}
export function safeColor(color: unknown) {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : '#4f46c7'
}
export function renderCollaboratorCaret(user: Record<string, unknown>) {
  const caret = document.createElement('span')
  caret.className = 'folio-remote-caret'
  caret.style.setProperty('--caret-color', safeColor(user.color))
  caret.setAttribute('aria-hidden', 'true')
  const label = document.createElement('span')
  label.className = 'folio-remote-label'
  label.textContent = typeof user.name === 'string' ? user.name.slice(0, 32) : 'Collaborator'
  caret.appendChild(label)
  return caret
}
export function renderCollaboratorSelection(user: Record<string, unknown>) {
  return { class: 'folio-remote-selection', style: '--caret-color: ' + safeColor(user.color) }
}

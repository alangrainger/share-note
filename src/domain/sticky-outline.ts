interface OutlineNode {
  level: number
  id: string
  text: string
  children: OutlineNode[]
}

const OUTLINE_CSS = `
html { scroll-behavior: smooth; }
h1[id], h2[id], h3[id], h4[id], h5[id], h6[id] { scroll-margin-top: 16px; }
.sn-outline {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 9999;
  width: 240px;
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  background: var(--background-secondary, rgba(245, 245, 245, 0.94));
  color: var(--text-normal, #222);
  border: 1px solid var(--background-modifier-border, rgba(128, 128, 128, 0.25));
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.45;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
  backdrop-filter: blur(8px);
}
.sn-outline-title {
  cursor: pointer;
  font-weight: 600;
  user-select: none;
  color: var(--text-normal, inherit);
}
.sn-outline-nav {
  margin-top: 6px;
}
.sn-outline-branch > summary {
  cursor: pointer;
  list-style: revert;
}
.sn-outline-children {
  padding-left: 12px;
  margin-left: 4px;
  border-left: 1px solid var(--background-modifier-border, rgba(128, 128, 128, 0.25));
}
.sn-outline-leaf {
  padding-left: 14px;
}
.sn-outline a {
  cursor: pointer;
  color: var(--text-muted, inherit);
  text-decoration: none;
  display: inline-block;
  padding: 2px 0;
  word-break: break-word;
}
.sn-outline a:hover {
  color: var(--interactive-accent, #7c3aed);
  text-decoration: underline;
}
@media (max-width: 1100px) {
  .sn-outline {
    top: 10px;
    right: 10px;
    width: auto;
    max-width: calc(100vw - 20px);
    max-height: 55vh;
  }
}
@media print {
  .sn-outline { display: none; }
}
`

/**
 * Build a nested, foldable, sticky outline from the document's headings and
 * prepend it (alongside its scoped stylesheet) to `contentDom.body`.
 *
 * Uses native `<details>`/`<summary>` for folding and `onclick` scroll handlers
 * (avoiding `href="#..."` so clicking an outline item does not overwrite the
 * `#decryptionKey` fragment in encrypted note URLs).
 * Does nothing when the document has fewer than two headings.
 */
export function injectStickyOutline (contentDom: Document): void {
  const headings = Array.from(contentDom.querySelectorAll('h1, h2, h3, h4, h5, h6'))
    .filter((el) => !el.closest('.sn-outline') && Boolean(el.textContent?.trim()))
  if (headings.length < 2) return

  const root: OutlineNode = { level: 0, id: '', text: '', children: [] }
  const stack: OutlineNode[] = [root]

  headings.forEach((el, idx) => {
    if (!el.id) {
      el.id = `sn-h-${idx}`
    }
    const level = Number(el.tagName.slice(1))
    const node: OutlineNode = {
      level,
      id: el.id,
      text: el.textContent?.trim() ?? '',
      children: []
    }
    while (stack.length > 1 && stack[stack.length - 1].level >= level) {
      stack.pop()
    }
    stack[stack.length - 1].children.push(node)
    stack.push(node)
  })

  const html =
    `<style>${OUTLINE_CSS}</style>` +
    '<aside class="sn-outline" aria-label="Outline">' +
    '<details open class="sn-outline-root">' +
    '<summary class="sn-outline-title">Outline</summary>' +
    `<nav class="sn-outline-nav">${renderNodes(root.children)}</nav>` +
    '</details>' +
    '</aside>'

  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const nodesToPrepend = [
    ...Array.from(parsed.head.childNodes),
    ...Array.from(parsed.body.childNodes)
  ].map((node) => contentDom.importNode(node, true))

  contentDom.body.prepend(...nodesToPrepend)
}

function escapeHtml (str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderNodes (nodes: OutlineNode[]): string {
  return nodes.map((node) => {
    const link = `<a role="button" tabindex="0" data-target="${escapeHtml(node.id)}" onclick="document.getElementById(this.dataset.target)?.scrollIntoView({behavior:'smooth',block:'start'})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">${escapeHtml(node.text)}</a>`
    if (node.children.length > 0) {
      return `<details open class="sn-outline-branch"><summary>${link}</summary><div class="sn-outline-children">${renderNodes(node.children)}</div></details>`
    }
    return `<div class="sn-outline-leaf">${link}</div>`
  }).join('')
}

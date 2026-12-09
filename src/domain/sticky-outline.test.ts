import { describe, it, expect } from 'vitest'
import { injectStickyOutline } from './sticky-outline'

function makeDom (html: string): Document {
  return new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html')
}

describe('injectStickyOutline', () => {
  it('does nothing when there are fewer than two headings', () => {
    const dom = makeDom('<h1>Only one</h1><p>Content</p>')
    injectStickyOutline(dom)
    expect(dom.querySelector('.sn-outline')).toBeNull()
    expect(dom.querySelector('style')).toBeNull()
  })

  it('builds a nested foldable outline and assigns missing heading ids', () => {
    const dom = makeDom(
      '<h1 id="intro">Intro</h1>' +
      '<h2>Details</h2>' +
      '<h3>Deep</h3>' +
      '<h2>Summary</h2>'
    )
    injectStickyOutline(dom)

    const outline = dom.querySelector('aside.sn-outline')
    expect(outline).not.toBeNull()
    expect(dom.querySelector('style')?.textContent).toContain('.sn-outline')

    const h1 = dom.querySelector('h1')
    const h2s = dom.querySelectorAll('h2')
    const h3 = dom.querySelector('h3')
    expect(h1?.id).toBe('intro')
    expect(h2s[0]?.id).toBe('sn-h-1')
    expect(h3?.id).toBe('sn-h-2')
    expect(h2s[1]?.id).toBe('sn-h-3')

    const links = Array.from(outline?.querySelectorAll('a') ?? []).map((a) => ({
      href: a.getAttribute('href'),
      target: a.getAttribute('data-target'),
      role: a.getAttribute('role'),
      onclick: a.getAttribute('onclick'),
      text: a.textContent
    }))
    expect(links).toEqual([
      {
        href: null,
        target: 'intro',
        role: 'button',
        onclick: "document.getElementById(this.dataset.target)?.scrollIntoView({behavior:'smooth',block:'start'})",
        text: 'Intro'
      },
      {
        href: null,
        target: 'sn-h-1',
        role: 'button',
        onclick: "document.getElementById(this.dataset.target)?.scrollIntoView({behavior:'smooth',block:'start'})",
        text: 'Details'
      },
      {
        href: null,
        target: 'sn-h-2',
        role: 'button',
        onclick: "document.getElementById(this.dataset.target)?.scrollIntoView({behavior:'smooth',block:'start'})",
        text: 'Deep'
      },
      {
        href: null,
        target: 'sn-h-3',
        role: 'button',
        onclick: "document.getElementById(this.dataset.target)?.scrollIntoView({behavior:'smooth',block:'start'})",
        text: 'Summary'
      }
    ])

    // Intro and Details have children so they render as <details class="sn-outline-branch">
    const branches = outline?.querySelectorAll('details.sn-outline-branch')
    expect(branches?.length).toBe(2)
    // Deep and Summary have no children so they render as leaves
    const leaves = outline?.querySelectorAll('.sn-outline-leaf')
    expect(leaves?.length).toBe(2)
  })

  it('escapes special characters in heading text', () => {
    const dom = makeDom('<h1>A &lt; B &amp; C</h1><h2>Next</h2>')
    injectStickyOutline(dom)

    const firstLink = dom.querySelector('.sn-outline a')
    expect(firstLink?.textContent).toBe('A < B & C')
  })
})

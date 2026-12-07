import { View, WorkspaceLeaf } from 'obsidian'
import { ElementStyle, getElementStyle } from '../NotePayload'
import { sleep } from '../shared/sleep'
import { logger } from '../shared/logger'

export interface PreviewSection {
  el: HTMLElement
}

export interface Renderer {
  parsing: boolean
  pusherEl: HTMLElement
  previewEl: HTMLElement
  sections: PreviewSection[]
}

export interface ViewModes extends View {
  modes: {
    preview: {
      renderer: Renderer
    }
  }
  previewMode: {
    applyScroll (top: number): void
  }
}

export interface CaptureResult {
  contentDom: Document
  cssRules: CSSRule[]
  css: string
  elements: ElementStyle[]
}

export interface CaptureOptions {
  // Wait time after switching the leaf to preview mode. Empirically tuned;
  // see https://github.com/alangrainger/share-note/discussions/162#discussioncomment-15394971
  previewWaitMs?: number
  // Wait time after scrolling to the top of the preview.
  scrollWaitMs?: number
}

const DEFAULT_PREVIEW_WAIT_MS = 600
const DEFAULT_SCROLL_WAIT_MS = 100

/**
 * Snapshot the active leaf's rendered view: DOM, CSS rules, and the element
 * styles the published page needs to mimic the local theme. Mutates the leaf's
 * view state to switch to preview mode; the caller is responsible for
 * restoring the original view state afterwards.
 */
export async function captureRenderedNote (
  leaf: WorkspaceLeaf,
  options: CaptureOptions = {}
): Promise<CaptureResult> {
  const previewWaitMs = options.previewWaitMs ?? DEFAULT_PREVIEW_WAIT_MS
  const scrollWaitMs = options.scrollWaitMs ?? DEFAULT_SCROLL_WAIT_MS

  // Switch to reading mode
  const previewMode = leaf.getViewState()
  if (previewMode.state) previewMode.state.mode = 'preview'
  await leaf.setViewState(previewMode)
  await sleep(previewWaitMs)

  // Scroll the view to the top to ensure we get the default margins for
  // .markdown-preview-pusher.
  const view = leaf.view as ViewModes
  view.previewMode.applyScroll(0)
  await sleep(scrollWaitMs)

  const renderer = view.modes.preview.renderer

  // Copy classes and styles
  const elements: ElementStyle[] = []
  elements.push(getElementStyle('html', activeDocument.documentElement))
  const bodyStyle = getElementStyle('body', activeDocument.body)
  bodyStyle.classes.push('share-note-plugin') // Targetable class for published notes
  elements.push(bodyStyle)
  elements.push(getElementStyle('preview', renderer.previewEl))
  elements.push(getElementStyle('pusher', renderer.pusherEl))

  const html = await sampleRenderedHtml(view)
  const contentDom = new DOMParser().parseFromString(html, 'text/html')

  const cssRules = collectCssRules(pageStyleSheets(activeDocument))

  // Merge CSS rules into a single string for upload. @media print
  // rules are dropped because they prevent the print preview from showing on
  // the web - https://github.com/alangrainger/share-note/issues/75#issuecomment-2708719828
  const css = cssRules
    .filter(rule => (rule as CSSMediaRule).media?.[0] !== 'print')
    .map(rule => rule.cssText).join('').replace(/\n/g, '')

  return { contentDom, cssRules, css, elements }
}

/**
 * Every stylesheet that styles the page, in cascade order: the <style> and
 * <link> sheets in document.styleSheets, then the constructed sheets in
 * document.adoptedStyleSheets, which come after them in the cascade.
 * Plugins that add their CSS as a constructed sheet rather than a <style>
 * element are missing from document.styleSheets, so without the adopted
 * sheets a shared note would lose their styling.
 */
export function pageStyleSheets (doc: Document): CSSStyleSheet[] {
  // adoptedStyleSheets is undefined where constructed sheets aren't supported
  // (iOS and iPadOS before 16.4).
  return [...Array.from(doc.styleSheets), ...(doc.adoptedStyleSheets ?? [])]
}

/**
 * Gather the rules of every stylesheet the page can read, in document order.
 */
export function collectCssRules (sheets: CSSStyleSheet[]): CSSRule[] {
  const cssRules: CSSRule[] = []
  for (const sheet of sheets) {
    // Skip MathJax's per-glyph stylesheet (#MJX-CHTML-styles). It is built
    // incrementally as equations render, so it is routinely incomplete at
    // capture time and silently drops glyphs (especially Greek) from shared
    // equations. Published notes load the complete CHTML stylesheet from the
    // server instead. https://github.com/alangrainger/share-note/issues/34
    if ((sheet.ownerNode as HTMLElement | null)?.id === 'MJX-CHTML-styles') continue

    let rules: CSSRule[]
    try {
      rules = Array.from(sheet.cssRules)
    } catch (e) {
      // Reading cssRules throws a SecurityError for a cross-origin sheet, such
      // as a <link> to a font service added by another plugin. Its rules can't
      // be captured either way, so skip the sheet rather than abort the share.
      // https://github.com/alangrainger/share-note/issues/166
      logger.warn('Skipping unreadable stylesheet:', sheet.href, e)
      continue
    }
    for (const rule of rules) cssRules.push(rule)
  }
  return cssRules
}

// Renderer-sampling heuristic. Obsidian's preview renderer streams sections
// in asynchronously; we poll until either (a) the document is short enough
// that the whole thing is rendered, or (b) the tail of the section list is
// substantively rendered. Constants are tuned empirically to give recent
// sections time to populate without waiting on a fully-rendered long note.
const RENDER_POLL_MAX_TICKS = 40
const RENDER_POLL_INTERVAL_MS = 100
// A note this short fits in one renderer pass; no need to keep waiting.
const SHORT_NOTE_SECTION_COUNT = 12
// Sample size taken from the trailing-but-not-last sections of a long note.
const RENDER_TAIL_WINDOW = 7
// How many of the tail sections need innerHTML before we consider the
// renderer "caught up enough" to read.
const RENDER_TAIL_RENDERED_THRESHOLD = 3

async function sampleRenderedHtml (view: ViewModes): Promise<string> {
  const renderer = view.modes.preview.renderer
  let parsing = 0
  for (let count = 0; count < RENDER_POLL_MAX_TICKS; count++) {
    try {
      if (renderer.parsing) parsing++
      if (count > parsing) {
        const sections = renderer.sections
        if (sections.length <= SHORT_NOTE_SECTION_COUNT) break
        const tail = sections.slice(sections.length - RENDER_TAIL_WINDOW, sections.length - 1)
        const rendered = tail.filter(s => s.el.innerHTML).length
        if (rendered > RENDER_TAIL_RENDERED_THRESHOLD) break
      }
    } catch {
      break
    }
    await sleep(RENDER_POLL_INTERVAL_MS)
  }
  return renderer.sections.reduce((p, c) => p + c.el.outerHTML, '')
}

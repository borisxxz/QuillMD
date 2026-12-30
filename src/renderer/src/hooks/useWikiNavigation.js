import { useEffect, useRef, useState } from 'react'
import { revealFoldedContent } from '../find.js'
import { scrollSourceToHeading } from '../mode-source-headings.js'
import { splitWikiTarget, workspaceWikiPath } from '../lib/wiki-links.js'

function revealHeading(root, anchor) {
  const heading = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].find((el) => el.textContent.trim() === anchor)
  if (!heading) return false
  revealFoldedContent(heading)
  heading.scrollIntoView({ block: 'center' })
  return true
}

export function useWikiNavigation({ activeId, home, editorHosts, sourceTextareas, tabsRef, files, openPaths, fireToast, t }) {
  const [pending, setPending] = useState(null)
  const sequence = useRef(0)
  useEffect(() => {
    if (!pending) return
    const { id, anchor, token } = pending
    const finish = (found) => {
      if (token !== sequence.current) return
      setPending(null)
      if (!found) fireToast(t('wiki.noHeading'))
    }
    // Never fall back to a hidden editor or the other side of a split.
    if (home || id !== activeId) return finish(true)
    const host = editorHosts.current[id]
    const source = sourceTextareas.current[id]
    if (!host?.offsetParent) return finish(!!source?.offsetParent && scrollSourceToHeading(source, source.value, anchor))

    // The tab can be visible before Crepe mounts or finishes streaming chunks.
    // Wait for the complete document, including the saved viewport restore.
    const ready = () => host.querySelector('.ProseMirror[data-horsemd-ready="true"]')
    const root = ready()
    if (root) return finish(revealHeading(root, anchor))
    const observer = new MutationObserver(() => {
      const target = ready()
      if (!target) return
      observer.disconnect()
      if (host.offsetParent && token === sequence.current) finish(revealHeading(target, anchor))
    })
    observer.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-horsemd-ready'] })
    return () => observer.disconnect()
  }, [pending, activeId, home, editorHosts, sourceTextareas, fireToast, t])

  return async (target, from, root) => {
    const token = ++sequence.current
    setPending(null)
    const { path, anchor } = splitWikiTarget(target)
    const hit = path ? workspaceWikiPath(path, from, [...tabsRef.current, ...files]) : from
    if (path && !hit) return fireToast(t('wiki.notFound'))
    if (hit === from) {
      if (anchor && !revealHeading(root, anchor)) fireToast(t('wiki.noHeading'))
      return
    }
    const id = await openPaths([hit])
    if (id && anchor && token === sequence.current) setPending({ id, anchor, token })
  }
}

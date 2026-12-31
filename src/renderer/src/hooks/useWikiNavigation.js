import { useEffect, useMemo, useRef, useState } from 'react'
import { revealFoldedContent } from '../find.js'
import { scrollSourceToHeading } from '../mode-source-headings.js'
import { splitWikiTarget, wikiRootOf } from '../lib/wiki-links.js'
import { lookupWiki } from '../lib/wiki-workspace.js'

function revealHeading(root, anchor) {
  const heading = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].find((el) => el.textContent.trim() === anchor)
  if (!heading) return false
  revealFoldedContent(heading)
  heading.scrollIntoView({ block: 'center' })
  return true
}

export function useWikiNavigation({ activeId, home, editorHosts, sourceTextareas, tabsRef, files, roots, openPaths, fireToast, t }) {
  const [pending, setPending] = useState(null)
  const [wikiChoice, setWikiChoice] = useState(null)
  const sequence = useRef(0)
  const scope = useMemo(() => ({ activeId, home, roots }), [activeId, home, roots])
  const latest = useRef(scope)
  latest.current = scope
  useEffect(() => {
    setWikiChoice(null)
  }, [activeId, home, roots])
  const current = (token) => token === sequence.current && latest.current === scope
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

  const openWikiFile = async (path, token = ++sequence.current) => {
    if (!current(token)) return
    let error = 'wiki.unavailable'
    const read = async (file) => {
      const owner = wikiRootOf(file, roots)
      if (!owner || !current(token)) return null
      try {
        const doc = await window.api.readWikiDocument(owner, file)
        if (doc?.error === 'too-large') {
          error = 'wiki.tooLarge'
          return null
        }
        return current(token) ? doc : null
      } catch {
        return null
      }
    }
    // openPaths reuses an already open tab without re-reading its contents.
    // Mobile has no supplemental search and keeps its existing file bridge.
    const mobile = window.api.platform === 'ios' || window.api.platform === 'android'
    const id = await openPaths([path], false, mobile ? undefined : read)
    if (!id && current(token)) fireToast(t(error))
    return id
  }

  const openWikiLink = async (target, from, root) => {
    const token = ++sequence.current
    setPending(null)
    setWikiChoice(null)
    const { path, anchor } = splitWikiTarget(target)
    const follow = async (hit) => {
      if (!current(token) || !root.isConnected) return
      setWikiChoice(null)
      if (hit === from) {
        if (anchor && !revealHeading(root, anchor)) fireToast(t('wiki.noHeading'))
        return
      }
      const id = await openWikiFile(hit, token)
      if (id && anchor && token === sequence.current) setPending({ id, anchor, token })
    }
    if (!path) return follow(from)
    const { paths, partial } = await lookupWiki({
      target: path, from, roots, files, tabs: tabsRef.current, find: window.api.findWikiFiles
    })
    if (!current(token) || !root.isConnected) return
    if (!paths.length) return fireToast(t(partial ? 'wiki.incomplete' : 'wiki.notFound'))
    if (paths.length === 1 && !partial) return follow(paths[0])
    setWikiChoice({ paths, partial, onChoose: follow, onCancel: () => setWikiChoice(null) })
  }

  return { openWikiLink, openWikiFile, wikiChoice }
}

import { useCallback, useEffect, useRef } from 'react'

// Keep the rendered snapshot inert. The template is never attached. Real
// image paths stay outside the markup, to be resolved by main under the
// saved document's directory. The preview and capture also enforce CSP.
function inertSnapshot(html) {
  const template = document.createElement('template')
  template.innerHTML = html
  const content = template.content
  for (const item of content.querySelectorAll('script,link,base,meta,iframe,object,embed,form,audio,video,source,template')) {
    item.remove()
  }
  for (const el of content.querySelectorAll('*')) {
    for (const { name, value } of [...el.attributes]) {
      if (/^(?:on|srcdoc|srcset|ping|download|action|formaction|poster)/i.test(name) ||
          (/^(?:xlink:)?href$/i.test(name) && !value.startsWith('#')) ||
          (name === 'src' && (el.localName !== 'img' || !/^(?:horsemd-pdf-resource-\d{4,6}$|data:image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml)[;,])/i.test(value)))) {
        el.removeAttribute(name)
      }
    }
  }
  return template.innerHTML
}

export function useImagePreview({
  tabsRef, getExportSourceForTab, waitForPdfSourceForTab, lang, tRef,
  splitId, setActiveId, setFocusedPane, setHome, focusedTabRef
}) {
  const pending = useRef(false)
  useEffect(() => window.api.onFocusImageSource?.(({ tabId, sourcePath }) => {
    const tab = tabsRef.current.find((item) => item.id === tabId && (item.path || '') === sourcePath)
    if (!tab) {
      window.alert(tRef.current('error.imageSourceClosed'))
      return
    }
    setHome(false)
    if (tab.id !== splitId) setActiveId(tab.id)
    setFocusedPane(tab.id === splitId ? 'right' : 'left')
    focusedTabRef.current = tab.id
  }), [tabsRef, tRef, splitId, setActiveId, setFocusedPane, setHome, focusedTabRef])

  return useCallback(async (tabId) => {
    if (pending.current || !window.api.openImagePreview) return
    pending.current = true
    try {
      const tab = tabsRef.current.find((item) => item.id === tabId)
      if (!tab || tab.kind === 'settings') throw new Error()
      const source = await getExportSourceForTab(tabId) || await waitForPdfSourceForTab(tabId)
      if (!source?.html || !tabsRef.current.some((item) => item.id === tabId && item.path === tab.path)) throw new Error()
      const title = (tab.title || 'Untitled').replace(/\.(md|markdown|mdx|txt)$/i, '')
      const result = await window.api.openImagePreview({
        tabId, tabNumber: tabsRef.current.findIndex((item) => item.id === tabId) + 1, sourcePath: tab.path || null, lang,
        source: { title, html: inertSnapshot(source.html), images: source.images, headings: source.headings }
      })
      if (result?.code === 'dev') window.alert(tRef.current('error.imagePreviewDev'))
      else if (!result?.ok) throw new Error()
    } catch {
      window.alert(tRef.current('error.exportImageUnavailable'))
    } finally {
      pending.current = false
    }
  }, [tabsRef, getExportSourceForTab, waitForPdfSourceForTab, lang, tRef])
}

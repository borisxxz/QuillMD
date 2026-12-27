import { useCallback, useRef, useState } from 'react'
import { isPlainTextDoc } from '../paths.js'
import { collectWordImages } from '../lib/pandoc-word-images.js'

export function usePandocExport({ editorApis, waitForEditorApi }) {
  const [pandocExportState, setPandocExportState] = useState(null)
  const runningRef = useRef(false)

  const requestPandocExport = useCallback(async (payload, tab) => {
    if (runningRef.current) return
    runningRef.current = true
    setPandocExportState({ status: 'running', format: payload.format, error: null, warning: null, code: null, path: null })
    try {
      // Mermaid / SVG figures go in as rendered images (lib/pandoc-figures.js).
      let figures = []
      try {
        // Loaded on demand: it pulls in the editor's SVG / Mermaid helpers.
        const { collectPandocFigures } = await import('../lib/pandoc-figures.js')
        figures = await collectPandocFigures(payload.markdown, {
          format: payload.format,
          sourcePath: payload.sourcePath,
          readFile: window.api.readFile
        })
      } catch {
        figures = []
      }
      let wordImages = []
      if (tab && payload.format === 'docx' && payload.markdown?.includes('data-qm-align=')) {
        const api = editorApis.current[tab.id] ||
          (!tab.heavy && !isPlainTextDoc(tab) ? await waitForEditorApi(tab.id) : null)
        wordImages = await collectWordImages(api?.getView?.()?.dom, payload.markdown, payload.sourcePath)
      }
      const result = await window.api.exportWithPandoc({ ...payload, figures, wordImages })
      runningRef.current = false
      if (result?.canceled) {
        setPandocExportState(null)
        return
      }
      if (!result?.ok) {
        setPandocExportState({ status: 'error', format: payload.format, error: result?.error || '', warning: null, code: result?.code || null, path: null })
        return
      }
      setPandocExportState({
        status: 'success', format: payload.format, error: null, warning: result.warning || null,
        mathUnsupported: !!result.mathUnsupported, tableMergeFallback: !!result.tableMergeFallback,
        wordLayoutWarning: result.wordLayoutWarning,
        version: result.version || '', code: null, path: result.path
      })
    } catch (error) {
      runningRef.current = false
      setPandocExportState({ status: 'error', format: payload.format, error: error instanceof Error ? error.message : String(error || ''), warning: null, code: null, path: null })
    }
  }, [editorApis, waitForEditorApi])

  const dismissPandocExport = useCallback(() => {
    if (!runningRef.current) setPandocExportState(null)
  }, [])

  return { pandocExportState, requestPandocExport, dismissPandocExport }
}

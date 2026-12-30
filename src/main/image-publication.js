// Record the identity through our open handle, never by opening an output by
// name after the copy. Rollback must not unlink a file replaced by another app.
import fs from 'node:fs/promises'

const statOptions = { bigint: true }
function unchanged(expected, actual) {
  return expected && actual.isFile() && actual.nlink === 1n && expected.ino !== 0n &&
    expected.dev === actual.dev && expected.ino === actual.ino &&
    expected.size === actual.size && expected.mtimeNs === actual.mtimeNs && expected.ctimeNs === actual.ctimeNs
}

export async function cleanupImageFiles(entries) {
  for (const { path, info } of entries) {
    try {
      if (unchanged(info, await fs.lstat(path, statOptions))) await fs.unlink(path)
    } catch { /* no longer ours or already gone */ }
  }
}

async function createOwned(entries, path, write) {
  const file = await fs.open(path, 'wx')
  const record = { path, info: null }
  entries.push(record)
  try {
    await write(file)
  } finally {
    try { record.info = await file.stat(statOptions) } finally { await file.close() }
  }
}

export function writeImagePart(parts, path, bytes) {
  return createOwned(parts, path, (file) => file.writeFile(bytes))
}

export async function publishImageParts(parts, files, signal, onCommitted) {
  const finished = []
  const buffer = Buffer.allocUnsafe(1024 * 1024)
  try {
    for (const [index, part] of parts.entries()) {
      signal?.throwIfAborted()
      if (!unchanged(part.info, await fs.lstat(part.path, statOptions))) throw new Error('PNG part changed')
      const source = await fs.open(part.path, 'r')
      try {
        if (!unchanged(part.info, await source.stat(statOptions))) throw new Error('PNG part changed')
        await createOwned(finished, files[index], async (target) => {
          let total = 0
          while (total < Number(part.info.size)) {
            signal?.throwIfAborted()
            const { bytesRead } = await source.read(buffer)
            if (!bytesRead) throw new Error('PNG part truncated')
            await target.writeFile(buffer.subarray(0, bytesRead))
            signal?.throwIfAborted()
            total += bytesRead
          }
          if (!unchanged(part.info, await source.stat(statOptions))) throw new Error('PNG part changed')
        })
      } finally {
        await source.close()
      }
    }
    // Last cancellation point. No await between this check and committing.
    signal?.throwIfAborted()
    onCommitted?.()
  } catch (error) {
    await cleanupImageFiles(finished)
    throw error
  }
}

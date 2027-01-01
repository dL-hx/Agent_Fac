// Task panel data model shared by the local mock engine and the HTTP adapter.
// Images travel with a task snapshot as `task.attachments`; every image carries a
// stable `id` so it can be referenced after the file bytes have been released.
//
// Phase 1 contract (frontend-only):
//   task.attachments = [{ id, name, type, size, width, height, dataUrl }]
//   create/edit command payload = { ..., detail: { description, acceptance, images:
//     [{ id, name, ... }], attachments: [{ id, name, type, size, width, height, dataUrl }] } }
//   flow commands (approve / rework / retry / approveAll) carry `attachments`
//   (with dataUrl) on each task in the state snapshot the UI sends to the transport,
//   and the backend must persist/return them on the resulting task.

export const MAX_IMAGES = 6
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_DESCRIPTION = 10000
export const MAX_ACCEPTANCE = 5000
export const MAX_IMAGE_EDGE = 1600

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export function emptyDetail() {
  return { description: '', acceptance: '', images: [] }
}

export function makeImageId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return 'img-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
}

const normalizeText = value => typeof value === 'string' ? value : ''

/** Returns a clean attachment record, or null when the value is not one. */
export function normalizeAttachment(raw) {
  if (!raw || typeof raw !== 'object') return null
  const type = normalizeText(raw.type)
  const dataUrl = normalizeText(raw.dataUrl)
  // Only the raster formats the editor offers; SVG is rejected even if it
  // disguises itself with a PNG type because the data URL header must match.
  const prefix = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!prefix) return null
  const actual = prefix[1]
  if (type && type !== actual) return null
  const size = Number.isFinite(raw.size) ? Math.max(0, Math.round(raw.size)) : 0
  return {
    id: normalizeText(raw.id) || makeImageId(),
    name: normalizeText(raw.name).slice(0, 120) || 'image',
    type: actual,
    size,
    width: Number.isFinite(raw.width) ? Math.round(raw.width) : 0,
    height: Number.isFinite(raw.height) ? Math.round(raw.height) : 0,
    dataUrl,
  }
}

export function normalizeAttachments(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const raw of list) {
    const item = normalizeAttachment(raw)
    if (!item || seen.has(item.id) || out.length >= MAX_IMAGES) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

/** Task-level detail block used in command payloads (images without inline bytes). */
export function detailPayload({ description, acceptance, attachments }) {
  const images = normalizeAttachments(attachments).map(({ dataUrl, ...meta }) => ({ ...meta, hasData: dataUrl.startsWith('data:image/') }))
  return { description: normalizeText(description).trim(), acceptance: normalizeText(acceptance).trim(), images }
}

/** Copies the image-carrying fields of a task so they survive every flow step. */
export function carryTaskImages(task) {
  if (!task || typeof task !== 'object') return task
  const attachments = normalizeAttachments(task.attachments)
  if (!attachments.length) return task
  return { ...task, attachments }
}

// ---------------------------------------------------------------------------
// Transport helpers (used by remote.js, unit-tested in taskDetails.test.js)
// ---------------------------------------------------------------------------

// Phase 2 contract, part 1: create/edit commands carry full text + images.
export function withDetailPayload(data, action) {
  if (action.type !== 'create' && action.type !== 'edit') return data
  const attachments = normalizeAttachments(action.attachments)
  return {
    ...data,
    attachments,
    detail: detailPayload({ description: action.description, acceptance: action.acceptance, attachments }),
  }
}

// Phase 2 contract, part 2: flow commands (approve / rework / retry / approveAll)
// must be acknowledged with the images of the moved tasks still attached.
export function flowImageExpectations(tasks, action) {
  if (!['approve', 'rework', 'retry', 'approveAll'].includes(action.type)) return []
  const moved = action.type === 'approveAll'
    ? tasks.filter(task => task.phase === 'review')
    : tasks.filter(task => task.id === action.id)
  return moved
    .map(task => ({ id: task.id, images: normalizeAttachments(task.attachments).map(image => image.id) }))
    .filter(item => item.images.length > 0)
}

// Returns the ids of tasks whose images did not survive a stage change.
export function lostFlowImages(expected, tasksAfter, strict = true) {
  if (!strict || !expected.length) return []
  return expected.filter(item => {
    const task = tasksAfter.find(candidate => candidate.id === item.id)
    if (!task) return false
    const actual = normalizeAttachments(task.attachments).map(image => image.id)
    return item.images.some(id => !actual.includes(id))
  }).map(item => item.id)
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + ' MB'
}

/** Human readable validation message for a candidate file, or '' when accepted. */
export function validateImageFile(file, count) {
  if (!file) return 'invalid'
  if (count >= MAX_IMAGES) return 'limit'
  if (!IMAGE_TYPES.includes(file.type)) return 'type'
  if (file.size > MAX_IMAGE_BYTES) return 'size'
  return ''
}

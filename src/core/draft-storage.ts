import { v4 as uuid } from 'uuid'
import { parseProject, toProjectFile, type Project } from './persistence'
import type { ProjectFile } from './scene-model'
import { getState, restoreProject, subscribe } from '@/store/editor-store'

const DB_NAME = 'penplotter-drafts'
const STORE = 'drafts'
const TAB_KEY = 'penplotter-draft-id'
const SAVE_DELAY_MS = 400
const MAX_DRAFTS = 10

type Draft = { id: string; savedAt: number; fileName: string | null; file: ProjectFile }

let database: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return database
}

/** Each tab keeps its own drawing, so two open tabs don't overwrite each other. */
function tabId(): string {
  const id = sessionStorage.getItem(TAB_KEY) ?? uuid()
  sessionStorage.setItem(TAB_KEY, id)
  return id
}

async function readDrafts(): Promise<Draft[]> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).getAll()
    request.onsuccess = () => resolve(request.result as Draft[])
    request.onerror = () => reject(request.error)
  })
}

async function writeDraft(draft: Draft): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).put(draft)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

async function removeDrafts(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const db = await openDatabase()
  const store = db.transaction(STORE, 'readwrite').objectStore(STORE)
  ids.forEach((id) => store.delete(id))
}

/** This tab's drawing, or the latest one when the tab is new. */
async function loadDraft(): Promise<(Project & { fileName: string | null }) | null> {
  const drafts = (await readDrafts()).sort((a, b) => b.savedAt - a.savedAt)
  const id = tabId()
  void removeDrafts(drafts.slice(MAX_DRAFTS).map((d) => d.id).filter((old) => old !== id))
  const draft = drafts.find((d) => d.id === id) ?? drafts[0]
  const project = draft && parseProject(draft.file)
  return project ? { ...project, fileName: draft.fileName } : null
}

/** Brings back the last drawing. Never holds up the app for long, whatever the browser's storage does. */
export async function restoreDraft(timeoutMs = 3000): Promise<void> {
  try {
    const giveUp = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))
    const draft = await Promise.race([loadDraft(), giveUp])
    if (draft) restoreProject(draft.scene, draft.canvasSize, draft.pageRotation, draft.fileName)
  } catch (error) {
    console.warn('Could not restore the last drawing', error)
  }
}

/** Saves the drawing in the browser shortly after every change. */
export function startAutosave(): void {
  let saved = getState()
  let unsaved = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const save = async () => {
    clearTimeout(timer)
    if (!unsaved) return
    const state = saved
    try {
      await writeDraft({
        id: tabId(),
        savedAt: Date.now(),
        fileName: state.fileName,
        file: toProjectFile(state.scene, state.canvasSize, state.pageRotation),
      })
      if (saved === state) unsaved = false
    } catch (error) {
      console.warn('Could not save the drawing in the browser', error)
    }
  }

  subscribe(() => {
    const state = getState()
    const isSame =
      state.scene === saved.scene &&
      state.canvasSize === saved.canvasSize &&
      state.pageRotation === saved.pageRotation &&
      state.fileName === saved.fileName
    if (isSame) return
    saved = state
    unsaved = true
    clearTimeout(timer)
    timer = setTimeout(() => void save(), SAVE_DELAY_MS)
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void save()
  })
  // Only asks when the latest change isn't stored yet, or storing it failed.
  globalThis.addEventListener('beforeunload', (event) => {
    if (!unsaved || getState().scene.objects.length === 0) return
    void save()
    event.preventDefault()
  })
}

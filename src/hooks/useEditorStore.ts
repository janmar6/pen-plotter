import { useSyncExternalStore } from 'react'
import { getState, subscribe } from '@/store/editor-store'

export function useEditorStore() {
  return useSyncExternalStore(subscribe, getState, getState)
}

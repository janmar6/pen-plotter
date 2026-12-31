import { useCallback, useSyncExternalStore } from 'react'

/** Whether a media query holds, kept up to date. */
function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = globalThis.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => globalThis.matchMedia(query).matches)
}

/** Fingers are the main way to point here, so things need to be larger and hints say "tap". */
export const useCoarsePointer = () => useMedia('(pointer: coarse)')

/** The phone layout in App.css is on. */
export const usePhoneLayout = () => useMedia('(max-width: 760px), (max-height: 500px) and (pointer: coarse)')

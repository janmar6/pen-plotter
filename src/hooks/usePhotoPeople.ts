import { useEffect, useState } from 'react'
import type { PhotoPeople } from '@/core/photo-parts'

export type PeopleSearch = { state: 'off' | 'looking' | 'failed' } | { state: 'done'; people: PhotoPeople }

/** Looks for people in a photo. Loads the models the first time, all inside the browser. */
export function usePhotoPeople(imageData: ImageData | null, isWanted: boolean): PeopleSearch {
  const [result, setResult] = useState<{ image: ImageData; search: PeopleSearch } | null>(null)
  const isKnown = result != null && result.image === imageData

  useEffect(() => {
    if (!imageData || !isWanted || isKnown) return
    let isCurrent = true
    const search = async () => {
      const { findFaces, findPeople } = await import('@/core/photo-parts')
      return findPeople(imageData, await findFaces(imageData))
    }
    search().then(
      (people) => isCurrent && setResult({ image: imageData, search: { state: 'done', people } }),
      (error) => {
        console.warn('Could not look for people in the photo', error)
        if (isCurrent) setResult({ image: imageData, search: { state: 'failed' } })
      },
    )
    return () => {
      isCurrent = false
    }
  }, [imageData, isWanted, isKnown])

  if (isKnown) return result.search
  return { state: imageData && isWanted ? 'looking' : 'off' }
}

import { useEffect, useRef, useState } from 'react'
import type { LineArtProcessInput } from '@/core/line-art'
import type { LineArtWorkerOutput } from '@/core/line-art.worker'
import { LatestOnlyWorker } from './latest-only-worker'

export type TracedLineArt = {
  /** The exact input this result was traced from. */
  input: LineArtProcessInput
  art: LineArtWorkerOutput
}

/** Traces line art off the main thread so sliders and brushes never freeze. */
export function useLineArtTrace(
  imageData: ImageData | null,
  input: LineArtProcessInput | null,
): { result: TracedLineArt | null; busy: boolean } {
  const [result, setResult] = useState<TracedLineArt | null>(null)
  const tracerRef = useRef<LatestOnlyWorker<LineArtProcessInput, LineArtWorkerOutput> | null>(null)

  useEffect(() => {
    setResult(null)
    if (!imageData) return
    const worker = new Worker(new URL('../core/line-art.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.postMessage({ imageData })
    const tracer = new LatestOnlyWorker<LineArtProcessInput, LineArtWorkerOutput>(
      worker,
      (tracedInput, art) => setResult({ input: tracedInput, art }),
    )
    tracerRef.current = tracer
    return () => {
      tracerRef.current = null
      tracer.terminate()
    }
  }, [imageData])

  useEffect(() => {
    if (input) tracerRef.current?.run(input)
  }, [imageData, input])

  return { result, busy: input != null && result?.input !== input }
}

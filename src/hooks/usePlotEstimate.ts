import { useEffect, useRef, useState } from 'react'
import type { PlotEstimateInput } from '@/core/plot-estimate.worker'
import { LatestOnlyWorker } from './latest-only-worker'

/** Plot time for one object, worked out in the background. Null until first known. */
export function usePlotEstimate(input: PlotEstimateInput | null): {
  seconds: number | null
  busy: boolean
} {
  const [result, setResult] = useState<{ input: PlotEstimateInput; seconds: number } | null>(null)
  const workerRef = useRef<LatestOnlyWorker<PlotEstimateInput, number> | null>(null)

  useEffect(() => {
    const estimator = new LatestOnlyWorker<PlotEstimateInput, number>(
      new Worker(new URL('../core/plot-estimate.worker.ts', import.meta.url), { type: 'module' }),
      (doneInput, seconds) => setResult({ input: doneInput, seconds }),
    )
    workerRef.current = estimator
    return () => {
      workerRef.current = null
      estimator.terminate()
    }
  }, [])

  useEffect(() => {
    if (input) workerRef.current?.run(input)
  }, [input])

  return { seconds: result?.seconds ?? null, busy: input != null && result?.input !== input }
}

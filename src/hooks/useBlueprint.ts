import { useEffect, useRef, useState } from 'react'
import type { BlueprintInput, BlueprintOutput } from '@/core/blueprint/blueprint.worker'
import { LatestOnlyWorker } from './latest-only-worker'

/** Reads a 3D model and draws its sheet in the background. */
export function useBlueprint(input: BlueprintInput): {
  result: { input: BlueprintInput; output: BlueprintOutput } | null
  busy: boolean
} {
  const [result, setResult] = useState<{ input: BlueprintInput; output: BlueprintOutput } | null>(null)
  const workerRef = useRef<LatestOnlyWorker<BlueprintInput, BlueprintOutput> | null>(null)

  useEffect(() => {
    const runner = new LatestOnlyWorker<BlueprintInput, BlueprintOutput>(
      new Worker(new URL('../core/blueprint/blueprint.worker.ts', import.meta.url), { type: 'module' }),
      (doneInput, output) => setResult({ input: doneInput, output }),
    )
    workerRef.current = runner
    return () => {
      workerRef.current = null
      runner.terminate()
    }
  }, [])

  useEffect(() => {
    workerRef.current?.run(input)
  }, [input])

  return { result, busy: result?.input !== input }
}

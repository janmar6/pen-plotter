import { useCallback, useEffect, useRef, useState } from 'react'
import type { StructureInput, StructureOutput } from '@/core/structures/structure.worker'
import { LatestOnlyWorker } from './latest-only-worker'

/** Downloads, builds and draws a structure in the background. */
export function useStructure(input: StructureInput): {
  result: { input: StructureInput; output: StructureOutput } | null
  busy: boolean
  retry: () => void
} {
  const [result, setResult] = useState<{ input: StructureInput; output: StructureOutput } | null>(null)
  const workerRef = useRef<LatestOnlyWorker<StructureInput, StructureOutput> | null>(null)

  useEffect(() => {
    const runner = new LatestOnlyWorker<StructureInput, StructureOutput>(
      new Worker(new URL('../core/structures/structure.worker.ts', import.meta.url), { type: 'module' }),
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

  const retry = useCallback(() => {
    setResult(null)
    workerRef.current?.run(input)
  }, [input])

  return { result, busy: result?.input !== input, retry }
}

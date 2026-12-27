/**
 * Runs jobs in a worker one at a time. While one runs, only the newest waiting
 * input is kept, so fast-changing input never builds up a queue.
 */
export class LatestOnlyWorker<Input, Output> {
  private running: { input: Input } | null = null
  private waiting: { input: Input } | null = null

  constructor(
    readonly worker: Worker,
    onResult: (input: Input, output: Output) => void,
  ) {
    worker.onmessage = ({ data }: MessageEvent<Output>) => {
      const done = this.running
      this.next()
      if (done) onResult(done.input, data)
    }
    worker.onerror = (e) => {
      console.error('Worker job failed', e)
      this.next()
    }
  }

  run(input: Input): void {
    this.waiting = { input }
    if (!this.running) this.next()
  }

  terminate(): void {
    this.worker.terminate()
  }

  private next(): void {
    this.running = this.waiting
    this.waiting = null
    if (this.running) this.worker.postMessage(this.running.input)
  }
}

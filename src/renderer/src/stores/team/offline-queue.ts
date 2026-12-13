/** 按批次保存离线期间的 canvas-ops，重连后按产生顺序补发。 */
export class OfflineCanvasQueue {
  private batches: Array<Record<string, unknown>> = []

  push(batch: Record<string, unknown>): void {
    this.batches.push(batch)
  }

  get batchCount(): number {
    return this.batches.length
  }

  get opCount(): number {
    return this.batches.reduce((sum, batch) => {
      const ops = batch.ops
      return sum + (Array.isArray(ops) ? ops.length : 1)
    }, 0)
  }

  drain(): Array<Record<string, unknown>> {
    const drained = this.batches
    this.batches = []
    return drained
  }

  snapshot(): Array<Record<string, unknown>> {
    return [...this.batches]
  }

  restore(batches: Array<Record<string, unknown>>): void {
    this.batches = [...batches]
  }

  clear(): void {
    this.batches = []
  }
}

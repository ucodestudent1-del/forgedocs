import { cacheGet, cacheSet } from "@/lib/cache"

export enum CircuitState {
  CLOSED = "closed",
  OPEN = "open",
  HALF_OPEN = "half_open",
}

export interface CircuitBreakerConfig {
  failureThreshold: number
  successThreshold: number
  timeout: number
  onStateChange?: (state: CircuitState) => void
}

export interface CircuitBreakerStats {
  state: CircuitState
  failures: number
  successes: number
  nextAttempt: number | null
}

export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED
  private failures = 0
  private successes = 0
  private nextAttempt: number | null = null
  private readonly config: Required<CircuitBreakerConfig>
  private readonly name: string

  constructor(name: string, config: CircuitBreakerConfig) {
    this.name = name
    this.config = {
      failureThreshold: config.failureThreshold ?? 5,
      successThreshold: config.successThreshold ?? 2,
      timeout: config.timeout ?? 30000,
      onStateChange: config.onStateChange ?? (() => {}),
    }
  }

  async loadState(): Promise<void> {
    try {
      const data = await cacheGet<{ state: CircuitState; failures: number; successes: number; nextAttempt: number | null }>(
        `circuitbreaker:${this.name}`
      )
      if (data) {
        this.state = data.state
        this.failures = data.failures
        this.successes = data.successes
        this.nextAttempt = data.nextAttempt
      }
    } catch {
      // Ignore load errors — start with default state
    }
  }

  async saveState(): Promise<void> {
    try {
      await cacheSet(`circuitbreaker:${this.name}`, {
        state: this.state,
        failures: this.failures,
        successes: this.successes,
        nextAttempt: this.nextAttempt,
      }, 300)
    } catch {
      // Ignore save errors — state is still tracked in memory
    }
  }

  getState(): CircuitState {
    if (this.state === CircuitState.OPEN && this.nextAttempt && Date.now() >= this.nextAttempt) {
      this.transitionToHalfOpen()
    }
    return this.state
  }

  /**
   * Always consult Redis for the authoritative circuit state so all replicas
   * see consistent degradation behavior. Falls back to in-memory state if
   * Redis is unavailable.
   */
  async getSharedState(): Promise<CircuitState> {
    try {
      const data = await cacheGet<{ state: CircuitState; failures: number; successes: number; nextAttempt: number | null }>(
        `circuitbreaker:${this.name}`
      )
      if (data) {
        this.state = data.state
        this.failures = data.failures
        this.successes = data.successes
        this.nextAttempt = data.nextAttempt
      }
    } catch {
      // Fall back to in-memory state
    }
    return this.getState()
  }

  async getStats(): Promise<CircuitBreakerStats> {
    const state = await this.getSharedState()
    return {
      state,
      failures: this.failures,
      successes: this.successes,
      nextAttempt: this.nextAttempt,
    }
  }

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    const state = await this.getSharedState()

    if (state === CircuitState.OPEN) {
      throw new Error(`Circuit breaker is OPEN. Next attempt at ${new Date(this.nextAttempt!).toISOString()}`)
    }

    try {
      const result = await operation()
      await this.onSuccess()
      return result
    } catch (error) {
      await this.onFailure()
      throw error
    }
  }

  private async onSuccess(): Promise<void> {
    this.failures = 0

    if (this.state === CircuitState.HALF_OPEN) {
      this.successes++
      if (this.successes >= this.config.successThreshold) {
        await this.transitionToClosed()
      }
    }
    await this.saveState()
  }

  private async onFailure(): Promise<void> {
    this.successes = 0
    this.failures++

    if (this.state === CircuitState.HALF_OPEN) {
      await this.transitionToOpen()
    } else if (this.state === CircuitState.CLOSED && this.failures >= this.config.failureThreshold) {
      await this.transitionToOpen()
    }
    await this.saveState()
  }

  private async transitionToOpen(): Promise<void> {
    this.state = CircuitState.OPEN
    this.nextAttempt = Date.now() + this.config.timeout
    this.config.onStateChange(CircuitState.OPEN)
    await this.saveState()
  }

  private async transitionToHalfOpen(): Promise<void> {
    this.state = CircuitState.HALF_OPEN
    this.successes = 0
    this.config.onStateChange(CircuitState.HALF_OPEN)
    await this.saveState()
  }

  private async transitionToClosed(): Promise<void> {
    this.state = CircuitState.CLOSED
    this.failures = 0
    this.successes = 0
    this.nextAttempt = null
    this.config.onStateChange(CircuitState.CLOSED)
    await this.saveState()
  }

  async reset(): Promise<void> {
    this.state = CircuitState.CLOSED
    this.failures = 0
    this.successes = 0
    this.nextAttempt = null
    await this.saveState()
  }
}

const circuitBreakers = new Map<string, CircuitBreaker>()

export function getCircuitBreaker(name: string, config?: CircuitBreakerConfig): CircuitBreaker {
  if (!circuitBreakers.has(name)) {
    circuitBreakers.set(name, new CircuitBreaker(name, {
      failureThreshold: config?.failureThreshold ?? 5,
      successThreshold: config?.successThreshold ?? 2,
      timeout: config?.timeout ?? 30000,
      onStateChange: config?.onStateChange,
    }))
  }
  return circuitBreakers.get(name)!
}

/** Load persisted circuit breaker state from Redis for all known breakers. */
export async function initializeCircuitBreakers(): Promise<void> {
  const names = ["openai", "stripe", "resend", "supabase", "redis"]
  for (const name of names) {
    const cb = circuitBreakers.get(name)
    if (cb) {
      await (cb as any).loadState()
    }
  }
}

export function resetAllCircuitBreakers(): void {
  for (const cb of circuitBreakers.values()) {
    cb.reset()
  }
}

export async function getAllCircuitBreakerStats(): Promise<Record<string, CircuitBreakerStats>> {
  const stats: Record<string, CircuitBreakerStats> = {}
  for (const [name, cb] of circuitBreakers.entries()) {
    stats[name] = await cb.getStats()
  }
  return stats
}

/** Named, pre-configured circuit breakers for external dependencies. */
export const openaiCircuitBreaker = getCircuitBreaker("openai", {
  failureThreshold: 5,
  successThreshold: 2,
  timeout: 30000,
})

export const stripeCircuitBreaker = getCircuitBreaker("stripe", {
  failureThreshold: 5,
  successThreshold: 2,
  timeout: 30000,
})

export const resendCircuitBreaker = getCircuitBreaker("resend", {
  failureThreshold: 5,
  successThreshold: 2,
  timeout: 30000,
})

/** Alias for getAllCircuitBreakerStats, kept for backward compatibility. */
export const getAllCircuitStates = getAllCircuitBreakerStats
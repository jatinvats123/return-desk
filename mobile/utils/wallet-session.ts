export interface WalletSession {
  start(): Promise<void>
  stop(): Promise<void>
}

/** Stop the temporary foreground service on success and failure. Cleanup must not hide a signed result. */
export async function withWalletSession<T>(session: WalletSession | undefined, action: () => Promise<T>): Promise<T> {
  if (!session) return action()
  await session.start()
  try {
    return await action()
  } finally {
    try {
      await session.stop()
    } catch {
      // The native timeout also releases the service. Preserve the wallet result.
    }
  }
}

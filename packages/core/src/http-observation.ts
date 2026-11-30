/** Transport observations are not assertion verdicts; never contain response bodies or headers. */
export type HttpObservation = Readonly<
  | { outcome: 'observed' | 'redirect'; status: number; bytes: number }
  | { outcome: 'blocked' | 'cancelled' | 'timeout' | 'responseLimit' | 'encoding' | 'connection' }
>;

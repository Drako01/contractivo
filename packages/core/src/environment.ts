/** Explicit local, disposable target. Configuration never opens a connection. */
export type LocalEnvironment = Readonly<{
  schemaVersion: 1;
  id: 'local-test';
  kind: 'disposable';
  baseUrl: string;
  maxRequests: number;
  requestTimeoutMs: number;
  runTimeoutMs: number;
  maxResponseBytes: number;
  allowedMethods: readonly ['GET', 'HEAD'];
}>;

export function localEnvironment(input: string): LocalEnvironment {
  // Require literal canonical loopback and an explicit port, not URL parser aliases.
  const match = /^http:\/\/(127\.0\.0\.1|\[::1\]):([1-9][0-9]{0,4})\/?$/u.exec(input);
  if (!match || Number(match[2]) > 65535 || match[0] !== input) {
    throw new Error('INVALID_LOCAL_TARGET');
  }
  return Object.freeze({
    schemaVersion: 1,
    id: 'local-test',
    kind: 'disposable',
    baseUrl: 'http://' + match[1] + ':' + match[2],
    maxRequests: 100,
    requestTimeoutMs: 10_000,
    runTimeoutMs: 120_000,
    maxResponseBytes: 1_048_576,
    allowedMethods: Object.freeze(['GET', 'HEAD'] as const),
  });
}

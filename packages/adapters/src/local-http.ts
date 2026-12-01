import { validTestIdentity,validTestToken } from '../../core/src/test-identity.ts';
import type { TestSecretResolver } from '../../core/src/test-identity.ts';
import { isHeaderExpectations } from '../../core/src/manual-header-assertion.ts';
import { isStatusExpectation } from '../../core/src/manual-status-assertion.ts';
import { request } from 'node:http';
import type { ClientRequest } from 'node:http';
import { createHash } from 'node:crypto';
import { canonicalPlan, PLAN_TTL_MS } from '../../core/src/execution-plan.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import { isBodyExpectation, isDisposableMutation, validRequestPointerExpectations } from '../../core/src/request-preview.ts';
import type { HttpObservation } from '../../core/src/http-observation.ts';
import { matchesBoundTarget, matchesLiteralTarget, serializeRequestHeaders } from '../../core/src/request-bindings.ts';
import { validSyntheticJsonBody, REQUEST_JSON_MEDIA } from '../../core/src/request-json-body.ts';
import { isCurrentPlan } from './execution-plan.ts';
import type { Inventory } from './openapi-json.ts';

/** One literal loopback request only. Host must consume explicit consent before calling. */
export async function executeLocalPlan(plan: ExecutionPlan, signal: AbortSignal, inspectHeaders?: (observation: HttpObservation, contentTypes: readonly string[], names: readonly string[], selected: ReadonlyMap<string, readonly string[]>) => void,
  inspectBody?: (observation: HttpObservation, contentTypes: readonly string[], body: Uint8Array) => void, inventory?: Inventory, resolveSecret?:TestSecretResolver): Promise<HttpObservation> {
  const result = (outcome: Exclude<HttpObservation['outcome'], 'observed' | 'redirect'>): HttpObservation => Object.freeze({ outcome });
  const now = Date.now();
  let target: URL;
  let path: string;
  let deadline: number;
  let headers: Readonly<Record<string, string>>;
  try {
    const env = localEnvironment(plan.baseUrl);
    const r = plan.request;
    path = r.url.slice(env.baseUrl.length);
    if (plan.schemaVersion !== 1 || plan.environmentId !== env.id || plan.environmentKind !== env.kind ||
        plan.baseUrl !== env.baseUrl || !r.url.startsWith(env.baseUrl + '/') ||
        !(r.bindings === undefined ? matchesLiteralTarget(r.operationId, r.method, path) : matchesBoundTarget(r.operationId, r.method, r.bindings, path)) ||
        (isDisposableMutation(r.method) ? (!inventory || r.bindings === undefined ||
          (r.method === 'DELETE' ? r.jsonBody !== undefined : !validSyntheticJsonBody(r.jsonBody)) ||
          !isCurrentPlan(plan, plan.projectId, inventory, env, r, now)) : (r.method !== 'GET' && r.method !== 'HEAD') || r.jsonBody !== undefined) || !isBodyExpectation(r.bodyExpectation) || !isStatusExpectation(r.statusExpectation) || !isHeaderExpectations(r.headerExpectations) || !validRequestPointerExpectations(r) || r.requestCount !== 1 ||
        r.requestTimeoutMs !== env.requestTimeoutMs || r.maxResponseBytes !== env.maxResponseBytes ||
        plan.runTimeoutMs !== env.runTimeoutMs || !Number.isSafeInteger(plan.createdAt) ||
        !Number.isSafeInteger(plan.expiresAt) || plan.createdAt < 0 || plan.expiresAt - plan.createdAt !== PLAN_TTL_MS ||
        !/^[a-f0-9]{32}$/u.test(plan.projectId) || !/^[a-f0-9]{64}$/u.test(r.contractSha256) ||
        now < plan.createdAt || now >= plan.expiresAt ||
        createHash('sha256').update(canonicalPlan(plan), 'utf8').digest('hex') !== plan.sha256) return result('blocked');
    if(r.identity!==undefined&&(!validTestIdentity(r.identity)||!inventory||!isCurrentPlan(plan,plan.projectId,inventory,env,r,now)||
       !['GET','HEAD'].includes(r.method)))return result('blocked');
    // A declared protected operation cannot be sent through this adapter without its reviewed identity.
    if(inventory&&r.identity===undefined&&inventory.security[r.operationId]?.bearerTestScheme)return result('blocked');
    const outbound = serializeRequestHeaders(r.bindings ?? []);
    if (outbound === undefined) return result('blocked');
    headers = outbound;
    target = new URL(env.baseUrl);
    // The canonical profile includes an explicit port even for HTTP's default port.
    deadline = Math.min(r.requestTimeoutMs, plan.runTimeoutMs, plan.expiresAt - now);
  } catch { return result('blocked'); }
  if (signal.aborted) return result('cancelled');
  const identity=plan.request.identity;
  if(identity&&identity.alias!=='anonymous'){
    try{
      const secret=await resolveSecret?.(identity.alias);
      if(!validTestToken(secret))return result('blocked');
      headers=Object.freeze({...headers,authorization:'Bearer '+secret});
    }catch{return result('blocked');}
    if(signal.aborted)return result('cancelled');
    if(Date.now()>=plan.expiresAt)return result('blocked');
    deadline=Math.min(deadline,plan.expiresAt-Date.now());
  }
  const max = plan.request.maxResponseBytes;
  return new Promise((resolve) => {
    let req: ClientRequest | undefined;
    let settled = false;
    const finish = (observation: HttpObservation) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      req?.destroy();
      resolve(Object.freeze(observation));
    };
    const abort = () => finish(result('cancelled'));
    const timer = setTimeout(() => finish(result('timeout')), deadline);
    signal.addEventListener('abort', abort, { once: true });
    try {
      req = request({
        protocol: 'http:',
        hostname: target.hostname === '[::1]' ? '::1' : '127.0.0.1',
        port: Number(target.port || '80'),
        method: plan.request.method,
        path,
        agent: false,
        maxHeaderSize: 8192,
        headers: { ...headers, 'accept-encoding': 'identity', connection: 'close',
          ...(plan.request.jsonBody === undefined ? {} : { 'content-type': REQUEST_JSON_MEDIA, 'content-length': String(Buffer.byteLength(plan.request.jsonBody, 'utf8')) }) },
      }, (res) => {
        res.on('error', () => finish(result('connection')));
        res.on('aborted', () => finish(result('connection')));
        const status = res.statusCode;
        if (status === undefined || status < 200 || status > 599) {
          finish(result('connection'));
          return;
        }
        if ([301, 302, 303, 307, 308].includes(status)) {
          finish({ outcome: 'redirect', status, bytes: 0 });
          return;
        }
        if (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') {
          finish(result('encoding'));
          return;
        }
        const length = res.headers['content-length'];
        if (plan.request.method !== 'HEAD' && length !== undefined && Number(length) > max) {
          finish(result('responseLimit'));
          return;
        }
        let bytes = 0;
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => {
          if (settled) return;
          bytes += chunk.length;
          if (bytes > max) { chunks.length = 0; finish(result('responseLimit')); return; }
          if (inspectBody) chunks.push(chunk);
        });
        res.on('end', () => {
          if (settled) return;
          if (!res.complete) { finish(result('connection')); return; }
          const observation = Object.freeze({ outcome: 'observed' as const, status, bytes });
          // Only the trusted assertion adapter sees transient media values and explicitly reviewed safe headers.
          try {
            const contentTypes = res.headersDistinct['content-type'] ?? [];
            const selected = new Map<string, readonly string[]>();
            for (const item of plan.request.headerExpectations ?? []) {
              const values = res.headersDistinct[item.name] ?? [];
              selected.set(item.name, item.operator === 'exists' || item.operator === 'absent' ? values.map(() => '') : values);
            }
            inspectHeaders?.(observation, contentTypes, Object.keys(res.headersDistinct), selected);
            if (inspectBody) inspectBody(observation, contentTypes, Buffer.concat(chunks, bytes));
          }
          catch { finish(result('connection')); return; }
          finish(observation);
        });
      });
      req.on('error', () => finish(result('connection')));
      req.on('upgrade', (_res, socket) => {
        socket.destroy();
        finish(result('connection'));
      });
      req.end(plan.request.jsonBody);
    } catch { finish(result('connection')); }
  });
}

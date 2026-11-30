import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const order = Object.freeze({ id: 'synthetic-1', sku: 'fixture-only', quantity: 1 });

/** Explicitly started, ephemeral, read-only synthetic HTTP fixture. */
export async function startShopFixture(mode = 'good') {
  if (mode !== 'good' && mode !== 'regressed') throw new Error('INVALID_FIXTURE_MODE');
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000, maxHeaderSize: 8192 }, (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'x-contractivo-fixture': 'synthetic',
        'cache-control': 'no-store',
        connection: 'close',
      });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'GET') {
      res.setHeader('allow', 'GET');
      send(405, { error: 'READ_ONLY_FIXTURE' });
      return;
    }
    if (req.url === '/orders') {
      send(200, { orders: [order] });
    } else if (req.url === '/orders/collection') {
      send(200, { orders: [order, { ...order, id: mode === 'good' ? 'synthetic-2' : order.id }] });
    } else if (req.url === '/orders/synthetic-1') {
      if (mode === 'regressed') send(200, { ...order, quantity: '1' });
      else send(200, order);
    } else {
      send(404, { error: 'NOT_FOUND' });
    }
  });
  server.maxConnections = 16;
  server.maxRequestsPerSocket = 1;
  server.setTimeout(5000, (socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  return {
    origin: 'http://127.0.0.1:' + address.port,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => {
        if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error);
        else resolve();
      });
      server.closeAllConnections();
    }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fixture = await startShopFixture(process.argv[2] ?? 'good');
  console.log('Synthetic fixture: ' + fixture.origin);
  const stop = () => {
    void fixture.close().catch(() => { process.exitCode = 1; });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

// Entry point of the MCP server, bundled to dist/mcp.mjs: `node dist/mcp.mjs mcp` serves it over stdio.
import { serveStdio } from '@armotusitio/mcp-kit';
import { createServer } from './mcp-server.ts';

/** The extension's version, set by the build from package.json. */
declare const __CONTRACTIVO_VERSION__: string;

const server = createServer(__CONTRACTIVO_VERSION__);

export default server;

if (process.argv[2] === 'mcp') {
  void serveStdio(server);
}

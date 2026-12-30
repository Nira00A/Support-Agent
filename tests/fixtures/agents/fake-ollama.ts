import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Stands in for Ollama, on a free port of this PC. */
export async function fakeOllama(models = ['nomic-embed-text:latest', 'gpt-oss:120b-cloud', 'deepseek-r1:8b']) {
  const calls: { model: string; messages: { role: string; content: string }[]; format?: object; options: { num_ctx: number } }[] = [];
  const server = createServer((request, response) => {
    if (request.url === '/api/version') { response.end(JSON.stringify({ version: '0.30.0' })); return; }
    if (request.url === '/api/tags') { response.end(JSON.stringify({ models: models.map((name) => ({ name })) })); return; }
    let body = '';
    request.on('data', (c) => { body += String(c); }).on('end', () => {
      const call = JSON.parse(body) as (typeof calls)[number];
      calls.push(call);
      const say = (message: object, done = false) => response.write(`${JSON.stringify({ model: call.model, message, done })}\n`);
      if (call.format) say({ content: JSON.stringify({ problems: [{ title: 'Why did the cache miss?', topic: 'rag', kind: 'debug', level: 3, minutes: 10, prompt: 'The cache never hits.', answer: 'The key holds a timestamp, so it is always new.' }] }) });
      else for (const part of ['<thi', 'nk>secret plan', '</think>\n\nSmall ', 'chunks win.']) say({ content: part });
      say({ content: '' }, true);
      response.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls, close: () => { server.closeAllConnections(); server.close(); } };
}

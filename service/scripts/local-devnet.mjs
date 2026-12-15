import {createServer} from 'node:http';
import app from '../dist/src/index.js';
const port = 8789;
const host = '127.0.0.1';
const server = createServer(async (req,res) => {
  if (req.method !== 'GET' || !req.url?.startsWith('/') || req.url.startsWith('//') || req.headers.host !== host+':'+port) {
    res.writeHead(400).end(); return;
  }
  try {
    const response = await app.request('http://'+host+':'+port+req.url, {method:'GET'}, process.env);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch { res.writeHead(503).end(); }
});
server.listen(port,host,()=>console.log('Loopback backend ready on 8789'));

import { createServer, request } from 'node:http';
import { connect } from 'node:net';

const [listenPort, targetPort] = process.argv.slice(2).map(Number);

// Expo's dev server cannot add headers to the page itself, and expo-sqlite on web needs a
// cross-origin isolated page. This local-only proxy adds the isolation headers, live reload included.
const isolation = {
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
};

const server = createServer((req, res) => {
  const upstream = request(
    {
      host: 'localhost',
      port: targetPort,
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (response) => {
      res.writeHead(response.statusCode ?? 502, { ...response.headers, ...isolation });
      response.pipe(res);
    },
  );
  upstream.on('error', () => res.writeHead(502).end());
  req.pipe(upstream);
});

server.on('upgrade', (req, socket, head) => {
  const upstream = connect(targetPort, 'localhost', () => {
    const headers = Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`);
    upstream.write([`${req.method} ${req.url} HTTP/1.1`, ...headers, '', ''].join('\r\n'));
    upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(listenPort, () =>
  console.log(`http://localhost:${listenPort} -> dev server on ${targetPort}`),
);

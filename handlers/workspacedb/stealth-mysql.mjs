import { createServer } from 'node:net';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

if (!globalThis.WebSocket) throw Error('Install Node.js 22.4 or newer.');
const input = createInterface({
  input: stdin,
  output: new Writable({
    write(_data, _type, done) {
      done();
    },
  }),
  terminal: Boolean(stdin.isTTY),
  historySize: 0,
});
stdout.write('Paste the one-hour connection key (hidden) and press Enter: ');
const key = (await input.question('')).trim();
input.close();
stdout.write('\n');
if (!/^[A-Z2-7]{52,128}$/.test(key))
  throw Error('Invalid connection key format.');
const listener = createServer((socket) => {
  const ws = new WebSocket('wss://nazxf.my.id/api/mysql/connect');
  ws.binaryType = 'arraybuffer';
  socket.pause();
  socket.on('error', () => socket.destroy());
  socket.on('close', () => ws.close());
  ws.addEventListener('error', () => {
    console.error(
      'Secure tunnel unavailable. Check the connection and IP address.',
    );
    socket.destroy();
  });
  ws.addEventListener('close', (event) => {
    if (event.code === 1008)
      console.error('Invalid or expired key, or your public IP changed.');
    socket.destroy();
  });
  ws.addEventListener('open', () => {
    ws.send(key);
    socket.resume();
  });
  socket.on('data', (chunk) => {
    if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 1048576)
      return socket.destroy();
    ws.send(chunk);
  });
  ws.addEventListener('message', ({ data }) => {
    if (socket.writableLength > 2097152) return socket.destroy();
    socket.write(new Uint8Array(data));
  });
});
listener.maxConnections = 4;
listener.on('error', (err) => {
  console.error('Cannot bind 127.0.0.1:13306', err.code);
  process.exitCode = 1;
});
listener.listen(13306, '127.0.0.1', () =>
  console.log(
    'Listening on 127.0.0.1:13306. Use stealth as the username and the same key as the password. Press Ctrl+C to stop.',
  ),
);

import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { bootAether, client, PASSWORD } from './helpers.mjs';

// Minimal SMTP sink: enough of the protocol for nodemailer's plain SMTP transport.
function fakeSMTP() {
  const messages = [];
  const sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.write('220 localhost ESMTP\r\n');
    let data = '';
    let inData = false;
    socket.on('data', chunk => {
      for (const line of chunk.toString('utf8').split('\r\n')) {
        if (inData) {
          if (line === '.') { inData = false; messages.push(data); data = ''; socket.write('250 OK\r\n'); }
          else data += line + '\n';
          continue;
        }
        if (/^(EHLO|HELO)/i.test(line)) socket.write('250-localhost\r\n250 OK\r\n');
        else if (/^(MAIL FROM|RCPT TO)/i.test(line)) socket.write('250 OK\r\n');
        else if (/^DATA/i.test(line)) { inData = true; socket.write('354 End data with <CR><LF>.<CR><LF>\r\n'); }
        else if (/^QUIT/i.test(line)) { socket.write('221 Bye\r\n'); socket.end(); }
        else socket.write('250 OK\r\n');
      }
    });
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve({
      port: server.address().port,
      messages,
      close: () => new Promise(closed => { for (const socket of sockets) socket.destroy(); server.close(closed); }),
    }));
  });
}

test('email verification works against a configured SMTP server', async t => {
  const smtp = await fakeSMTP();
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_SMTP_URL: `smtp://127.0.0.1:${smtp.port}`, AETHER_MAIL_FROM: 'Aether <aether@example.test>' });
  t.after(async () => { await app.close(); await smtp.close(); });
  const call = client(app.base);

  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'mail@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  assert.equal(registered.json.emailVerification, 'sent');

  for (let attempt = 0; attempt < 100 && !smtp.messages.length; attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(smtp.messages.length, 1, 'one verification message was delivered');
  const message = smtp.messages[0].replace(/=\r?\n/g, '').replace(/=3D/g, '=');
  assert.match(message, /Verify your Aether email/);
  const token = /token=([A-Za-z0-9_-]{20,})/.exec(message)?.[1];
  assert.ok(token, 'message contains a verification token');

  const verified = await call(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
  assert.equal(verified.status, 302);
  assert.match(verified.headers.get('location'), /verify=ok/);
  const status = await call('/api/auth/status');
  assert.equal(status.json.account.emailVerified, true);

  const invalid = await call('/api/auth/verify-email?token=not-a-real-token');
  assert.equal(invalid.status, 302);
  assert.match(invalid.headers.get('location'), /verify=invalid/);
});

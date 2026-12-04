#!/usr/bin/env node
'use strict';
// Runs INSIDE the sandbox (own network namespace, no route anywhere). It listens on 127.0.0.1 and relays each port to a unix socket that the runner
// bound into the sandbox, then starts the command and passes its exit code on.
//   node sbLaunch.js <port>=<unix socket>[,<port>=<unix socket>] -- <command> [args...]
// stdin, stdout and stderr go straight through to the command. No dependencies.
const net = require('net');
const { spawn } = require('child_process');

const sep = process.argv.indexOf('--');
const maps = (process.argv[2] || '').split(',').filter(Boolean).map(s => { const [p, sock] = s.split('='); return { port: Number(p), sock }; });
const cmd = process.argv.slice(sep + 1);
if (sep < 3 && !(sep === 2)) { process.exit(2); }
if (!cmd.length) { process.exit(2); }

let pending = maps.length;
const servers = [];
function go() {
	const child = spawn(cmd[0], cmd.slice(1), { stdio: 'inherit' });
	child.on('error', e => { console.error('launch failed:', e.message); process.exit(127); });
	child.on('close', (code, sig) => { servers.forEach(s => s.close()); process.exit(code === null ? (sig ? 128 : 1) : code); });
	for (const sg of ['SIGTERM', 'SIGINT']) { process.on(sg, () => child.kill(sg)); }
}
if (!pending) { go(); }
for (const m of maps) {
	const s = net.createServer(c => {
		const u = net.connect(m.sock);
		c.on('error', () => u.destroy()); u.on('error', () => c.destroy());
		c.pipe(u); u.pipe(c);
	});
	s.on('error', e => { console.error('relay failed:', e.message); process.exit(126); });
	s.listen(m.port, '127.0.0.1', () => { if (--pending === 0) { go(); } });
	servers.push(s);
}

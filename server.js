// Servidor multiplayer do Voo HZ 737
// Uso: npm install && npm run build && npm start  ->  abra http://SEU-IP:3000 em cada PC
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { networkInterfaces } from 'os';
import { Room } from './src/sim.js';

const PORT = process.env.PORT || 3000;
const app = express();
app.use(express.static('public'));
const http = createServer(app);
const io = new Server(http, { cors: { origin: '*' } });

const rooms = new Map();
function getRoom(code) {
  code = String(code || 'turma').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20) || 'turma';
  if (!rooms.has(code)) rooms.set(code, new Room(code));
  return rooms.get(code);
}

io.on('connection', sock => {
  let room = null, pid = null, admin = false;
  sock.on('join', ({ name, sala, telao, admin: adm } = {}) => {
    if (room) return;
    room = getRoom(sala);
    sock.join(room.code);
    if (adm) { admin = true; room.admins.add(sock.id); }
    else if (!telao) pid = room.addPlayer(sock.id, name);
    sock.emit('welcome', { id: pid, sala: room.code, admin });
  });
  sock.on('act', a => { if (!room) return; if (pid) room.act(pid, a); else if (admin) room.adminAct(a); });
  sock.on('disconnect', () => {
    if (room && admin) room.admins.delete(sock.id);
    if (room && pid) room.removePlayer(pid);
    if (room && room.players.size === 0 && io.sockets.adapter.rooms.get(room.code) == null) rooms.delete(room.code);
  });
});

const DT = 0.05;
setInterval(() => rooms.forEach(r => r.step(DT)), DT * 1000);
setInterval(() => rooms.forEach(r => io.to(r.code).volatile.emit('state', r.snapshot())), 100);

http.listen(PORT, () => {
  console.log(`\n✈  Voo HZ 737 rodando na porta ${PORT}`);
  for (const list of Object.values(networkInterfaces()))
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) console.log(`   Na rede da sala: http://${n.address}:${PORT}`);
  console.log(`   Neste PC:        http://localhost:${PORT}\n`);
});

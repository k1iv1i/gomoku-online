const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// 房间数据
const rooms = {};

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

function checkWin(board, row, col, color) {
  const size = board.length;
  const directions = [[0,1],[1,0],[1,1],[1,-1]];
  for (const [dr, dc] of directions) {
    let count = 1;
    for (let i = 1; i < 5; i++) {
      const r = row + dr * i, c = col + dc * i;
      if (r >= 0 && r < size && c >= 0 && c < size && board[r][c] === color) count++;
      else break;
    }
    for (let i = 1; i < 5; i++) {
      const r = row - dr * i, c = col - dc * i;
      if (r >= 0 && r < size && c >= 0 && c < size && board[r][c] === color) count++;
      else break;
    }
    if (count >= 5) return true;
  }
  return false;
}

function isBoardFull(board) {
  return board.every(row => row.every(cell => cell !== 0));
}

io.on('connection', (socket) => {
  console.log('用户连接:', socket.id);

  // 创建房间
  socket.on('create-room', () => {
    let roomId;
    do { roomId = generateRoomId(); } while (rooms[roomId]);
    rooms[roomId] = {
      players: [{ id: socket.id, ready: false }],
      board: null,
      currentTurn: 1, // 1=黑, 2=白
      started: false,
      colors: {}, // socketId -> 1 or 2
      winner: null,
    };
    socket.join(roomId);
    socket.roomId = roomId;
    socket.emit('room-created', roomId);
    socket.emit('player-joined', { count: 1 });
    console.log(`房间 ${roomId} 已创建`);
  });

  // 加入房间
  socket.on('join-room', (roomId) => {
    roomId = roomId.toUpperCase().trim();
    const room = rooms[roomId];
    if (!room) {
      socket.emit('error-msg', '房间不存在');
      return;
    }
    // 如果该玩家已经在房间中（重连），恢复状态
    const existingPlayer = room.players.find(p => p.id === socket.id);
    if (existingPlayer) {
      socket.join(roomId);
      socket.roomId = roomId;
      // 恢复房间状态
      socket.emit('room-info', { roomId });
      io.to(roomId).emit('player-joined', { count: room.players.length });
      return;
    }
    if (room.players.length >= 2) {
      socket.emit('error-msg', '房间已满');
      return;
    }
    if (room.started) {
      socket.emit('error-msg', '游戏已开始');
      return;
    }
    room.players.push({ id: socket.id, ready: false });
    socket.join(roomId);
    socket.roomId = roomId;
    io.to(roomId).emit('player-joined', { count: room.players.length });
    io.to(roomId).emit('room-info', { roomId });
    console.log(`用户 ${socket.id} 加入房间 ${roomId}`);
  });

  // 准备
  socket.on('ready', () => {
    const roomId = socket.roomId;
    const room = rooms[roomId];
    if (!room) return;

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    player.ready = true;

    io.to(roomId).emit('player-ready', {
      playerId: socket.id,
      readyCount: room.players.filter(p => p.ready).length,
      totalCount: room.players.length,
    });

    // 双方都准备了，开始游戏
    if (room.players.length === 2 && room.players.every(p => p.ready)) {
      // 随机分配颜色
      const first = Math.random() < 0.5 ? 0 : 1;
      room.colors[room.players[first].id] = 1; // 黑
      room.colors[room.players[1 - first].id] = 2; // 白
      room.board = Array.from({ length: 15 }, () => Array(15).fill(0));
      room.started = true;
      room.currentTurn = 1;

      room.players.forEach(p => {
        io.to(p.id).emit('game-start', {
          color: room.colors[p.id],
          currentTurn: room.currentTurn,
        });
      });
      console.log(`房间 ${roomId} 游戏开始`);
    }
  });

  // 落子
  socket.on('place-stone', ({ row, col }) => {
    const roomId = socket.roomId;
    const room = rooms[roomId];
    if (!room || !room.started || room.winner) return;

    const color = room.colors[socket.id];
    if (color !== room.currentTurn) return;
    if (room.board[row][col] !== 0) return;

    room.board[row][col] = color;
    io.to(roomId).emit('stone-placed', { row, col, color });

    if (checkWin(room.board, row, col, color)) {
      room.winner = color;
      io.to(roomId).emit('game-over', { winner: color });
      return;
    }

    if (isBoardFull(room.board)) {
      room.winner = 0;
      io.to(roomId).emit('game-over', { winner: 0 }); // 平局
      return;
    }

    room.currentTurn = color === 1 ? 2 : 1;
    io.to(roomId).emit('turn-change', { currentTurn: room.currentTurn });
  });

  // 再来一局
  socket.on('play-again', () => {
    const roomId = socket.roomId;
    const room = rooms[roomId];
    if (!room) return;

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    player.ready = false;

    // 如果两人都在线，重置
    if (room.players.length === 2) {
      // 检查是否两人都点了再来一局
      player.ready = true;
      if (room.players.every(p => p.ready)) {
        room.board = Array.from({ length: 15 }, () => Array(15).fill(0));
        room.winner = null;
        room.started = true;
        // 重新随机分配
        const first = Math.random() < 0.5 ? 0 : 1;
        room.colors[room.players[first].id] = 1;
        room.colors[room.players[1 - first].id] = 2;
        room.currentTurn = 1;

        room.players.forEach(p => {
          io.to(p.id).emit('game-start', {
            color: room.colors[p.id],
            currentTurn: room.currentTurn,
          });
        });
      } else {
        io.to(roomId).emit('rematch-waiting', { playerId: socket.id });
      }
    }
  });

  // 断开连接
  socket.on('disconnect', () => {
    const roomId = socket.roomId;
    if (!roomId) return;
    const room = rooms[roomId];
    if (!room) return;

    const idx = room.players.findIndex(p => p.id === socket.id);
    if (idx !== -1) {
      // 延迟 5 秒移除，给重连时间
      const playerId = socket.id;
      setTimeout(() => {
        // 如果玩家已重连（id 变了说明是新连接，id 没变说明还在）
        const room2 = rooms[roomId];
        if (!room2) return;
        const stillHere = room2.players.find(p => p.id === playerId);
        if (stillHere) return;
        // 真正移除
        const idx2 = room2.players.findIndex(p => p.id === playerId);
        if (idx2 !== -1) {
          room2.players.splice(idx2, 1);
          io.to(roomId).emit('player-disconnected');
          if (room2.players.length === 0) {
            delete rooms[roomId];
          }
        }
      }, 5000);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`五子棋服务器运行在 http://localhost:${PORT}`);
});

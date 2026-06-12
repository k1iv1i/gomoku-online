let myColor = 0; // 1=黑, 2=白
let currentTurn = 1;
let board = [];
let gameStarted = false;
let roomId = '';
let joinedRoom = false; // 是否已加入房间
const SIZE = 15;

// DOM
const $lobby = document.getElementById('lobby');
const $room = document.getElementById('room');
const $game = document.getElementById('game');
const $roomId = document.getElementById('room-id');
const $roomStatus = document.getElementById('room-status');
const $btnCreate = document.getElementById('btn-create');
const $btnJoin = document.getElementById('btn-join');
const $inputRoom = document.getElementById('input-room');
const $btnReady = document.getElementById('btn-ready');
const $btnCopy = document.getElementById('btn-copy');
const $readyBadge1 = document.getElementById('ready-badge-1');
const $readyBadge2 = document.getElementById('ready-badge-2');
const $board = document.getElementById('board');
const ctx = $board.getContext('2d');
const $myColor = document.getElementById('my-color');
const $turnInfo = document.getElementById('turn-info');
const $gameRoomId = document.getElementById('game-room-id');
const $gameResult = document.getElementById('game-result');
const $resultText = document.getElementById('result-text');
const $btnAgain = document.getElementById('btn-again');
const $errorToast = document.getElementById('error-toast');

const socket = io();

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function showToast(msg) {
  $errorToast.textContent = msg;
  $errorToast.classList.remove('hidden');
  setTimeout(() => $errorToast.classList.add('hidden'), 3000);
}

// 从 URL 获取房间号（支持 ?room= 和 #room 两种格式）
function getUrlRoom() {
  const urlParams = new URLSearchParams(window.location.search);
  let r = urlParams.get('room');
  if (!r && window.location.hash.startsWith('#')) {
    r = window.location.hash.substring(1);
  }
  return r ? r.toUpperCase().trim() : null;
}

const urlRoom = getUrlRoom();
if (urlRoom) {
  $inputRoom.value = urlRoom;
}

// 创建房间
$btnCreate.addEventListener('click', () => {
  if (joinedRoom) return;
  socket.emit('create-room');
});

// 加入房间
$btnJoin.addEventListener('click', () => {
  if (joinedRoom) return;
  const id = $inputRoom.value.trim();
  if (!id) return showToast('请输入房间号');
  socket.emit('join-room', id);
});

// 也可以回车加入
$inputRoom.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $btnJoin.click();
});

// 准备
$btnReady.addEventListener('click', () => {
  socket.emit('ready');
  $btnReady.disabled = true;
  $btnReady.textContent = '已准备 ✓';
  $btnReady.classList.add('btn-disabled');
});

// 复制链接
$btnCopy.addEventListener('click', () => {
  const url = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
  navigator.clipboard.writeText(url).then(() => {
    $btnCopy.textContent = '已复制！';
    setTimeout(() => $btnCopy.textContent = '复制链接', 2000);
  }).catch(() => {
    // 降级：复制房间号
    navigator.clipboard.writeText(roomId).then(() => {
      $btnCopy.textContent = '已复制！';
      setTimeout(() => $btnCopy.textContent = '复制房间号', 2000);
    });
  });
});

// 再来一局
$btnAgain.addEventListener('click', () => {
  socket.emit('play-again');
  $btnAgain.disabled = true;
  $btnAgain.textContent = '等待对手...';
});

// ===== Socket 事件 =====

// 连接成功后，如果 URL 带有房间号且尚未加入，自动加入
socket.on('connect', () => {
  console.log('Socket 已连接:', socket.id);
  const r = getUrlRoom();
  if (r && !joinedRoom) {
    socket.emit('join-room', r);
  }
});

socket.on('room-created', (id) => {
  joinedRoom = true;
  roomId = id;
  $roomId.textContent = id;
  showScreen('room');
  $roomStatus.textContent = '等待对手加入...';
  $readyBadge1.textContent = '';
  $readyBadge2.textContent = '';
  $btnReady.disabled = false;
  $btnReady.textContent = '准备';
  $btnReady.classList.remove('btn-disabled');
  // 更新 URL（不刷新页面）
  window.history.replaceState(null, '', `?room=${id}`);
});

socket.on('player-joined', ({ count }) => {
  if (count === 1) {
    $roomStatus.textContent = '等待对手加入...';
  } else {
    joinedRoom = true;
    $roomStatus.textContent = '对手已加入，请准备！';
  }
});

socket.on('room-info', ({ roomId: id }) => {
  joinedRoom = true;
  roomId = id;
  $roomId.textContent = id;
  showScreen('room');
  window.history.replaceState(null, '', `?room=${id}`);
});

socket.on('player-ready', ({ readyCount, totalCount }) => {
  // 根据是否是自己来标记
  if (readyCount >= 1) {
    $readyBadge1.textContent = '✓';
    $readyBadge1.classList.add('ready');
  }
  if (readyCount === 2) {
    $readyBadge2.textContent = '✓';
    $readyBadge2.classList.add('ready');
  }
});

socket.on('game-start', ({ color, currentTurn: turn }) => {
  myColor = color;
  currentTurn = turn;
  gameStarted = true;
  board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  $gameResult.classList.add('hidden');
  $btnAgain.disabled = false;
  $btnAgain.textContent = '再来一局';

  $myColor.textContent = color === 1 ? '⚫ 你执黑' : '⚪ 你执白';
  $gameRoomId.textContent = roomId;
  updateTurnInfo();
  showScreen('game');
  resizeBoard();
  drawBoard();
});

socket.on('stone-placed', ({ row, col, color }) => {
  board[row][col] = color;
  drawBoard();
});

socket.on('turn-change', ({ currentTurn: turn }) => {
  currentTurn = turn;
  updateTurnInfo();
});

socket.on('game-over', ({ winner }) => {
  gameStarted = false;
  let text;
  if (winner === 0) {
    text = '平局！';
  } else if (winner === myColor) {
    text = '🎉 你赢了！';
  } else {
    text = '😢 你输了';
  }
  $resultText.textContent = text;
  $gameResult.classList.remove('hidden');
});

socket.on('player-disconnected', () => {
  if (gameStarted) {
    gameStarted = false;
    $resultText.textContent = '对手已离开';
    $gameResult.classList.remove('hidden');
  } else {
    showToast('对手已离开房间');
    $roomStatus.textContent = '等待对手加入...';
    $readyBadge2.textContent = '';
    $btnReady.disabled = false;
    $btnReady.textContent = '准备';
    $btnReady.classList.remove('btn-disabled');
  }
});

socket.on('rematch-waiting', () => {
  $btnAgain.textContent = '等待对手确认...';
});

socket.on('error-msg', (msg) => {
  showToast(msg);
  // 如果加入失败（房间不存在等），清除 URL 参数
  if (msg.includes('不存在') || msg.includes('已满') || msg.includes('已开始')) {
    joinedRoom = false;
    window.history.replaceState(null, '', window.location.pathname);
  }
});

function updateTurnInfo() {
  if (currentTurn === myColor) {
    $turnInfo.textContent = '轮到你落子';
    $turnInfo.classList.add('my-turn');
  } else {
    $turnInfo.textContent = '等待对手落子';
    $turnInfo.classList.remove('my-turn');
  }
}

// 棋盘绘制
function drawBoard() {
  const padding = 30;
  const cellSize = ($board.width - padding * 2) / (SIZE - 1);

  // 背景
  ctx.fillStyle = '#DCB35C';
  ctx.fillRect(0, 0, $board.width, $board.height);

  // 网格线
  ctx.strokeStyle = '#5D4037';
  ctx.lineWidth = 1;
  for (let i = 0; i < SIZE; i++) {
    const pos = padding + i * cellSize;
    ctx.beginPath();
    ctx.moveTo(padding, pos);
    ctx.lineTo($board.width - padding, pos);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pos, padding);
    ctx.lineTo(pos, $board.height - padding);
    ctx.stroke();
  }

  // 星位
  const stars = [3, 7, 11];
  ctx.fillStyle = '#5D4037';
  for (const r of stars) {
    for (const c of stars) {
      ctx.beginPath();
      ctx.arc(padding + c * cellSize, padding + r * cellSize, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 棋子
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== 0) {
        const x = padding + c * cellSize;
        const y = padding + r * cellSize;
        const radius = cellSize * 0.42;

        if (board[r][c] === 1) {
          // 黑子
          const grad = ctx.createRadialGradient(x - radius * 0.3, y - radius * 0.3, radius * 0.1, x, y, radius);
          grad.addColorStop(0, '#666');
          grad.addColorStop(1, '#000');
          ctx.fillStyle = grad;
        } else {
          // 白子
          const grad = ctx.createRadialGradient(x - radius * 0.3, y - radius * 0.3, radius * 0.1, x, y, radius);
          grad.addColorStop(0, '#fff');
          grad.addColorStop(1, '#ccc');
          ctx.fillStyle = grad;
        }

        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();

        // 边框
        ctx.strokeStyle = board[r][c] === 1 ? '#000' : '#999';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  // 最后一手标记
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== 0) {
        // 简单检查是否是最后落子（最后一个非0）
      }
    }
  }
}

// 点击落子
$board.addEventListener('click', (e) => {
  if (!gameStarted || currentTurn !== myColor) return;

  const rect = $board.getBoundingClientRect();
  const scaleX = $board.width / rect.width;
  const scaleY = $board.height / rect.height;
  const x = (e.clientX - rect.left) * scaleX;
  const y = (e.clientY - rect.top) * scaleY;

  const padding = 30;
  const cellSize = ($board.width - padding * 2) / (SIZE - 1);

  const col = Math.round((x - padding) / cellSize);
  const row = Math.round((y - padding) / cellSize);

  if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) return;
  if (board[row][col] !== 0) return;

  socket.emit('place-stone', { row, col });
});

// 响应式 canvas
function resizeBoard() {
  const maxSize = Math.min(window.innerWidth - 20, window.innerHeight - 120, 600);
  $board.style.width = maxSize + 'px';
  $board.style.height = maxSize + 'px';
}
window.addEventListener('resize', resizeBoard);

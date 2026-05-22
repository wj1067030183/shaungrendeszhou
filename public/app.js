const clientId = getOrCreateClientId();
const nameInput = document.getElementById('nameInput');
const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const installAppBtn = document.getElementById('installAppBtn');
const readyBtn = document.getElementById('readyBtn');
const invitePanel = document.getElementById('invitePanel');
const inviteLabel = document.getElementById('inviteLabel');
const inviteLink = document.getElementById('inviteLink');
const copyLinkBtn = document.getElementById('copyLinkBtn');
const publicOriginInput = document.getElementById('publicOriginInput');
const savePublicOriginBtn = document.getElementById('savePublicOriginBtn');
const useCurrentOriginBtn = document.getElementById('useCurrentOriginBtn');
const apiOriginInput = document.getElementById('apiOriginInput');
const saveApiOriginBtn = document.getElementById('saveApiOriginBtn');
const useSameOriginBtn = document.getElementById('useSameOriginBtn');
const connectionStatus = document.getElementById('connectionStatus');
const roomStatus = document.getElementById('roomStatus');
const messageText = document.getElementById('messageText');
const potAmount = document.getElementById('potAmount');
const stageText = document.getElementById('stageText');
const communityCards = document.getElementById('communityCards');
const opponentSeat = document.getElementById('opponentSeat');
const youSeat = document.getElementById('youSeat');
const actionButtons = document.getElementById('actionButtons');

let currentRoomId = getRoomIdFromPath();
let currentState = null;
let events = null;
let configuredPublicOrigin = '';
let apiOrigin = '';
let installPrompt = null;
let statePoll = null;

init();
registerServiceWorker();

async function init() {
  nameInput.value = localStorage.getItem('pokerName') || `玩家${Math.floor(Math.random() * 90) + 10}`;
  apiOrigin = getInitialApiOrigin();
  apiOriginInput.value = apiOrigin;
  configuredPublicOrigin = getInitialPublicOrigin();
  publicOriginInput.value = configuredPublicOrigin;

  if (apiOrigin || !isStaticPagesMode()) {
    try {
    const config = await getJson('/api/config');
    if (config.publicUrl) {
      configuredPublicOrigin = config.publicUrl;
      localStorage.setItem('pokerPublicOrigin', configuredPublicOrigin);
      publicOriginInput.value = configuredPublicOrigin;
    }
    } catch (error) {
      if (isStaticPagesMode() && !apiOrigin) {
        messageText.textContent = '请先填写后端服务地址。GitHub Pages 只能托管前端，牌局同步需要连接后端。';
      }
    }
  }

  if (currentRoomId) {
    await joinRoom(currentRoomId);
  } else {
    connectionStatus.textContent = '待创建房间';
    updateInviteLink('');
  }
}

createRoomBtn.addEventListener('click', async () => {
  persistName();
  if (!ensureApiReady()) return;
  const result = await postJson('/api/rooms', { clientId, name: nameInput.value });
  currentRoomId = result.roomId;
  replaceRoomUrl(currentRoomId);
  updateInviteLink(currentRoomId);
  subscribe(currentRoomId);
  startStatePolling(currentRoomId);
  render(result.state);
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  installAppBtn.classList.remove('hidden');
});

installAppBtn.addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  installAppBtn.classList.add('hidden');
});

joinRoomBtn.addEventListener('click', async () => {
  if (!ensureApiReady()) return;
  const roomId = currentRoomId || prompt('请输入房间号');
  if (roomId) await joinRoom(roomId);
});

readyBtn.addEventListener('click', async () => {
  if (!ensureApiReady()) return;
  const you = currentState?.players.find((player) => player.isYou);
  await postJson(`/api/rooms/${currentRoomId}/ready`, { clientId, ready: !you?.ready });
});

savePublicOriginBtn.addEventListener('click', () => {
  const normalized = normalizeBaseUrl(publicOriginInput.value);
  if (!normalized) {
    messageText.textContent = '请填写完整公网地址，例如 https://xxxx.trycloudflare.com';
    return;
  }
  configuredPublicOrigin = normalized;
  localStorage.setItem('pokerPublicOrigin', configuredPublicOrigin);
  publicOriginInput.value = configuredPublicOrigin;
  updateInviteLink(currentRoomId);
  messageText.textContent = '朋友访问地址已保存，邀请链接已更新。';
});

useCurrentOriginBtn.addEventListener('click', () => {
  configuredPublicOrigin = getCurrentAppBaseUrl();
  localStorage.setItem('pokerPublicOrigin', configuredPublicOrigin);
  publicOriginInput.value = configuredPublicOrigin;
  updateInviteLink(currentRoomId);
  messageText.textContent = '已使用当前浏览器地址生成邀请链接。';
});

saveApiOriginBtn.addEventListener('click', () => {
  const normalized = normalizeOrigin(apiOriginInput.value);
  if (!normalized) {
    messageText.textContent = '请填写完整后端地址，例如 https://你的后端.onrender.com';
    return;
  }
  apiOrigin = normalized;
  localStorage.setItem('pokerApiOrigin', apiOrigin);
  apiOriginInput.value = apiOrigin;
  messageText.textContent = '后端服务地址已保存，可以创建或加入房间。';
});

useSameOriginBtn.addEventListener('click', () => {
  apiOrigin = '';
  localStorage.removeItem('pokerApiOrigin');
  apiOriginInput.value = '';
  messageText.textContent = '已切换为同源模式，适合本地 Node 或云端 Node 部署。';
});

copyLinkBtn.addEventListener('click', async () => {
  await navigator.clipboard.writeText(inviteLink.value);
  copyLinkBtn.textContent = '已复制';
  setTimeout(() => {
    copyLinkBtn.textContent = '复制';
  }, 1000);
});

async function joinRoom(roomId) {
  persistName();
  if (!ensureApiReady()) return;
  currentRoomId = String(roomId).toUpperCase();
  const result = await postJson(`/api/rooms/${currentRoomId}/join`, { clientId, name: nameInput.value });
  updateInviteLink(result.roomId);
  subscribe(result.roomId);
  startStatePolling(result.roomId);
  render(result.state);
}

function subscribe(roomId) {
  if (events) events.close();
  connectionStatus.textContent = '正在连接房间...';
  events = new EventSource(apiUrl(`/events/${roomId}/${encodeURIComponent(clientId)}`));
  events.addEventListener('open', () => {
    connectionStatus.textContent = '已连接';
  });
  events.addEventListener('roomState', (event) => {
    render(JSON.parse(event.data));
  });
  events.addEventListener('error', () => {
    connectionStatus.textContent = '实时连接重连中，正在用轮询同步...';
  });
}

function startStatePolling(roomId) {
  if (statePoll) clearInterval(statePoll);
  statePoll = setInterval(async () => {
    try {
      const result = await getJson(`/api/rooms/${roomId}/state?clientId=${encodeURIComponent(clientId)}&t=${Date.now()}`);
      render(result.state);
      if (events?.readyState === EventSource.OPEN) {
        connectionStatus.textContent = '已连接';
      }
    } catch (error) {
      connectionStatus.textContent = '正在等待房间同步...';
    }
  }, 2000);
}

async function getJson(url) {
  const response = await fetch(apiUrl(url));
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '请求失败。');
  return result;
}

async function postJson(url, payload) {
  const response = await fetch(apiUrl(url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '请求失败。');
  return result;
}

function render(state) {
  currentState = state;
  currentRoomId = state.id;
  const you = state.players.find((player) => player.isYou);
  const opponent = state.players.find((player) => !player.isYou);

  roomStatus.textContent = `房间 ${state.id} · ${state.players.length}/2`;
  messageText.textContent = state.message;
  potAmount.textContent = state.pot;
  stageText.textContent = stageLabel(state.stage, state.handNumber);
  readyBtn.disabled = state.players.length < 2 || !['waiting', 'handOver'].includes(state.stage);
  readyBtn.textContent = you?.ready ? '取消准备' : '准备';

  renderSeat(youSeat, you, state);
  renderSeat(opponentSeat, opponent, state);
  renderCards(communityCards, state.community, 5);
  renderActions(state.legalActions);
  updateInviteLink(state.id);
}

function renderSeat(container, player, state) {
  if (!player) {
    container.innerHTML = '<div class="empty-seat">等待玩家加入</div>';
    return;
  }

  const isTurn = state.currentTurnClientId === player.clientId;
  const isWinner = state.winnerClientIds.includes(player.clientId);
  container.innerHTML = `
    <div class="seat-header">
      <strong>${escapeHtml(player.name)}${player.isYou ? '（你）' : ''}</strong>
      <span>${player.connected ? '在线' : '断线'}</span>
    </div>
    <div class="seat-meta">
      <span>筹码 ${player.chips}</span>
      <span>本轮 ${player.roundBet}</span>
      <span>${player.ready ? '已准备' : player.inHand ? '牌局中' : '未准备'}</span>
    </div>
    <div class="hole-cards"></div>
    ${isTurn ? '<div class="badge">行动中</div>' : ''}
    ${isWinner ? '<div class="badge winner">赢家</div>' : ''}
  `;
  renderCards(container.querySelector('.hole-cards'), player.holeCards, 2);
}

function renderCards(container, cards, slots) {
  container.innerHTML = '';
  for (let i = 0; i < slots; i += 1) {
    const card = cards[i];
    const node = document.createElement('div');
    if (!card) {
      node.className = card === null ? 'card back' : 'card placeholder';
      node.textContent = card === null ? '◆' : '';
    } else {
      node.className = `card ${card.suit === 'h' || card.suit === 'd' ? 'red' : 'black'}`;
      node.innerHTML = `<span class="rank">${card.rank}</span><span class="suit">${suitSymbol(card.suit)}</span>`;
    }
    container.appendChild(node);
  }
}

function renderActions(actions) {
  actionButtons.innerHTML = '';
  actions.forEach((entry) => {
    const button = document.createElement('button');
    button.textContent = entry.label;
    button.addEventListener('click', async () => {
      if (!ensureApiReady()) return;
      await postJson(`/api/rooms/${currentRoomId}/action`, { clientId, action: entry.action });
    });
    actionButtons.appendChild(button);
  });
}

function updateInviteLink(roomId) {
  if (!roomId) {
    invitePanel.classList.add('hidden');
    return;
  }

  invitePanel.classList.remove('hidden');
  const shareBase = getShareBaseUrl();
  inviteLabel.textContent = isLocalOrigin(shareBase) ? '邀请链接（仅本机）' : '邀请链接（朋友可用）';
  inviteLink.value = `${shareBase}${getRoomRoute(roomId)}`;
}

function apiUrl(path) {
  const base = normalizeOrigin(apiOrigin);
  if (!base) return path;
  return `${base}${path}`;
}

function ensureApiReady() {
  if (!isStaticPagesMode() || normalizeOrigin(apiOrigin)) return true;
  messageText.textContent = 'GitHub Pages 版本需要先填写后端服务地址，例如 Render 部署后的 https://...onrender.com';
  return false;
}

function getInitialApiOrigin() {
  const fromQuery = normalizeOrigin(new URLSearchParams(location.search).get('api'));
  if (fromQuery) {
    localStorage.setItem('pokerApiOrigin', fromQuery);
    return fromQuery;
  }
  return normalizeOrigin(window.POKER_API_BASE || localStorage.getItem('pokerApiOrigin'));
}

function getInitialPublicOrigin() {
  const fromQuery = normalizeBaseUrl(new URLSearchParams(location.search).get('public'));
  if (fromQuery) {
    localStorage.setItem('pokerPublicOrigin', fromQuery);
    return fromQuery;
  }

  if (!isLocalOrigin(location.origin)) {
    const baseUrl = getCurrentAppBaseUrl();
    localStorage.setItem('pokerPublicOrigin', baseUrl);
    return baseUrl;
  }

  return normalizeBaseUrl(localStorage.getItem('pokerPublicOrigin'));
}

function getShareBaseUrl() {
  return normalizeBaseUrl(configuredPublicOrigin) || getCurrentAppBaseUrl();
}

function getCurrentAppBaseUrl() {
  let pathname = location.pathname.replace(/\/(?:index|404)\.html$/i, '');
  pathname = pathname.replace(/\/r\/[A-Z0-9]+$/i, '');
  pathname = pathname.replace(/\/+$/, '');
  return `${location.origin}${pathname}`;
}

function isStaticPagesMode() {
  return location.hostname.endsWith('github.io') || Boolean(normalizeOrigin(apiOrigin));
}

function getRoomRoute(roomId) {
  return isStaticPagesMode() ? `/#/r/${roomId}` : `/r/${roomId}`;
}

function replaceRoomUrl(roomId) {
  if (isStaticPagesMode()) {
    history.replaceState(null, '', `${location.pathname}${location.search}#/r/${roomId}`);
    return;
  }
  history.replaceState(null, '', `/r/${roomId}`);
}

function normalizeOrigin(value) {
  const text = String(value || '').trim().replace(/\/+$/, '');
  if (!text) return '';
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.origin;
  } catch (error) {
    return '';
  }
}

function normalizeBaseUrl(value) {
  const text = String(value || '').trim().replace(/\/+$/, '');
  if (!text) return '';
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch (error) {
    return '';
  }
}

function isLocalOrigin(origin) {
  try {
    const host = new URL(origin).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch (error) {
    return true;
  }
}

function getRoomIdFromPath() {
  const hashMatch = location.hash.match(/^#\/r\/([A-Z0-9]+)/i);
  if (hashMatch) return hashMatch[1].toUpperCase();
  const match = location.pathname.match(/^\/r\/([A-Z0-9]+)/i);
  return match ? match[1].toUpperCase() : '';
}

function getOrCreateClientId() {
  const key = 'pokerClientId';
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const created = crypto.randomUUID();
  localStorage.setItem(key, created);
  return created;
}

function persistName() {
  localStorage.setItem('pokerName', nameInput.value);
}

function stageLabel(stage, handNumber) {
  const labels = {
    waiting: '等待玩家',
    preflop: '翻牌前',
    flop: '翻牌圈',
    turn: '转牌圈',
    river: '河牌圈',
    handOver: '本手结束',
  };
  return `${labels[stage] || stage}${handNumber ? ` · 第 ${handNumber} 手牌` : ''}`;
}

function suitSymbol(suit) {
  return { s: '♠', h: '♥', d: '♦', c: '♣' }[suit] || suit;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // The app remains fully usable without offline shell caching.
    });
  });
}

window.addEventListener('unhandledrejection', (event) => {
  messageText.textContent = event.reason?.message || '操作失败。';
});

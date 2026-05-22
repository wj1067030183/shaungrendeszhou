let PokerSolverHand = null;
try {
  PokerSolverHand = require('pokersolver').Hand;
} catch (error) {
  PokerSolverHand = null;
}

const SUITS = ['s', 'h', 'd', 'c'];
const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const RANK_VALUE = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};
const INITIAL_CHIPS = 1000;
const ANTE = 10;
const FIXED_RAISE = 20;
const MAX_PLAYERS = 2;

function makeRoomId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 5; i += 1) {
    id += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return id;
}

function makeDeck() {
  const deck = [];
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      deck.push(`${rank}${suit}`);
    }
  }
  return deck;
}

function shuffle(deck) {
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function nextActiveIndex(room, fromIndex) {
  if (!room.players.some((player) => player.inHand)) return -1;
  let index = fromIndex;
  for (let i = 0; i < room.players.length; i += 1) {
    index = (index + 1) % room.players.length;
    if (room.players[index].inHand && room.players[index].chips >= 0) return index;
  }
  return -1;
}

function publicCard(card) {
  return card ? { rank: card[0], suit: card[1], code: card } : null;
}

function displayName(name, fallback) {
  const trimmed = String(name || '').trim();
  return trimmed.slice(0, 18) || fallback;
}

function combinations(cards, size, start = 0, picked = [], result = []) {
  if (picked.length === size) {
    result.push([...picked]);
    return result;
  }
  for (let i = start; i <= cards.length - (size - picked.length); i += 1) {
    picked.push(cards[i]);
    combinations(cards, size, i + 1, picked, result);
    picked.pop();
  }
  return result;
}

function straightHigh(values) {
  const unique = [...new Set(values)].sort((a, b) => b - a);
  if (unique.includes(14)) unique.push(1);
  for (let i = 0; i <= unique.length - 5; i += 1) {
    const run = unique.slice(i, i + 5);
    if (run[0] - run[4] === 4) return run[0];
  }
  return 0;
}

function evaluateFive(cards) {
  const values = cards.map((card) => RANK_VALUE[card[0]]).sort((a, b) => b - a);
  const suits = cards.map((card) => card[1]);
  const isFlush = suits.every((suit) => suit === suits[0]);
  const straight = straightHigh(values);
  const counts = new Map();
  values.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  if (isFlush && straight) return [8, straight];
  if (groups[0][1] === 4) {
    return [7, groups[0][0], groups.find((entry) => entry[1] === 1)[0]];
  }
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, groups[0][0], groups[1][0]];
  if (isFlush) return [5, ...values];
  if (straight) return [4, straight];
  if (groups[0][1] === 3) {
    return [3, groups[0][0], ...groups.filter((entry) => entry[1] === 1).map((entry) => entry[0])];
  }
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const pairs = groups.filter((entry) => entry[1] === 2).map((entry) => entry[0]);
    const kicker = groups.find((entry) => entry[1] === 1)[0];
    return [2, ...pairs, kicker];
  }
  if (groups[0][1] === 2) {
    return [1, groups[0][0], ...groups.filter((entry) => entry[1] === 1).map((entry) => entry[0])];
  }
  return [0, ...values];
}

function compareScores(left, right) {
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const delta = (left[i] || 0) - (right[i] || 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

function evaluateSeven(cards) {
  return combinations(cards, 5)
    .map(evaluateFive)
    .sort((a, b) => compareScores(b, a))[0];
}

function resolveWinners(players, community) {
  if (PokerSolverHand) {
    const solvedHands = players.map((player) => ({
      player,
      hand: PokerSolverHand.solve([...player.holeCards, ...community]),
    }));
    const winningHands = PokerSolverHand.winners(solvedHands.map((entry) => entry.hand));
    return solvedHands.filter((entry) => winningHands.includes(entry.hand)).map((entry) => entry.player);
  }

  const scored = players.map((player) => ({
    player,
    score: evaluateSeven([...player.holeCards, ...community]),
  }));
  const best = scored.map((entry) => entry.score).sort((a, b) => compareScores(b, a))[0];
  return scored.filter((entry) => compareScores(entry.score, best) === 0).map((entry) => entry.player);
}

class PokerTable {
  constructor() {
    this.rooms = new Map();
  }

  createRoom() {
    let id = makeRoomId();
    while (this.rooms.has(id)) id = makeRoomId();

    const room = {
      id,
      createdAt: Date.now(),
      players: [],
      deck: [],
      community: [],
      pot: 0,
      currentBet: 0,
      dealerIndex: 0,
      currentTurnIndex: -1,
      stage: 'waiting',
      message: '等待两名玩家加入并准备。',
      handNumber: 0,
      winnerClientIds: [],
      showdown: false,
    };

    this.rooms.set(id, room);
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(String(roomId || '').toUpperCase());
  }

  joinRoom(roomId, clientId, name, socketId) {
    const room = this.getRoom(roomId);
    if (!room) {
      throw new Error('房间不存在。');
    }

    const existing = room.players.find((player) => player.clientId === clientId);
    if (existing) {
      existing.socketId = socketId;
      existing.connected = true;
      existing.name = displayName(name, existing.name);
      room.message = `${existing.name} 已重新连接。`;
      return { room, player: existing };
    }

    if (room.players.length >= MAX_PLAYERS) {
      throw new Error('这个房间已经满员。');
    }

    const player = {
      clientId,
      socketId,
      name: displayName(name, `玩家 ${room.players.length + 1}`),
      chips: INITIAL_CHIPS,
      ready: false,
      connected: true,
      holeCards: [],
      inHand: false,
      roundBet: 0,
    };

    room.players.push(player);
    room.message = room.players.length === 1 ? '房间已创建，等待朋友加入。' : '两名玩家已入座，可以准备开局。';
    return { room, player };
  }

  disconnect(socketId) {
    for (const room of this.rooms.values()) {
      const player = room.players.find((entry) => entry.socketId === socketId);
      if (player) {
        player.connected = false;
        room.message = `${player.name} 暂时断开，可以刷新页面重连。`;
        return room;
      }
    }
    return null;
  }

  setReady(roomId, clientId, ready = true) {
    const room = this.getRoom(roomId);
    const player = this.requirePlayer(room, clientId);
    if (room.stage !== 'waiting' && room.stage !== 'handOver') {
      throw new Error('当前牌局进行中，不能切换准备状态。');
    }
    player.ready = Boolean(ready);
    room.message = player.ready ? `${player.name} 已准备。` : `${player.name} 取消准备。`;

    if (room.players.length === MAX_PLAYERS && room.players.every((entry) => entry.ready)) {
      this.startHand(roomId);
    }

    return room;
  }

  startHand(roomId) {
    const room = this.getRoom(roomId);
    if (!room) throw new Error('房间不存在。');
    if (room.players.length !== MAX_PLAYERS) throw new Error('需要两名玩家才能开局。');
    if (room.players.some((player) => player.chips < ANTE)) throw new Error('有玩家筹码不足，无法支付底注。');

    room.handNumber += 1;
    room.deck = shuffle(makeDeck());
    room.community = [];
    room.pot = 0;
    room.currentBet = 0;
    room.stage = 'preflop';
    room.winnerClientIds = [];
    room.showdown = false;

    room.players.forEach((player) => {
      player.holeCards = [room.deck.pop(), room.deck.pop()];
      player.inHand = true;
      player.roundBet = 0;
      player.ready = false;
      player.chips -= ANTE;
      room.pot += ANTE;
    });

    room.dealerIndex = (room.dealerIndex + 1) % room.players.length;
    room.currentTurnIndex = nextActiveIndex(room, room.dealerIndex);
    room.actedClientIds = new Set();
    room.message = `第 ${room.handNumber} 手牌开始。每人支付 ${ANTE} 底注。`;
    return room;
  }

  playerAction(roomId, clientId, action) {
    const room = this.getRoom(roomId);
    const player = this.requirePlayer(room, clientId);
    if (!['preflop', 'flop', 'turn', 'river'].includes(room.stage)) {
      throw new Error('当前没有可操作的牌局。');
    }
    if (room.players[room.currentTurnIndex]?.clientId !== clientId) {
      throw new Error('还没有轮到你行动。');
    }

    const legalActions = this.legalActions(room, clientId).map((entry) => entry.action);
    if (!legalActions.includes(action)) {
      throw new Error('这个动作现在不可用。');
    }

    if (action === 'fold') {
      player.inHand = false;
      room.message = `${player.name} 弃牌。`;
      this.awardIfOnlyOneLeft(room);
      return room;
    }

    const toCall = room.currentBet - player.roundBet;
    if (action === 'call') {
      player.chips -= toCall;
      player.roundBet += toCall;
      room.pot += toCall;
      room.actedClientIds.add(player.clientId);
      room.message = `${player.name} 跟注 ${toCall}。`;
    }

    if (action === 'check') {
      room.actedClientIds.add(player.clientId);
      room.message = `${player.name} 过牌。`;
    }

    if (action === 'raise') {
      const amount = toCall + FIXED_RAISE;
      player.chips -= amount;
      player.roundBet += amount;
      room.currentBet = player.roundBet;
      room.pot += amount;
      room.actedClientIds = new Set([player.clientId]);
      room.message = `${player.name} 加注 ${FIXED_RAISE}。`;
    }

    if (this.isBettingRoundComplete(room)) {
      this.advanceStage(room);
    } else {
      room.currentTurnIndex = nextActiveIndex(room, room.currentTurnIndex);
    }

    return room;
  }

  legalActions(room, clientId) {
    const player = this.requirePlayer(room, clientId);
    if (room.players[room.currentTurnIndex]?.clientId !== clientId || !player.inHand) return [];

    const toCall = room.currentBet - player.roundBet;
    const actions = [{ action: 'fold', label: '弃牌' }];
    if (toCall > 0 && player.chips >= toCall) {
      actions.push({ action: 'call', label: `跟注 ${toCall}` });
    }
    if (toCall === 0) {
      actions.push({ action: 'check', label: '过牌' });
    }
    if (player.chips >= toCall + FIXED_RAISE) {
      actions.push({ action: 'raise', label: `加注 ${FIXED_RAISE}` });
    }
    return actions;
  }

  sanitize(room, viewerClientId) {
    const viewer = room.players.find((player) => player.clientId === viewerClientId);
    return {
      id: room.id,
      stage: room.stage,
      message: room.message,
      pot: room.pot,
      currentBet: room.currentBet,
      dealerClientId: room.players[room.dealerIndex]?.clientId || null,
      currentTurnClientId: room.players[room.currentTurnIndex]?.clientId || null,
      community: room.community.map(publicCard),
      handNumber: room.handNumber,
      winnerClientIds: room.winnerClientIds,
      legalActions: viewer ? this.legalActions(room, viewerClientId) : [],
      players: room.players.map((player) => {
        const reveal = player.clientId === viewerClientId || (room.showdown && player.holeCards.length > 0);
        return {
          clientId: player.clientId,
          name: player.name,
          chips: player.chips,
          ready: player.ready,
          connected: player.connected,
          inHand: player.inHand,
          roundBet: player.roundBet,
          isYou: player.clientId === viewerClientId,
          holeCards: reveal ? player.holeCards.map(publicCard) : player.holeCards.map(() => null),
        };
      }),
    };
  }

  requirePlayer(room, clientId) {
    if (!room) throw new Error('房间不存在。');
    const player = room.players.find((entry) => entry.clientId === clientId);
    if (!player) throw new Error('你不在这个房间里。');
    return player;
  }

  isBettingRoundComplete(room) {
    const activePlayers = room.players.filter((player) => player.inHand);
    if (activePlayers.length <= 1) return true;
    return activePlayers.every((player) => room.actedClientIds.has(player.clientId) && player.roundBet === room.currentBet);
  }

  advanceStage(room) {
    room.players.forEach((player) => {
      player.roundBet = 0;
    });
    room.currentBet = 0;
    room.actedClientIds = new Set();

    if (room.stage === 'preflop') {
      room.community.push(room.deck.pop(), room.deck.pop(), room.deck.pop());
      room.stage = 'flop';
      room.message = '翻牌。';
    } else if (room.stage === 'flop') {
      room.community.push(room.deck.pop());
      room.stage = 'turn';
      room.message = '转牌。';
    } else if (room.stage === 'turn') {
      room.community.push(room.deck.pop());
      room.stage = 'river';
      room.message = '河牌。';
    } else {
      this.showdown(room);
      return;
    }

    room.currentTurnIndex = nextActiveIndex(room, room.dealerIndex);
  }

  awardIfOnlyOneLeft(room) {
    const activePlayers = room.players.filter((player) => player.inHand);
    if (activePlayers.length !== 1) return false;

    const winner = activePlayers[0];
    winner.chips += room.pot;
    room.winnerClientIds = [winner.clientId];
    room.stage = 'handOver';
    room.showdown = false;
    room.currentTurnIndex = -1;
    room.message = `${winner.name} 赢得底池 ${room.pot}。`;
    room.pot = 0;
    room.players.forEach((player) => {
      player.inHand = false;
      player.roundBet = 0;
    });
    return true;
  }

  showdown(room) {
    const activePlayers = room.players.filter((player) => player.inHand);
    const winners = resolveWinners(activePlayers, room.community);
    const share = Math.floor(room.pot / winners.length);
    let remainder = room.pot - share * winners.length;

    winners.forEach((winner) => {
      winner.chips += share + (remainder > 0 ? 1 : 0);
      remainder -= 1;
    });

    room.winnerClientIds = winners.map((winner) => winner.clientId);
    room.stage = 'handOver';
    room.showdown = true;
    room.currentTurnIndex = -1;
    room.message = `${winners.map((winner) => winner.name).join('、')} 摊牌赢得底池。`;
    room.pot = 0;
    room.players.forEach((player) => {
      player.inHand = false;
      player.roundBet = 0;
    });
  }
}

module.exports = {
  ANTE,
  FIXED_RAISE,
  INITIAL_CHIPS,
  PokerTable,
  makeDeck,
};

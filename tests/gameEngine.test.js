const assert = require('node:assert/strict');
const test = require('node:test');
const { ANTE, FIXED_RAISE, INITIAL_CHIPS, PokerTable } = require('../gameEngine');

function joinedTable() {
  const table = new PokerTable();
  const room = table.createRoom();
  table.joinRoom(room.id, 'p1', 'Alice', 's1');
  table.joinRoom(room.id, 'p2', 'Bob', 's2');
  return { table, roomId: room.id };
}

test('creates a two-player room and rejects a third new player', () => {
  const { table, roomId } = joinedTable();

  assert.throws(() => table.joinRoom(roomId, 'p3', 'Carol', 's3'), /满员/);

  const room = table.getRoom(roomId);
  assert.equal(room.players.length, 2);
});

test('starts a hand with two hole cards and antes in the pot', () => {
  const { table, roomId } = joinedTable();
  table.startHand(roomId);

  const room = table.getRoom(roomId);
  assert.equal(room.players[0].holeCards.length, 2);
  assert.equal(room.players[1].holeCards.length, 2);
  assert.equal(room.community.length, 0);
  assert.equal(room.pot, ANTE * 2);
  assert.equal(room.players[0].chips, INITIAL_CHIPS - ANTE);
});

test('check-check advances streets through the board', () => {
  const { table, roomId } = joinedTable();
  table.startHand(roomId);

  let room = table.getRoom(roomId);
  table.playerAction(roomId, room.players[room.currentTurnIndex].clientId, 'check');
  room = table.getRoom(roomId);
  table.playerAction(roomId, room.players[room.currentTurnIndex].clientId, 'check');

  room = table.getRoom(roomId);
  assert.equal(room.stage, 'flop');
  assert.equal(room.community.length, 3);

  table.playerAction(roomId, room.players[room.currentTurnIndex].clientId, 'check');
  room = table.getRoom(roomId);
  table.playerAction(roomId, room.players[room.currentTurnIndex].clientId, 'check');

  room = table.getRoom(roomId);
  assert.equal(room.stage, 'turn');
  assert.equal(room.community.length, 4);
});

test('raise and call close the betting round', () => {
  const { table, roomId } = joinedTable();
  table.startHand(roomId);

  let room = table.getRoom(roomId);
  const raiser = room.players[room.currentTurnIndex];
  table.playerAction(roomId, raiser.clientId, 'raise');

  room = table.getRoom(roomId);
  assert.equal(room.currentBet, FIXED_RAISE);
  assert.equal(room.pot, ANTE * 2 + FIXED_RAISE);

  const caller = room.players[room.currentTurnIndex];
  table.playerAction(roomId, caller.clientId, 'call');

  room = table.getRoom(roomId);
  assert.equal(room.stage, 'flop');
  assert.equal(room.pot, ANTE * 2 + FIXED_RAISE * 2);
});

test('fold awards the pot to the remaining player', () => {
  const { table, roomId } = joinedTable();
  table.startHand(roomId);

  const room = table.getRoom(roomId);
  const folder = room.players[room.currentTurnIndex];
  const winner = room.players.find((player) => player.clientId !== folder.clientId);

  table.playerAction(roomId, folder.clientId, 'fold');

  assert.equal(room.stage, 'handOver');
  assert.deepEqual(room.winnerClientIds, [winner.clientId]);
  assert.equal(winner.chips, INITIAL_CHIPS - ANTE + ANTE * 2);
  assert.equal(room.pot, 0);
});

test('river showdown awards the pot to the best hand', () => {
  const { table, roomId } = joinedTable();
  table.startHand(roomId);

  const room = table.getRoom(roomId);
  room.players[0].holeCards = ['As', 'Ah'];
  room.players[1].holeCards = ['Kd', 'Qc'];
  room.community = ['2s', '7h', '9d', 'Tc'];
  room.stage = 'river';
  room.currentBet = 0;
  room.players.forEach((player) => {
    player.roundBet = 0;
  });
  room.currentTurnIndex = 0;
  room.actedClientIds = new Set();

  table.playerAction(roomId, room.players[0].clientId, 'check');
  table.playerAction(roomId, room.players[1].clientId, 'check');

  assert.equal(room.stage, 'handOver');
  assert.equal(room.showdown, true);
  assert.deepEqual(room.winnerClientIds, [room.players[0].clientId]);
  assert.equal(room.players[0].chips, INITIAL_CHIPS - ANTE + ANTE * 2);
  assert.equal(room.pot, 0);
});

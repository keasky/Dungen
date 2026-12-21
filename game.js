'use strict';

/* ============================================================
   DIAMOND DUNGEON RPG
   Game rules are implemented from the supplied specification.
   See README.txt for the few values the specification leaves open.
   ============================================================ */

const DIFFICULTIES = {
  small:  { label: '小', floors: 9, growth: 0.075 },
  medium: { label: '中', floors: 13, growth: 0.062 },
  large:  { label: '大', floors: 17, growth: 0.054 }
};

const STAT_GROWTH = {
  hp: 40,
  attack: 150,
  defense: 100,
  speed: 10,
  crit: 10
};

// EXP 1で上がる量
const UPGRADES = { defense: 80, speed: 20, crit: 5 };

const PLAYER_START = {
  hp: 20000,
  maxHp: 20000,
  attack: 1200,
  defense: 400,
  speed: 200,
  crit: 20,
  exp: 3
};

const MONSTERS = {
  'ベジタリアン': { hp: 100, attack: 7, defense: 3, speed: 20, crit: 2, image: 'vegetarian.png', emoji: '🥦' },
  'ゴボリン':       { hp: 50,  attack: 5,  defense: 2, speed: 50, crit: 1, image: 'goblin.png', emoji: '👺' },
  'ベベドラゴン':   { hp: 100, attack: 6,  defense: 3, speed: 30, crit: 4, image: 'baby-dragon.png', emoji: '🐉' },
  'ジャイアン':     { hp: 250, attack: 11, defense: 0, speed: 10, crit: 2, image: 'giant.png', emoji: '🗿' },
  'ミニピッツァ':   { hp: 50,  attack: 12, defense: 3, speed: 10, crit: 0, image: 'mini-pizza.png', emoji: '🍕' },
  'おぺんぺん':     { hp: 50,  attack: 18, defense: 6, speed: 5, crit: 0, image: 'openpenpen.png', emoji: '🐧' },
  'メガゴリル':     { hp: 100, attack: 5,  defense: 5, speed: 20, crit: 4, image: 'mega-gorill.png', emoji: '🦍' },
  '幽霊騎士':       { hp: 100, attack: 7,  defense: 6, speed: 50, crit: 2, image: 'ghost-knight.png', emoji: '👻' },
  '暗黒魔導士':     { hp: 50,  attack: 5,  defense: 3, speed: 20, crit: 5, image: 'dark-mage.png', emoji: '🧙' },
  '最強ドラゴン':   { hp: 150, attack: 11, defense: 7, speed: 20, crit: 2, image: 'strongest-dragon.png', emoji: '🐲' }
};

// Strength settings: [experience reward, attack reward, special-stat modifier]
const STRENGTHS = [
  { exp: 5, attack: 75, special: 5 },
  { exp: 4, attack: 100, special: 5 },
  { exp: 3, attack: 125, special: 5 },
  { exp: 4, attack: 50, special: 0 },
  { exp: 3, attack: 75, special: 0 },
  { exp: 2, attack: 100, special: 0 },
  { exp: 4, attack: 25, special: -2 },
  { exp: 3, attack: 75, special: -2 },
  { exp: 1, attack: 100, special: -2 }
];

const NORMAL_MONSTER_NAMES = [
  'ベジタリアン', 'ゴボリン', 'ベベドラゴン', 'ジャイアン',
  'ミニピッツァ', 'おぺんぺん', 'メガゴリル'
];
const STAT_KEYS = ['hp', 'attack', 'defense', 'speed', 'crit'];
const STAT_LABELS = { hp: 'HP', attack: '攻撃力', defense: '防御力', speed: 'スピード', crit: 'クリティカル率' };
const UPGRADE_KEYS = { defense: '防御力', speed: 'スピード', crit: 'クリティカル率' };

const $ = (id) => document.getElementById(id);
const screens = ['title-screen', 'game-screen', 'battle-screen', 'result-screen'];

let game = null;
let selectedRoomId = null;
let zoomScale = 1;
let mapGeometry = null;
let battleState = null;
let battleAnimationFrame = null;
let lastBattleTimestamp = 0;

function randInt(max) { return Math.floor(Math.random() * max); }
function randomBetween(min, max) { return min + Math.random() * (max - min); }
function roundStat(value) { return Math.max(0, Math.round(value)); }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function showScreen(screenId) {
  screens.forEach((id) => $(id).classList.toggle('hidden', id !== screenId));
  $('top-restart').classList.toggle('hidden', screenId === 'title-screen' || screenId === 'result-screen');
}

function getMonsterImage(name) { return `images/${MONSTERS[name].image}`; }
function spriteMarkup(name, extraClass = '') {
  const monster = MONSTERS[name];
  return `<div class="sprite-box ${extraClass}" data-sprite="${escapeHtml(name)}"><img class="sprite-img" src="${getMonsterImage(name)}" alt="${escapeHtml(name)}"><span class="sprite-fallback">${monster.emoji}</span></div>`;
}

function bindSprites(root = document) {
  root.querySelectorAll('.sprite-box:not([data-bound])').forEach((box) => {
    box.dataset.bound = 'true';
    const img = box.querySelector('.sprite-img');
    if (!img) return;
    const reveal = () => box.classList.add('has-image');
    const fallback = () => box.classList.remove('has-image');
    img.addEventListener('load', reveal, { once: true });
    img.addEventListener('error', fallback, { once: true });
    if (img.complete && img.naturalWidth > 0) reveal();
  });
}

function createMonster(name, floor, isBoss = false, growth = 0.1) {
  const base = MONSTERS[name];
  const floorRate = 1 + ((floor - 1) * growth);
  let virtual = { hp: base.hp, attack: base.attack, defense: base.defense, speed: base.speed, crit: base.crit };
  let expReward = 0;
  let attackReward = 0;
  let strength = null;

  if (!isBoss) {
    strength = STRENGTHS[randInt(STRENGTHS.length)];
    expReward = strength.exp;
    attackReward = strength.attack;

    for (let i = 0; i < Math.abs(strength.special); i += 1) {
      const chosenStat = STAT_KEYS[randInt(STAT_KEYS.length)];
      virtual[chosenStat] += Math.sign(strength.special);
      if (chosenStat === 'crit') virtual[chosenStat] = Math.max(0, virtual[chosenStat]);
      else virtual[chosenStat] = Math.max(1, virtual[chosenStat]);
    }
  } else {
    // Boss rewards are not specified in the document; these fixed values are
    // deliberately kept together here so they are easy to tune.
    if (name === '最強ドラゴン') {
      expReward = 10;
      attackReward = 200;
    } else {
      expReward = 5;
      attackReward = 100;
    }
  }

  const stats = {};
  for (const key of STAT_KEYS) {
    const floorAdjusted = key === 'crit' ? virtual[key] : virtual[key] * floorRate;
    const value = floorAdjusted * STAT_GROWTH[key];
    const ownRate = isBoss ? 1 : randomBetween(0.9, 1.1);
    stats[key] = roundStat(value * ownRate);
  }
  if (!isBoss) attackReward = roundStat(attackReward * randomBetween(0.9, 1.1));

  return {
    name,
    stats,
    hp: stats.hp,
    maxHp: stats.hp,
    expReward,
    attackReward,
    strengthLabel: strength ? `強さ ${STRENGTHS.indexOf(strength) + 1}` : 'BOSS',
    isBoss
  };
}

function getRowWidths(floors) {
  const peak = (floors + 1) / 2;
  return Array.from({ length: floors }, (_, row) => row < peak ? row + 1 : floors - row);
}

function makeRoomId(row, col) { return `${row}-${col}`; }

function generateDungeon(difficulty) {
  const floors = DIFFICULTIES[difficulty].floors;
  const widths = getRowWidths(floors);
  const rooms = {};
  const secondTopRow = floors - 2;

  widths.forEach((width, row) => {
    for (let col = 0; col < width; col += 1) {
      const floor = row + 1;
      let monsterName;
      let isBoss = false;
      if (row === 0) {
        rooms[makeRoomId(row, col)] = {
          id: makeRoomId(row, col), row, col, floor, enemy: null, cleared: true, isEntrance: true
        };
        continue;
      }
      if (row === floors - 1) {
        monsterName = '最強ドラゴン';
        isBoss = true;
      } else if (row === secondTopRow) {
        monsterName = col === 0 ? '幽霊騎士' : '暗黒魔導士';
        isBoss = true;
      } else {
        monsterName = NORMAL_MONSTER_NAMES[randInt(NORMAL_MONSTER_NAMES.length)];
      }
      const enemy = createMonster(monsterName, floor, isBoss, DIFFICULTIES[difficulty].growth);
      const id = makeRoomId(row, col);
      rooms[id] = { id, row, col, floor, enemy, cleared: false };
    }
  });

  return { floors, widths, rooms, totalRooms: Object.values(rooms).filter((room) => room.enemy).length };
}

function startGame(difficulty) {
  const dungeon = generateDungeon(difficulty);
  game = {
    difficulty,
    difficultyLabel: DIFFICULTIES[difficulty].label,
    ...dungeon,
    player: { ...PLAYER_START },
    currentRoomId: '0-0',
    defeatedCount: 0,
    battleStats: { attacks: 0, criticals: 0, defendedDamage: 0 }
  };
  selectedRoomId = '0-0';
  zoomScale = 1;
  renderAllGame();
  showScreen('game-screen');
  centerMapOnRoom(game.currentRoomId);
}

function getRoom(id) { return game?.rooms[id] ?? null; }

function getAdjacentRoomIds(roomId) {
  const room = getRoom(roomId);
  if (!room) return [];
  const result = [];
  const width = game.widths[room.row];
  if (room.col > 0) result.push(makeRoomId(room.row, room.col - 1));
  if (room.col < width - 1) result.push(makeRoomId(room.row, room.col + 1));

  if (room.row < game.floors - 1) {
    const nextWidth = game.widths[room.row + 1];
    if (nextWidth > width) {
      if (room.col < nextWidth) result.push(makeRoomId(room.row + 1, room.col));
      if (room.col + 1 < nextWidth) result.push(makeRoomId(room.row + 1, room.col + 1));
    } else {
      if (room.col - 1 >= 0 && room.col - 1 < nextWidth) result.push(makeRoomId(room.row + 1, room.col - 1));
      if (room.col < nextWidth) result.push(makeRoomId(room.row + 1, room.col));
    }
  }
  return [...new Set(result)];
}

function isSelectable(room) {
  if (!room || !game) return false;
  if (room.id === game.currentRoomId) return true;
  const current = getRoom(game.currentRoomId);
  if (!current || !current.cleared) return false;
  return getAdjacentRoomIds(game.currentRoomId).includes(room.id);
}

function isReachable(room) {
  if (!room || !game) return false;
  if (room.id === game.currentRoomId) return true;
  const current = getRoom(game.currentRoomId);
  return Boolean(current?.cleared && getAdjacentRoomIds(game.currentRoomId).includes(room.id));
}

function renderAllGame() {
  renderPlayerStats();
  renderMapHeader();
  renderMap();
  renderRoomInfo();
}

function renderPlayerStats() {
  if (!game) return;
  const p = game.player;
  $('player-hp-text').textContent = `${Math.max(0, p.hp)} / ${p.maxHp}`;
  $('player-hp-bar').style.width = `${Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100))}%`;
  $('player-attack').textContent = Math.round(p.attack).toLocaleString('ja-JP');
  $('player-defense').textContent = Math.round(p.defense).toLocaleString('ja-JP');
  $('player-speed').textContent = Math.round(p.speed).toLocaleString('ja-JP');
  $('player-crit').textContent = `${Math.round(p.crit)}%`;
  $('player-exp').textContent = p.exp;
  document.querySelectorAll('[data-upgrade]').forEach((button) => {
    button.disabled = p.exp < 1;
    const key = button.dataset.upgrade;
    button.textContent = `+${UPGRADES[key]}`;
  });
}

function renderMapHeader() {
  const current = getRoom(game.currentRoomId);
  $('difficulty-label').textContent = game.difficultyLabel;
  $('floor-label').textContent = `${current.floor}F/${game.floors}F`;
  $('room-count-label').textContent = `★${game.defeatedCount}`;
}

function calculateMapGeometry() {
  const maxWidth = Math.max(...game.widths);
  const gapX = 88;
  const gapY = 76;
  const mapBodyWidth = Math.max(560, maxWidth * gapX + 100);
  const sidePadding = 320;
  const verticalPadding = 260;
  const width = mapBodyWidth + sidePadding * 2;
  const height = game.floors * gapY + 70 + verticalPadding * 2;
  const positions = {};
  Object.values(game.rooms).forEach((room) => {
    const rowWidth = game.widths[room.row];
    const x = sidePadding + mapBodyWidth / 2 + (room.col - (rowWidth - 1) / 2) * gapX;
    const y = verticalPadding + 35 + (game.floors - 1 - room.row) * gapY;
    positions[room.id] = { x, y };
  });
  return { width, height, positions };
}

function renderMap() {
  if (!game) return;
  mapGeometry = calculateMapGeometry();
  const { width, height, positions } = mapGeometry;
  $('map-stage').style.width = `${width}px`;
  $('map-stage').style.height = `${height}px`;
  $('map-edges').setAttribute('width', width);
  $('map-edges').setAttribute('height', height);
  $('map-edges').setAttribute('viewBox', `0 0 ${width} ${height}`);
  $('map-zoom-layer').style.width = `${width * zoomScale}px`;
  $('map-zoom-layer').style.height = `${height * zoomScale}px`;
  $('map-stage').style.transform = `scale(${zoomScale})`;
  $('zoom-label').textContent = `${Math.round(zoomScale * 100)}%`;

  const lines = [];
  Object.values(game.rooms).forEach((room) => {
    const from = positions[room.id];
    const adjacent = getAdjacentRoomIds(room.id);
    adjacent.forEach((toId) => {
      const toRoom = getRoom(toId);
      if (toRoom.row < room.row || (toRoom.row === room.row && toRoom.col < room.col)) return;
      const to = positions[toId];
      const completed = room.cleared && toRoom.cleared;
      lines.push(`<line class="map-edge ${completed ? 'cleared-edge' : ''}" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" />`);
    });
  });
  $('map-edges').innerHTML = lines.join('');

  const nodes = Object.values(game.rooms).map((room) => {
    const pos = positions[room.id];
    const reachable = isReachable(room);
    const current = room.id === game.currentRoomId;
    const selected = room.id === selectedRoomId;
    const selectable = isSelectable(room);
    const classes = [
      'room-node',
      reachable ? 'is-reachable' : '',
      room.cleared ? 'is-cleared' : '',
      current ? 'is-current' : '',
      selected ? 'is-selected' : ''
    ].filter(Boolean).join(' ');
    const disabled = selectable ? '' : 'disabled';
    const check = room.cleared ? '<span class="node-check">✓</span>' : '';
    const roomName = room.enemy?.name ?? '入口';
    return `<button type="button" class="${classes} ${room.isEntrance ? 'is-entrance' : ''}" data-room-id="${room.id}" ${disabled} style="left:${pos.x}px;top:${pos.y}px" aria-label="${room.floor}階層 ${escapeHtml(roomName)}${room.cleared ? ' 討伐済み' : ''}">
      <span class="node-floor">${room.floor}F</span>${check}
      ${room.enemy ? spriteMarkup(room.enemy.name, 'node-sprite') : '<span class="entrance-marker">◆</span>'}
      <span class="node-name">${escapeHtml(roomName)}</span>
    </button>`;
  });
  $('map-nodes').innerHTML = nodes.join('');
  $('map-nodes').querySelectorAll('[data-room-id]').forEach((button) => {
    button.addEventListener('click', () => selectRoom(button.dataset.roomId));
  });
  bindSprites($('map-nodes'));
}

function renderRoomInfo() {
  const room = selectedRoomId ? getRoom(selectedRoomId) : null;
  const box = $('room-info');
  if (!room) {
    box.className = 'room-info empty-info';
    box.innerHTML = '<div class="room-info-empty"><strong>—</strong></div>';
    return;
  }
  if (!room.enemy) {
    box.className = 'room-info entrance-room';
    box.innerHTML = `<div class="room-info-content entrance-info"><div class="entrance-mark">◆</div><div class="room-monster-details"><div class="room-monster-topline"><strong>入口</strong><span class="room-floor-tag">${room.floor}F</span></div></div></div>`;
    return;
  }

  const enemy = room.enemy;
  const selectable = isSelectable(room);
  const isCurrent = room.id === game.currentRoomId;
  const canFight = selectable && !room.cleared;
  const canMove = selectable && room.cleared && !isCurrent;
  const actionMarkup = canFight
    ? '<button id="room-fight" class="button button-primary" type="button">たたかう</button>'
    : canMove
      ? '<button id="room-move" class="button button-primary" type="button">いどう</button>'
      : '';
  const message = room.cleared
    ? ''
    : `<p class="room-rewards">EXP+${enemy.expReward} 攻+${enemy.attackReward}</p>`;

  box.className = 'room-info';
  box.innerHTML = `<div class="room-info-content">
    ${spriteMarkup(enemy.name, 'room-monster-portrait')}
    <div class="room-monster-details">
      <div class="room-monster-topline"><strong>${escapeHtml(enemy.name)}</strong><span class="room-floor-tag">${room.floor}F${room.cleared ? ' ✓' : ''}</span></div>
      <div class="room-monster-stats">
        <span>HP ${enemy.stats.hp.toLocaleString('ja-JP')}</span><span>攻 ${enemy.stats.attack.toLocaleString('ja-JP')}</span><span>防 ${enemy.stats.defense.toLocaleString('ja-JP')}</span><span>速 ${enemy.stats.speed.toLocaleString('ja-JP')}</span><span>会心 ${Math.min(100, enemy.stats.crit)}%</span>
      </div>${message}
    </div>
    <div class="room-actions">${actionMarkup}<button id="room-back" class="button button-secondary" type="button">とじる</button></div>
  </div>`;
  bindSprites(box);
  $('room-back').addEventListener('click', () => {
    selectedRoomId = null;
    renderMap();
    renderRoomInfo();
  });
  if (canFight) $('room-fight').addEventListener('click', () => startBattle(room.id));
  if (canMove) $('room-move').addEventListener('click', () => moveToClearedRoom(room.id));
}

function selectRoom(roomId) {
  const room = getRoom(roomId);
  if (!room || !isSelectable(room)) return;
  selectedRoomId = roomId;
  renderMap();
  renderRoomInfo();
}

function moveToClearedRoom(roomId) {
  const room = getRoom(roomId);
  if (!room || !room.cleared || !isSelectable(room)) return;
  game.currentRoomId = roomId;
  selectedRoomId = null;
  renderAllGame();
  centerMapOnRoom(game.currentRoomId);
}

function upgradePlayer(stat) {
  if (!game || game.player.exp < 1 || !Object.hasOwn(UPGRADE_KEYS, stat)) return;
  game.player.exp -= 1;
  game.player[stat] += UPGRADES[stat];
  renderPlayerStats();
}

function startBattle(roomId) {
  const room = getRoom(roomId);
  if (!room || room.cleared || !isSelectable(room)) return;
  game.currentRoomId = roomId;
  selectedRoomId = null;
  const enemy = { ...room.enemy, stats: { ...room.enemy.stats }, hp: room.enemy.maxHp };
  battleState = {
    roomId,
    enemy,
    playerInterval: 400 / Math.max(1, game.player.speed),
    enemyInterval: 400 / Math.max(1, enemy.stats.speed),
    playerElapsed: 0,
    enemyElapsed: 0,
    playerAttacks: 0,
    running: true
  };
  $('battle-floor-title').textContent = `${room.floor}F`;
  $('battle-enemy-rank').textContent = enemy.isBoss ? 'BOSS' : '';
  $('battle-enemy-name').textContent = enemy.name;
  $('battle-log').innerHTML = `<p class="log-special">${escapeHtml(enemy.name)}が あらわれた！</p>`;
  $('battle-result-panel').classList.add('hidden');
  $('battle-player-sprite').innerHTML = '<img class="sprite-img" src="images/player.png" alt="主人公"><span class="sprite-fallback">🧑‍🚀</span>';
  $('battle-player-sprite').classList.remove('has-image');
  $('battle-enemy-sprite').innerHTML = `<img class="sprite-img" src="${getMonsterImage(enemy.name)}" alt="${escapeHtml(enemy.name)}"><span class="sprite-fallback">${MONSTERS[enemy.name].emoji}</span>`;
  $('battle-enemy-sprite').classList.remove('has-image');
  // These containers are reused for every battle, so re-bind their new img elements.
  delete $('battle-player-sprite').dataset.bound;
  delete $('battle-enemy-sprite').dataset.bound;
  bindSprites($('battle-screen'));
  updateBattleHud();
  showScreen('battle-screen');
  lastBattleTimestamp = 0;
  if (battleAnimationFrame) cancelAnimationFrame(battleAnimationFrame);
  battleAnimationFrame = requestAnimationFrame(battleLoop);
}

function addBattleLog(message, type = '') {
  const log = $('battle-log');
  const p = document.createElement('p');
  if (type) p.className = type;
  p.textContent = message;
  log.prepend(p);
  while (log.children.length > 5) log.lastElementChild.remove();
}

function flashSprite(id) {
  const element = $(id);
  element.classList.remove('hit');
  // Force reflow so the hit animation can be replayed.
  void element.offsetWidth;
  element.classList.add('hit');
}

function calculateDamage(attacker, defender, defenderKey) {
  const critical = Math.random() * 100 < Math.min(100, Math.max(0, attacker.crit));
  const damage = critical
    ? Math.max(1, Math.round(attacker.attack))
    : Math.max(1, Math.round(attacker.attack - defender.defense));
  return { damage, critical, defenderKey };
}

function playerAttack() {
  if (!battleState?.running) return;
  const result = calculateDamage(game.player, battleState.enemy.stats, 'enemy');
  battleState.enemy.hp = Math.max(0, battleState.enemy.hp - result.damage);
  battleState.playerAttacks += 1;
  game.battleStats.attacks += 1;
  if (result.critical) game.battleStats.criticals += 1;
  battleState.playerInterval *= 0.8;
  addBattleLog(`${result.critical ? 'かいしん！ ' : ''}てきに ${result.damage}`, 'log-player');
  flashSprite('battle-enemy-sprite');
  updateBattleHud();
  if (battleState.enemy.hp <= 0) finishBattle(true);
}

function enemyAttack() {
  if (!battleState?.running) return;
  const result = calculateDamage(battleState.enemy.stats, game.player, 'player');
  game.player.hp = Math.max(0, game.player.hp - result.damage);
  if (!result.critical) {
    game.battleStats.defendedDamage += Math.max(0, Math.round(battleState.enemy.stats.attack - result.damage));
  }
  addBattleLog(`${result.critical ? 'つうこん！ ' : ''}${result.damage} うけた`, 'log-enemy');
  flashSprite('battle-player-sprite');
  updateBattleHud();
  if (game.player.hp <= 0) finishBattle(false);
}

function battleLoop(timestamp) {
  if (!battleState?.running) return;
  if (!lastBattleTimestamp) lastBattleTimestamp = timestamp;
  const delta = Math.min((timestamp - lastBattleTimestamp) / 1000, 0.1);
  lastBattleTimestamp = timestamp;
  battleState.playerElapsed += delta;
  battleState.enemyElapsed += delta;

  let safety = 0;
  while (battleState.running && battleState.playerElapsed >= battleState.playerInterval && safety < 10) {
    battleState.playerElapsed -= battleState.playerInterval;
    playerAttack();
    safety += 1;
  }
  safety = 0;
  while (battleState.running && battleState.enemyElapsed >= battleState.enemyInterval && safety < 10) {
    battleState.enemyElapsed -= battleState.enemyInterval;
    enemyAttack();
    safety += 1;
  }

  if (!battleState.running) return;
  $('player-gauge').style.width = `${Math.min(100, (battleState.playerElapsed / battleState.playerInterval) * 100)}%`;
  $('enemy-gauge').style.width = `${Math.min(100, (battleState.enemyElapsed / battleState.enemyInterval) * 100)}%`;
  battleAnimationFrame = requestAnimationFrame(battleLoop);
}

function updateBattleHud() {
  if (!battleState || !game) return;
  const p = game.player;
  const e = battleState.enemy;
  $('battle-player-hp').textContent = `${Math.max(0, p.hp).toLocaleString('ja-JP')} / ${p.maxHp.toLocaleString('ja-JP')}`;
  $('battle-player-hp-bar').style.width = `${Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100))}%`;
  $('battle-enemy-hp').textContent = `${Math.max(0, e.hp).toLocaleString('ja-JP')} / ${e.maxHp.toLocaleString('ja-JP')}`;
  $('battle-enemy-hp-bar').style.width = `${Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100))}%`;
  $('player-gauge').style.width = `${Math.min(100, (battleState.playerElapsed / battleState.playerInterval) * 100)}%`;
  $('enemy-gauge').style.width = `${Math.min(100, (battleState.enemyElapsed / battleState.enemyInterval) * 100)}%`;
}

function finishBattle(victory) {
  if (!battleState?.running) return;
  battleState.running = false;
  if (battleAnimationFrame) cancelAnimationFrame(battleAnimationFrame);
  battleAnimationFrame = null;
  const room = getRoom(battleState.roomId);
  const enemy = battleState.enemy;
  const panel = $('battle-result-panel');
  panel.classList.remove('hidden');

  if (victory) {
    room.cleared = true;
    game.defeatedCount += 1;
    game.player.exp += enemy.expReward;
    game.player.attack += enemy.attackReward;
    addBattleLog(`${enemy.name}を たおした！`, 'log-special');
    const isFinalBoss = enemy.name === '最強ドラゴン';
    if (isFinalBoss) {
      panel.innerHTML = `<h3>CLEAR!</h3><button id="battle-result-action" class="button button-primary" type="button">つぎへ</button>`;
      $('battle-result-action').addEventListener('click', showClearResult);
    } else {
      panel.innerHTML = `<h3>VICTORY!</h3><p>EXP+${enemy.expReward} 攻+${enemy.attackReward}</p><button id="battle-result-action" class="button button-primary" type="button">マップ</button>`;
      $('battle-result-action').addEventListener('click', returnToMap);
    }
  } else {
    addBattleLog('ちからつきた……', 'log-special');
    panel.innerHTML = `<h3>GAME OVER</h3><button id="battle-result-action" class="button button-primary" type="button">つぎへ</button>`;
    $('battle-result-action').addEventListener('click', () => showGameOverResult(room.floor));
  }
}

function returnToMap() {
  battleState = null;
  renderAllGame();
  showScreen('game-screen');
  centerMapOnRoom(game.currentRoomId);
}

function renderResultDetails() {
  const p = game.player;
  const stats = game.battleStats;
  const statRows = [
    ['HP', `${Math.max(0, p.hp).toLocaleString('ja-JP')} / ${p.maxHp.toLocaleString('ja-JP')}`],
    ['攻撃力', Math.round(p.attack).toLocaleString('ja-JP')],
    ['防御力', Math.round(p.defense).toLocaleString('ja-JP')],
    ['スピード', Math.round(p.speed).toLocaleString('ja-JP')],
    ['クリティカル率', `${Math.round(p.crit)}%`],
    ['EXP', p.exp]
  ];
  const recordRows = [
    ['討伐した敵', game.defeatedCount],
    ['攻撃回数', stats.attacks],
    ['クリティカル成功', stats.criticals],
    ['防御したダメージ', stats.defendedDamage.toLocaleString('ja-JP')]
  ];
  const renderRows = (rows) => rows.map(([label, value]) => `<div class="result-stat"><span>${label}</span><strong>${value}</strong></div>`).join('');
  $('result-details').innerHTML = `
    <section class="result-stat-group"><div class="result-stat-grid">${renderRows(statRows)}</div></section>
    <section class="result-stat-group"><div class="result-stat-grid">${renderRows(recordRows)}</div></section>`;
}

function showGameOverResult(score) {
  battleState = null;
  $('result-icon').textContent = '✕';
  $('result-title').textContent = 'GAME OVER';
  $('result-score-value').textContent = `${score}F`;
  renderResultDetails();
  showScreen('result-screen');
}

function showClearResult() {
  battleState = null;
  $('result-icon').textContent = '◆';
  $('result-title').textContent = 'GAME CLEAR!';
  $('result-score-value').textContent = `${game.floors}F`;
  renderResultDetails();
  showScreen('result-screen');
}

function restartGame() {
  if (battleAnimationFrame) cancelAnimationFrame(battleAnimationFrame);
  game = null;
  selectedRoomId = null;
  battleState = null;
  showScreen('title-screen');
}

// 画面上の座標を、マップ欄の中の座標に変換する（90度回転に対応）
function toMapPoint(x, y) {
  const r = $('map-viewport').getBoundingClientRect();
  return isRotated() ? { x: y - r.top, y: r.right - x } : { x: x - r.left, y: y - r.top };
}

function setZoom(nextZoom, focus) {
  if (!game || !mapGeometry) return;
  const view = $('map-viewport');
  const layer = $('map-zoom-layer');
  const f = focus || { x: view.clientWidth / 2, y: view.clientHeight / 2 };
  const mapX = (view.scrollLeft + f.x - layer.offsetLeft) / zoomScale;
  const mapY = (view.scrollTop + f.y - layer.offsetTop) / zoomScale;
  zoomScale = Math.max(0.4, Math.min(2, nextZoom));
  layer.style.width = `${mapGeometry.width * zoomScale}px`;
  layer.style.height = `${mapGeometry.height * zoomScale}px`;
  $('map-stage').style.transform = `scale(${zoomScale})`;
  $('zoom-label').textContent = `${Math.round(zoomScale * 100)}%`;
  view.scrollLeft = mapX * zoomScale + layer.offsetLeft - f.x;
  view.scrollTop = mapY * zoomScale + layer.offsetTop - f.y;
}

function centerMapOnRoom(roomId = game?.currentRoomId) {
  if (!game || !mapGeometry || !roomId) return;
  const point = mapGeometry.positions[roomId];
  const viewport = $('map-viewport');
  if (!point || !viewport) return;
  requestAnimationFrame(() => {
    const left = point.x * zoomScale - viewport.clientWidth / 2;
    const top = point.y * zoomScale - viewport.clientHeight / 2;
    viewport.scrollTo({
      left: Math.max(0, left),
      top: Math.max(0, top),
      behavior: 'auto'
    });
  });
}

// Difficulty selection
document.querySelectorAll('[data-difficulty]').forEach((button) => {
  button.addEventListener('click', () => startGame(button.dataset.difficulty));
});

// Player upgrades
document.querySelectorAll('[data-upgrade]').forEach((button) => {
  button.addEventListener('click', () => upgradePlayer(button.dataset.upgrade));
});

// Map zoom controls
$('zoom-in').addEventListener('click', () => setZoom(zoomScale + 0.1));
$('zoom-out').addEventListener('click', () => setZoom(zoomScale - 0.1));
$('zoom-reset').addEventListener('click', () => {
  setZoom(1);
  centerMapOnRoom(game?.currentRoomId);
});
$('map-viewport').addEventListener('wheel', (event) => {
  if (!game) return;
  event.preventDefault();
  setZoom(zoomScale * (event.deltaY < 0 ? 1.1 : 1 / 1.1), toMapPoint(event.clientX, event.clientY));
}, { passive: false });

$('top-restart').addEventListener('click', () => {
  if (window.confirm('やりなおす？')) restartGame();
});
$('result-restart').addEventListener('click', restartGame);

// タッチ操作：1本指で移動、2本指でピンチ拡大縮小
const touches = new Map();
let dragDistance = 0;
function gesture() {
  const pts = [...touches.values()].slice(0, 2);
  const a = pts[0];
  const b = pts[1] || a;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
}
const viewport = $('map-viewport');
viewport.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  if (e.isPrimary) { touches.clear(); dragDistance = 0; }
  touches.set(e.pointerId, toMapPoint(e.clientX, e.clientY));
});
window.addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  const before = gesture();
  touches.set(e.pointerId, toMapPoint(e.clientX, e.clientY));
  const after = gesture();
  viewport.scrollLeft -= after.x - before.x;
  viewport.scrollTop -= after.y - before.y;
  dragDistance += Math.hypot(after.x - before.x, after.y - before.y);
  if (before.d > 0 && after.d > 0) {
    dragDistance += 100;
    setZoom(zoomScale * after.d / before.d, after);
  }
});
['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, (e) => touches.delete(e.pointerId)));
// 指を動かした直後は、部屋を選んだことにしない
viewport.addEventListener('click', (e) => {
  if (dragDistance > 10) { e.stopPropagation(); e.preventDefault(); }
  dragDistance = 0;
}, true);

// 画面の90度回転（スマホを縦に持ったまま、横向きで遊ぶ）
let rotateWanted = true;
const portraitPhone = window.matchMedia('(pointer: coarse) and (orientation: portrait) and (max-width: 600px)');
function isRotated() { return document.documentElement.classList.contains('rot'); }
function updateRotation() {
  const was = isRotated();
  document.documentElement.classList.toggle('rot', portraitPhone.matches && rotateWanted);
  $('rotate-toggle').classList.toggle('hidden', !portraitPhone.matches);
  if (was !== isRotated() && game) centerMapOnRoom();
}
$('rotate-toggle').addEventListener('click', () => { rotateWanted = !rotateWanted; updateRotation(); });
portraitPhone.addEventListener('change', updateRotation);
updateRotation();

bindSprites();
showScreen('title-screen');

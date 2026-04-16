// Canvas and HUD references.
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const levelLabel = document.getElementById("levelLabel");
const scoreLabel = document.getElementById("scoreLabel");
const hpLabel = document.getElementById("hpLabel");
const keysLabel = document.getElementById("keysLabel");

const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const muteBtn = document.getElementById("muteBtn");
const restartBtn = document.getElementById("restartBtn");

const GRID_SIZE = 20;
const TILE_SIZE = canvas.width / GRID_SIZE;
const TICK_MS = 130;
const PROCEDURAL_LEVELS = 3;

const GAME_MODE = {
  TITLE: "title",
  PLAYING: "playing",
  PAUSED: "paused",
  GAME_OVER: "game_over",
  WON: "won",
};

const TILE = {
  EMPTY: 0,
  WALL: 1,
  KEY: 2,
  DOOR: 3,
  FOOD: 4,
};

const DIRS = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
};

let state;
let tickInterval;
let renderFrameId;

// Lightweight synth audio keeps the game self-contained.
const audio = {
  ctx: null,
  master: null,
  isMuted: false,
  musicTimer: null,
  musicStep: 0,
  theme: [
    196.0, 246.94, 293.66, 329.63, 293.66, 246.94, 196.0, 164.81,
    174.61, 220.0, 261.63, 293.66, 261.63, 220.0, 174.61, 146.83,
  ],

  init() {
    if (!this.ctx) {
      this.ctx = new window.AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.16;
      this.master.connect(this.ctx.destination);
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  },

  setMuted(value) {
    this.isMuted = value;
    if (this.master) {
      this.master.gain.value = value ? 0 : 0.16;
    }
    if (value) {
      this.stopMusic();
    } else if (state && state.mode === GAME_MODE.PLAYING) {
      this.startMusic();
    }
  },

  playTone(freq, duration, type = "square", volume = 0.06) {
    if (this.isMuted || !this.ctx || !this.master) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.value = freq;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  },

  startMusic() {
    if (this.isMuted || !this.ctx || this.musicTimer) return;

    this.musicTimer = setInterval(() => {
      const note = this.theme[this.musicStep % this.theme.length];
      this.playTone(note, 0.14, "triangle", 0.03);
      if (this.musicStep % 4 === 0) {
        this.playTone(note / 2, 0.18, "sine", 0.018);
      }
      this.musicStep += 1;
    }, 180);
  },

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  },

  sfxEat() {
    this.playTone(720, 0.08, "square", 0.06);
  },

  sfxKey() {
    this.playTone(540, 0.08, "triangle", 0.055);
    this.playTone(860, 0.14, "triangle", 0.048);
  },

  sfxDoor() {
    this.playTone(330, 0.09, "sine", 0.05);
    this.playTone(440, 0.1, "sine", 0.045);
    this.playTone(550, 0.11, "sine", 0.04);
  },

  sfxDamage() {
    this.playTone(140, 0.18, "sawtooth", 0.07);
  },

  sfxBossHit() {
    this.playTone(260, 0.09, "sawtooth", 0.07);
    this.playTone(170, 0.12, "sawtooth", 0.06);
  },

  sfxShoot() {
    this.playTone(920, 0.04, "square", 0.03);
  },

  sfxWin() {
    this.playTone(523.25, 0.12, "triangle", 0.05);
    this.playTone(659.25, 0.12, "triangle", 0.045);
    this.playTone(783.99, 0.16, "triangle", 0.04);
  },
};

function createGrid() {
  return Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(TILE.EMPTY));
}

function createBaseState() {
  return {
    mode: GAME_MODE.TITLE,
    levelDefs: [],
    levelIndex: 0,
    score: 0,
    hp: 3,
    snake: [
      { x: 2, y: 10 },
      { x: 1, y: 10 },
      { x: 0, y: 10 },
    ],
    prevSnake: [],
    dir: { x: 1, y: 0 },
    nextDir: { x: 1, y: 0 },
    keysCollected: 0,
    requiredKeys: 0,
    grid: createGrid(),
    enemies: [],
    prevEnemies: [],
    projectiles: [],
    boss: null,
    bannerText: "",
    bannerUntil: 0,
    lastTickAt: performance.now(),
  };
}

// Create a fresh campaign every run: a few procedural levels followed by a boss arena.
function buildCampaign() {
  const defs = [];
  for (let i = 0; i < PROCEDURAL_LEVELS; i += 1) {
    defs.push(generateProceduralLevel(i));
  }
  defs.push(generateBossLevel());
  return defs;
}

function generateProceduralLevel(depth) {
  const walls = [];

  const wallSegments = 3 + depth;
  for (let i = 0; i < wallSegments; i += 1) {
    const horizontal = Math.random() > 0.5;
    const segmentLength = randInt(4, 9);
    const startX = randInt(2, GRID_SIZE - 3);
    const startY = randInt(2, GRID_SIZE - 3);

    for (let k = 0; k < segmentLength; k += 1) {
      const x = horizontal ? startX + k : startX;
      const y = horizontal ? startY : startY + k;
      if (x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE) {
        // Keep the edges open so the snake can wrap around the world.
        if (x > 0 && x < GRID_SIZE - 1 && y > 0 && y < GRID_SIZE - 1) {
          walls.push({ x, y });
        }
      }
    }
  }

  const keys = [];
  const keyCount = 1 + Math.floor(depth / 2);
  while (keys.length < keyCount) {
    const candidate = { x: randInt(1, GRID_SIZE - 2), y: randInt(1, GRID_SIZE - 2) };
    if (!containsCell(walls, candidate) && !containsCell(keys, candidate) && !isNearSpawn(candidate)) {
      keys.push(candidate);
    }
  }

  const enemies = [];
  const enemyCount = 1 + depth;
  while (enemies.length < enemyCount) {
    const candidate = {
      x: randInt(2, GRID_SIZE - 3),
      y: randInt(2, GRID_SIZE - 3),
      dir: randomDirection(),
      chaseTicks: 0,
      chaseCooldown: randInt(2, 5),
    };
    if (
      !containsCell(walls, candidate) &&
      !containsCell(keys, candidate) &&
      !isNearSpawn(candidate) &&
      !enemies.some((e) => e.x === candidate.x && e.y === candidate.y)
    ) {
      enemies.push(candidate);
    }
  }

  const door = pickSafeCell(walls, [...keys, ...enemies.map((e) => ({ x: e.x, y: e.y }))]);

  return {
    type: "normal",
    walls: dedupeCells(walls),
    keys,
    door,
    foodCount: 2 + depth,
    enemies,
  };
}

function generateBossLevel() {
  const walls = [];
  const pillars = [
    { x: 6, y: 6 },
    { x: 13, y: 6 },
    { x: 6, y: 13 },
    { x: 13, y: 13 },
  ];

  for (const p of pillars) {
    walls.push(p, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y + 1 });
  }

  return {
    type: "boss",
    walls: dedupeCells(walls),
    keys: [],
    door: { x: GRID_SIZE - 2, y: 1 },
    foodCount: 3,
    enemies: [],
    boss: {
      x: Math.floor(GRID_SIZE / 2),
      y: Math.floor(GRID_SIZE / 2),
      hp: 6,
      shootCooldown: 5,
      shootRate: 5,
    },
  };
}

function initGame() {
  state = createBaseState();
  state.levelDefs = buildCampaign();
  state.levelIndex = 0;
  state.mode = GAME_MODE.PLAYING;
  loadLevel(0, true);
  audio.startMusic();

  if (tickInterval) clearInterval(tickInterval);
  tickInterval = setInterval(tick, TICK_MS);

  pauseBtn.textContent = "Pause";
  updateHud();
  draw(performance.now());
}

function showTitleScreen() {
  state = createBaseState();
  if (tickInterval) clearInterval(tickInterval);
  tickInterval = setInterval(tick, TICK_MS);
  updateHud();
  draw(performance.now());
}

function loadLevel(index, resetSnake) {
  const level = state.levelDefs[index];

  state.levelIndex = index;
  state.grid = createGrid();
  state.keysCollected = 0;
  state.requiredKeys = level.keys.length;
  state.enemies = level.enemies.map((enemy) => ({ ...enemy }));
  state.prevEnemies = state.enemies.map((enemy) => ({ ...enemy }));
  state.projectiles = [];
  state.boss = level.boss ? { ...level.boss } : null;

  if (resetSnake) {
    state.snake = [
      { x: 2, y: 10 },
      { x: 1, y: 10 },
      { x: 0, y: 10 },
    ];
    state.prevSnake = cloneCells(state.snake);
    state.dir = { x: 1, y: 0 };
    state.nextDir = { x: 1, y: 0 };
  }

  for (const wall of level.walls) {
    state.grid[wall.y][wall.x] = TILE.WALL;
  }

  for (const key of level.keys) {
    state.grid[key.y][key.x] = TILE.KEY;
  }

  state.grid[level.door.y][level.door.x] = TILE.DOOR;

  for (let i = 0; i < level.foodCount; i += 1) {
    placeRandomTile(TILE.FOOD);
  }

  setBanner(level.type === "boss" ? "Boss Arena: Strike the core!" : "Level start", 900);
  updateHud();
}

function placeRandomTile(tileType) {
  const candidates = [];
  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const free = state.grid[y][x] === TILE.EMPTY;
      const noSnake = !state.snake.some((s) => s.x === x && s.y === y);
      const noEnemy = !state.enemies.some((e) => e.x === x && e.y === y);
      const noProjectile = !state.projectiles.some((p) => p.x === x && p.y === y);
      const noBoss = !state.boss || state.boss.x !== x || state.boss.y !== y;
      if (free && noSnake && noEnemy && noProjectile && noBoss) {
        candidates.push({ x, y });
      }
    }
  }

  if (!candidates.length) return;
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  state.grid[pick.y][pick.x] = tileType;
}

function tick() {
  if (!state) return;
  if (state.mode !== GAME_MODE.PLAYING) {
    return;
  }

  // Store the previous frame positions so rendering can interpolate movement.
  state.prevSnake = cloneCells(state.snake);
  state.prevEnemies = state.enemies.map((enemy) => ({ x: enemy.x, y: enemy.y }));
  state.lastTickAt = performance.now();

  const proposed = state.nextDir;
  const opposite = proposed.x === -state.dir.x && proposed.y === -state.dir.y;
  if (!opposite || state.snake.length === 1) {
    state.dir = proposed;
  }

  const head = state.snake[0];
  const newHead = wrapPosition({ x: head.x + state.dir.x, y: head.y + state.dir.y });

  if (state.snake.some((segment) => segment.x === newHead.x && segment.y === newHead.y)) {
    loseHp("You bit yourself.");
    return;
  }

  const tile = state.grid[newHead.y][newHead.x];
  if (tile === TILE.WALL) {
    loseHp("You hit a wall.");
    return;
  }

  // In the boss arena, striking the core is the win condition.
  if (state.boss && state.boss.hp > 0 && newHead.x === state.boss.x && newHead.y === state.boss.y) {
    state.boss.hp -= 1;
    state.score += 150;
    audio.sfxBossHit();

    if (state.boss.hp <= 0) {
      state.score += 300;
      audio.sfxDoor();
      setBanner("Boss down! Reach the exit.", 1200);
    } else {
      setBanner(`Boss HP: ${state.boss.hp}`, 450);
    }

    updateBossProjectiles();
    updateHud();
    draw(performance.now());
    return;
  }

  let grow = false;

  if (tile === TILE.FOOD) {
    state.score += 10;
    grow = true;
    state.grid[newHead.y][newHead.x] = TILE.EMPTY;
    placeRandomTile(TILE.FOOD);
    audio.sfxEat();
  }

  if (tile === TILE.KEY) {
    state.keysCollected += 1;
    state.score += 50;
    state.grid[newHead.y][newHead.x] = TILE.EMPTY;
    audio.sfxKey();
  }

  if (tile === TILE.DOOR) {
    if (canExitLevel()) {
      audio.sfxDoor();
      nextLevelOrWin();
    } else {
      setBanner("Door locked", 400);
    }
    draw(performance.now());
    return;
  }

  state.snake.unshift(newHead);
  if (!grow) state.snake.pop();

  moveEnemies();
  if (enemyHitsSnake()) {
    loseHp("An enemy got you.");
    return;
  }

  updateBossProjectiles();
  if (projectileHitsSnake()) {
    loseHp("A projectile hit you.");
    return;
  }

  updateHud();
  draw(performance.now());
}

function canExitLevel() {
  const current = state.levelDefs[state.levelIndex];
  if (current.type === "boss") {
    return !!state.boss && state.boss.hp <= 0;
  }
  return state.keysCollected >= state.requiredKeys;
}

// Enemies now sometimes enter a chase state and bias toward the snake head.
function moveEnemies() {
  const target = state.snake[0];

  for (const enemy of state.enemies) {
    if (enemy.chaseTicks > 0) {
      enemy.chaseTicks -= 1;
    } else {
      enemy.chaseCooldown = Math.max(0, enemy.chaseCooldown - 1);
      const shouldChase = enemy.chaseCooldown === 0 && (toroidalDistance(enemy, target) <= 7 || Math.random() < 0.22);
      if (shouldChase) {
        enemy.chaseTicks = randInt(4, 8);
        enemy.chaseCooldown = randInt(4, 8);
      }
    }

    const chosen = enemy.chaseTicks > 0 ? chooseChaseDirection(enemy, target) : chooseWanderDirection(enemy);
    if (chosen) {
      enemy.dir = chosen;
    }

    const next = wrapPosition({ x: enemy.x + enemy.dir.x, y: enemy.y + enemy.dir.y });
    if (isBlocked(next)) {
      enemy.dir = randomDirection();
      continue;
    }

    enemy.x = next.x;
    enemy.y = next.y;

    if (enemy.chaseTicks === 0 && Math.random() < 0.14) {
      enemy.dir = randomDirection();
    }
  }
}

function chooseChaseDirection(enemy, target) {
  let bestDir = null;
  let bestScore = Infinity;

  for (const dir of [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ]) {
    const next = wrapPosition({ x: enemy.x + dir.x, y: enemy.y + dir.y });
    if (isBlocked(next)) continue;

    const score = toroidalDistance(next, target);
    if (score < bestScore) {
      bestScore = score;
      bestDir = dir;
    }
  }

  return bestDir || randomDirection();
}

function chooseWanderDirection(enemy) {
  const preferred = wrapPosition({ x: enemy.x + enemy.dir.x, y: enemy.y + enemy.dir.y });
  if (!isBlocked(preferred)) return enemy.dir;

  const options = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ].filter((dir) => !isBlocked(wrapPosition({ x: enemy.x + dir.x, y: enemy.y + dir.y })));

  return options.length ? options[Math.floor(Math.random() * options.length)] : randomDirection();
}

function updateBossProjectiles() {
  if (!state.boss || state.boss.hp <= 0) {
    state.projectiles = [];
    return;
  }

  state.boss.shootCooldown -= 1;
  if (state.boss.shootCooldown <= 0) {
    spawnBossVolley();
    state.boss.shootCooldown = state.boss.shootRate;
  }

  const updated = [];
  for (const projectile of state.projectiles) {
    const next = { x: projectile.x + projectile.dx, y: projectile.y + projectile.dy, dx: projectile.dx, dy: projectile.dy };
    if (isOut(next.x, next.y)) continue;
    if (state.grid[next.y][next.x] === TILE.WALL) continue;
    updated.push(next);
  }
  state.projectiles = updated;
}

function spawnBossVolley() {
  const aim = directionToward(state.boss, state.snake[0]);
  const dirs = [
    aim,
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  const unique = [];
  for (const dir of dirs) {
    if (!unique.some((value) => value.x === dir.x && value.y === dir.y)) {
      unique.push(dir);
    }
  }

  for (const dir of unique) {
    state.projectiles.push({ x: state.boss.x, y: state.boss.y, dx: dir.x, dy: dir.y });
  }
  audio.sfxShoot();
}

function projectileHitsSnake() {
  return state.projectiles.some((projectile) =>
    state.snake.some((segment) => segment.x === projectile.x && segment.y === projectile.y)
  );
}

function enemyHitsSnake() {
  for (const enemy of state.enemies) {
    if (state.snake.some((segment) => segment.x === enemy.x && segment.y === enemy.y)) {
      return true;
    }
  }
  return false;
}

function nextLevelOrWin() {
  if (state.levelIndex < state.levelDefs.length - 1) {
    state.score += 100;
    loadLevel(state.levelIndex + 1, true);
    return;
  }

  state.score += 500;
  state.mode = GAME_MODE.WON;
  audio.stopMusic();
  audio.sfxWin();
  updateHud();
  draw(performance.now());
}

function loseHp(message) {
  state.hp -= 1;
  audio.sfxDamage();

  if (state.hp <= 0) {
    state.mode = GAME_MODE.GAME_OVER;
    audio.stopMusic();
    setBanner(message || "Game over", 1800);
    updateHud();
    draw(performance.now());
    return;
  }

  loadLevel(state.levelIndex, true);
  setBanner(message || "Ouch", 650);
  updateHud();
  draw(performance.now());
}

function togglePause() {
  if (state.mode === GAME_MODE.PLAYING) {
    state.mode = GAME_MODE.PAUSED;
    pauseBtn.textContent = "Resume";
    audio.stopMusic();
  } else if (state.mode === GAME_MODE.PAUSED) {
    state.mode = GAME_MODE.PLAYING;
    pauseBtn.textContent = "Pause";
    audio.startMusic();
    state.lastTickAt = performance.now();
  }
  draw(performance.now());
}

function setBanner(text, durationMs) {
  state.bannerText = text;
  state.bannerUntil = Date.now() + durationMs;
}

function isBlocked(position) {
  return state.grid[position.y][position.x] === TILE.WALL;
}

function wrapPosition(position) {
  return {
    x: wrapCoord(position.x),
    y: wrapCoord(position.y),
  };
}

function wrapCoord(value) {
  return (value + GRID_SIZE) % GRID_SIZE;
}

function toroidalDistance(from, to) {
  const dx = Math.min(Math.abs(from.x - to.x), GRID_SIZE - Math.abs(from.x - to.x));
  const dy = Math.min(Math.abs(from.y - to.y), GRID_SIZE - Math.abs(from.y - to.y));
  return dx + dy;
}

function toroidalDelta(from, to) {
  let delta = to - from;
  if (delta > GRID_SIZE / 2) delta -= GRID_SIZE;
  if (delta < -GRID_SIZE / 2) delta += GRID_SIZE;
  return delta;
}

function updateHud() {
  if (!state || state.mode === GAME_MODE.TITLE) {
    levelLabel.textContent = "Level: -";
    scoreLabel.textContent = "Score: 0";
    hpLabel.textContent = "HP: -";
    keysLabel.textContent = "Keys: -";
    return;
  }

  const level = state.levelDefs[state.levelIndex];
  const levelName = level.type === "boss" ? "Boss" : String(state.levelIndex + 1);

  levelLabel.textContent = `Level: ${levelName}`;
  scoreLabel.textContent = `Score: ${state.score}`;
  hpLabel.textContent = `HP: ${state.hp}`;

  if (level.type === "boss") {
    const hp = state.boss ? state.boss.hp : 0;
    keysLabel.textContent = `Boss HP: ${Math.max(0, hp)}`;
  } else {
    keysLabel.textContent = `Keys: ${state.keysCollected}/${state.requiredKeys}`;
  }
}

function draw(now) {
  const progress = state && state.mode === GAME_MODE.PLAYING ? Math.min((now - state.lastTickAt) / TICK_MS, 1) : 1;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle checkerboard keeps the playfield readable and makes movement feel smoother.
  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const shade = (x + y) % 2 === 0 ? "#0b1020" : "#0d1427";
      paintCell(x, y, shade);
    }
  }

  if (!state || state.mode === GAME_MODE.TITLE) {
    drawOverlay("Snake Adventure", "Start the run, then wrap across edges to explore", "#0b1020cc");
    return;
  }

  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      drawTile(x, y, state.grid[y][x]);
    }
  }

  for (const projectile of state.projectiles) {
    paintCell(projectile.x, projectile.y, "#38bdf8");
    paintDot(projectile.x, projectile.y, "#082f49");
  }

  if (state.boss && state.boss.hp > 0) {
    paintCell(state.boss.x, state.boss.y, "#dc2626");
    paintDot(state.boss.x, state.boss.y, "#7f1d1d");
  }

  // Interpolate snake segments between ticks so movement looks less grid-snappy.
  state.snake.forEach((segment, index) => {
    const previous = state.prevSnake[index] || segment;
    const point = interpolateCell(previous, segment, progress);
    paintCell(point.x, point.y, index === 0 ? "#4ade80" : "#22c55e");
    if (index === 0) {
      paintDot(point.x, point.y, "#052e16");
    }
  });

  // Enemies are drawn with the same interpolation path for a smoother feel.
  state.enemies.forEach((enemy, index) => {
    const previous = state.prevEnemies[index] || enemy;
    const point = interpolateCell(previous, enemy, progress);
    paintCell(point.x, point.y, "rgba(249, 115, 22, 0.9)");
    paintDot(point.x, point.y, "#7c2d12");
  });

  if (state.mode === GAME_MODE.PAUSED) {
    drawOverlay("Paused", "Press P, Escape, or Resume", "#020617d9");
    return;
  }

  if (state.mode === GAME_MODE.GAME_OVER) {
    drawOverlay("Game Over", "Press Restart Run to try again", "#1f0b0bcc");
    return;
  }

  if (state.mode === GAME_MODE.WON) {
    drawOverlay("Victory", "You cleared every level", "#052e16cc");
    return;
  }

  if (state.bannerText && Date.now() <= state.bannerUntil) {
    drawOverlay(state.bannerText, "", "#02061788", true);
  }
}

function interpolateCell(previous, current, progress) {
  return {
    x: previous.x + toroidalDelta(previous.x, current.x) * progress,
    y: previous.y + toroidalDelta(previous.y, current.y) * progress,
  };
}

function drawTile(x, y, tile) {
  switch (tile) {
    case TILE.WALL:
      paintCell(x, y, "#475569");
      break;
    case TILE.KEY:
      paintCell(x, y, "#a16207");
      paintDot(x, y, "#fde047");
      break;
    case TILE.DOOR:
      paintCell(x, y, "#f59e0b");
      break;
    case TILE.FOOD:
      paintCell(x, y, "#ef4444");
      break;
    default:
      break;
  }
}

function paintCell(x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE - 1, TILE_SIZE - 1);
}

function paintDot(x, y, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(
    x * TILE_SIZE + TILE_SIZE / 2,
    y * TILE_SIZE + TILE_SIZE / 2,
    TILE_SIZE / 5,
    0,
    Math.PI * 2
  );
  ctx.fill();
}

function drawOverlay(title, subtitle, overlayColor = "rgba(2, 6, 23, 0.62)", compact = false) {
  ctx.fillStyle = overlayColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "center";
  ctx.font = compact ? "bold 26px Trebuchet MS" : "bold 34px Trebuchet MS";
  ctx.fillText(title, canvas.width / 2, canvas.height / 2 - (subtitle ? 10 : 0));

  if (subtitle) {
    ctx.font = compact ? "16px Trebuchet MS" : "20px Trebuchet MS";
    ctx.fillText(subtitle, canvas.width / 2, canvas.height / 2 + 24);
  }
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function dedupeCells(cells) {
  const seen = new Set();
  const out = [];
  for (const cell of cells) {
    const key = `${cell.x},${cell.y}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cell);
    }
  }
  return out;
}

function containsCell(cells, target) {
  return cells.some((cell) => cell.x === target.x && cell.y === target.y);
}

function isNearSpawn(cell) {
  return cell.x <= 4 && cell.y >= 8 && cell.y <= 12;
}

function pickSafeCell(blockedA, blockedB) {
  const candidates = [];
  for (let y = 1; y < GRID_SIZE - 1; y += 1) {
    for (let x = 1; x < GRID_SIZE - 1; x += 1) {
      const point = { x, y };
      if (containsCell(blockedA, point)) continue;
      if (containsCell(blockedB, point)) continue;
      if (isNearSpawn(point)) continue;
      candidates.push(point);
    }
  }
  return candidates[Math.floor(Math.random() * candidates.length)] || { x: GRID_SIZE - 2, y: 1 };
}

function randomDirection() {
  const values = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  return values[Math.floor(Math.random() * values.length)];
}

function directionToward(from, to) {
  const dx = toroidalDelta(from.x, to.x);
  const dy = toroidalDelta(from.y, to.y);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: Math.sign(dx) || 1, y: 0 };
  }
  return { x: 0, y: Math.sign(dy) || 1 };
}

function cloneCells(cells) {
  return cells.map((cell) => ({ x: cell.x, y: cell.y }));
}

function handleInput(event) {
  if (!state) return;

  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === "p" || key === "Escape") {
    if (state.mode === GAME_MODE.PLAYING || state.mode === GAME_MODE.PAUSED) {
      togglePause();
      event.preventDefault();
    }
    return;
  }

  if (!DIRS[key]) return;
  if (state.mode !== GAME_MODE.PLAYING) return;

  event.preventDefault();
  state.nextDir = DIRS[key];
}

function startNewRun() {
  audio.init();
  state = createBaseState();
  state.levelDefs = buildCampaign();
  state.levelIndex = 0;
  state.mode = GAME_MODE.PLAYING;
  loadLevel(0, true);
  audio.startMusic();

  if (tickInterval) clearInterval(tickInterval);
  tickInterval = setInterval(tick, TICK_MS);

  pauseBtn.textContent = "Pause";
  updateHud();
  draw(performance.now());
}

window.addEventListener("keydown", handleInput);

startBtn.addEventListener("click", startNewRun);

pauseBtn.addEventListener("click", () => {
  if (!state || (state.mode !== GAME_MODE.PLAYING && state.mode !== GAME_MODE.PAUSED)) return;
  togglePause();
});

muteBtn.addEventListener("click", () => {
  audio.init();
  audio.setMuted(!audio.isMuted);
  muteBtn.textContent = audio.isMuted ? "Unmute" : "Mute";
});

restartBtn.addEventListener("click", startNewRun);

function renderLoop(now) {
  draw(now);
  renderFrameId = requestAnimationFrame(renderLoop);
}

showTitleScreen();
renderFrameId = requestAnimationFrame(renderLoop);

/* Photon Run: all game state, generation, simulation, drawing, and input are local. */
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayMessage = document.getElementById('overlay-message');
const introDemo = document.getElementById('intro-demo');
const featureDemo = document.getElementById('feature-demo');
const overlayEyebrow = document.getElementById('overlay-eyebrow');
const overlayHint = document.getElementById('overlay-hint');
const finalScore = document.getElementById('final-score');
const startButton = document.getElementById('start');
const solutionPanel = document.getElementById('solution-panel');
const solutionTitle = document.getElementById('solution-title');
const soundButton = document.getElementById('sound');
const helpButton = document.getElementById('help');
const instructionsDialog = document.getElementById('instructions-dialog');
const landscapeLayout = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
const phoneLandscape = window.matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 500px)');
const landscapeScore = document.getElementById('landscape-score');
const landscapeWave = document.getElementById('landscape-wave');
const landscapeRetries = document.getElementById('landscape-retries');
const landscapeTime = document.getElementById('landscape-time');
const landscapeEnergy = document.getElementById('landscape-energy');
const landscapeEnergyBar = document.getElementById('landscape-energy-bar');
const landscapeMessage = document.getElementById('landscape-message');
const gameStatus = document.getElementById('game-status');
const targetWarning = document.getElementById('target-warning');
const targetSuccess = document.getElementById('target-success');
const targetSuccessTitle = document.getElementById('target-success-title');
const scoreInfo = document.getElementById('score-info');
const scoreBreakdown = document.getElementById('score-breakdown');
const rotateHint = document.getElementById('rotate-hint');
const openingTitle = overlayTitle.innerHTML;
const openingMessage = overlayMessage.innerHTML;
const openingButton = startButton.innerHTML;

const COLS = 12, ROWS = 8, CELL = 51, LEFT = 54, TOP = 76;
const FIRE_COST = 25, ROUND_TIME = 45, RETRY_LIMIT = 3;
const TARGET_POINTS = 100, ROBOT_POINTS = 25, TIME_BONUS_POINTS = 50, TIME_BONUS_INTERVAL = 5;
const TARGET_EXPLOSION_DURATION = .8, SUCCESS_MESSAGE_DURATION = 2.5;
const MIN_BLASTER_SHIFT = 4, MIN_TARGET_SHIFT = 3;
const PARTIAL_TARGET_MESSAGE = 'You must destroy both targets with one shot. Try again.';
const PARTIAL_MANY_TARGETS_MESSAGE = 'You must destroy all targets with one shot. Try again.';
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
let game = null;
let mode = 'ready';
let soundOn = true;
let audio = null;
let audioFailureReported = false;
let lastFrame = 0;
let gamepadButtons = [];
let gamepadMoveAt = 0;
let modeBeforeInstructions = null;
let fullscreenRequestedForRun = false;
let cheatProgress = 0;
let hardSplashTaps = 0;

const key = (x, y) => `${x},${y}`;
const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = list => list[randomInt(0, list.length - 1)];
const inBounds = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS;
const boardPrisms = board => board.prisms || (board.prism ? [board.prism] : []);
const boardPortals = board => board.portals || (board.portal ? [board.portal] : []);

function reportAudioFailure(error) {
  if (!audioFailureReported) console.error('Unable to start game audio:', error);
  audioFailureReported = true;
  if (soundOn) {
    soundButton.textContent = 'AUDIO !';
    soundButton.title = 'Audio could not start. Check browser permissions and phone media volume.';
    soundButton.setAttribute('aria-label', soundButton.title);
  }
}

function clearAudioFailure() {
  audioFailureReported = false;
  soundButton.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
  soundButton.title = '';
  soundButton.setAttribute('aria-label', 'Toggle sound');
}

function unlockAudio() {
  if (!soundOn) return null;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) {
    reportAudioFailure(new Error('Web Audio is not available in this browser.'));
    return null;
  }
  if (!audio || audio.state === 'closed') {
    try {
      audio = new AudioContext();
    } catch (error) {
      reportAudioFailure(error);
      return null;
    }
  }
  if (audio.state === 'suspended' || audio.state === 'interrupted') {
    audio.resume().then(() => {
      if (audio.state !== 'running') return;
      clearAudioFailure();
    }).catch(reportAudioFailure);
  } else if (audio.state === 'running' && audioFailureReported) {
    clearAudioFailure();
  }
  return audio;
}

function playSound(type) {
  if (!unlockAudio()) return;
  if (type === 'boom') {
    const duration = .6;
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const noise = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const noiseGain = audio.createGain();
    noise.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, audio.currentTime);
    filter.frequency.exponentialRampToValueAtTime(180, audio.currentTime + duration);
    noiseGain.gain.setValueAtTime(.18, audio.currentTime);
    noiseGain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration);
    noise.connect(filter); filter.connect(noiseGain); noiseGain.connect(audio.destination);
    noise.start(); noise.stop(audio.currentTime + duration);

    const bass = audio.createOscillator();
    const bassGain = audio.createGain();
    bass.frequency.setValueAtTime(150, audio.currentTime);
    bass.frequency.exponentialRampToValueAtTime(40, audio.currentTime + duration);
    bassGain.gain.setValueAtTime(.22, audio.currentTime);
    bassGain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration);
    bass.connect(bassGain); bassGain.connect(audio.destination);
    bass.start(); bass.stop(audio.currentTime + duration);
    return;
  }
  const presets = {
    rotate: [480, 680, .07, 'square'],
    fire: [740, 150, .19, 'sawtooth'],
    enemy: [260, 70, .16, 'sawtooth'],
    portal: [330, 1000, .24, 'sine'],
    wave: [430, 920, .32, 'square'],
    over: [360, 65, .6, 'triangle']
  };
  const [from, to, duration, waveform] = presets[type];
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(from, audio.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(to, audio.currentTime + duration);
  gain.gain.setValueAtTime(.08, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration);
  oscillator.connect(gain); gain.connect(audio.destination);
  oscillator.start(); oscillator.stop(audio.currentTime + duration);
}

function noticeablyDifferent(board, previous, rotated) {
  if (!previous) return true;
  const position = item => rotated ? {x: COLS - 1 - item.x, y: ROWS - 1 - item.y} : item;
  const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  for (const emitter of board.emitters) {
    const old = previous.emitters.find(item => (item.color || 'red') === (emitter.color || 'red'));
    if (old && distance(position(emitter), old) < MIN_BLASTER_SHIFT) return false;
  }
  return board.targets.some(target => {
    const comparable = previous.targets.filter(old => !target.color || !old.color || old.color === target.color);
    return comparable.every(old => distance(position(target), old) >= MIN_TARGET_SHIFT);
  });
}

function rotateBoard(board) {
  const rotatePosition = item => { item.x = COLS - 1 - item.x; item.y = ROWS - 1 - item.y; };
  const rotateDirection = direction => (direction + 2) % 4;
  const rotateKey = position => {
    const [x, y] = position.split(',').map(Number);
    return key(COLS - 1 - x, ROWS - 1 - y);
  };
  for (const emitter of board.emitters) {
    rotatePosition(emitter);
    emitter.direction = rotateDirection(emitter.direction === undefined ? 0 : emitter.direction);
    if (emitter.solution !== undefined) emitter.solution = rotateDirection(emitter.solution);
  }
  for (const target of board.targets) rotatePosition(target);
  for (const prism of boardPrisms(board)) {
    rotatePosition(prism);
    prism.direction = rotateDirection(prism.direction);
    prism.solution = rotateDirection(prism.solution);
  }
  for (const portal of boardPortals(board)) {
    for (const endpoint of [portal.entry, portal.exit]) {
      const horizontal = endpoint.side === 'left' || endpoint.side === 'right';
      endpoint.side = {left: 'right', right: 'left', top: 'bottom', bottom: 'top'}[endpoint.side];
      endpoint.index = (horizontal ? ROWS : COLS) - 1 - endpoint.index;
    }
  }
  board.filters = new Map([...board.filters].map(([position, color]) => [rotateKey(position), color]));
  board.walls = new Set([...board.walls].map(rotateKey));
  // A half-turn preserves both mirror angles and their saved solutions.
  board.mirrors = new Map([...board.mirrors].map(([position, mirror]) => {
    rotatePosition(mirror);
    return [rotateKey(position), mirror];
  }));
  for (const enemy of board.enemies) {
    rotatePosition(enemy);
    enemy.direction = rotateDirection(enemy.direction);
  }
}

// Reserve a winding route before placing decoys and walls. Later waves add
// turns; saved mirror orientations make every generated route solvable.
function generateWave(wave, previous = null) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const board = buildWave(wave);
    const orientations = [false, true].filter(rotated => noticeablyDifferent(board, previous, rotated));
    if (!orientations.length) continue;
    const solved = solvedBoard(board);
    if (traceBeam(solved).hitTargets.size !== solved.targets.length) continue;
    if (wave >= 15) {
      let safe = true;
      for (const emitter of board.emitters) {
        const candidates = [];
        for (const direction of [0, 1, 2, 3]) {
          if (direction === emitter.solution) continue;
          const probe = {...emitter, direction};
          if (traceBeam({...solved, emitters: [probe]}).hitTargets.size) {
            safe = false;
            break;
          }
          if (!traceBeam({...board, emitters: [probe]}).hitTargets.size) candidates.push(direction);
        }
        if (!safe || !candidates.length) { safe = false; break; }
        emitter.direction = pick(candidates);
      }
      if (!safe) continue;
    }
    if (pick(orientations)) rotateBoard(board);
    return board;
  }
  throw new Error(`Could not generate a varied, unsolved wave ${wave}`);
}

function buildWave(wave) {
  let emitter, extraEmitter = null, prism = null, portal = null, paths;
  let alternatePaths = [];
  const decoyExclusions = new Set();
  const filters = new Map(), fixedWalls = new Set();
  const dual = wave >= 11;
  if (dual) {
    const side = pick(['left', 'right', 'top', 'bottom']);
    const flip = Math.random() < .5, prismWave = wave % 3 === 0;
    const movable = wave >= 15, flipX = movable && Math.random() < .5;
    const redPlacement = movable ? pick(['edge', 'middle', 'vertical']) : 'edge';
    const greenPlacement = movable ? pick(prismWave ? ['edge', 'middle'] : ['edge', 'middle', 'vertical']) : 'edge';
    const redMiddle = redPlacement === 'middle', greenMiddle = greenPlacement === 'middle';
    const redY = redMiddle ? 2 : 1, greenY = greenMiddle ? 5 : 6;
    const redRow = pick([0, 3]), greenRow = pick([4, 7]);
    const redPath = row => [
      ...(redPlacement === 'vertical' ? [[2, 2]] : [[redMiddle ? 4 : 0, redY], [2, redY]]),
      [2, row], [7, row], [7, 2], [11, 2]
    ];
    const greenPath = row => [
      ...(greenPlacement === 'vertical' ? [[2, 5]] : [[greenMiddle ? 4 : 0, greenY], [2, greenY]]),
      [2, row], [5, row], [5, 5], [6, 5]
    ];
    let output;
    if (side === 'left') {
      output = redPlacement !== 'edge' ? [[0, 0], [1, 0], [1, 1], [5, 1]] : [[0, 0], [1, 0], [1, 2], [4, 2]];
    } else if (side === 'right') {
      output = [[11, 0], [9, 0], [9, 1], [11, 1]];
    } else if (side === 'top') {
      output = [[9, 0], [9, 1], [10, 1], [10, 0]];
    } else {
      output = [[9, 7], [9, 6], [10, 6], [10, 7]];
    }
    paths = [redPath(redRow), output, greenPath(greenRow)];
    alternatePaths = [redPath(redRow === 0 ? 3 : 0), greenPath(greenRow === 4 ? 7 : 4)];
    const transformX = x => flipX ? COLS - 1 - x : x;
    const transform = path => path.map(([x, y]) => [transformX(x), flip ? ROWS - 1 - y : y]);
    paths = paths.map(transform);
    alternatePaths = alternatePaths.map(transform);
    let exitSide = flip && side === 'top' ? 'bottom' : flip && side === 'bottom' ? 'top' : side;
    if (flipX && exitSide === 'left') exitSide = 'right';
    else if (flipX && exitSide === 'right') exitSide = 'left';
    const [exitX, exitY] = paths[1][0];
    const makeEmitter = (path, color) => {
      const [[x, y], [nextX, nextY]] = path;
      if (!movable) return {x, y, color};
      const solution = DIRS.findIndex(([dx, dy]) => dx === Math.sign(nextX - x) && dy === Math.sign(nextY - y));
      const direction = pick([0, 1, 2, 3].filter(value => value !== solution));
      return {x, y, color, direction, solution, rotatable: true};
    };
    emitter = makeEmitter(paths[0], 'red');
    extraEmitter = makeEmitter(paths[2], 'cyan');
    portal = {
      entry: {side: flipX ? 'left' : 'right', index: paths[0][paths[0].length - 1][1]},
      exit: {side: exitSide, index: exitSide === 'left' || exitSide === 'right' ? exitY : exitX}
    };
    const rowAtFilter = path => path[path.length - 4][1];
    filters.set(key(transformX(4), rowAtFilter(paths[0])), 'red');
    filters.set(key(transformX(4), rowAtFilter(alternatePaths[0])), 'cyan');
    filters.set(key(transformX(3), rowAtFilter(paths[2])), 'cyan');
    filters.set(key(transformX(3), rowAtFilter(alternatePaths[1])), 'red');
    if (prismWave) {
      const [x, y] = paths[2][1], solution = paths[2][2][1] > y ? 1 : 3;
      const direction = pick([0, 1, 2, 3].filter(value => value !== solution));
      prism = {x, y, direction, solution};
      fixedWalls.add(key(transformX(greenMiddle ? 0 : 7), y));
      const straight = Math.sign(x - paths[2][0][0]);
      for (let px = x + straight; px >= 0 && px < COLS; px += straight) decoyExclusions.add(key(px, y));
      for (let py = y + (flip ? -1 : 1); py >= 0 && py < ROWS; py += flip ? -1 : 1) {
        decoyExclusions.add(key(x, py));
      }
    }
    for (const [path, mirrorIndex] of [[paths[0], 1], [paths[1], 1], [paths[2], prismWave ? 2 : 1]]) {
      const [mx, my] = path[mirrorIndex], [nx, ny] = path[mirrorIndex + 1];
      const dx = -Math.sign(nx - mx), dy = -Math.sign(ny - my);
      for (let px = mx + dx, py = my + dy; inBounds(px, py); px += dx, py += dy) {
        decoyExclusions.add(key(px, py));
      }
    }
  } else if (wave >= 7 && wave % 3 === 1) {
    const side = pick(['left', 'right', 'top', 'bottom']);
    const x = randomInt(2, 4), flip = Math.random() < .5;
    let output;
    if (side === 'left') {
      const mirrorX = randomInt(6, 7);
      output = [[0, 6], [mirrorX, 6], [mirrorX, 5], [randomInt(9, 11), 5]];
    } else if (side === 'right') {
      output = [[11, 6], [8, 6], [8, 5], [randomInt(5, 6), 5]];
    } else if (side === 'top') {
      const exitX = randomInt(7, 9), targetX = randomInt(10, 11);
      output = [[exitX, 0], [exitX, 1], [targetX, 1], [targetX, 2]];
    } else {
      const exitX = randomInt(8, 10), targetX = randomInt(5, 6);
      output = [[exitX, 7], [exitX, 5], [targetX, 5], [targetX, 6]];
    }
    paths = [[[0, 1], [x, 1], [x, 3], [COLS - 1, 3]], output];
    if (flip) paths = paths.map(path => path.map(([px, py]) => [px, ROWS - 1 - py]));
    const exitSide = flip && side === 'top' ? 'bottom' : flip && side === 'bottom' ? 'top' : side;
    const [exitX, exitY] = paths[1][0];
    emitter = {x: 0, y: paths[0][0][1]};
    portal = {
      entry: {side: 'right', index: paths[0][paths[0].length - 1][1]},
      exit: {side: exitSide, index: exitSide === 'left' || exitSide === 'right' ? exitY : exitX}
    };
    // Both first route mirrors start wrong; keep their wrong-way rays clear of decoys.
    for (const path of paths) {
      const [mx, my] = path[1], [nx, ny] = path[2];
      const dx = -Math.sign(nx - mx), dy = -Math.sign(ny - my);
      for (let px = mx + dx, py = my + dy; inBounds(px, py); px += dx, py += dy) {
        decoyExclusions.add(key(px, py));
      }
    }
  } else if (wave % 3 === 0) {
    const y = pick([2, 5]), turn = y === 2 ? 1 : -1;
    const x = randomInt(2, 4), farX = randomInt(8, 9);
    const branchX = randomInt(x + 2, farX - 2), targetX = randomInt(farX + 1, COLS - 1);
    const solution = turn === 1 ? 1 : 3;
    const direction = pick([0, 1, 2, 3].filter(value => value !== solution));
    emitter = {x: 0, y};
    prism = {x, y, direction, solution};
    paths = [
      [[0, y], [x, y], [farX, y], [farX, y + turn * 2], [targetX, y + turn * 2]],
      [[x, y], [x, y + turn * 3], [branchX, y + turn * 3], [branchX, y + turn * 4]]
    ];
    // Keep the initially misdirected beams from bouncing off random decoys.
    for (let row = y - turn; row >= 0 && row < ROWS; row -= turn) {
      decoyExclusions.add(key(x, row));
      decoyExclusions.add(key(farX, row));
    }
    for (let col = x - 1; col >= 0; col--) decoyExclusions.add(key(col, y + turn * 3));
  } else {
    const y0 = randomInt(1, ROWS - 2);
    const columnCount = wave >= 8 ? 4 : wave >= 4 ? 3 : 2;
    const availableColumns = Array.from({length: COLS - 3}, (_, i) => i + 2);
    const columns = [];
    while (columns.length < columnCount) {
      columns.push(availableColumns.splice(randomInt(0, availableColumns.length - 1), 1)[0]);
    }
    columns.sort((a, b) => a - b);
    const corners = [[0, y0]];
    let row = y0;
    for (const column of columns) {
      corners.push([column, row]);
      row = pick(Array.from({length: ROWS}, (_, i) => i).filter(y => y !== row));
      corners.push([column, row]);
    }
    emitter = {x: 0, y: y0};
    paths = [corners];
  }
  const targets = (portal ? paths.slice(1) : paths).map(path => {
    const [x, y] = path[path.length - 1];
    return {x, y};
  });
  if (dual) { targets[0].color = 'red'; targets[1].color = 'cyan'; }
  const reserved = new Set();
  const mirrors = new Map();
  for (const corners of paths) {
    for (let i = 0; i < corners.length - 1; i++) {
      let [x, y] = corners[i];
      const [tx, ty] = corners[i + 1];
      const dx = Math.sign(tx - x), dy = Math.sign(ty - y);
      reserved.add(key(x, y));
      while (x !== tx || y !== ty) {
        x += dx; y += dy; reserved.add(key(x, y));
      }
    }
    for (let i = 1; i < corners.length - 1; i++) {
      const [x, y] = corners[i];
      if (prism && x === prism.x && y === prism.y) continue;
      const [px, py] = corners[i - 1], [nx, ny] = corners[i + 1];
      const dx = Math.sign(x - px), dy = Math.sign(y - py);
      const ndx = Math.sign(nx - x), ndy = Math.sign(ny - y);
      const solution = (-dy === ndx && -dx === ndy) ? 135 : 45;
      mirrors.set(key(x, y), {x, y, solution, angle: Math.random() < .5 ? 45 : 135});
    }
  }
  // Both filter lanes lead to the same junction; the wrong color blocks one.
  for (const corners of alternatePaths) {
    for (let i = 0; i < corners.length - 1; i++) {
      let [x, y] = corners[i];
      const [tx, ty] = corners[i + 1];
      const dx = Math.sign(tx - x), dy = Math.sign(ty - y);
      reserved.add(key(x, y));
      while (x !== tx || y !== ty) {
        x += dx; y += dy; reserved.add(key(x, y));
      }
    }
    for (let i = 1; i < corners.length - 1; i++) {
      const [x, y] = corners[i], [px, py] = corners[i - 1], [nx, ny] = corners[i + 1];
      if (mirrors.has(key(x, y)) || (prism && prism.x === x && prism.y === y)) continue;
      const dx = Math.sign(x - px), dy = Math.sign(y - py);
      const ndx = Math.sign(nx - x), ndy = Math.sign(ny - y);
      const angle = (-dy === ndx && -dx === ndy) ? 135 : 45;
      mirrors.set(key(x, y), {x, y, angle});
    }
  }
  const routeMirrors = [...mirrors.values()];
  if (dual) {
    for (const [x, y] of [paths[0][1], paths[1][1], paths[2][prism ? 2 : 1]]) {
      const mirror = mirrors.get(key(x, y));
      mirror.angle = mirror.solution === 45 ? 135 : 45;
    }
  } else if (prism) {
    for (const [x, y] of [paths[0][2], paths[1][1]]) {
      const mirror = mirrors.get(key(x, y));
      mirror.angle = mirror.solution === 45 ? 135 : 45;
    }
  } else if (portal) {
    for (const [x, y] of [paths[0][1], paths[1][1]]) {
      const mirror = mirrors.get(key(x, y));
      mirror.angle = mirror.solution === 45 ? 135 : 45;
    }
  } else if (routeMirrors.every(m => m.angle === m.solution)) {
    routeMirrors[0].angle = routeMirrors[0].angle === 45 ? 135 : 45;
  }
  for (const position of fixedWalls) reserved.add(position);
  const free = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (!reserved.has(key(x, y))) free.push({x, y});
  }
  // Shuffle once so no static objects, including decoys, overlap.
  for (let i = free.length - 1; i > 0; i--) {
    const j = randomInt(0, i); [free[i], free[j]] = [free[j], free[i]];
  }
  const walls = new Set(fixedWalls);
  const wallCount = Math.min(7 + Math.floor(wave * 1.3), 24);
  const decoyCount = Math.min(1 + Math.floor(wave / 2), 8);
  while (walls.size < wallCount && free.length) {
    const p = free.pop(); walls.add(key(p.x, p.y));
  }
  for (let i = 0; i < decoyCount && free.length; i++) {
    const index = free.findIndex(p => !decoyExclusions.has(key(p.x, p.y)));
    if (index < 0) break;
    const [p] = free.splice(index, 1);
    mirrors.set(key(p.x, p.y), {...p, angle: Math.random() < .5 ? 45 : 135});
  }
  const enemies = [];
  const enemyCount = Math.min(2 + Math.floor((wave - 1) / 2), 9);
  for (let i = 0; i < enemyCount && free.length; i++) {
    const p = free.pop();
    enemies.push({...p, id: i, direction: randomInt(0, 3), clock: Math.random() * .5});
  }
  return {emitter, emitters: extraEmitter ? [emitter, extraEmitter] : [emitter], targets, prism, portal, filters, mirrors, walls, enemies};
}

function generateHardWave() {
  const emitters = [], targets = [], prisms = [], portals = [];
  const mirrors = new Map(), filters = new Map(), reserved = new Set();
  // Separate four-row lanes keep prism branches and portal routes independent.
  const reserve = (x, y) => reserved.add(key(x, y));
  const addMirror = (x, y) => {
    mirrors.set(key(x, y), {x, y, angle: 135, solution: 45});
    reserve(x, y);
  };
  const portalLanes = pick([[0], [1], [0, 1]]);
  for (const [lane, y] of [0, 4].entries()) {
    const color = lane === 0 ? 'red' : 'cyan';
    emitters.push({x: 0, y, color, direction: pick([1, 2, 3]), solution: 0, rotatable: true});
    for (let x = 0; x < COLS; x++) reserve(x, y);
    const positions = [2, 4, 6, 8];
    for (let i = positions.length - 1; i > 0; i--) {
      const j = randomInt(0, i); [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    for (const x of positions.slice(0, randomInt(1, positions.length))) {
      prisms.push({x, y, direction: pick([0, 2, 3]), solution: 1});
      addMirror(x, y + 1);
      targets.push({x: x + 1, y: y + 1, color});
      reserve(x + 1, y + 1);
    }
    filters.set(key(10, y), color);
    if (Math.random() < .5) filters.set(key(9, y), color);
    if (portalLanes.includes(lane)) {
      portals.push({entry: {side: 'right', index: y}, exit: {side: 'left', index: y + 2}});
      for (let x = 0; x <= 2; x++) reserve(x, y + 2);
      for (let x = 2; x <= 10; x++) reserve(x, y + 3);
      addMirror(2, y + 2);
      addMirror(2, y + 3);
      filters.set(key(6, y + 3), color);
      targets.push({x: 10, y: y + 3, color});
    } else {
      targets.push({x: 11, y, color});
    }
    if (Math.random() < .5) {
      emitters.push({x: 10, y: y + 1, color, direction: pick([1, 2, 3]), solution: 0, rotatable: true});
      targets.push({x: 11, y: y + 1, color});
      reserve(10, y + 1); reserve(11, y + 1);
    }
  }
  const free = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (!reserved.has(key(x, y))) free.push({x, y});
  }
  for (let i = free.length - 1; i > 0; i--) {
    const j = randomInt(0, i); [free[i], free[j]] = [free[j], free[i]];
  }
  const walls = new Set(), enemies = [];
  const count = () => randomInt(1, Math.max(1, Math.floor(free.length / 6)));
  for (let i = 0, n = count(); i < n; i++) {
    const {x, y} = free.pop();
    walls.add(key(x, y));
  }
  for (let i = 0, n = count(); i < n; i++) {
    const {x, y} = free.pop();
    mirrors.set(key(x, y), {x, y, angle: pick([45, 135])});
  }
  for (let i = 0, n = count(); i < n; i++) {
    const {x, y} = free.pop();
    filters.set(key(x, y), pick(['red', 'cyan']));
  }
  for (let i = 0, n = count(); i < n; i++) {
    const {x, y} = free.pop();
    enemies.push({x, y, id: i, direction: randomInt(0, 3), clock: Math.random() * .5});
  }
  const board = {emitter: emitters[0], emitters, targets, prism: prisms[0], prisms,
    portal: portals[0], portals, filters, mirrors, walls, enemies};
  if (Math.random() < .5) rotateBoard(board);
  const solved = solvedBoard(board);
  if (traceBeam(solved).hitTargets.size !== targets.length || traceBeam(board).hitTargets.size === targets.length) {
    throw new Error('Could not generate an unsolved hard challenge');
  }
  return board;
}

function portalOutside(endpoint) {
  if (endpoint.side === 'left') return {x: -1, y: endpoint.index, dx: 1, dy: 0};
  if (endpoint.side === 'right') return {x: COLS, y: endpoint.index, dx: -1, dy: 0};
  if (endpoint.side === 'top') return {x: endpoint.index, y: -1, dx: 0, dy: 1};
  return {x: endpoint.index, y: ROWS, dx: 0, dy: -1};
}

// Each prism branch and portal exit is traced independently; repeated cell
// and direction states terminate loops, including those passing through portals.
function traceBeam(board) {
  const portals = boardPortals(board), prisms = boardPrisms(board);
  const queue = (board.emitters || [board.emitter]).map(emitter => {
    const [dx, dy] = DIRS[emitter.direction === undefined ? 0 : emitter.direction];
    return {x: emitter.x, y: emitter.y, dx, dy, color: emitter.color || 'red'};
  });
  const paths = [], hitTargets = new Set(), hitEnemies = new Set();
  const visited = new Set();
  let loop = false, usedPortal = false;
  while (queue.length) {
    let {x, y, dx, dy, fromPortal, color} = queue.shift();
    const points = [{x: x + .5 + (fromPortal ? dx * .5 : 0), y: y + .5 + (fromPortal ? dy * .5 : 0)}];
    points.color = color;
    paths.push(points);
    while (true) {
      x += dx; y += dy;
      if (!inBounds(x, y)) {
        points.push({x: x + .5 - dx * .5, y: y + .5 - dy * .5});
        for (const portal of portals) {
          const entry = portalOutside(portal.entry);
          if (x === entry.x && y === entry.y && dx === -entry.dx && dy === -entry.dy) {
            usedPortal = true;
            queue.push({...portalOutside(portal.exit), fromPortal: true, color});
            break;
          }
        }
        break;
      }
      points.push({x: x + .5, y: y + .5});
      const state = `${x},${y},${dx},${dy},${color}`;
      if (visited.has(state)) { loop = true; break; }
      visited.add(state);
      if (board.walls.has(key(x, y))) break;
      const filter = board.filters && board.filters.get(key(x, y));
      if (filter && filter !== color) break;
      for (const enemy of board.enemies) {
        if (enemy.x === x && enemy.y === y) hitEnemies.add(enemy);
      }
      const target = board.targets.find(target => target.x === x && target.y === y);
      if (target) {
        if (!target.color || target.color === color) hitTargets.add(key(x, y));
        break;
      }
      const prism = prisms.find(item => item.x === x && item.y === y);
      if (prism) {
        const [splitX, splitY] = DIRS[prism.direction];
        if (splitX !== dx || splitY !== dy) queue.push({x, y, dx: splitX, dy: splitY, color});
      }
      const mirror = board.mirrors.get(key(x, y));
      if (mirror) [dx, dy] = mirror.angle === 135 ? [-dy, -dx] : [dy, dx];
    }
  }
  return {paths, hitEnemies, hitTargets, loop, usedPortal};
}

function cloneBoard(board) {
  const emitters = (board.emitters || [board.emitter]).map(emitter => ({...emitter}));
  const prisms = boardPrisms(board).map(prism => ({...prism}));
  const portals = boardPortals(board).map(portal => ({entry: {...portal.entry}, exit: {...portal.exit}}));
  return {
    emitter: emitters[0],
    emitters,
    targets: board.targets.map(target => ({...target})),
    prism: prisms[0] || null, prisms,
    portal: portals[0] || null, portals,
    filters: new Map(board.filters || []),
    mirrors: new Map([...board.mirrors].map(([position, mirror]) => [position, {...mirror}])),
    walls: new Set(board.walls),
    enemies: board.enemies.map(enemy => ({...enemy}))
  };
}

function solvedBoard(board) {
  const solved = cloneBoard(board);
  for (const mirror of solved.mirrors.values()) {
    if (mirror.solution !== undefined) mirror.angle = mirror.solution;
  }
  for (const prism of boardPrisms(solved)) prism.direction = prism.solution;
  for (const emitter of solved.emitters) {
    if (emitter.solution !== undefined) emitter.direction = emitter.solution;
  }
  return solved;
}

function newGame(hard = false) {
  const board = hard ? generateHardWave() : generateWave(1);
  cheatProgress = 0;
  hardSplashTaps = 0;
  game = {score: 0, wave: 1, isHard: hard, time: ROUND_TIME, energy: 100, board, initialBoard: cloneBoard(board),
    retries: RETRY_LIMIT, scoredEnemies: new Set(),
    cursor: {x: 1, y: 1}, beam: null, beamTime: 0, explosions: [], transition: 0,
    message: 'ALIGN THE MIRRORS', messageTime: 2, successBreakdown: '', scoreBreakdownOpen: false};
  mode = 'playing';
  overlay.hidden = true;
  solutionPanel.hidden = true;
  if (hard) {
    mode = 'briefing';
    const briefing = window.PHOTON_STAGE_TEXT.hard;
    showOverlay(briefing.title, briefing.message, 'BEGIN CHALLENGE');
    overlayHint.textContent = 'TIMER PAUSED // PRESS START OR ENTER TO BEGIN';
  } else showFeatureBriefing();
}

function showSolution() {
  const board = solvedBoard(game.initialBoard);
  const beam = traceBeam(board);
  if (beam.hitTargets.size !== board.targets.length) {
    mode = game.isHard ? 'challenge-complete' : 'over';
    showOverlay('SOLUTION UNAVAILABLE.', `The solution for ${game.isHard ? 'the hard challenge' : `wave ${game.wave}`} could not be verified.`, game.isHard ? 'RETURN TO START' : 'PLAY AGAIN', game.score);
    return;
  }
  game.board = board;
  game.beam = beam;
  game.beamTime = 1;
  game.explosions = [];
  game.messageTime = 0;
  mode = 'solution';
  overlay.hidden = true;
  solutionTitle.textContent = game.isHard ? 'HARD CHALLENGE // SOLUTION' : `WAVE ${game.wave} // SOLUTION`;
  document.getElementById('play-again').innerHTML = `${game.isHard ? 'RETURN TO START' : 'PLAY AGAIN'} <span>→</span>`;
  solutionPanel.hidden = false;
}

function showOpening() {
  game = null;
  mode = 'ready';
  hardSplashTaps = 0;
  cheatProgress = 0;
  fullscreenRequestedForRun = false;
  overlayTitle.innerHTML = openingTitle;
  overlayMessage.innerHTML = openingMessage;
  startButton.innerHTML = openingButton;
  overlayEyebrow.textContent = '';
  overlayHint.textContent = 'PRESS START OR ENTER TO PLAY';
  finalScore.hidden = true;
  solutionPanel.hidden = true;
  introDemo.removeAttribute('hidden');
  featureDemo.setAttribute('hidden', '');
  introDemo.parentElement.classList.remove('briefing-content');
  introDemo.parentElement.classList.add('intro-content');
  overlay.hidden = false;
  lastFrame = performance.now();
}

function showOverlay(title, message, button, score, briefing = false) {
  introDemo.setAttribute('hidden', '');
  featureDemo.setAttribute('hidden', '');
  introDemo.parentElement.classList.remove('intro-content', 'briefing-content');
  if (game && game.isHard) introDemo.parentElement.classList.add('intro-content');
  overlayTitle.textContent = title;
  overlayMessage.textContent = message;
  overlayEyebrow.textContent = briefing ? `✦ WAVE ${String(game.wave).padStart(2, '0')}${game.wave === 1 ? '' : ' // NEW FEATURE'} ✦` : '';
  overlayHint.textContent = briefing ? 'TIMER PAUSED // PRESS START OR ENTER TO BEGIN' : 'PRESS START OR ENTER TO PLAY';
  startButton.innerHTML = `${button} <span>→</span>`;
  finalScore.hidden = score == null;
  if (score != null) finalScore.textContent = `${String(score).padStart(6, '0')} PTS`;
  overlay.hidden = false;
}

function showFeatureBriefing() {
  const briefing = window.PHOTON_STAGE_TEXT[game.wave];
  if (!briefing) return;
  mode = 'briefing';
  showOverlay(briefing.title, briefing.message, 'BEGIN WAVE', null, true);
  const demoLabels = {
    3: 'A prism splits one laser into two beams that destroy two targets.',
    7: 'A laser enters a pink portal from the left and emerges downward from a cyan portal to destroy a target.',
    11: 'Red and cyan lasers pass through matching filters to destroy matching targets. A cyan laser is blocked by a red filter.',
    15: 'A blaster rotates inside the grid and fires at a target, destroying it.'
  };
  if (game.wave === 1) {
    introDemo.removeAttribute('hidden');
  } else if (demoLabels[game.wave]) {
    featureDemo.dataset.wave = game.wave;
    featureDemo.setAttribute('aria-label', demoLabels[game.wave]);
    featureDemo.removeAttribute('hidden');
  } else return;
  introDemo.parentElement.classList.add('briefing-content');
}

function togglePause() {
  if (mode === 'playing') {
    mode = 'paused';
    showOverlay('SIGNAL PAUSED.', 'Take a breath, pilot.\nYour run is waiting.', 'RESUME RUN');
  } else if (mode === 'paused') {
    mode = 'playing'; overlay.hidden = true;
  }
}

function startOrResume() {
  if (mode === 'challenge-complete' || (mode === 'solution' && game.isHard)) showOpening();
  else if (mode === 'paused') togglePause();
  else if (mode === 'briefing') {
    mode = 'playing'; overlay.hidden = true;
    lastFrame = performance.now();
  }
  else if (mode === 'retry') {
    cheatProgress = 0;
    game.retries--;
    game.board = cloneBoard(game.initialBoard);
    game.time = ROUND_TIME; game.energy = 100;
    game.cursor = {x: 1, y: 1};
    game.beam = null; game.beamTime = 0; game.explosions = []; game.transition = 0;
    game.message = `RETRY ${game.isHard ? 'HARD CHALLENGE' : `WAVE ${String(game.wave).padStart(2, '0')}`}  //  ${game.retries} RETRIES LEFT`;
    game.messageTime = 2.5;
    mode = 'playing'; overlay.hidden = true;
  }
  else if (mode !== 'playing') newGame();
}

function requestPhoneFullscreen() {
  if (!phoneLandscape.matches || fullscreenRequestedForRun) return;
  fullscreenRequestedForRun = true;
  if (document.fullscreenElement || !document.fullscreenEnabled ||
      !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen().catch(error => {
    console.warn('Unable to enter fullscreen:', error);
  });
}

function moveCursor(dx, dy) {
  if (mode !== 'playing' || game.transition > 0) return;
  game.cursor.x = Math.max(0, Math.min(COLS - 1, game.cursor.x + dx));
  game.cursor.y = Math.max(0, Math.min(ROWS - 1, game.cursor.y + dy));
}

function rotateSelected() {
  if (mode !== 'playing' || game.transition > 0) return;
  const mirror = game.board.mirrors.get(key(game.cursor.x, game.cursor.y));
  const prism = boardPrisms(game.board).find(item => item.x === game.cursor.x && item.y === game.cursor.y);
  const emitter = (game.board.emitters || [game.board.emitter]).find(item =>
    item.rotatable && item.x === game.cursor.x && item.y === game.cursor.y);
  if (mirror) mirror.angle = mirror.angle === 45 ? 135 : 45;
  else if (prism) prism.direction = (prism.direction + 1) % 4;
  else if (emitter) emitter.direction = (emitter.direction + 1) % 4;
  else return;
  playSound('rotate');
}

function fireLaser() {
  if (mode !== 'playing' || game.transition > 0) return;
  if (game.energy < FIRE_COST) {
    game.message = 'RECHARGING ENERGY'; game.messageTime = .8; return;
  }
  game.energy -= FIRE_COST;
  game.beam = traceBeam(game.board);
  game.beamTime = .42;
  playSound('fire');
  if (game.beam.usedPortal) playSound('portal');
  const killedEnemies = game.board.enemies.filter(enemy => game.beam.hitEnemies.has(enemy));
  game.board.enemies = game.board.enemies.filter(enemy => !game.beam.hitEnemies.has(enemy));
  for (const enemy of killedEnemies) {
    if (!game.scoredEnemies.has(enemy.id)) {
      game.score += ROBOT_POINTS;
      game.scoredEnemies.add(enemy.id);
    }
  }
  if (killedEnemies.length) playSound('enemy');
  const hitCount = game.beam.hitTargets.size;
  if (hitCount) {
    for (const target of game.board.targets) {
      if (!game.beam.hitTargets.has(key(target.x, target.y))) continue;
      game.explosions = game.explosions.filter(explosion => explosion.x !== target.x || explosion.y !== target.y);
      game.explosions.push({
        ...target, remaining: TARGET_EXPLOSION_DURATION,
        particles: Array.from({length: 24}, (_, i) => ({
          angle: i * Math.PI * 2 / 24 + Math.random() * .2,
          distance: 30 + Math.random() * 55,
          size: 2 + Math.random() * 4,
          color: pick(['#fff4be', '#ffcf62', '#ff864f', '#ff477f'])
        }))
      });
    }
    playSound('boom');
  }
  if (hitCount === game.board.targets.length) {
    const targetPoints = hitCount * TARGET_POINTS;
    const timeIntervals = Math.floor(game.time / TIME_BONUS_INTERVAL);
    const timePoints = timeIntervals * TIME_BONUS_POINTS;
    const robotPoints = game.scoredEnemies.size * ROBOT_POINTS;
    const wavePoints = targetPoints + timePoints + robotPoints;
    const successTitle = `${hitCount > 2 ? 'ALL TARGETS' : hitCount === 2 ? 'BOTH TARGETS' : 'TARGET'} DESTROYED!`;
    game.score += targetPoints + timePoints;
    game.successBreakdown = `TARGETS (${hitCount} x ${TARGET_POINTS}) +${targetPoints}\nTIME BONUS (${timeIntervals} x ${TIME_BONUS_INTERVAL}s) +${timePoints}\nROBOTS (${game.scoredEnemies.size} x ${ROBOT_POINTS}) +${robotPoints}\nWAVE TOTAL +${wavePoints}`;
    game.scoreBreakdownOpen = false;
    game.transition = TARGET_EXPLOSION_DURATION + SUCCESS_MESSAGE_DURATION;
    game.message = `${successTitle}  +${wavePoints}`;
    game.messageTime = game.transition;
  } else if (hitCount) {
    game.message = game.board.targets.length === 2 ? PARTIAL_TARGET_MESSAGE : PARTIAL_MANY_TARGETS_MESSAGE;
    game.messageTime = 3.5;
  } else if (game.beam.loop) {
    game.message = 'REFLECTION LOOP'; game.messageTime = 1;
  }
}

function nextWave() {
  game.wave++;
  game.time = ROUND_TIME;
  cheatProgress = 0;
  game.board = generateWave(game.wave, game.initialBoard);
  game.initialBoard = cloneBoard(game.board);
  game.retries = RETRY_LIMIT; game.scoredEnemies.clear();
  game.beam = null; game.beamTime = 0; game.explosions = [];
  game.successBreakdown = '';
  game.scoreBreakdownOpen = false;
  game.message = game.wave === 15 ? 'ROTATE BLASTERS  //  AIM THE LASERS' : game.board.emitters.length > 1 ? 'DUAL LASERS  //  MATCH BOTH TARGET COLORS' : game.board.portal ? 'PORTAL WAVE  //  PINK IN, CYAN OUT' : game.board.prism ? 'PRISM ARROW = SPLIT DIRECTION  //  HIT BOTH' : `WAVE ${String(game.wave).padStart(2, '0')}  //  INCOMING`;
  game.messageTime = 2.5;
  playSound('wave');
  showFeatureBriefing();
}

function updateEnemies(dt) {
  const board = game.board;
  const interval = Math.max(.22, .72 - game.wave * .025);
  const portalCells = boardPortals(board).flatMap(portal => [portal.entry, portal.exit]).map(endpoint => {
    const outside = portalOutside(endpoint);
    return key(outside.x + outside.dx, outside.y + outside.dy);
  });
  for (const enemy of board.enemies) {
    enemy.clock += dt;
    if (enemy.clock < interval) continue;
    enemy.clock -= interval;
    const choices = [enemy.direction, ...DIRS.map((_, i) => i).sort(() => Math.random() - .5)];
    for (const direction of choices) {
      const [dx, dy] = DIRS[direction], x = enemy.x + dx, y = enemy.y + dy;
      if (!inBounds(x, y) || board.walls.has(key(x, y)) || board.mirrors.has(key(x, y)) ||
          (board.emitters || [board.emitter]).some(emitter => x === emitter.x && y === emitter.y) ||
          boardPrisms(board).some(prism => x === prism.x && y === prism.y) ||
          portalCells.includes(key(x, y)) ||
          (board.filters && board.filters.has(key(x, y))) ||
          board.targets.some(target => target.x === x && target.y === y) ||
          board.enemies.some(other => other !== enemy && other.x === x && other.y === y)) continue;
      enemy.x = x; enemy.y = y; enemy.direction = direction; break;
    }
  }
}

function finishSuccessTransition() {
  game.transition = 0;
  game.messageTime = 0;
  game.scoreBreakdownOpen = false;
  if (game.isHard) {
    mode = 'challenge-complete';
    showOverlay('CHALLENGE COMPLETE.', 'Every target destroyed. Well done!', 'RETURN TO START', game.score);
    overlayHint.textContent = 'PRESS RETURN OR ENTER TO CONTINUE';
  } else nextWave();
}

function successMessageVisible() {
  return mode === 'playing' && game && game.transition > 0 &&
    game.transition <= SUCCESS_MESSAGE_DURATION && !targetSuccess.hidden;
}

function update(dt) {
  if (mode !== 'playing') return;
  const holdBreakdown = game.scoreBreakdownOpen && game.transition > 0;
  const timedDt = game.transition > 0 ? 0 : dt;
  game.time = Math.max(0, game.time - timedDt);
  game.energy = Math.min(100, game.energy + 12 * timedDt);
  game.beamTime = Math.max(0, game.beamTime - dt);
  game.messageTime = Math.max(0, game.messageTime - (holdBreakdown ? 0 : dt));
  for (const explosion of game.explosions) explosion.remaining -= dt;
  game.explosions = game.explosions.filter(explosion => explosion.remaining > 0);
  if (game.time <= 0) {
    playSound('over');
    if (game.retries > 0) {
      mode = 'retry';
      showOverlay('TIME EXPIRED.', `${game.isHard ? 'Hard challenge' : `Wave ${game.wave}`} // ${game.retries} ${game.retries === 1 ? 'retry' : 'retries'} remaining.\nScore kept; robot bonuses once per wave.`, 'RETRY WAVE');
    } else {
      showSolution();
    }
    return;
  }
  if (game.transition > 0) {
    if (!holdBreakdown) {
      const wasExploding = game.transition > SUCCESS_MESSAGE_DURATION;
      game.transition -= dt;
      if (wasExploding && game.transition <= SUCCESS_MESSAGE_DURATION) {
        game.transition = SUCCESS_MESSAGE_DURATION;
        game.messageTime = SUCCESS_MESSAGE_DURATION;
      }
    }
    if (game.transition <= 0) finishSuccessTransition();
  } else updateEnemies(dt);
}

function text(value, x, y, size, color, align = 'left', weight = 'normal') {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px Consolas, monospace`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(value, x, y);
}

function glow(color, blur) { ctx.shadowColor = color; ctx.shadowBlur = blur; }
function clearGlow() { ctx.shadowBlur = 0; }
function center(x, y) { return [LEFT + (x + .5) * CELL, TOP + (y + .5) * CELL]; }

function drawEmitter(x, y, now, color, direction) {
  const cyan = color === 'cyan';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((direction === undefined ? 0 : direction) * Math.PI / 2);
  glow(cyan ? '#28d9ef' : '#ff3b30', 10);
  ctx.fillStyle = cyan ? '#102d42' : '#451b20'; ctx.strokeStyle = cyan ? '#62d8eb' : '#ff7168'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-21, -11); ctx.lineTo(-15, -17); ctx.lineTo(-3, -17);
  ctx.lineTo(3, -11); ctx.lineTo(3, 11); ctx.lineTo(-3, 17);
  ctx.lineTo(-15, 17); ctx.lineTo(-21, 11); ctx.closePath();
  ctx.fill(); ctx.stroke();
  clearGlow();

  ctx.fillStyle = cyan ? '#1c4a60' : '#63292b'; ctx.fillRect(-3, -8, 20, 16);
  ctx.fillStyle = '#0a2434'; ctx.fillRect(0, -5, 17, 10);
  ctx.fillStyle = cyan ? '#438da1' : '#c54946'; ctx.fillRect(2, -8, 3, 16); ctx.fillRect(9, -8, 3, 16);
  ctx.fillStyle = cyan ? '#76dbea' : '#ff8b7e'; ctx.fillRect(17, -10, 4, 20);
  ctx.fillStyle = '#184254'; ctx.fillRect(20, -7, 3, 14);
  glow(cyan ? '#59f5ff' : '#ff9185', 9); ctx.fillStyle = '#fff0ed'; ctx.fillRect(20, -4, 4, 8);

  ctx.fillStyle = '#061923'; ctx.beginPath(); ctx.arc(-11, 0, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = cyan ? '#60dfee' : '#ff786f'; ctx.lineWidth = 1.5; ctx.stroke();
  glow(cyan ? '#4cecff' : '#ff5e55', 8 + Math.sin(now / 250) * 2);
  ctx.fillStyle = cyan ? '#7df8ff' : '#ff9b91'; ctx.beginPath(); ctx.arc(-11, 0, 4, 0, Math.PI * 2); ctx.fill();
  clearGlow(); ctx.fillStyle = '#baffff'; ctx.fillRect(-13, -2, 2, 2);
  ctx.fillStyle = '#80d8e5';
  for (const [bx, by] of [[-17, -11], [-5, -12], [-17, 11], [-5, 12]]) ctx.fillRect(bx, by, 2, 2);
  ctx.restore();
}

function drawFilter(position, color) {
  const [col, row] = position.split(',').map(Number), [x, y] = center(col, row);
  const cyan = color === 'cyan', accent = cyan ? '#52e6ff' : '#ff625f';
  ctx.save();
  glow(accent, 10);
  ctx.fillStyle = cyan ? 'rgba(24, 156, 194, .25)' : 'rgba(223, 52, 54, .25)';
  ctx.strokeStyle = accent; ctx.lineWidth = 2;
  ctx.fillRect(x - 18, y - 18, 36, 36); ctx.strokeRect(x - 18, y - 18, 36, 36);
  clearGlow(); ctx.strokeStyle = cyan ? '#c1faff' : '#ffe0dc'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x - 13, y - 7); ctx.lineTo(x - 7, y - 13);
  ctx.moveTo(x + 7, y + 13); ctx.lineTo(x + 13, y + 7); ctx.stroke();
  text(cyan ? 'C' : 'R', x, y, 13, '#ffffff', 'center', 'bold');
  ctx.restore();
}

function drawRobot(enemy, now) {
  const [x, y] = center(enemy.x, enemy.y);
  ctx.save();
  ctx.translate(x, y + Math.sin(now / 330 + enemy.id) * .8);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  ctx.strokeStyle = '#a998ff'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-5, -11); ctx.lineTo(-8, -18); ctx.lineTo(-11, -18);
  ctx.moveTo(5, -11); ctx.lineTo(8, -18); ctx.lineTo(11, -18);
  ctx.moveTo(-10, 3); ctx.lineTo(-16, 5); ctx.lineTo(-18, 12);
  ctx.moveTo(10, 3); ctx.lineTo(16, 5); ctx.lineTo(18, 12);
  ctx.moveTo(-5, 10); ctx.lineTo(-8, 17); ctx.lineTo(-12, 17);
  ctx.moveTo(5, 10); ctx.lineTo(8, 17); ctx.lineTo(12, 17);
  ctx.stroke();
  glow('#a580ff', 8); ctx.fillStyle = '#d2c2ff';
  ctx.fillRect(-13, -20, 4, 4); ctx.fillRect(9, -20, 4, 4);
  clearGlow();

  ctx.fillStyle = '#40316c'; ctx.strokeStyle = '#b7a5ff'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-10, 3); ctx.lineTo(10, 3); ctx.lineTo(8, 12); ctx.lineTo(-8, 12); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#9478df'; ctx.fillRect(-5, 7, 10, 3);
  ctx.fillStyle = '#30244e'; ctx.fillRect(-16, -5, 5, 9); ctx.fillRect(11, -5, 5, 9);
  ctx.strokeStyle = '#b7a5ff'; ctx.strokeRect(-16, -5, 5, 9); ctx.strokeRect(11, -5, 5, 9);

  glow('#9570ff', 9); ctx.fillStyle = '#7050b8'; ctx.strokeStyle = '#d2c2ff';
  ctx.beginPath();
  ctx.moveTo(-10, -12); ctx.lineTo(10, -12); ctx.lineTo(12, -8);
  ctx.lineTo(12, 3); ctx.lineTo(8, 6); ctx.lineTo(-8, 6);
  ctx.lineTo(-12, 3); ctx.lineTo(-12, -8); ctx.closePath();
  ctx.fill(); ctx.stroke();
  clearGlow(); ctx.fillStyle = '#201839'; ctx.fillRect(-9, -6, 18, 7);
  glow('#c9b8ff', 5); ctx.fillStyle = '#f5efff'; ctx.fillRect(-7, -4, 5, 3); ctx.fillRect(2, -4, 5, 3);
  clearGlow(); ctx.fillStyle = '#c9b8ff'; ctx.fillRect(-5, 3, 10, 1);
  ctx.restore();
}

function drawPortal(endpoint, label, now, pairNumber = 0) {
  const outside = portalOutside(endpoint);
  const x = LEFT + (outside.x + .5 + outside.dx * .5) * CELL;
  const y = TOP + (outside.y + .5 + outside.dy * .5) * CELL;
  const color = label === 'IN' ? '#ff70b6' : '#69f5ff';
  ctx.save();
  ctx.translate(x, y);
  if (outside.dy) ctx.rotate(Math.PI / 2);
  glow(color, 12 + Math.sin(now / 250) * 3);
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 0, 6, 18, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = .25; ctx.fillStyle = color; ctx.fill();
  ctx.globalAlpha = 1; ctx.strokeStyle = '#f6ffff'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(0, 0, 2, 12, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  if (pairNumber) {
    const px = x + outside.dx * 18 - outside.dy * 15;
    const py = y + outside.dy * 18 + outside.dx * 15;
    ctx.save();
    ctx.fillStyle = '#071323'; ctx.fillRect(px - 7, py - 8, 14, 16);
    text(String(pairNumber), px, py, 12, '#ffffff', 'center', 'bold');
    ctx.restore();
  }
  const direction = label === 'IN' ? -1 : 1;
  ctx.save();
  ctx.translate(x + outside.dx * 21, y + outside.dy * 21);
  ctx.rotate(Math.atan2(outside.dy * direction, outside.dx * direction));
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
  ctx.moveTo(2, -5); ctx.lineTo(7, 0); ctx.lineTo(2, 5); ctx.stroke();
  ctx.restore();
}

function drawHud() {
  ctx.fillStyle = '#071323'; ctx.fillRect(0, 0, 720, 65);
  ctx.fillStyle = '#142e42'; ctx.fillRect(0, 64, 720, 1);
  const score = game ? game.score : 0, wave = game ? game.wave : 1;
  const time = game ? game.time : ROUND_TIME, energy = game ? game.energy : 100;
  text('SCORE', 27, 16, 9, '#6d8b9e', 'left', 'bold');
  text(String(score).padStart(6, '0'), 27, 39, 21, '#eafcff', 'left', 'bold');
  text('WAVE', 195, 16, 9, '#6d8b9e', 'left', 'bold');
  text(game && game.isHard ? 'HARD' : String(wave).padStart(2, '0'), 195, 39, game && game.isHard ? 13 : 21, '#70e9fa', 'left', 'bold');
  text('RETRIES', 244, 16, 9, '#6d8b9e', 'left', 'bold');
  text(String(game ? game.retries : RETRY_LIMIT), 244, 39, 21, '#ffb673', 'left', 'bold');
  text('TIME LEFT', 305, 16, 9, '#6d8b9e', 'left', 'bold');
  text(`${Math.ceil(time)}s`, 305, 39, 21, time <= 10 ? '#ff6489' : '#ffda79', 'left', 'bold');
  text('LASER ENERGY', 477, 16, 9, '#6d8b9e', 'left', 'bold');
  text(`${Math.floor(energy)}%`, 692, 16, 10, '#8deefa', 'right', 'bold');
  ctx.fillStyle = '#142b3c'; ctx.fillRect(477, 29, 215, 9);
  ctx.fillStyle = energy < FIRE_COST ? '#ff668b' : '#56e5f3';
  ctx.fillRect(477, 29, 215 * energy / 100, 9);
  text('EACH SHOT USES 25%', 477, 50, 8, '#5d798b');
}

function boardMessage() {
  if (!game) return '';
  if (mode === 'solution' || (mode === 'instructions' && modeBeforeInstructions === 'solution')) {
    return 'SOLUTION // FOLLOW THE LIT BEAMS TO THE TARGETS';
  }
  if (game.messageTime > 0 && game.transition <= SUCCESS_MESSAGE_DURATION) return game.message;
  const {board, cursor} = game;
  const selectedPrism = boardPrisms(board).some(prism => prism.x === cursor.x && prism.y === cursor.y);
  const selectedEmitter = board.emitters.find(emitter =>
    emitter.rotatable && emitter.x === cursor.x && emitter.y === cursor.y);
  if (selectedPrism) return 'PRISM ARROW = SPLIT DIRECTION  //  SPACE TO ROTATE';
  if (selectedEmitter) return 'BLASTER SELECTED  //  SPACE TO AIM';
  if (board.emitters.length > 1) return `${game.isHard ? 'MULTIPLE' : 'DUAL'} LASERS  //  MATCH GLASS & TARGET COLORS`;
  if (boardPortals(board).length) return 'PORTAL: PINK IN  //  CYAN OUT  //  HIT TARGET';
  if (boardPrisms(board).length) return 'ROTATE PRISM & MIRRORS  //  HIT BOTH IN ONE SHOT';
  if (board.mirrors.has(key(cursor.x, cursor.y))) return 'MIRROR SELECTED  //  SPACE TO ROTATE';
  return 'SELECT A MIRROR  //  FIRE WHEN READY';
}

function updateLandscapeHud() {
  const message = boardMessage();
  const showTargetWarning = message === PARTIAL_TARGET_MESSAGE || message === PARTIAL_MANY_TARGETS_MESSAGE;
  if (showTargetWarning && targetWarning.textContent !== message) targetWarning.textContent = message;
  targetWarning.hidden = !showTargetWarning;
  const showTargetSuccess = mode === 'playing' && game && game.transition > 0 &&
    game.transition <= SUCCESS_MESSAGE_DURATION;
  const showBreakdown = showTargetSuccess && game.scoreBreakdownOpen;
  const statusMessage = showBreakdown ? `${message}\n${game.successBreakdown}`
    : showTargetSuccess ? `${message}\nTap or click to continue, or select info for the score breakdown.` : message;
  if (gameStatus.textContent !== statusMessage) gameStatus.textContent = statusMessage;
  if (showTargetSuccess && targetSuccessTitle.textContent !== message) targetSuccessTitle.textContent = message;
  if (showBreakdown && scoreBreakdown.textContent !== game.successBreakdown) scoreBreakdown.textContent = game.successBreakdown;
  scoreBreakdown.hidden = !showBreakdown;
  const expanded = String(Boolean(showBreakdown));
  if (scoreInfo.getAttribute('aria-expanded') !== expanded) scoreInfo.setAttribute('aria-expanded', expanded);
  targetSuccess.hidden = !showTargetSuccess;
  if (!landscapeLayout.matches) return;
  const score = game ? game.score : 0, wave = game ? game.wave : 1;
  const time = game ? game.time : ROUND_TIME, energy = game ? game.energy : 100;
  const values = [
    [landscapeScore, String(score).padStart(6, '0')],
    [landscapeWave, game && game.isHard ? 'HARD' : String(wave).padStart(2, '0')],
    [landscapeRetries, String(game ? game.retries : RETRY_LIMIT)],
    [landscapeTime, `${Math.ceil(time)}s`],
    [landscapeEnergy, `${Math.floor(energy)}%`],
    [landscapeMessage, showTargetWarning ? '' : message]
  ];
  for (const [element, value] of values) {
    if (element.textContent !== value) element.textContent = value;
  }
  landscapeEnergyBar.value = energy;
  landscapeEnergyBar.classList.toggle('low-energy', energy < FIRE_COST);
}

function drawBoard(now) {
  ctx.fillStyle = '#07101e'; ctx.fillRect(0, 65, 720, 475);
  ctx.fillStyle = '#091929'; ctx.fillRect(LEFT, TOP, COLS * CELL, ROWS * CELL);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    ctx.strokeStyle = '#173246'; ctx.lineWidth = 1;
    ctx.strokeRect(LEFT + x * CELL + .5, TOP + y * CELL + .5, CELL, CELL);
    ctx.fillStyle = '#254458'; ctx.fillRect(LEFT + x * CELL + 3, TOP + y * CELL + 3, 2, 2);
  }
  if (!game) return;
  const board = game.board;
  for (const pos of board.walls) {
    const [x, y] = pos.split(',').map(Number), px = LEFT + x * CELL, py = TOP + y * CELL;
    ctx.fillStyle = '#1b3041'; ctx.fillRect(px + 5, py + 5, CELL - 10, CELL - 10);
    ctx.strokeStyle = '#3a5361'; ctx.strokeRect(px + 5.5, py + 5.5, CELL - 11, CELL - 11);
    ctx.strokeStyle = '#344b59'; ctx.beginPath();
    ctx.moveTo(px + 12, py + 36); ctx.lineTo(px + 36, py + 12);
    ctx.moveTo(px + 19, py + 39); ctx.lineTo(px + 39, py + 19); ctx.stroke();
  }
  if (board.filters) for (const [position, color] of board.filters) drawFilter(position, color);
  for (const mirror of board.mirrors.values()) {
    const [x, y] = center(mirror.x, mirror.y);
    ctx.fillStyle = '#102c41'; ctx.fillRect(x - 17, y - 17, 34, 34);
    ctx.strokeStyle = '#2c6177'; ctx.strokeRect(x - 17.5, y - 17.5, 35, 35);
    const radians = mirror.angle * Math.PI / 180;
    const mx = Math.cos(radians) * 17, my = Math.sin(radians) * 17;
    ctx.beginPath();
    ctx.moveTo(x - mx, y - my); ctx.lineTo(x + mx, y + my);
    glow('#46dfff', 12); ctx.strokeStyle = '#8aeeff'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();
    clearGlow(); ctx.lineWidth = 1; ctx.lineCap = 'butt';
  }
  for (const emitter of board.emitters || [board.emitter]) {
    const [ex, ey] = center(emitter.x, emitter.y);
    drawEmitter(ex, ey, now, emitter.color, emitter.direction);
  }
  for (const prism of boardPrisms(board)) {
    const [x, y] = center(prism.x, prism.y);
    glow('#cf75ff', 18); ctx.fillStyle = '#48245f'; ctx.strokeStyle = '#e9b5ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x + 18, y); ctx.lineTo(x, y + 18); ctx.lineTo(x - 18, y); ctx.closePath();
    ctx.fill(); ctx.stroke(); clearGlow();
    const [dx, dy] = DIRS[prism.direction];
    ctx.strokeStyle = '#fff2ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - dx * 8, y - dy * 8); ctx.lineTo(x + dx * 10, y + dy * 10);
    ctx.moveTo(x + dx * 5 - dy * 4, y + dy * 5 + dx * 4);
    ctx.lineTo(x + dx * 10, y + dy * 10);
    ctx.lineTo(x + dx * 5 + dy * 4, y + dy * 5 - dx * 4);
    ctx.stroke(); ctx.lineWidth = 1;
  }
  for (const target of board.targets) {
    if (game.explosions.some(explosion => explosion.x === target.x && explosion.y === target.y)) continue;
    const [tx, ty] = center(target.x, target.y);
    const color = target.color === 'cyan' ? '#55e6ff' : target.color === 'red' ? '#ff625f' : '#ffd36e';
    glow(color, 18); ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(tx, ty, 15 + Math.sin(now / 300) * 1.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(tx, ty, 7, 0, Math.PI * 2); ctx.stroke(); clearGlow();
    if (target.color) text(target.color === 'cyan' ? 'C' : 'R', tx, ty, 8, '#ffffff', 'center', 'bold');
    else { ctx.fillStyle = '#ffdb83'; ctx.beginPath(); ctx.arc(tx, ty, 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.lineWidth = 1;
  }
  for (const enemy of board.enemies) drawRobot(enemy, now);
  const portals = boardPortals(board);
  portals.forEach((portal, index) => {
    const pair = portals.length > 1 ? index + 1 : 0;
    drawPortal(portal.entry, 'IN', now, pair);
    drawPortal(portal.exit, 'OUT', now, pair);
  });
  if (game.beam && game.beamTime > 0) {
    for (const path of game.beam.paths) {
      ctx.beginPath();
      path.forEach((point, i) => {
        const x = LEFT + point.x * CELL, y = TOP + point.y * CELL;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      const cyan = path.color === 'cyan';
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.globalAlpha = Math.min(1, game.beamTime * 6);
      glow(cyan ? '#12cfff' : '#ff302f', 18 + Math.sin(now / 40) * 5);
      ctx.strokeStyle = cyan ? '#45e4ff' : '#ff4845'; ctx.lineWidth = (cyan ? 10 : 7) + Math.sin(now / 45); ctx.stroke();
      glow(cyan ? '#a1f5ff' : '#ffaaa3', 10); ctx.strokeStyle = '#fffaff'; ctx.lineWidth = cyan ? 5 : 2.5; ctx.stroke();
      if (cyan) {
        clearGlow(); ctx.strokeStyle = '#168aa0'; ctx.lineWidth = 1.5; ctx.stroke();
      }
    }
    clearGlow(); ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.lineCap = 'butt';
  }
  for (const explosion of game.explosions) {
    const [tx, ty] = center(explosion.x, explosion.y);
    const progress = 1 - explosion.remaining / TARGET_EXPLOSION_DURATION;
    ctx.globalAlpha = 1 - progress;
    glow('#ff8c43', 20); ctx.strokeStyle = '#ffd26b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(tx, ty, 8 + progress * 60, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff4be';
    ctx.beginPath(); ctx.arc(tx, ty, Math.max(0, 20 * (1 - progress * 2)), 0, Math.PI * 2); ctx.fill();
    for (const particle of explosion.particles) {
      const distance = particle.distance * progress;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(tx + Math.cos(particle.angle) * distance, ty + Math.sin(particle.angle) * distance,
        particle.size * (1 - progress), 0, Math.PI * 2);
      ctx.fill();
    }
    clearGlow(); ctx.globalAlpha = 1; ctx.lineWidth = 1;
  }
  if (mode === 'solution') {
    text(boardMessage(), 54, 511, 9, '#83aabc');
    return;
  }
  const sx = LEFT + game.cursor.x * CELL, sy = TOP + game.cursor.y * CELL;
  const selectedMirror = board.mirrors.has(key(game.cursor.x, game.cursor.y));
  const selectedPrism = boardPrisms(board).some(prism => prism.x === game.cursor.x && prism.y === game.cursor.y);
  const selectedEmitter = (board.emitters || [board.emitter]).find(emitter =>
    emitter.rotatable && emitter.x === game.cursor.x && emitter.y === game.cursor.y);
  const color = selectedPrism ? '#e9b5ff' : selectedEmitter ? '#ffda79' : selectedMirror ? '#8df4ff' : '#57849a';
  ctx.strokeStyle = color; ctx.lineWidth = 2; glow(color, selectedMirror || selectedPrism || selectedEmitter ? 10 : 0);
  const inset = 3, length = 11;
  for (const [cx, cy, dx, dy] of [[sx+inset,sy+inset,1,1],[sx+CELL-inset,sy+inset,-1,1],[sx+inset,sy+CELL-inset,1,-1],[sx+CELL-inset,sy+CELL-inset,-1,-1]]) {
    ctx.beginPath(); ctx.moveTo(cx, cy + dy * length); ctx.lineTo(cx, cy); ctx.lineTo(cx + dx * length, cy); ctx.stroke();
  }
  clearGlow(); ctx.lineWidth = 1;
  const message = boardMessage();
  if (message !== PARTIAL_TARGET_MESSAGE && message !== PARTIAL_MANY_TARGETS_MESSAGE) text(message, 54, 511, 9, '#83aabc');
}

function pollGamepad(now) {
  if (!navigator.getGamepads) return;
  const pad = Array.from(navigator.getGamepads()).find(Boolean);
  if (!pad) { gamepadButtons = []; return; }
  const pressed = i => Boolean(pad.buttons[i] && pad.buttons[i].pressed);
  const justPressed = i => pressed(i) && !gamepadButtons[i];
  if (justPressed(2)) {
    if (instructionsDialog.open) instructionsDialog.close();
    else openInstructions();
    gamepadButtons = pad.buttons.map(button => button.pressed);
    return;
  }
  if (mode === 'instructions') {
    gamepadButtons = pad.buttons.map(button => button.pressed);
    return;
  }
  if (justPressed(9)) { if (mode === 'playing' || mode === 'paused') togglePause(); else startOrResume(); }
  if (justPressed(8)) togglePause();
  if (justPressed(0)) rotateSelected();
  if (justPressed(1)) { if (mode === 'playing') fireLaser(); else startOrResume(); }
  if (now >= gamepadMoveAt) {
    const x = pressed(14) || pad.axes[0] < -.5 ? -1 : pressed(15) || pad.axes[0] > .5 ? 1 : 0;
    const y = pressed(12) || pad.axes[1] < -.5 ? -1 : pressed(13) || pad.axes[1] > .5 ? 1 : 0;
    if (x || y) { moveCursor(x, y); gamepadMoveAt = now + 150; }
  }
  gamepadButtons = pad.buttons.map(button => button.pressed);
}

function frame(now) {
  const dt = lastFrame ? (now - lastFrame) / 1000 : 0;
  lastFrame = now;
  pollGamepad(now); update(dt); drawHud(); drawBoard(now); updateLandscapeHud();
  requestAnimationFrame(frame);
}

document.addEventListener('pointerdown', unlockAudio, true);
document.addEventListener('touchend', unlockAudio, true);
document.addEventListener('keydown', unlockAudio, true);
document.addEventListener('click', event => {
  if (!successMessageVisible() || scoreInfo.contains(event.target)) return;
  event.preventDefault();
  event.stopPropagation();
  finishSuccessTransition();
  updateLandscapeHud();
}, true);
document.addEventListener('keydown', event => {
  const k = event.key.toLowerCase();
  if (instructionsDialog.open) {
    if (k === 'h' || k === 'escape') { event.preventDefault(); instructionsDialog.close(); }
    return;
  }
  if (mode === 'instructions') return;
  if ((k === ' ' || k === 'enter') && event.target !== scoreInfo && successMessageVisible()) {
    event.preventDefault();
    finishSuccessTransition();
    updateLandscapeHud();
    return;
  }
  if (mode === 'ready' && event.target === introDemo && k === ' ') {
    event.preventDefault();
    if (!event.repeat) registerHardSplashTap();
    return;
  }
  if ((event.target === helpButton || event.target === scoreInfo) && (k === ' ' || k === 'enter')) return;
  if (k === 'h') { event.preventDefault(); if (!event.repeat) openInstructions(); return; }
  if (['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d',' ','enter','p','r','escape'].includes(k)) event.preventDefault();
  if (event.repeat && !['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d'].includes(k)) return;
  if (k === 'arrowup' || k === 'w') moveCursor(0, -1);
  else if (k === 'arrowdown' || k === 's') moveCursor(0, 1);
  else if (k === 'arrowleft' || k === 'a') moveCursor(-1, 0);
  else if (k === 'arrowright' || k === 'd') moveCursor(1, 0);
  else if (k === ' ') rotateSelected();
  else if (k === 'enter') { if (mode === 'playing') fireLaser(); else startOrResume(); }
  else if (k === 'p' || k === 'escape') togglePause();
  else if (k === 'r') newGame(Boolean(game && game.isHard));
});

function openInstructions() {
  if (instructionsDialog.open || mode === 'instructions') return;
  modeBeforeInstructions = mode;
  instructionsDialog.showModal();
  mode = 'instructions';
}

helpButton.addEventListener('click', openInstructions);
document.getElementById('rotate-hint-close').addEventListener('click', () => {
  rotateHint.hidden = true;
});
document.getElementById('close-instructions').addEventListener('click', () => instructionsDialog.close());
instructionsDialog.addEventListener('close', () => {
  if (mode === 'instructions') mode = modeBeforeInstructions;
  modeBeforeInstructions = null;
  lastFrame = performance.now();
  canvas.focus({preventScroll: true});
});
function actionButtonPressed(action) {
  if (mode !== 'playing') {
    if (action === 'fire') startOrResume();
    return;
  }
  if (game.isHard) {
    if (action === 'fire') fireLaser();
    else rotateSelected();
    return;
  }
  const sequence = ['fire', 'rotate', 'fire', 'rotate'];
  cheatProgress = action === sequence[cheatProgress] ? cheatProgress + 1 : action === 'fire' ? 1 : 0;
  if (cheatProgress === sequence.length) {
    game.wave = 9;
    game.transition = 0;
    nextWave();
    return;
  }
  if (action === 'fire') fireLaser();
  else rotateSelected();
}

document.getElementById('rotate').addEventListener('click', () => actionButtonPressed('rotate'));
document.getElementById('fire').addEventListener('click', () => actionButtonPressed('fire'));
scoreInfo.addEventListener('click', () => {
  if (mode !== 'playing' || !game || game.transition <= 0 || game.transition > SUCCESS_MESSAGE_DURATION) return;
  game.scoreBreakdownOpen = !game.scoreBreakdownOpen;
  updateLandscapeHud();
});
startButton.addEventListener('click', () => {
  if (mode === 'ready' || (mode === 'briefing' && game.wave === 1)) requestPhoneFullscreen();
  startOrResume();
});
function registerHardSplashTap() {
  if (mode !== 'ready') return;
  hardSplashTaps++;
  if (hardSplashTaps === 6) newGame(true);
}
overlay.addEventListener('click', event => {
  if (!event.target.closest('button')) registerHardSplashTap();
});
document.getElementById('play-again').addEventListener('click', () => {
  if (game && game.isHard) { showOpening(); return; }
  fullscreenRequestedForRun = false;
  requestPhoneFullscreen();
  newGame();
  overlay.scrollIntoView({block: 'nearest'});
});
soundButton.addEventListener('click', () => {
  soundOn = !soundOn;
  soundButton.textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
  soundButton.title = '';
  soundButton.setAttribute('aria-label', 'Toggle sound');
  soundButton.setAttribute('aria-pressed', String(soundOn));
  if (soundOn) unlockAudio();
});
canvas.addEventListener('pointerdown', event => {
  if (mode !== 'playing' || game.transition > 0) return;
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) * canvas.width / rect.width - LEFT) / CELL);
  const y = Math.floor(((event.clientY - rect.top) * canvas.height / rect.height - TOP) / CELL);
  if (!inBounds(x, y)) return;
  if (game.cursor.x === x && game.cursor.y === y) rotateSelected();
  else { game.cursor.x = x; game.cursor.y = y; }
});
requestAnimationFrame(frame);

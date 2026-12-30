const SIZE = 5;
const MOVE_LIMIT = 18;

const playerBoard = document.querySelector("#playerBoard");
const targetBoard = document.querySelector("#targetBoard");
const echoRings = document.querySelector("#echoRings");
const moveCount = document.querySelector("#moveCount");
const matchPercent = document.querySelector("#matchPercent");
const streakCount = document.querySelector("#streakCount");
const undoButton = document.querySelector("#undoButton");
const newGameButton = document.querySelector("#newGameButton");
const newGameText = document.querySelector("#newGameText");
const hintText = document.querySelector("#hintText");
const toast = document.querySelector("#toast");
const celebration = document.querySelector("#celebration");

let player = makeGrid(false);
let target = makeGrid(false);
let history = [];
let moves = 0;
let mode = "daily";
let locked = false;
let soundEnabled = true;
let audioContext = null;

function makeGrid(value) {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(value));
}

function seedFromDate(date = new Date()) {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  let hash = 2166136261;
  for (const char of key) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  return function random() {
    let value = seed += 0x6D2B79F5;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleIndexes(random) {
  const indexes = Array.from({ length: SIZE * SIZE }, (_, index) => index);
  for (let i = indexes.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
  }
  return indexes;
}

function generatePuzzle(seed) {
  const random = mulberry32(seed);
  const solution = makeGrid(false);
  const puzzle = makeGrid(false);
  const shuffled = shuffleIndexes(random);
  const moveTotal = 7 + Math.floor(random() * 4);

  for (let i = 0; i < moveTotal; i++) {
    const index = shuffled[i];
    const row = Math.floor(index / SIZE);
    const col = index % SIZE;
    solution[row][col] = true;
    applyCross(puzzle, row, col);
  }
  return { target: puzzle, solution };
}

function applyCross(grid, row, col) {
  [[row,col], [row-1,col], [row+1,col], [row,col-1], [row,col+1]].forEach(([r,c]) => {
    if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) grid[r][c] = !grid[r][c];
  });
}

function buildBoards() {
  playerBoard.replaceChildren();
  targetBoard.replaceChildren();

  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      const playerCell = document.createElement("button");
      playerCell.type = "button";
      playerCell.className = "cell";
      playerCell.dataset.row = row;
      playerCell.dataset.col = col;
      playerCell.setAttribute("role", "gridcell");
      playerCell.setAttribute("aria-label", `Simpul baris ${row + 1}, kolom ${col + 1}`);
      playerCell.addEventListener("click", () => playMove(row, col));
      playerBoard.appendChild(playerCell);

      const targetCell = document.createElement("div");
      targetCell.className = "cell";
      targetBoard.appendChild(targetCell);
    }
  }
  render();
}

function render() {
  const playerCells = playerBoard.querySelectorAll(".cell");
  const targetCells = targetBoard.querySelectorAll(".cell");
  let matches = 0;

  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      const index = row * SIZE + col;
      playerCells[index].classList.toggle("on", player[row][col]);
      playerCells[index].setAttribute("aria-pressed", String(player[row][col]));
      targetCells[index].classList.toggle("on", target[row][col]);
      if (player[row][col] === target[row][col]) matches++;
    }
  }

  moveCount.textContent = `${moves} / ${MOVE_LIMIT}`;
  matchPercent.textContent = `${Math.round((matches / (SIZE * SIZE)) * 100)}%`;
  undoButton.disabled = history.length === 0 || locked;
  streakCount.textContent = getStreak();
}

function playMove(row, col) {
  if (locked) return;
  if (moves >= MOVE_LIMIT) {
    showToast("Langkah habis — coba urungkan");
    return;
  }

  history.push(player.map(line => [...line]));
  applyCross(player, row, col);
  moves++;
  pulseEcho(row, col);
  playTone(180 + row * 34 + col * 11);

  if (navigator.vibrate) navigator.vibrate(18);
  render();
  checkState();
}

function pulseEcho(row, col) {
  const boardRect = playerBoard.getBoundingClientRect();
  const boardWrapRect = echoRings.getBoundingClientRect();
  const cellSize = boardRect.width / SIZE;
  const gapApprox = boardRect.width * 0.01;
  const x = boardRect.left - boardWrapRect.left + cellSize * (col + .5) + gapApprox * col;
  const y = boardRect.top - boardWrapRect.top + cellSize * (row + .5) + gapApprox * row;

  const ring = document.createElement("span");
  ring.className = "echo-ring";
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  echoRings.appendChild(ring);
  ring.addEventListener("animationend", () => ring.remove());

  [[row,col], [row-1,col], [row+1,col], [row,col-1], [row,col+1]].forEach(([r,c], index) => {
    if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
      setTimeout(() => {
        const cell = playerBoard.querySelector(`[data-row="${r}"][data-col="${c}"]`);
        if (cell) {
          cell.classList.remove("echo");
          void cell.offsetWidth;
          cell.classList.add("echo");
          setTimeout(() => cell.classList.remove("echo"), 560);
        }
      }, index * 22);
    }
  });
}

function checkState() {
  const solved = player.every((line, row) => line.every((value, col) => value === target[row][col]));
  if (solved) {
    locked = true;
    hintText.textContent = "Pola sempurna — gema telah menemukan jalannya.";
    newGameText.textContent = "Main lagi";
    saveWin();
    celebrate();
    playWinTone();
    showToast(`Selesai dalam ${moves} langkah`);
  } else if (moves >= MOVE_LIMIT) {
    locked = true;
    hintText.textContent = "Gema kehilangan jejak. Urungkan atau mulai ulang.";
    showToast("Belum cocok — coba lagi");
  } else {
    hintText.textContent = moves < 3 ? "Sentuh satu simpul untuk menenunnya." : "Ikuti gema dan cocokkan bentuk pink.";
  }
}

undoButton.addEventListener("click", () => {
  if (locked || history.length === 0) return;
  player = history.pop();
  moves--;
  hintText.textContent = "Langkah terakhir dilepas.";
  render();
  playTone(140);
});

newGameButton.addEventListener("click", () => startPractice());

function startDaily() {
  mode = "daily";
  const seed = seedFromDate();
  const puzzle = generatePuzzle(seed);
  target = puzzle.target;
  resetGame("TANTANGAN HARIAN");
  document.querySelector("#dailyStatus").textContent = isDailyComplete() ? "Tantangan selesai hari ini" : "Tantangan baru tersedia";
  document.querySelector("#modeLabel").textContent = "TANTANGAN HARIAN";
  document.querySelector("#challengeTitle").textContent = "Salin pola cahaya";
  newGameText.textContent = "Tantangan baru";
  document.querySelector("#gameView").classList.remove("hidden");
  document.querySelector("#menuView").classList.add("hidden");
  if (!localStorage.getItem("echo-loom-seen-help")) {
    setTimeout(() => document.querySelector("#helpModal").showModal(), 450);
  }
}

function startPractice() {
  mode = "practice";
  const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const puzzle = generatePuzzle(seed);
  target = puzzle.target;
  resetGame("MODE LATIHAN");
  document.querySelector("#modeLabel").textContent = "MODE LATIHAN";
  document.querySelector("#challengeTitle").textContent = "Tenun pola acak";
  newGameText.textContent = "Pola baru";
  document.querySelector("#gameView").classList.remove("hidden");
  document.querySelector("#menuView").classList.add("hidden");
}

function resetGame(label) {
  player = makeGrid(false);
  history = [];
  moves = 0;
  locked = false;
  hintText.textContent = "Sentuh satu simpul untuk menenunnya.";
  buildBoards();
  render();
  void label;
}

function getStreak() {
  return Number(localStorage.getItem("echo-loom-streak") || 0);
}

function isDailyComplete() {
  const today = new Date().toISOString().slice(0,10);
  return localStorage.getItem("echo-loom-last-win") === today;
}

function saveWin() {
  const today = new Date().toISOString().slice(0,10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0,10);
  const lastWin = localStorage.getItem("echo-loom-last-win");
  let streak = getStreak();

  if (lastWin !== today) {
    streak = lastWin === yesterday ? streak + 1 : 1;
    localStorage.setItem("echo-loom-last-win", today);
    localStorage.setItem("echo-loom-streak", String(streak));
  }
  render();
  localStorage.setItem(`echo-loom-${today}`, JSON.stringify({ moves, won: true }));
}

function celebrate() {
  const colors = ["#c7ff6b", "#66d9da", "#f78dba", "#ffad66"];
  for (let i = 0; i < 38; i++) {
    const particle = document.createElement("i");
    particle.className = "particle";
    particle.style.left = `${Math.random() * 100}%`;
    particle.style.top = `${-10 - Math.random() * 40}px`;
    particle.style.background = colors[i % colors.length];
    particle.style.animationDelay = `${Math.random() * .45}s`;
    particle.style.animationDuration = `${1.2 + Math.random() * 1}s`;
    particle.style.transform = `rotate(${Math.random() * 180}deg)`;
    celebration.appendChild(particle);
    particle.addEventListener("animationend", () => particle.remove());
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function ensureAudio() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioContext.state === "suspended") audioContext.resume();
}

function playTone(frequency) {
  if (!soundEnabled) return;
  ensureAudio();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(.018, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .12);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + .12);
}

function playWinTone() {
  if (!soundEnabled) return;
  [220, 277, 330, 440].forEach((frequency, index) => {
    setTimeout(() => playTone(frequency), index * 90);
  });
}

document.querySelector("#dailyButton").addEventListener("click", startDaily);
document.querySelector("#practiceButton").addEventListener("click", startPractice);
document.querySelector("#homeButton").addEventListener("click", () => {
  document.querySelector("#gameView").classList.add("hidden");
  document.querySelector("#menuView").classList.remove("hidden");
});

document.querySelector("#helpButton").addEventListener("click", () => document.querySelector("#helpModal").showModal());
document.querySelector("#closeHelp").addEventListener("click", () => document.querySelector("#helpModal").close());
document.querySelector("#gotItButton").addEventListener("click", () => {
  localStorage.setItem("echo-loom-seen-help", "true");
  document.querySelector("#helpModal").close();
});

document.querySelector("#soundButton").addEventListener("click", event => {
  soundEnabled = !soundEnabled;
  event.currentTarget.classList.toggle("muted", !soundEnabled);
  event.currentTarget.setAttribute("aria-label", soundEnabled ? "Matikan suara" : "Nyalakan suara");
  if (soundEnabled) playTone(260);
});

document.addEventListener("keydown", event => {
  if (event.key.toLowerCase() === "z" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    undoButton.click();
  }
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

startPractice();

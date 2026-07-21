// ═══════════════════════════════════════════
//  storage.js — toda leitura/escrita no localStorage
// ═══════════════════════════════════════════

const KEYS = {
  GAME:    'stop_game',
  SESSION: 'stop_session',
};

// ── Estrutura padrão do jogo ──────────────────────────────────
function defaultGame() {
  return {
    config: {
      categories: ['Nome','Animal','Fruta','País','Objeto','Cor'],
      letters:    ['A','B','C','D','E','F','G','H','I','J','L','M','N','O','P','R','S','T','V'],
      adminPin:   '1234',
    },
    players: {},        // { [pin]: { name, pin, totalPoints } }
    online:  {},        // { [pin]: timestamp }  — heartbeat
    round: {
      num:      0,
      letter:   null,
      phase:    'idle',  // idle | playing | stopped | scoring
      stoppedBy: null,
      answers:  {},      // { [pin]: { [category]: string } }
      scores:   {},      // { [pin]: { [category]: number } }
      usedLetters: [],
    },
  };
}

// ── Carregar / salvar ────────────────────────────────────────
function loadGame() {
  try {
    const raw = localStorage.getItem(KEYS.GAME);
    if (!raw) return defaultGame();
    const g = JSON.parse(raw);
    // garantir campos que podem faltar em versões antigas
    if (!g.online)           g.online = {};
    if (!g.round.usedLetters) g.round.usedLetters = [];
    return g;
  } catch { return defaultGame(); }
}

function saveGame(g) {
  localStorage.setItem(KEYS.GAME, JSON.stringify(g));
}

// ── Sessão local (quem está logado NESTE navegador) ──────────
function loadSession() {
  try { return JSON.parse(localStorage.getItem(KEYS.SESSION)) || null; }
  catch { return null; }
}

function saveSession(data) {
  localStorage.setItem(KEYS.SESSION, JSON.stringify(data));
}

function clearSession() {
  localStorage.removeItem(KEYS.SESSION);
}

// ── Jogadores ────────────────────────────────────────────────
function getPlayer(pin) {
  return loadGame().players[pin] || null;
}

function upsertPlayer(pin, name) {
  const g = loadGame();
  if (!g.players[pin]) {
    if (Object.keys(g.players).length >= 25)
      throw new Error('Limite de 25 jogadores atingido.');
    g.players[pin] = { name, pin, totalPoints: 0 };
  }
  // atualiza online
  g.online[pin] = Date.now();
  saveGame(g);
  return g.players[pin];
}

function heartbeat(pin) {
  const g = loadGame();
  g.online[pin] = Date.now();
  saveGame(g);
}

function isOnline(pin, g) {
  const ts = (g || loadGame()).online[pin];
  return ts && (Date.now() - ts) < 10000; // 10s
}

// ── Respostas de uma rodada ──────────────────────────────────
function saveAnswer(pin, category, value) {
  const g = loadGame();
  if (!g.round.answers[pin]) g.round.answers[pin] = {};
  g.round.answers[pin][category] = value;
  saveGame(g);
}

function getMyAnswers(pin) {
  const g = loadGame();
  return g.round.answers[pin] || {};
}

// ── Pontuação de uma rodada ──────────────────────────────────
function saveScore(pin, category, points) {
  const g = loadGame();
  if (!g.round.scores[pin]) g.round.scores[pin] = {};
  g.round.scores[pin][category] = points;
  // recalcula total da rodada e acumula
  const roundTotal = Object.values(g.round.scores[pin]).reduce((a,b) => a+b, 0);
  // guardamos roundTotal temporariamente para exibição; totalPoints acumulado no encerramento
  saveGame(g);
}

// ── Acumular pontos ao fechar rodada ─────────────────────────
function commitRoundScores(g) {
  for (const pin in g.round.scores) {
    if (!g.players[pin]) continue;
    const sum = Object.values(g.round.scores[pin]).reduce((a,b) => a+b, 0);
    g.players[pin].totalPoints = (g.players[pin].totalPoints || 0) + sum;
  }
}

// ── Reset total ──────────────────────────────────────────────
function resetAll() {
  localStorage.removeItem(KEYS.GAME);
  clearSession();
}

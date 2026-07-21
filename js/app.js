// ═══════════════════════════════════════════
//  app.js — entrada, navegação e eventos
// ═══════════════════════════════════════════

const ADMIN_PIN = '1234'; // PIN padrão do professor — mude aqui se quiser

// ── Utilitários de tela ──────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

let _toastTimer = null;
function showToast(msg, duration = 3000) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), duration);
}

// ═══════════════════════════════════════════
//  LOBBY — entrar no jogo
// ═══════════════════════════════════════════
function enterGame() {
  const name = document.getElementById('lobby-name').value.trim();
  const pin  = document.getElementById('lobby-pin').value.trim();

  if (!name) return showToast('⚠️ Digite seu nome.');
  if (!/^\d{4}$/.test(pin)) return showToast('⚠️ O PIN deve ter 4 dígitos numéricos.');

  // verificar se PIN já está em uso por outro nome
  const g = loadGame();
  const existing = g.players[pin];
  if (existing && existing.name !== name) {
    return showToast(`⚠️ PIN já usado por ${existing.name}. Escolha outro PIN.`);
  }

  try {
    upsertPlayer(pin, name);
  } catch (e) {
    return showToast('⚠️ ' + e.message);
  }

  _currentSession = { pin, name, isAdmin: false };
  saveSession(_currentSession);

  const gFresh = loadGame();
  const phase  = gFresh.round.phase;

  if (phase === 'playing') {
    startGameScreen(pin, gFresh);
  } else if (phase === 'stopped' || phase === 'scoring') {
    showResultScreen(pin, gFresh);
  } else {
    showWaiting(pin, gFresh, false);
  }

  startPolling(pin, false);
}

// ═══════════════════════════════════════════
//  STOP — chamado pelo botão na tela de jogo
// ═══════════════════════════════════════════
// (função pressStop está em game.js)

// ═══════════════════════════════════════════
//  ADMIN
// ═══════════════════════════════════════════
function goAdmin() {
  document.getElementById('modal-admin').style.display = 'flex';
  document.getElementById('admin-pin-input').value = '';
  setTimeout(() => document.getElementById('admin-pin-input').focus(), 100);
}

function closeAdminModal() {
  document.getElementById('modal-admin').style.display = 'none';
}

function confirmAdminPin() {
  const pin = document.getElementById('admin-pin-input').value.trim();
  if (pin !== ADMIN_PIN) return showToast('❌ PIN incorreto.');

  closeAdminModal();
  _currentSession = { pin: '__admin__', name: 'Professor', isAdmin: true };
  saveSession(_currentSession);

  const g = loadGame();
  showScreen('screen-admin');
  refreshAdminUI(g);
  startPolling(null, true);
}

// ── Atalho Enter no modal de admin ──────────────────────────
document.getElementById('admin-pin-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') confirmAdminPin();
});

// ── Atalho Enter no lobby ────────────────────────────────────
document.getElementById('lobby-pin').addEventListener('keydown', e => {
  if (e.key === 'Enter') enterGame();
});
document.getElementById('lobby-name').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('lobby-pin').focus();
});

// ═══════════════════════════════════════════
//  LOGOUT
// ═══════════════════════════════════════════
function logout() {
  stopPolling();
  _currentSession = null;
  clearSession();
  showScreen('screen-lobby');
  document.getElementById('lobby-name').value = '';
  document.getElementById('lobby-pin').value  = '';
}

// ═══════════════════════════════════════════
//  INICIALIZAÇÃO — retomar sessão ao recarregar
// ═══════════════════════════════════════════
(function init() {
  const session = loadSession();
  if (!session) return; // mostra lobby normalmente

  _currentSession = session;

  if (session.isAdmin) {
    const g = loadGame();
    showScreen('screen-admin');
    refreshAdminUI(g);
    startPolling(null, true);
    return;
  }

  const { pin, name } = session;
  const g = loadGame();

  // garantir que o jogador ainda existe (pode ter sido resetado)
  if (!g.players[pin]) {
    clearSession();
    return;
  }

  heartbeat(pin);

  const phase = g.round.phase;
  if (phase === 'playing') {
    startGameScreen(pin, g);
  } else if (phase === 'stopped' || phase === 'scoring') {
    showResultScreen(pin, g);
  } else {
    showWaiting(pin, g, false);
  }

  startPolling(pin, false);
})();

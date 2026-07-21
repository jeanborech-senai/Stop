// ═══════════════════════════════════════════
//  game.js — lógica de rodada e polled-sync
// ═══════════════════════════════════════════

let _pollInterval   = null;
let _heartbeatTimer = null;
let _currentSession = null; // { pin, name, isAdmin }
let _lastPhase      = null;

// ── Iniciar polling ──────────────────────────────────────────
function startPolling(pin, isAdmin) {
  stopPolling();
  _pollInterval = setInterval(() => {
    if (isAdmin) {
      pollAdmin();
    } else {
      pollPlayer(pin);
      heartbeat(pin);
    }
  }, 1500);
}

function stopPolling() {
  if (_pollInterval)   clearInterval(_pollInterval);
  if (_heartbeatTimer) clearInterval(_heartbeatTimer);
  _pollInterval = _heartbeatTimer = null;
  _lastPhase = null;
}

// ── Polling do lado do jogador ───────────────────────────────
function pollPlayer(pin) {
  const g = loadGame();
  const phase = g.round.phase;

  if (phase === _lastPhase) return; // nada mudou
  _lastPhase = phase;

  if (phase === 'idle') {
    showWaiting(pin, g, false);
  } else if (phase === 'playing') {
    // só entra na tela de jogo se não estiver lá já
    if (!document.getElementById('screen-game').classList.contains('active')) {
      startGameScreen(pin, g);
    }
  } else if (phase === 'stopped' || phase === 'scoring') {
    showResultScreen(pin, g);
  }
}

// ── Polling do admin ─────────────────────────────────────────
function pollAdmin() {
  const g = loadGame();
  refreshAdminUI(g);
}

// ═══════════════════════════════════════════
//  TELA DE JOGO — montar categorias
// ═══════════════════════════════════════════
function startGameScreen(pin, g) {
  showScreen('screen-game');

  const { letter, num } = g.round;
  const cats = g.config.categories;

  document.getElementById('game-round-tag').textContent   = `Rodada ${num}`;
  document.getElementById('game-letter-badge').textContent = letter;
  document.getElementById('game-player-name').textContent  = g.players[pin]?.name || pin;

  const grid = document.getElementById('categories-grid');
  grid.innerHTML = '';

  const saved = g.round.answers[pin] || {};

  cats.forEach(cat => {
    const card = document.createElement('div');
    card.className = 'category-card' + (saved[cat] ? ' filled' : '');
    card.innerHTML = `
      <div class="category-name">${cat}</div>
      <input class="category-input" type="text"
        data-cat="${cat}"
        placeholder="${letter}…"
        maxlength="40"
        value="${(saved[cat] || '').replace(/"/g,'&quot;')}"
        autocomplete="off" />
    `;
    grid.appendChild(card);

    const inp = card.querySelector('.category-input');
    inp.addEventListener('input', () => onCategoryInput(inp, pin, cats));
  });

  checkStopReady(pin, cats);
}

function onCategoryInput(inp, pin, cats) {
  const cat   = inp.dataset.cat;
  const value = inp.value.trim();

  // salvar no storage
  saveAnswer(pin, cat, value);

  // feedback visual
  inp.closest('.category-card').classList.toggle('filled', value.length > 0);

  // verificar se pode liberar STOP
  checkStopReady(pin, cats);
}

function checkStopReady(pin, cats) {
  const answers = getMyAnswers(pin);
  const allFilled = cats.every(c => (answers[c] || '').trim().length > 0);
  const btn  = document.getElementById('btn-stop');
  const hint = document.getElementById('stop-hint');
  btn.disabled = !allFilled;
  hint.textContent = allFilled
    ? 'Tudo preenchido! Aperte STOP para encerrar a rodada.'
    : 'Preencha todas as categorias para liberar o STOP';
}

// ═══════════════════════════════════════════
//  PRESSIONAR STOP
// ═══════════════════════════════════════════
function pressStop() {
  const pin = _currentSession?.pin;
  if (!pin) return;

  const g = loadGame();
  if (g.round.phase !== 'playing') return;

  // desabilitar inputs e botão imediatamente
  document.querySelectorAll('.category-input').forEach(i => i.disabled = true);
  document.getElementById('btn-stop').disabled = true;
  document.getElementById('stop-hint').textContent = '🛑 STOP enviado! Aguarde…';

  // registrar no storage
  g.round.phase     = 'stopped';
  g.round.stoppedBy = pin;
  saveGame(g);

  showToast(`🛑 STOP! Rodada encerrada por ${g.players[pin]?.name || pin}`);
}

// ═══════════════════════════════════════════
//  TELA DE RESULTADO — correção manual
// ═══════════════════════════════════════════
function showResultScreen(pin, g) {
  showScreen('screen-result');

  const { num, letter, stoppedBy, answers, scores } = g.round;
  const cats   = g.config.categories;
  const myName = g.players[pin]?.name || pin;
  const stopper = stoppedBy ? (g.players[stoppedBy]?.name || stoppedBy) : 'Professor';

  document.getElementById('result-round-title').textContent   = `Rodada ${num} — Letra ${letter}`;
  document.getElementById('result-stopped-by').textContent    = `Encerrada por: ${stopper}`;

  const content = document.getElementById('result-content');
  content.innerHTML = '';

  // Para cada categoria, montar tabela com respostas de todos
  cats.forEach(cat => {
    const block = document.createElement('div');
    block.className = 'result-category-block';

    let rows = '';
    // coletar jogadores que participaram
    const allPins = Object.keys(g.players);

    allPins.forEach(p => {
      const ans   = (answers[p]?.[cat] || '').trim();
      const saved = scores[p]?.[cat];
      const isMe  = p === pin;
      const pName = g.players[p]?.name || p;

      // único ID por resposta
      const radioName = `score_${p}_${cat.replace(/\s/g,'_')}`;
      const checked10 = saved === 10  ? 'checked' : '';
      const checked5  = saved === 5   ? 'checked' : '';
      const checked0  = saved === 0   ? 'checked' : '';

      rows += `
        <tr class="${isMe ? 'my-row' : ''}">
          <td><span class="answer-text ${ans ? '' : 'empty'}">${ans || '—'}</span>${isMe ? ' <small style="color:var(--gold);font-size:.7rem">você</small>' : ''}</td>
          <td style="color:var(--muted);font-size:.82rem;white-space:nowrap">${pName}</td>
          <td>
            <div class="score-options">
              <input type="radio" class="score-radio s10" name="${radioName}" id="${radioName}_10" value="10" ${checked10}
                onchange="onScoreChange('${p}','${cat}',10)">
              <label class="score-label" for="${radioName}_10">10 pts</label>

              <input type="radio" class="score-radio s5" name="${radioName}" id="${radioName}_5" value="5" ${checked5}
                onchange="onScoreChange('${p}','${cat}',5)">
              <label class="score-label" for="${radioName}_5">5 pts</label>

              <input type="radio" class="score-radio s0" name="${radioName}" id="${radioName}_0" value="0" ${checked0}
                onchange="onScoreChange('${p}','${cat}',0)">
              <label class="score-label" for="${radioName}_0">0 pts</label>
            </div>
          </td>
        </tr>`;
    });

    block.innerHTML = `
      <div class="result-category-header">📂 ${cat}</div>
      <table class="result-answers-table">
        <thead>
          <tr>
            <th>Resposta</th>
            <th>Jogador</th>
            <th>Pontuação</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`;
    content.appendChild(block);
  });

  updateScoreSummary(pin, g);
}

function onScoreChange(pin, category, points) {
  saveScore(pin, category, points);
  // atualiza resumo da pontuação
  const g = loadGame();
  const myPin = _currentSession?.pin;
  if (myPin) updateScoreSummary(myPin, g);
}

function updateScoreSummary(pin, g) {
  const summary = document.getElementById('score-summary');
  if (!summary) return;

  const allPins = Object.keys(g.players);
  let html = '';
  allPins.forEach(p => {
    const sc = g.round.scores[p] || {};
    const total = Object.values(sc).reduce((a,b) => a+b, 0);
    const name  = g.players[p]?.name || p;
    const isMe  = p === pin;
    html += `<div class="score-chip">${isMe ? '⭐ ' : ''}${name}<span>${total} pts</span></div>`;
  });
  summary.innerHTML = html;
}

// ═══════════════════════════════════════════
//  TELA AGUARDANDO
// ═══════════════════════════════════════════
function showWaiting(pin, g, showRound) {
  showScreen('screen-waiting');
  const player = g.players[pin];
  const initial = (player?.name || '?')[0].toUpperCase();
  document.getElementById('waiting-avatar').textContent = initial;
  document.getElementById('waiting-name').textContent   = player?.name || pin;

  const statusBox  = document.getElementById('waiting-status');
  const roundInfo  = document.getElementById('round-info');
  const scorebox   = document.getElementById('waiting-scorebox');

  if (g.round.phase === 'idle' && g.round.num === 0) {
    statusBox.style.display = 'flex';
    roundInfo.style.display = 'none';
  } else {
    statusBox.style.display = 'none';
    roundInfo.style.display = 'flex';
    document.getElementById('round-pill').textContent    = `Rodada ${g.round.num} encerrada`;
    document.getElementById('waiting-letter').textContent = g.round.letter || '';
  }

  // Placar acumulado
  const sorted = Object.values(g.players).sort((a,b) => b.totalPoints - a.totalPoints);
  if (sorted.length > 0) {
    scorebox.innerHTML = '<h4>🏆 Placar</h4>' +
      sorted.map(p => `<div class="score-row"><span>${p.name}</span><span class="pts">${p.totalPoints} pts</span></div>`).join('');
    scorebox.style.display = 'block';
  } else {
    scorebox.style.display = 'none';
  }
}

// ═══════════════════════════════════════════
//  ADMIN UI
// ═══════════════════════════════════════════
function refreshAdminUI(g) {
  const { round, players, config } = g;

  document.getElementById('admin-round-num').textContent    = round.num || '—';
  document.getElementById('admin-letter-now').textContent   = round.letter || '—';
  document.getElementById('admin-players-count').textContent = Object.keys(players).length;

  // botões
  const btnStart = document.getElementById('btn-start-round');
  const btnEnd   = document.getElementById('btn-end-round');
  const isPlaying = round.phase === 'playing' || round.phase === 'stopped';

  btnStart.disabled = isPlaying;
  btnEnd.disabled   = !isPlaying;
  btnEnd.classList.toggle('active-end', isPlaying);

  // alerta de stop
  const alert = document.getElementById('admin-stop-alert');
  if (round.phase === 'stopped' && round.stoppedBy) {
    alert.style.display = 'block';
    document.getElementById('admin-stop-who').textContent = players[round.stoppedBy]?.name || round.stoppedBy;
  } else {
    alert.style.display = 'none';
  }

  // lista de jogadores
  const list = document.getElementById('admin-players-list');
  const pins = Object.keys(players);
  if (pins.length === 0) {
    list.innerHTML = '<p style="color:var(--muted);font-size:.85rem">Nenhum jogador cadastrado ainda.</p>';
  } else {
    list.innerHTML = pins.map((p, i) => {
      const pl   = players[p];
      const on   = isOnline(p, g);
      return `<div class="player-row">
        <div class="p-num">${i+1}</div>
        <div class="p-name">${pl.name}</div>
        <div class="p-pts">${pl.totalPoints} pts</div>
        <div class="p-badge ${on ? 'online' : 'offline'}">${on ? 'online' : 'offline'}</div>
      </div>`;
    }).join('');
  }

  // placar
  const sb = document.getElementById('admin-scoreboard');
  const sorted = Object.values(players).sort((a,b) => b.totalPoints - a.totalPoints);
  const medals = ['gold','silver','bronze'];
  if (sorted.length === 0) {
    sb.innerHTML = '<p style="color:var(--muted);font-size:.85rem">Nenhum ponto marcado ainda.</p>';
  } else {
    sb.innerHTML = sorted.map((p, i) => `
      <div class="sb-row">
        <div class="sb-pos ${medals[i] || ''}">${i+1}º</div>
        <div class="sb-name">${p.name}</div>
        <div class="sb-pts">${p.totalPoints}</div>
      </div>`).join('');
  }

  // config atual
  document.getElementById('admin-categories').value = config.categories.join('\n');
  document.getElementById('admin-letters').value    = config.letters.join(' ');
}

// ── Admin: salvar config ─────────────────────────────────────
function adminSaveConfig() {
  const g    = loadGame();
  const cats = document.getElementById('admin-categories').value
    .split('\n').map(s => s.trim()).filter(Boolean);
  const letters = document.getElementById('admin-letters').value
    .toUpperCase().split(/[\s,]+/).filter(Boolean);

  if (cats.length === 0) return showToast('⚠️ Adicione ao menos uma categoria.');
  if (letters.length === 0) return showToast('⚠️ Adicione ao menos uma letra.');

  g.config.categories = cats;
  g.config.letters    = letters;
  saveGame(g);
  showToast('✅ Configuração salva!');
}

// ── Admin: iniciar rodada ────────────────────────────────────
function adminStartRound() {
  const g = loadGame();
  const available = g.config.letters.filter(l => !g.round.usedLetters.includes(l));

  if (available.length === 0) {
    // todas usadas — reiniciar pool
    g.round.usedLetters = [];
    available.push(...g.config.letters);
  }

  const letter = available[Math.floor(Math.random() * available.length)];
  g.round.usedLetters.push(letter);

  g.round.num++;
  g.round.letter    = letter;
  g.round.phase     = 'playing';
  g.round.stoppedBy = null;
  g.round.answers   = {};
  g.round.scores    = {};

  saveGame(g);
  showToast(`▶ Rodada ${g.round.num} iniciada — letra ${letter}`);
  refreshAdminUI(g);
}

// ── Admin: encerrar rodada ───────────────────────────────────
function adminEndRound() {
  const g = loadGame();
  if (g.round.phase === 'idle') return;

  // acumular pontos antes de fechar
  commitRoundScores(g);
  g.round.phase = 'idle';
  saveGame(g);
  showToast('⏹ Rodada encerrada. Pontos acumulados.');
  refreshAdminUI(g);
}

// ── Admin: reset total ───────────────────────────────────────
function adminResetAll() {
  if (!confirm('Isso vai apagar TODOS os dados do jogo. Tem certeza?')) return;
  resetAll();
  showToast('🗑️ Jogo resetado!');
  showScreen('screen-lobby');
  stopPolling();
}

// ============================================================
//  Maja Chess — app.js (PWA / Offline Version)
// ============================================================

let board = null;
const game = new Chess();
let redoStack = [];
let moveHistory = []; // { fen_before, uci, san, side }

// Mode: 'free' | 'bot'
let currentMode = 'free';
let botColor = 'b';
let playerColor = 'w';
let botElo = 1200;
let botGameActive = false;
let botThinking = false;

const $thought = $('#thought');

// ============================================================
//  Engine Init
// ============================================================

$thought.text('Initializing Maja Engine (Offline Mode)...');
window.MajaEngine.init().then(() => {
    $thought.text('Maja Engine Ready. Welcome to Maja Chess!');
    updateEvalBar();
});

// ============================================================
//  Elo Sliders
// ============================================================

const $eloRange = $('#eloRange');
const $eloDisplay = $('#eloDisplay');
const $botEloRange = $('#botEloRange');
const $botEloDisplay = $('#botEloDisplay');

function getElo() { return parseInt($eloRange.val(), 10); }
function getBotElo() { return parseInt($botEloRange.val(), 10); }

$eloRange.on('input', () => $eloDisplay.text($eloRange.val()));
$botEloRange.on('input', () => $botEloDisplay.text($botEloRange.val()));

// ============================================================
//  Mode Tabs
// ============================================================

$('#tabFree').on('click', () => switchMode('free'));
$('#tabBot').on('click', () => switchMode('bot'));

function switchMode(mode) {
    currentMode = mode;
    $('#tabFree').toggleClass('active', mode === 'free');
    $('#tabBot').toggleClass('active', mode === 'bot');
    $('#freeModePanel').toggle(mode === 'free');
    $('#botModePanel').toggle(mode === 'bot');
    resetBoard();
}

// ============================================================
//  Highlight helpers
// ============================================================

function removeHighlights() {
    $('#board .square-55d63').removeClass('hl-last hl-suggest hl-analysis');
}
function removeSuggestion() {
    $('#board .square-55d63').removeClass('hl-suggest');
}
function highlightMove(move) {
    if (!move) return;
    removeHighlights();
    $(`#board .square-${move.from}`).addClass('hl-last');
    $(`#board .square-${move.to}`).addClass('hl-last');
}
function highlightSuggestion(from, to) {
    removeSuggestion();
    $(`#board .square-${from}`).addClass('hl-suggest');
    $(`#board .square-${to}`).addClass('hl-suggest');
}
function highlightAnalysis(from, to) {
    $('#board .square-55d63').removeClass('hl-analysis hl-last');
    $(`#board .square-${from}`).addClass('hl-analysis');
    $(`#board .square-${to}`).addClass('hl-analysis');
}

// ============================================================
//  Player status badges
// ============================================================

function updatePlayerBadges() {
    if (game.game_over()) {
        $('#whiteTurn').attr('class', 'p-turn wait').text('—');
        $('#blackTurn').attr('class', 'p-turn wait').text('—');
        return;
    }
    if (game.turn() === 'w') {
        $('#whiteTurn').attr('class', 'p-turn active').text('To Move');
        $('#blackTurn').attr('class', 'p-turn wait').text('Waiting');
    } else {
        $('#blackTurn').attr('class', 'p-turn active').text('To Move');
        $('#whiteTurn').attr('class', 'p-turn wait').text('Waiting');
    }
}

// ============================================================
//  Classification
// ============================================================

const classColor = {
    Best: '#c0be4d',
    Excellent: '#81b64c',
    Good: '#81b64c',
    Inaccuracy: '#c0894d',
    Mistake: '#c05d5d',
    Blunder: '#e05050',
};

const classIcon = { Best: '★', Excellent: '✓', Good: '≈', Inaccuracy: '?', Mistake: '!', Blunder: '??' };

let analysisData = {};

// ============================================================
//  Move List
// ============================================================

function updateMoveList() {
    const history = game.history({ verbose: true });
    if (history.length === 0) {
        $('#moveList').html('<div style="color:var(--text3); font-size:12px; padding:4px 0;">No moves yet</div>');
        return;
    }

    let html = '';
    for (let i = 0; i < history.length; i += 2) {
        const w = history[i];
        const b = history[i + 1];
        const num = i / 2 + 1;

        const wA = analysisData[i];
        const bA = analysisData[i + 1];

        const wBadge = wA
            ? `<span class="mv-badge" style="background:${classColor[wA.class]}22; color:${classColor[wA.class]}">${classIcon[wA.class]}</span>`
            : '';
        const bBadge = bA
            ? `<span class="mv-badge" style="background:${classColor[bA.class]}22; color:${classColor[bA.class]}">${classIcon[bA.class]}</span>`
            : '';

        html += `<div class="mv-row">
            <span class="mv-num">${num}.</span>
            <span class="mv-w${wA ? ' analysed' : ''}" data-ply="${i}">${w.san} ${wBadge}</span>
            ${b ? `<span class="mv-b${bA ? ' analysed' : ''}" data-ply="${i + 1}">${b.san} ${bBadge}</span>` : '<span class="mv-b"></span>'}
        </div>`;
    }

    $('#moveList').html(html);
    const el = document.getElementById('moveList');
    if (el) el.scrollTop = el.scrollHeight;

    $('#moveList .mv-w, #moveList .mv-b').on('click', function () {
        const ply = parseInt($(this).data('ply'));
        const h = game.history({ verbose: true });
        if (h[ply]) {
            if (analysisData[ply]) {
                highlightAnalysis(h[ply].from, h[ply].to);
            } else {
                highlightMove(h[ply]);
            }
        }
    });
}

function checkGameOver() {
    if (!game.game_over()) return false;

    let resultText = '';
    let subText = '';

    if (game.in_checkmate()) {
        const winner = game.turn() === 'w' ? 'Black' : 'White';
        resultText = `${winner} wins!`;
        subText = 'by Checkmate';
    } else if (game.in_draw()) {
        resultText = '½ - ½ Draw';
        if (game.in_stalemate()) subText = 'Stalemate';
        else if (game.in_threefold_repetition()) subText = 'Threefold Repetition';
        else if (game.insufficient_material()) subText = 'Insufficient Material';
        else subText = '50-move rule';
    }

    $('#gameResult').text(resultText);
    $('#gameSub').text(subText);
    $('#gameoverBar').show();
    $('#analysisPanel').show();
    return true;
}

function updateStatus() {
    const turn = game.turn() === 'b' ? 'Black' : 'White';
    let status = '';
    if (game.in_checkmate()) status = `Checkmate!`;
    else if (game.in_draw()) status = `Draw`;
    else {
        status = `${turn} to move`;
        if (game.in_check()) status += ' · Check!';
    }
    $('#status').text(status);
    updatePlayerBadges();
    updateMoveList();
}

// ============================================================
//  Eval bar (Offline)
// ============================================================

async function updateEvalBar() {
    if (game.game_over()) return;
    try {
        const evals = await window.MajaEngine.oracle.evaluate(game.fen(), 12, 1);
        if (evals && evals[0]) {
            const cp = evals[0].scoreCp;
            const capped = Math.max(-600, Math.min(600, cp));
            const blackPct = 50 - (capped / 600) * 40;
            $('#evalBarBl').css('height', blackPct.toFixed(1) + '%');
            const disp = (Math.abs(cp) / 100).toFixed(1);
            if (cp >= 0) { $('#evalTop').text(`+${disp}`); $('#evalBot').text(''); }
            else { $('#evalTop').text(''); $('#evalBot').text(`-${disp}`); }
        }
    } catch (e) { console.error(e); }
}

// ============================================================
//  Board drag/drop
// ============================================================

function onDragStart(source, piece) {
    if (game.game_over()) return false;
    if (!window.MajaEngine.brain) return false; // wait for init
    if (currentMode === 'bot' && botGameActive) {
        if (game.turn() !== playerColor) return false;
        if (playerColor === 'w' && piece.search(/^b/) !== -1) return false;
        if (playerColor === 'b' && piece.search(/^w/) !== -1) return false;
    }
}

function onDrop(source, target) {
    const fenBefore = game.fen();
    const move = game.move({ from: source, to: target, promotion: 'q' });
    if (!move) return 'snapback';

    moveHistory.push({ fen: fenBefore, uci: `${move.from}${move.to}${move.promotion || ''}`, san: move.san, side: move.color });
    redoStack = [];
    removeSuggestion();
    $('#sugBox').hide();
    updateStatus();
    highlightMove(move);
    updateEvalBar();

    if (checkGameOver()) return;

    if (currentMode === 'bot' && botGameActive && game.turn() === botColor) {
        window.setTimeout(doBotMove, 250);
    }
}

function onSnapEnd() { board.position(game.fen()); }

// ============================================================
//  Bot Move (Offline)
// ============================================================

async function doBotMove() {
    if (!botGameActive || game.game_over() || botThinking) return;
    botThinking = true;
    $thought.text('Bot is thinking (offline)...');

    try {
        const result = await window.MajaEngine.brain.getMove(game, botElo);
        if (!result) return;

        const { chosen, best } = result;
        const from = chosen.uci.substring(0, 2);
        const to = chosen.uci.substring(2, 4);
        const prom = chosen.uci.length === 5 ? chosen.uci[4] : undefined;

        const explanation = window.MajaEngine.speaker.explain(chosen, best, botElo);

        moveHistory.push({ fen: game.fen(), uci: chosen.uci, san: chosen.san, side: botColor });
        game.move({ from, to, promotion: prom });
        board.position(game.fen());
        updateStatus();
        highlightMove({ from, to });
        updateEvalBar();
        $thought.text(`Bot played ${chosen.san}. ${explanation}`);
        checkGameOver();
    } catch (e) {
        console.error(e);
        $thought.text('Bot error: ' + e.message);
    } finally {
        botThinking = false;
    }
}

// ============================================================
//  Bot Game Setup
// ============================================================

let selectedPlaySide = 'w';
$('#playWhiteBtn').on('click', () => {
    selectedPlaySide = 'w';
    $('#playWhiteBtn').addClass('sel-w').removeClass('sel-b');
    $('#playBlackBtn').removeClass('sel-w sel-b');
});
$('#playBlackBtn').on('click', () => {
    selectedPlaySide = 'b';
    $('#playBlackBtn').addClass('sel-b').removeClass('sel-w sel-b');
    $('#playWhiteBtn').removeClass('sel-w sel-b');
});

$('#startBotGame').on('click', () => {
    playerColor = selectedPlaySide;
    botColor = playerColor === 'w' ? 'b' : 'w';
    botElo = getBotElo();
    botGameActive = true;
    game.reset();
    moveHistory = [];
    analysisData = {};
    board.start();
    board.orientation(playerColor === 'w' ? 'white' : 'black');
    redoStack = [];
    removeHighlights();
    $('#sugBox').hide();
    $('#gameoverBar').hide();
    $('#analysisPanel').hide();
    $('#gameSum').html('');
    const botName = `Maja Bot [${botElo}]`;
    if (playerColor === 'w') {
        $('#whiteName').text('You'); $('#whiteRating').text('Player');
        $('#blackName').text(botName); $('#blackRating').text(`${botElo} Elo`);
    } else {
        $('#blackName').text('You'); $('#blackRating').text('Player');
        $('#whiteName').text(botName); $('#whiteRating').text(`${botElo} Elo`);
    }
    updateStatus();
    updateEvalBar();
    $thought.text('Game started offline. Make your move!');
    if (playerColor === 'b') window.setTimeout(doBotMove, 500);
});

// ============================================================
//  Best Move Suggestion (Offline)
// ============================================================

async function suggestBestMove(sideToAsk) {
    if (game.game_over()) return;
    const elo = getElo();
    const btnId = sideToAsk === 'w' ? '#bestWhiteBtn' : '#bestBlackBtn';
    $(btnId).text('Thinking…').prop('disabled', true);
    removeSuggestion();
    $('#sugBox').hide();

    try {
        const dummyGame = new Chess(game.fen());
        // Force the turn if asking for a side not on move
        if (dummyGame.turn() !== sideToAsk) {
            const fenArr = dummyGame.fen().split(' ');
            fenArr[1] = sideToAsk;
            dummyGame.load(fenArr.join(' '));
        }

        const result = await window.MajaEngine.brain.getMove(dummyGame, elo);
        const { chosen, best } = result;
        const from = chosen.uci.substring(0, 2);
        const to = chosen.uci.substring(2, 4);
        const explanation = window.MajaEngine.speaker.explain(chosen, best, elo);

        highlightSuggestion(from, to);
        $('#sugMove').text(chosen.san);
        $('#sugDetail').text(`${sideToAsk === 'w' ? 'White' : 'Black'}: ${from} → ${to}`);
        $('#sugExp').text(explanation);
        $('#sugBox').show();
        $thought.text(explanation);
    } catch (e) {
        console.error(e);
        $thought.text('Engine error.');
    } finally {
        $(btnId).text(sideToAsk === 'w' ? '♙ For White' : '♟ For Black').prop('disabled', false);
    }
}

$('#bestWhiteBtn').on('click', () => suggestBestMove('w'));
$('#bestBlackBtn').on('click', () => suggestBestMove('b'));

// ============================================================
//  Analysis (Offline)
// ============================================================

$('#analyzeBtn').on('click', async () => {
    if (moveHistory.length === 0) return;
    $('#analyzeBtn').text('Analysing (local)…').prop('disabled', true);
    analysisData = {};

    try {
        const results = [];
        for (const pos of moveHistory) {
            const evals = await window.MajaEngine.oracle.evaluate(pos.fen, 14, 3);
            const sideToMove = pos.fen.split(' ')[1];
            const rawBest = evals[0]?.scoreCp ?? 0;
            const wBest = sideToMove === 'b' ? -rawBest : rawBest;
            const played = evals.find(e => e.uci === pos.uci);
            const rawPlayed = played ? played.scoreCp : (rawBest - 150);
            const wPlayed = sideToMove === 'b' ? -rawPlayed : rawPlayed;
            const loss = Math.max(0, wBest - wPlayed);

            let cls = 'Good';
            if (loss === 0) cls = 'Best';
            else if (loss <= 20) cls = 'Excellent';
            else if (loss <= 50) cls = 'Good';
            else if (loss <= 100) cls = 'Inaccuracy';
            else if (loss <= 200) cls = 'Mistake';
            else cls = 'Blunder';

            results.push({ scoreCp: wPlayed, accuracy: Math.max(0, 100 - loss / 3), class: cls });
        }

        results.forEach((r, i) => analysisData[i] = r);
        updateMoveList();
        drawEvalGraph(results);

        const w = results.filter((_, i) => moveHistory[i].side === 'w');
        const b = results.filter((_, i) => moveHistory[i].side === 'b');
        const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x.accuracy, 0) / a.length) : 0;

        let html = '<div class="game-summary-panel"><h4>📊 Offline Analysis</h4>';
        html += `<div>♙ White: ${avg(w)}% | ♟ Black: ${avg(b)}%</div></div>`;
        $('#gameSum').html(html);
        $thought.text('Local analysis complete.');
    } catch (e) { console.error(e); }
    finally { $('#analyzeBtn').text('🔬 Analyse This Game').prop('disabled', false); }
});

function drawEvalGraph(results) {
    const canvas = document.getElementById('evalGraph');
    const ctx = canvas.getContext('2d');
    const W = canvas.width = canvas.offsetWidth;
    const H = canvas.height = 70;
    ctx.fillStyle = '#1e1d1b'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#3d3a36'; ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
    if (results.length < 2) return;
    const maxCp = 600; const xStep = W / (results.length - 1);
    ctx.beginPath(); ctx.strokeStyle = '#81b64c'; ctx.lineWidth = 2;
    results.forEach((r, i) => {
        const x = i * xStep;
        const cy = Math.max(-maxCp, Math.min(maxCp, r.scoreCp));
        const y = H / 2 - (cy / maxCp) * (H / 2 - 4);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
}

// ============================================================
//  Board & Controls
// ============================================================

board = Chessboard('board', {
    draggable: true, position: 'start',
    pieceTheme: 'img/pieces/{piece}.png',
    onDragStart, onDrop, onSnapEnd
});

function resetBoard() {
    game.reset(); moveHistory = []; analysisData = {};
    board.start(); board.orientation('white');
    botGameActive = botThinking = false;
    removeHighlights(); $('#sugBox').hide(); $('#gameoverBar').hide(); $('#analysisPanel').hide();
    $('#whiteName').text('White'); $('#blackName').text('Black');
    updateStatus(); updateEvalBar();
}

$('#resetBtn').on('click', resetBoard);
$('#flipBtn').on('click', () => board.flip());
$('#undoBtn').on('click', () => {
    game.undo(); moveHistory.pop();
    board.position(game.fen()); updateStatus(); updateEvalBar();
});

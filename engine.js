/**
 * engine.js - The offline brain of Maja Chess.
 * Integrates Stockfish WASM with Elo-based human simulation.
 */

class StockfishOracle {
    constructor() {
        this.stockfish = null;
        this.isReady = false;
        this.messageQueue = [];
        this.currentResolver = null;
    }

    async init() {
        return new Promise((resolve) => {
            // stockfish.js creates a global Stockfish function
            this.stockfish = typeof Stockfish === 'function' ? Stockfish() : new Worker('stockfish.js');

            this.stockfish.onmessage = (event) => {
                const line = typeof event === 'string' ? event : event.data;
                if (line === 'readyok') {
                    this.isReady = true;
                    resolve();
                }
                this.handleMessage(line);
            };

            this.post('uci');
            this.post('isready');
        });
    }

    post(cmd) {
        if (this.stockfish.postMessage) {
            this.stockfish.postMessage(cmd);
        } else {
            this.stockfish(cmd);
        }
    }

    async evaluate(fen, depth, multiPv) {
        return new Promise((resolve) => {
            this.post(`setoption name MultiPV value ${multiPv}`);
            this.post(`position fen ${fen}`);
            this.post(`go depth ${depth}`);

            const evals = [];

            const listener = (event) => {
                const line = typeof event === 'string' ? event : event.data;

                if (line.startsWith('info depth') && line.includes(' multipv ')) {
                    const parts = line.split(' ');
                    const pvIdx = parseInt(parts[parts.indexOf('multipv') + 1]);
                    const scoreIdx = parts.indexOf('cp');
                    const mateIdx = parts.indexOf('mate');

                    let scoreCp = 0;
                    if (scoreIdx !== -1) {
                        scoreCp = parseInt(parts[scoreIdx + 1]);
                    } else if (mateIdx !== -1) {
                        const mateIn = parseInt(parts[mateIdx + 1]);
                        scoreCp = mateIn > 0 ? 10000 - mateIn : -10000 - mateIn;
                    }

                    const pvParts = line.split(' pv ');
                    const moveUci = pvParts[1] ? pvParts[1].split(' ')[0] : null;

                    if (moveUci) {
                        evals[pvIdx - 1] = { uci: moveUci, scoreCp };
                    }
                }

                if (line.startsWith('bestmove')) {
                    this.stockfish.removeEventListener('message', listener);
                    // Filter out undefined and sort
                    resolve(evals.filter(e => e).sort((a, b) => b.scoreCp - a.scoreCp));
                }
            };

            this.stockfish.addEventListener('message', listener);
        });
    }
}

class MajaBrain {
    constructor(oracle) {
        this.oracle = oracle;
    }

    async getMove(game, elo) {
        const fen = game.fen();
        const side = game.turn();
        const { depth, multiPvCount } = this.scaleParamsToElo(elo);

        const oracleEvals = await this.oracle.evaluate(fen, depth, multiPvCount);
        const legalMoves = game.moves({ verbose: true });

        if (legalMoves.length === 0) return null;

        const candidateMoves = [];
        for (const move of legalMoves) {
            const uci = move.from + move.to + (move.promotion || '');
            const evalObj = oracleEvals.find(e => e.uci === uci);

            const isCapture = move.flags.includes('c') || move.flags.includes('e');
            game.move(move);
            const isCheck = game.in_check();
            game.undo();

            const baseScore = evalObj ? evalObj.scoreCp : -400;
            const appeal = this.calculateHumanAppeal(move, isCheck, isCapture, elo);

            candidateMoves.push({
                uci,
                san: move.san,
                objectiveScoreCp: baseScore,
                isCapture,
                isCheck,
                humanAppealScore: appeal,
                selectionProbability: 0
            });
        }

        const best = candidateMoves.reduce((a, b) => a.objectiveScoreCp >= b.objectiveScoreCp ? a : b);

        // Blunder injection
        const blunderProb = this.blunderProbability(elo);
        if (Math.random() < blunderProb && candidateMoves.length > 1) {
            const sorted = [...candidateMoves].sort((a, b) => a.objectiveScoreCp - b.objectiveScoreCp);
            const worseHalf = sorted.slice(0, Math.ceil(sorted.length / 2));
            const chosen = worseHalf[Math.floor(Math.random() * worseHalf.length)];
            return { chosen, best };
        }

        // Softmax sampling
        const temp = this.getTemperature(elo);
        const scores = candidateMoves.map(m => {
            const bonus = m.humanAppealScore * 15 * Math.max(0, 1 - elo / 2500);
            return m.objectiveScoreCp + bonus;
        });

        const maxScore = Math.max(...scores);
        const exps = scores.map(s => Math.exp((s - maxScore) / temp));
        const sumExp = exps.reduce((a, b) => a + b, 0);
        candidateMoves.forEach((m, i) => m.selectionProbability = exps[i] / sumExp);

        const chosen = this.sample(candidateMoves);
        return { chosen, best };
    }

    scaleParamsToElo(elo) {
        if (elo < 800) return { depth: 3, multiPvCount: 15 };
        if (elo < 1200) return { depth: 5, multiPvCount: 10 };
        if (elo < 1600) return { depth: 8, multiPvCount: 8 };
        if (elo < 2000) return { depth: 10, multiPvCount: 4 };
        return { depth: 14, multiPvCount: 1 };
    }

    getTemperature(elo) {
        const T_max = 700; const T_min = 8;
        const k = Math.log(T_max / T_min) / 2500;
        return T_max * Math.exp(-k * elo);
    }

    blunderProbability(elo) {
        if (elo >= 2200) return 0;
        return Math.max(0, 0.55 * Math.exp(-elo / 700));
    }

    calculateHumanAppeal(move, isCheck, isCapture, elo) {
        let appeal = 1.0;
        const lowElo = Math.max(0, 1 - elo / 2000);
        if (isCapture) appeal += 3.0 * lowElo;
        if (isCheck) appeal += 2.5 * lowElo;
        if (move.piece === 'q') appeal += 0.8 * lowElo;
        return Math.max(0.1, appeal);
    }

    sample(moves) {
        let r = Math.random();
        for (const m of moves) {
            r -= m.selectionProbability;
            if (r <= 0) return m;
        }
        return moves[0];
    }
}

class MajaSpeaker {
    explain(chosen, best, elo) {
        if (chosen.uci === best.uci) return this.optimal(chosen, elo);
        const cpLoss = best.objectiveScoreCp - chosen.objectiveScoreCp;
        if (cpLoss > 300) return this.blunder(chosen, elo, cpLoss);
        return `I chose ${chosen.san}. It felt like a solid strategic choice for the position.`;
    }

    optimal(move, elo) {
        if (elo < 1200) return `I saw it was the best move and played it! (${move.san})`;
        return `Calculating precisely, ${move.san} is the best objective continuation here.`;
    }

    blunder(move, elo, loss) {
        return `I played ${move.san}, but to be honest, I completely missed a tactical refutation. Huge mistake! (-${(loss / 100).toFixed(1)} pawns)`;
    }
}

// Global engine instance
window.MajaEngine = {
    oracle: new StockfishOracle(),
    brain: null,
    speaker: new MajaSpeaker(),
    async init() {
        await this.oracle.init();
        this.brain = new MajaBrain(this.oracle);
    }
};

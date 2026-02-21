import { HumanRatedEngine } from './src/index';

async function runTest() {
    console.log("Initializing Engine...");
    const engine = new HumanRatedEngine();
    await engine.init();

    // A tricky tactical position where Black's queen is trapped if White plays carefully,
    // but tempting moves like capturing a central pawn lead to a blunder.
    // Let's just use a balanced middlegame FEN.
    const state = {
        board: "r2qk2r/ppp1bppp/2np1n2/4p3/2B1P1b1/2NP1N2/PPP2PPP/R1BQ1RK1", // Balanced position with pins
        sideToMove: "w" as "w" | "b",
        castlingRights: {
            whiteKingSide: true,
            whiteQueenSide: true,
            blackKingSide: true,
            blackQueenSide: true
        },
        enPassantTarget: null
    };

    console.log("\n--- Testing 1000 ELO ---");
    const resultLow = await engine.calculateMove(state, 1000);
    console.log(`Move chosen: ${resultLow.move.san} (Eval: ${(resultLow.move.objectiveScoreCp || 0) / 100} cp)`);
    console.log(`Explanation: ${resultLow.explanation}`);

    console.log("\n--- Testing 2000 ELO ---");
    const resultHigh = await engine.calculateMove(state, 2000);
    console.log(`Move chosen: ${resultHigh.move.san} (Eval: ${(resultHigh.move.objectiveScoreCp || 0) / 100} cp)`);
    console.log(`Explanation: ${resultHigh.explanation}`);

    engine.close();
}

runTest().catch(console.error);

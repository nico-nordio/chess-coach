import { Chess } from 'chess.js';
import { CURATED_PUZZLES } from '../server/puzzlesData.mjs';
import { INTERACTIVE_LESSONS } from '../server/lessonsData.mjs';

let failures = 0;

console.log(`Verifying ${CURATED_PUZZLES.length} curated puzzles...`);
for (const p of CURATED_PUZZLES) {
  let chess;
  try {
    chess = new Chess(p.fen);
  } catch (err) {
    console.error(`[FAIL PUZZLE ${p.id}] Invalid FEN: ${p.fen} -> ${err.message}`);
    failures++;
    continue;
  }

  let ok = true;
  for (let i = 0; i < p.solutionUci.length; i++) {
    const uci = p.solutionUci[i];
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const mv = chess.move({ from, to, promotion });
      if (!mv) {
        console.error(`[FAIL PUZZLE ${p.id}] Move #${i + 1} (${uci}) illegal in FEN ${chess.fen()}`);
        ok = false;
        break;
      }
    } catch (err) {
      console.error(`[FAIL PUZZLE ${p.id}] Move #${i + 1} (${uci}) threw: ${err.message}`);
      ok = false;
      break;
    }
  }

  if (ok && (p.theme === 'mateIn1' || p.theme === 'mateIn2')) {
    if (!chess.isCheckmate()) {
      console.error(`[FAIL PUZZLE ${p.id}] Expected checkmate for ${p.theme}, got FEN: ${chess.fen()} (isCheck=${chess.isCheck()})`);
      ok = false;
    }
  }

  if (!ok) failures++;
}

console.log(`Verifying ${INTERACTIVE_LESSONS.length} interactive lessons...`);
for (const lesson of INTERACTIVE_LESSONS) {
  for (const step of lesson.steps) {
    let chess;
    try {
      chess = new Chess(step.fen);
    } catch (err) {
      console.error(`[FAIL LESSON ${lesson.id} / ${step.title}] Invalid FEN: ${step.fen} -> ${err.message}`);
      failures++;
      continue;
    }
    if (step.challenge) {
      for (const uci of step.challenge.validUci) {
        const clone = new Chess(step.fen);
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promotion = uci.length > 4 ? uci[4] : undefined;
        try {
          const mv = clone.move({ from, to, promotion });
          if (!mv) {
            console.error(`[FAIL LESSON ${lesson.id} / ${step.title}] validUci ${uci} illegal`);
            failures++;
          }
        } catch (err) {
          console.error(`[FAIL LESSON ${lesson.id} / ${step.title}] validUci ${uci} threw: ${err.message}`);
          failures++;
        }
      }
    }
  }
}

if (failures > 0) {
  console.error(`\nVerification FAILED with ${failures} issue(s).`);
  process.exit(1);
}
console.log('\nALL puzzles and lessons verified successfully!');

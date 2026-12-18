import { countSolutions, generatePuzzle, isValidCompleteBoard, solveUnique } from './sudoku';
import { Difficulty } from './types';

const difficulties: Difficulty[] = ['easy', 'medium', 'hard'];

for (const diff of difficulties) {
  const start = Date.now();
  for (let i = 0; i < 3; i++) {
    const p = generatePuzzle(diff);
    if (!isValidCompleteBoard(p.solution)) {
      throw new Error(`Invalid solution generated for ${diff}`);
    }
    if (countSolutions(p.givens, 2) !== 1) {
      throw new Error(`Puzzle for ${diff} does not have unique solution`);
    }
    const solved = solveUnique(p.givens);
    if (!solved || solved.some((v, idx) => v !== p.solution[idx])) {
      throw new Error(`Solved puzzle mismatch for ${diff}`);
    }
    const clues = p.givens.filter((v) => v !== 0).length;
    console.log(`[${diff}] #${i + 1} id=${p.id} clues=${clues}`);
  }
  console.log(`Generated 3 ${diff} puzzles in ${Date.now() - start}ms`);
}

console.log('All Sudoku generator & uniqueness tests passed!');

import { statSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';

/** Real-engine tests are opt-in. CEL does not distribute native engine binaries or weights. */
function fromEnvironment() {
  const executable = process.env.CEL_TEST_PIKAFISH?.trim();
  if (!executable) return null;
  const workdir = dirname(executable);
  const nnue = join(workdir, 'pikafish.nnue');
  const validFile = (file: string) => {
    const info = statSync(file, { throwIfNoEntry: false });
    return info?.isFile() && info.size > 0;
  };
  if (!isAbsolute(executable) || !validFile(executable) || !validFile(nnue)) {
    throw new Error('CEL_TEST_PIKAFISH must point to an absolute official executable path with its matching pikafish.nnue beside it.');
  }
  return { executable, workdir, nnue };
}
export const pikafishFixture = fromEnvironment();

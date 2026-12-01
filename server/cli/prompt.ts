import readline from 'node:readline';

/** Read a line from the terminal. When hidden, keystrokes are not echoed. */
export function ask(question: string, hidden = false): Promise<string> {
  if (!process.stdin.isTTY) {
    // Non-interactive use (e.g. piping in CI): read one line from stdin.
    return new Promise((resolve) => {
      const rl = readline.createInterface({ input: process.stdin });
      process.stdout.write(question);
      rl.once('line', (l) => {
        rl.close();
        resolve(l);
      });
    });
  }
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
      out._writeToOutput = (s: string) => {
        if (s.includes(question)) out.output.write(question);
        else if (s === '\r\n' || s === '\n') out.output.write(s);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

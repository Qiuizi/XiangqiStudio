// This must remain a classic Worker: the upstream Emscripten glue exposes Rapfi via importScripts.
declare function Rapfi(options: {
  locateFile: (file: string) => string;
  onReceiveStdout: (message: string) => void;
  onReceiveStderr: (message: string) => void;
}): Promise<{ sendCommand(command: string): void }>;

const rapfiScope = self as unknown as {
  importScripts(...urls: string[]): void;
  location: Location;
  onmessage: ((message: MessageEvent<{ command: string; budget: number; base: string }>) => void) | null;
  postMessage(value: { move?: string; error?: string }): void;
};
let engine: Awaited<ReturnType<typeof Rapfi>> | null = null;
let engineBase: string | null = null;
let lines: string[] = [];

rapfiScope.onmessage = async ({ data: { command, budget, base } }) => {
  try {
    const url = new URL(base);
    if (url.origin !== rapfiScope.location.origin) throw new Error('Rapfi 只允许加载同源引擎文件。');
    if (!engine) {
      rapfiScope.importScripts(new URL('rapfi-single-simd128.js', url).href);
      engine = await Rapfi({
        locateFile: file => new URL(file, url).href,
        onReceiveStdout: line => lines.push(line.trim()),
        onReceiveStderr: () => {},
      });
      engineBase = base;
    } else if (engineBase !== base) {
      throw new Error('Rapfi 引擎资源路径已改变。');
    }
    lines = [];
    engine.sendCommand('START 15');
    if (!lines.includes('OK')) throw new Error('Rapfi 不接受 15 路棋盘。');
    engine.sendCommand('INFO rule 0'); // Freestyle, not standard or Renju.
    engine.sendCommand(`INFO timeout_turn ${budget}`);
    engine.sendCommand('INFO time_left 60000');
    lines = [];
    // BOARD and its lines must be supplied together: sendCommand executes synchronously.
    engine.sendCommand(command);
    const error = lines.find(line => /^(ERROR|UNKNOWN)\b/.test(line));
    if (error) throw new Error(`Rapfi：${error.slice(0, 160)}`);
    const move = lines.find(line => /^\d{1,2},\d{1,2}$/.test(line));
    if (!move) throw new Error('Rapfi 未返回落点。');
    rapfiScope.postMessage({ move });
  } catch (error) {
    rapfiScope.postMessage({
      error: error instanceof Error ? `Rapfi Web：${error.message}` : 'Rapfi Web 加载或搜索失败。',
    });
  }
};

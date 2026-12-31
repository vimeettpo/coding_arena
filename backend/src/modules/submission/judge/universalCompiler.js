/**
 * universalCompiler.js
 * ---------------------------------------------------------------------------
 * A self-contained code runner for the Online Compiler page.
 *
 * WHAT IT DOES
 *   1. Takes   (language, source code, stdin text)
 *   2. Saves the code into a temporary folder
 *   3. Compiles it (C, C++, Java, Rust, Go) or runs it directly (Python, JS)
 *   4. Sends the user's input to the program through STDIN
 *      -> scanf / cin / input() / Scanner / readline all work
 *   5. Returns { verdict, stdout, stderr, runtimeMs }
 *
 * HOW IT PICKS A COMPILER
 *   A) LOCAL first  : if gcc / g++ / javac / python / node / go / rustc is
 *                     installed on the machine running the backend, use it
 *                     (fast, free, no internet needed).
 *   B) ONLINE backup: if the compiler for that language is NOT installed
 *                     locally, try free online compilers (Wandbox, then Piston).
 *
 * The result object has the same shape the old code returned, so nothing else
 * in the project has to change.
 * ---------------------------------------------------------------------------
 */

const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { v4: uuidv4 } = require('uuid');

const IS_WINDOWS = process.platform === 'win32';

// ----- Limits (change these numbers if you want stricter / looser limits) ---
const COMPILE_TIMEOUT_MS = 20000; // max time allowed for compiling
const RUN_TIMEOUT_MS = 5000; // max time allowed for running the program
const INTERACTIVE_IDLE_TIMEOUT_MS = 60000; // idle wait while awaiting interactive stdin
const INTERACTIVE_MAX_TIMEOUT_MS = 120000; // hard cap for an interactive session
const MAX_OUTPUT_BYTES = 1024 * 1024; // stop collecting output after 1 MB

// ----- Language setup --------------------------------------------------------
// For every language we describe:
//   file     : name of the source file we create
//   compile  : (optional) list of commands to try for compiling
//   run      : list of commands to try for running
// "candidates" are tried in order, the first one that exists on the machine wins.
const LANGUAGES = {
  c: {
    file: 'main.c',
    compilers: ['gcc', 'clang'],
    compileArgs: (bin, out) => [bin, ['-O2', '-o', out, 'main.c', '-lm']],
    runCommand: (out) => [out, []],
  },
  cpp: {
    file: 'main.cpp',
    compilers: ['g++', 'clang++'],
    compileArgs: (bin, out) => [bin, ['-O2', '-std=c++17', '-o', out, 'main.cpp']],
    runCommand: (out) => [out, []],
  },
  java: {
    file: 'Main.java', // may be renamed automatically, see prepareJava()
    compilers: ['javac'],
    compileArgs: (bin, _out, fileName) => [bin, [fileName]],
    runCommand: (_out, className) => ['java', ['-Xmx256m', '-cp', '.', className]],
    runtimeBins: ['java'],
  },
  python: {
    file: 'main.py',
    interpreters: IS_WINDOWS ? ['python', 'py', 'python3'] : ['python3', 'python'],
    runCommand: (_out, _x, bin) => [bin, ['-u', 'main.py']], // -u = unbuffered output
  },
  javascript: {
    file: 'main.js',
    interpreters: ['node'],
    runCommand: (_out, _x, bin) => [bin, ['main.js']],
  },
  go: {
    file: 'main.go',
    compilers: ['go'],
    compileArgs: (bin, out) => [bin, ['build', '-o', out, 'main.go']],
    runCommand: (out) => [out, []],
  },
  rust: {
    file: 'main.rs',
    compilers: ['rustc'],
    compileArgs: (bin, out) => [bin, ['-O', '-o', out, 'main.rs']],
    runCommand: (out) => [out, []],
  },
};

// Accept different names people may send for the same language.
const LANGUAGE_ALIASES = {
  c: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  java: 'java',
  python: 'python',
  python3: 'python',
  py: 'python',
  javascript: 'javascript',
  js: 'javascript',
  node: 'javascript',
  go: 'go',
  golang: 'go',
  rust: 'rust',
  rs: 'rust',
};

function normalizeLanguage(language) {
  return LANGUAGE_ALIASES[String(language || '').toLowerCase().trim()] || null;
}

// ----- Helper: is a command installed on this machine? -----------------------
// Result is remembered (cached) so we do not re-check on every Run click.
const binCache = new Map();

function findBinary(candidates) {
  for (const bin of candidates) {
    if (binCache.has(bin)) {
      if (binCache.get(bin)) return bin;
      continue;
    }
    // Most tools answer "--version". Java uses "-version", so we try both.
    let found = false;
    for (const flag of ['--version', '-version']) {
      const probe = spawnSync(bin, [flag], { timeout: 5000, windowsHide: true });
      if (!probe.error && probe.status === 0) {
        found = true;
        break;
      }
    }
    binCache.set(bin, found);
    if (found) return bin;
  }
  return null;
}

// ----- Helper: terminate a child process and its descendants -----------------
function killProcessTree(child) {
  if (!child || !child.pid) return;
  try {
    if (IS_WINDOWS) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch (_) {
    try { child.kill('SIGKILL'); } catch (_) { /* already gone */ }
  }
}

// ----- Helper: run one process, feed it stdin, collect output ----------------
function runProcess(command, args, { cwd, stdin, timeoutMs, extraEnv }) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let outputTooBig = false;
    let finished = false;

    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...(extraEnv || {}) },
      windowsHide: true,
      // detached lets us kill the whole process group on Linux / Mac
      detached: !IS_WINDOWS,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, timeoutMs);

    const finish = (exitCode, spawnError) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({
        exitCode,
        stdout,
        stderr: spawnError ? `${stderr}${spawnError.message}` : stderr,
        timedOut,
        outputTooBig,
        runtimeMs: Date.now() - startedAt,
      });
    };

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > MAX_OUTPUT_BYTES) {
        outputTooBig = true;
        stdout = stdout.slice(0, MAX_OUTPUT_BYTES);
        killProcessTree(child);
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > MAX_OUTPUT_BYTES) stderr = stderr.slice(0, MAX_OUTPUT_BYTES);
    });

    child.on('error', (err) => finish(-1, err));
    child.on('close', (code) => finish(code));

    // ---- Send the user's input to the program ----
    // If the program exits before reading all input, writing can throw EPIPE.
    // We ignore that error because it is harmless.
    child.stdin.on('error', () => {});
    child.stdin.write(stdin || '');
    child.stdin.end();
  });
}

// ----- Java needs the file name to match the public class name ---------------
function prepareJava(code) {
  const match = /public\s+(?:final\s+|abstract\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/.exec(code);
  const className = match ? match[1] : 'Main';
  return { className, fileName: `${className}.java` };
}

// ----- Resolve local tools & prepare workspace -------------------------------
function resolveLocalTools(langKey) {
  const lang = LANGUAGES[langKey];
  if (!lang) return null;

  let compilerBin = null;
  let interpreterBin = null;

  if (lang.compilers) {
    compilerBin = findBinary(lang.compilers);
    if (!compilerBin) return null;
    if (lang.runtimeBins && !findBinary(lang.runtimeBins)) return null;
  }
  if (lang.interpreters) {
    interpreterBin = findBinary(lang.interpreters);
    if (!interpreterBin) return null;
  }
  return { lang, compilerBin, interpreterBin };
}

async function createTempWorkspace(langKey, lang, code) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'arena-run-'));
  const outName = IS_WINDOWS ? 'main.exe' : 'main';
  const outPath = path.join(workDir, outName);
  const extraEnv = { GOCACHE: path.join(workDir, '.gocache'), GOPATH: path.join(workDir, '.gopath') };

  let fileName = lang.file;
  let className = 'Main';
  if (langKey === 'java') {
    ({ className, fileName } = prepareJava(code));
  }
  await fs.writeFile(path.join(workDir, fileName), code, 'utf8');
  return { workDir, outPath, extraEnv, fileName, className };
}

// ----- LOCAL execution -------------------------------------------------------
// Returns null when the needed compiler is not installed (so we can fall back).
async function runLocally(langKey, code, stdin) {
  const tools = resolveLocalTools(langKey);
  if (!tools) return null;

  const { lang, compilerBin, interpreterBin } = tools;
  const { workDir, outPath, extraEnv, fileName, className } = await createTempWorkspace(langKey, lang, code);

  try {
    // 3) Compile (only for compiled languages).
    if (compilerBin) {
      const [bin, args] = lang.compileArgs(compilerBin, outPath, fileName);
      const compiled = await runProcess(bin, args, {
        cwd: workDir,
        stdin: '',
        timeoutMs: COMPILE_TIMEOUT_MS,
        extraEnv,
      });

      if (compiled.timedOut) {
        return { verdict: 'COMPILATION_ERROR', stdout: '', stderr: 'Compilation timed out.', runtimeMs: compiled.runtimeMs };
      }
      if (compiled.exitCode !== 0) {
        return {
          verdict: 'COMPILATION_ERROR',
          stdout: '',
          stderr: (compiled.stderr || compiled.stdout || 'Compilation failed.').trim(),
          runtimeMs: compiled.runtimeMs,
        };
      }
    }

    // 4) Run the program with the user's input.
    const [runBin, runArgs] = lang.runCommand(outPath, className, interpreterBin);
    const ran = await runProcess(runBin, runArgs, {
      cwd: workDir,
      stdin,
      timeoutMs: RUN_TIMEOUT_MS,
      extraEnv,
    });

    if (ran.timedOut) {
      return {
        verdict: 'TIME_LIMIT_EXCEEDED',
        stdout: ran.stdout,
        stderr: `Time Limit Exceeded (${RUN_TIMEOUT_MS / 1000}s). Is your program waiting for more input than you provided?`,
        runtimeMs: ran.runtimeMs,
      };
    }
    if (ran.outputTooBig) {
      return { verdict: 'RUNTIME_ERROR', stdout: ran.stdout, stderr: 'Output limit exceeded (1 MB).', runtimeMs: ran.runtimeMs };
    }
    if (ran.exitCode !== 0) {
      return { verdict: 'RUNTIME_ERROR', stdout: ran.stdout, stderr: ran.stderr || `Program exited with code ${ran.exitCode}.`, runtimeMs: ran.runtimeMs };
    }

    // 'PENDING' means "ran fine" - the callers turn it into ACCEPTED / compare output.
    return { verdict: 'PENDING', stdout: ran.stdout, stderr: ran.stderr, runtimeMs: ran.runtimeMs };
  } finally {
    // 5) Always delete the temp folder.
    fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

// ----- ONLINE backup #1: Wandbox (free, no API key) ---------------------------
const WANDBOX_COMPILERS = {
  c: 'gcc-head-c',
  cpp: 'gcc-head',
  java: 'openjdk-jdk-22+36',
  python: 'cpython-3.15.2',
  javascript: 'nodejs-20.17.0',
  go: 'go-1.27.4',
  rust: 'rust-1.100.0',
};

function prepareCodeForWandbox(langKey, code) {
  if (langKey !== 'java') return code;
  // Wandbox saves Java sources as prog.java, which rejects `public class <Name>`.
  return (code || '').replace(
    /^([ \t]*)public\s+((?:final\s+|abstract\s+)*(?:class|interface|enum|record)\b)/m,
    '$1$2'
  );
}

async function runOnWandbox(langKey, code, stdin) {
  const startedAt = Date.now();
  const response = await fetch('https://wandbox.org/api/compile.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      compiler: WANDBOX_COMPILERS[langKey],
      code: prepareCodeForWandbox(langKey, code),
      stdin: stdin || '',
      save: false,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Wandbox HTTP ${response.status}`);
  const data = await response.json();
  const runtimeMs = Date.now() - startedAt;

  // Detect Wandbox container/runtime outage errors so we can fall back to Judge0 CE.
  const combinedErr = `${data.compiler_error || ''}\n${data.program_error || ''}`;
  if (/catatonit|failed to exec pid1/i.test(combinedErr)) {
    throw new Error('Wandbox runner unavailable');
  }

  // Wandbox puts compiler messages in compiler_error, program output in program_output.
  const status = String(data.status || '0');
  if (data.compiler_error && status !== '0' && !data.program_output && !data.program_error) {
    return { verdict: 'COMPILATION_ERROR', stdout: '', stderr: data.compiler_error, runtimeMs };
  }
  if (status !== '0') {
    return { verdict: 'RUNTIME_ERROR', stdout: data.program_output || '', stderr: data.program_error || data.compiler_error || `Exited with code ${status}`, runtimeMs };
  }
  return { verdict: 'PENDING', stdout: data.program_output || '', stderr: data.program_error || '', runtimeMs };
}

// ----- ONLINE backup #2: Judge0 CE (free public instance, no API key) ---------
const JUDGE0_CE_LANGS = {
  c: 50,          // C (GCC 9.2.0)
  cpp: 54,        // C++ (GCC 9.2.0)
  java: 62,       // Java (OpenJDK 13.0.1)
  python: 113,    // Python (3.14.0)
  javascript: 102,// JavaScript (Node.js 22.08.0)
  go: 107,        // Go (1.23.5)
  rust: 108,      // Rust (1.85.0)
};

async function runOnJudge0(langKey, code, stdin) {
  const startedAt = Date.now();
  const language_id = JUDGE0_CE_LANGS[langKey];
  if (!language_id) throw new Error(`Unsupported Judge0 language: ${langKey}`);

  const response = await fetch('https://ce.judge0.com/submissions?base64_encoded=false&wait=true', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language_id, source_code: code || '', stdin: stdin || '' }),
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(`Judge0 HTTP ${response.status}`);
  const data = await response.json();
  const runtimeMs = data.time ? Math.round(parseFloat(data.time) * 1000) : (Date.now() - startedAt);
  const statusId = data.status?.id;

  if (statusId === 6) {
    return {
      verdict: 'COMPILATION_ERROR',
      stdout: '',
      stderr: (data.compile_output || data.stderr || data.message || 'Compilation failed.').trim(),
      runtimeMs,
    };
  }
  if (statusId === 5) {
    return {
      verdict: 'TIME_LIMIT_EXCEEDED',
      stdout: data.stdout || '',
      stderr: 'Time Limit Exceeded.',
      runtimeMs,
    };
  }
  if (statusId !== 3) {
    return {
      verdict: 'RUNTIME_ERROR',
      stdout: data.stdout || '',
      stderr: data.stderr || data.message || data.status?.description || 'Runtime Error.',
      runtimeMs,
    };
  }
  return { verdict: 'PENDING', stdout: data.stdout || '', stderr: data.stderr || '', runtimeMs };
}

// ----- ONLINE backup runner ---------------------------------------------------
async function runOnlineFallback(langKey, code, stdin) {
  // Go & Rust are much faster/more reliable on Judge0 CE; try Judge0 first for those.
  const runners = (langKey === 'go' || langKey === 'rust')
    ? [['Judge0', runOnJudge0], ['Wandbox', runOnWandbox]]
    : [['Wandbox', runOnWandbox], ['Judge0', runOnJudge0]];

  const errors = [];
  for (const [name, runner] of runners) {
    try {
      return await runner(langKey, code || '', stdin || '');
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }

  return {
    verdict: 'RUNTIME_ERROR',
    stdout: '',
    stderr:
      `No compiler available for "${langKey}".\n` +
      `Install it on the machine running the backend (see README_COMPILER.md), or check the internet connection.\n\n` +
      errors.join('\n'),
    runtimeMs: 0,
  };
}

// ----- Detect whether source code reads standard input -----------------------
const INPUT_PATTERNS = {
  c: /\b(scanf|gets|fgets|getchar|getc|fscanf)\s*\(/,
  cpp: /\bcin\b|\bgetline\s*\(|\b(scanf|gets|fgets|getchar|getc|fscanf)\s*\(/,
  java: /\bScanner\b|\bBufferedReader\b|\bSystem\.in\b|\bConsole\b/,
  python: /\binput\s*\(|\bsys\.stdin\b|\bfileinput\b/,
  javascript: /\breadline\b|\bstdin\b|process\.stdin|\bprompt\s*\(/,
  go: /\bfmt\.Scan(f|ln)?\s*\(|\bbufio\.New(Reader|Scanner)\b|\bos\.Stdin\b/,
  rust: /\bstdin\s*\(|\bio::stdin\b/,
};

function codeNeedsInput(code, langKey) {
  let clean = code || '';
  if (langKey === 'python') {
    clean = clean.replace(/#.*$/gm, '');
  } else {
    clean = clean.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  }
  const pattern = INPUT_PATTERNS[langKey];
  return pattern ? pattern.test(clean) : false;
}

const NEED_INPUT_MARKER = '__CA_NEED_INPUT__';

function prepareInteractiveOnlineCode(langKey, code) {
  const src = code || '';
  if (langKey === 'c') {
    const preamble = [
      '#include <stdio.h>',
      '#include <stdlib.h>',
      '__attribute__((constructor)) static void __ca_init_io(void) { setvbuf(stdout, NULL, _IONBF, 0); }',
      `static int __ca_chk_scanf(int r) { if (r == EOF || feof(stdin)) { fprintf(stderr, "${NEED_INPUT_MARKER}\\n"); exit(99); } return r; }`,
      `static char* __ca_chk_fgets(char *s, int n, FILE *f) { char *r = fgets(s, n, f); if (!r && f == stdin && feof(stdin)) { fprintf(stderr, "${NEED_INPUT_MARKER}\\n"); exit(99); } return r; }`,
      `static int __ca_chk_getchar(void) { int c = getchar(); if (c == EOF && feof(stdin)) { fprintf(stderr, "${NEED_INPUT_MARKER}\\n"); exit(99); } return c; }`,
      '#define scanf(...) __ca_chk_scanf(scanf(__VA_ARGS__))',
      '#define fgets(s, n, f) __ca_chk_fgets((s), (n), (f))',
      '#define getchar() __ca_chk_getchar()',
      '#line 1 "main.c"',
    ].join('\n');
    return `${preamble}\n${src}`;
  }

  if (langKey === 'cpp') {
    const canMacroScanf = !/\bstd::\s*(scanf|fgets|getchar)\b/.test(src);
    const lines = [
      '#include <iostream>',
      '#include <cstdio>',
      '#include <cstdlib>',
      '#include <streambuf>',
      'namespace __ca_rt {',
      '  struct GuardBuf : std::streambuf {',
      '    std::streambuf *orig;',
      '    explicit GuardBuf(std::streambuf *b) : orig(b) {}',
      '    int_type underflow() override {',
      '      int_type c = orig ? orig->sgetc() : traits_type::eof();',
      `      if (c == traits_type::eof()) { std::fprintf(stderr, "${NEED_INPUT_MARKER}\\n"); std::fflush(stderr); std::_Exit(99); }`,
      '      return c;',
      '    }',
      '    int_type uflow() override {',
      '      int_type c = orig ? orig->sbumpc() : traits_type::eof();',
      `      if (c == traits_type::eof()) { std::fprintf(stderr, "${NEED_INPUT_MARKER}\\n"); std::fflush(stderr); std::_Exit(99); }`,
      '      return c;',
      '    }',
      '  };',
      '  __attribute__((constructor)) static void init_io() {',
      '    std::setvbuf(stdout, nullptr, _IONBF, 0);',
      '    static GuardBuf gb(std::cin.rdbuf());',
      '    std::cin.rdbuf(&gb);',
      '  }',
      '}',
    ];
    if (canMacroScanf) {
      lines.push(
        `static int __ca_chk_scanf(int r) { if (r == EOF || std::feof(stdin)) { std::fprintf(stderr, "${NEED_INPUT_MARKER}\\n"); std::_Exit(99); } return r; }`,
        `static char* __ca_chk_fgets(char *s, int n, FILE *f) { char *r = std::fgets(s, n, f); if (!r && f == stdin && std::feof(stdin)) { std::fprintf(stderr, "${NEED_INPUT_MARKER}\\n"); std::_Exit(99); } return r; }`,
        `static int __ca_chk_getchar(void) { int c = std::getchar(); if (c == EOF && std::feof(stdin)) { std::fprintf(stderr, "${NEED_INPUT_MARKER}\\n"); std::_Exit(99); } return c; }`,
        '#define scanf(...) __ca_chk_scanf(scanf(__VA_ARGS__))',
        '#define fgets(s, n, f) __ca_chk_fgets((s), (n), (f))',
        '#define getchar() __ca_chk_getchar()'
      );
    }
    lines.push('#line 1 "main.cpp"');
    return `${lines.join('\n')}\n${src}`;
  }

  if (langKey === 'go') {
    let out = src
      .replace(/\bfmt\.Scanln\s*\(/g, '__caScanln(')
      .replace(/\bfmt\.Scanf\s*\(/g, '__caScanf(')
      .replace(/\bfmt\.Scan\s*\(/g, '__caScan(')
      .replace(/\bos\.Stdin\b/g, '__caStdinReader{}');

    out = out.replace(
      /^([ \t]*package\s+\w+[^\r\n]*)/m,
      '$1\nimport __ca_fmt "fmt"\nimport __ca_io "io"\nimport __ca_os "os"'
    );

    const helpers = [
      'type __caStdinReader struct{}',
      'func (__caStdinReader) Read(p []byte) (int, error) {',
      '  n, err := __ca_os.Stdin.Read(p)',
      `  if n == 0 && err == __ca_io.EOF { __ca_fmt.Fprintln(__ca_os.Stderr, "${NEED_INPUT_MARKER}"); __ca_os.Exit(99) }`,
      '  return n, err',
      '}',
      'func __caCheckScan(n int, err error) (int, error) {',
      `  if err == __ca_io.EOF || err == __ca_io.ErrUnexpectedEOF { __ca_fmt.Fprintln(__ca_os.Stderr, "${NEED_INPUT_MARKER}"); __ca_os.Exit(99) }`,
      '  return n, err',
      '}',
      'func __caScan(a ...any) (int, error) { return __caCheckScan(__ca_fmt.Scan(a...)) }',
      'func __caScanln(a ...any) (int, error) { return __caCheckScan(__ca_fmt.Scanln(a...)) }',
      'func __caScanf(f string, a ...any) (int, error) { return __caCheckScan(__ca_fmt.Scanf(f, a...)) }',
    ].join('\n');

    return `${out}\n${helpers}\n`;
  }

  if (langKey === 'rust') {
    let out = src.replace(/\b(?:std::)?io::stdin\s*\(\s*\)/g, '__ca_stdin()');
    if (/\buse\s+std::io::stdin\b/.test(src)) {
      out = out.replace(/(?<![.\w:])stdin\s*\(\s*\)/g, '__ca_stdin()');
    }
    const helpers = `
#[allow(dead_code)]
struct __CaStdin;
#[allow(dead_code)]
impl __CaStdin {
    fn read_line(&self, buf: &mut String) -> std::io::Result<usize> {
        let _ = std::io::Write::flush(&mut std::io::stdout());
        let n = std::io::stdin().read_line(buf)?;
        if n == 0 {
            eprintln!("${NEED_INPUT_MARKER}");
            std::process::exit(99);
        }
        Ok(n)
    }
    fn lock(&self) -> __CaStdinLock {
        let _ = std::io::Write::flush(&mut std::io::stdout());
        __CaStdinLock
    }
}
#[allow(dead_code)]
struct __CaStdinLock;
#[allow(dead_code)]
impl __CaStdinLock {
    fn lines(self) -> __CaLines { __CaLines }
}
#[allow(dead_code)]
struct __CaLines;
impl Iterator for __CaLines {
    type Item = std::io::Result<String>;
    fn next(&mut self) -> Option<Self::Item> {
        let mut s = String::new();
        let n = std::io::stdin().read_line(&mut s).ok()?;
        if n == 0 {
            eprintln!("${NEED_INPUT_MARKER}");
            std::process::exit(99);
        }
        while s.ends_with('\\n') || s.ends_with('\\r') { s.pop(); }
        Some(Ok(s))
    }
}
fn __ca_stdin() -> __CaStdin { __CaStdin }
`;
    return `${out}\n${helpers}\n`;
  }

  return src;
}

function isOnlineEofError(langKey, result) {
  if (!result || result.verdict !== 'RUNTIME_ERROR') return false;
  const err = result.stderr || '';
  if (err.includes(NEED_INPUT_MARKER)) return true;
  if (langKey === 'python') return /EOFError:\s*EOF when reading a line/i.test(err);
  if (langKey === 'java') return /java\.util\.NoSuchElementException/i.test(err);
  return false;
}

function toPublicVerdict(verdict) {
  return verdict === 'PENDING' ? 'ACCEPTED' : verdict;
}

// ----- Interactive runtime sessions ------------------------------------------
const activeSessions = new Map();

function cleanupSession(sessionId) {
  const session = activeSessions.get(sessionId);
  if (!session) return;
  if (session.idleTimer) clearTimeout(session.idleTimer);
  if (session.maxTimer) clearTimeout(session.maxTimer);
  activeSessions.delete(sessionId);
}

async function startLocalInteractiveSession({ sessionId, langKey, tools, code, emit }) {
  const { lang, compilerBin, interpreterBin } = tools;
  const { workDir, outPath, extraEnv, fileName, className } = await createTempWorkspace(langKey, lang, code);

  const session = {
    id: sessionId,
    mode: 'interactive',
    aborted: false,
    finished: false,
    child: null,
    idleTimer: null,
    maxTimer: null,
    sendInput: () => false,
    endInput: () => false,
    stop: () => {
      if (session.finished) return;
      session.aborted = true;
      if (session.child) killProcessTree(session.child);
      finishSession({ verdict: 'RUNTIME_ERROR', stderr: 'Execution stopped by user.', runtimeMs: 0 });
    },
  };
  activeSessions.set(sessionId, session);

  let startedAt = Date.now();

  function finishSession(payload) {
    if (session.finished) return;
    session.finished = true;
    cleanupSession(sessionId);
    fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    emit('done', payload);
  }

  emit('session', { sessionId, mode: 'interactive', engine: 'local' });

  try {
    if (compilerBin) {
      emit('status', { phase: 'compiling', message: `Compiling ${langKey}...` });
      const [bin, args] = lang.compileArgs(compilerBin, outPath, fileName);
      const compiled = await runProcess(bin, args, {
        cwd: workDir,
        stdin: '',
        timeoutMs: COMPILE_TIMEOUT_MS,
        extraEnv,
      });

      if (session.aborted) return;

      if (compiled.timedOut) {
        finishSession({ verdict: 'COMPILATION_ERROR', stderr: 'Compilation timed out.', runtimeMs: compiled.runtimeMs });
        return;
      }
      if (compiled.exitCode !== 0) {
        finishSession({
          verdict: 'COMPILATION_ERROR',
          stderr: (compiled.stderr || compiled.stdout || 'Compilation failed.').trim(),
          runtimeMs: compiled.runtimeMs,
        });
        return;
      }
    }

    if (session.aborted) return;

    const [runBin, runArgs] = lang.runCommand(outPath, className, interpreterBin);
    startedAt = Date.now();
    let totalBytes = 0;
    let timedOut = false;
    let outputTooBig = false;
    let stderrBuf = '';

    const child = spawn(runBin, runArgs, {
      cwd: workDir,
      env: { ...process.env, ...extraEnv },
      windowsHide: true,
      detached: !IS_WINDOWS,
    });
    session.child = child;
    child.stdin.on('error', () => {});

    const resetIdleTimer = () => {
      if (session.idleTimer) clearTimeout(session.idleTimer);
      session.idleTimer = setTimeout(() => {
        timedOut = true;
        killProcessTree(child);
      }, INTERACTIVE_IDLE_TIMEOUT_MS);
    };

    resetIdleTimer();
    session.maxTimer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, INTERACTIVE_MAX_TIMEOUT_MS);

    session.sendInput = (text) => {
      if (session.finished || !child.stdin.writable) return false;
      resetIdleTimer();
      child.stdin.write(text);
      return true;
    };

    session.endInput = () => {
      if (session.finished || !child.stdin.writable) return false;
      resetIdleTimer();
      child.stdin.end();
      return true;
    };

    emit('status', { phase: 'running', message: 'Running...', interactive: true });

    child.stdout.on('data', (chunk) => {
      if (session.finished || session.aborted) return;
      resetIdleTimer();
      let text = chunk.toString();
      if (totalBytes + text.length > MAX_OUTPUT_BYTES) {
        text = text.slice(0, Math.max(0, MAX_OUTPUT_BYTES - totalBytes));
        outputTooBig = true;
        if (text) emit('stdout', { chunk: text });
        killProcessTree(child);
        return;
      }
      totalBytes += text.length;
      emit('stdout', { chunk: text });
    });

    child.stderr.on('data', (chunk) => {
      if (session.finished || session.aborted) return;
      resetIdleTimer();
      const text = chunk.toString();
      if (stderrBuf.length < MAX_OUTPUT_BYTES) {
        stderrBuf += text.slice(0, MAX_OUTPUT_BYTES - stderrBuf.length);
      }
      emit('stderr', { chunk: text });
    });

    child.on('error', (err) => {
      finishSession({
        verdict: 'RUNTIME_ERROR',
        stderr: err.message || 'Failed to start runtime.',
        runtimeMs: Date.now() - startedAt,
      });
    });

    child.on('close', (code) => {
      if (session.aborted) return;
      const runtimeMs = Date.now() - startedAt;
      if (timedOut) {
        finishSession({
          verdict: 'TIME_LIMIT_EXCEEDED',
          stderr: `Time Limit Exceeded (${INTERACTIVE_IDLE_TIMEOUT_MS / 1000}s idle).`,
          runtimeMs,
        });
        return;
      }
      if (outputTooBig) {
        finishSession({
          verdict: 'RUNTIME_ERROR',
          stderr: 'Output limit exceeded (1 MB).',
          runtimeMs,
        });
        return;
      }
      if (code !== 0) {
        finishSession({
          verdict: 'RUNTIME_ERROR',
          stderr: stderrBuf || `Program exited with code ${code}.`,
          runtimeMs,
        });
        return;
      }
      finishSession({ verdict: 'ACCEPTED', stderr: stderrBuf, runtimeMs });
    });
  } catch (err) {
    finishSession({
      verdict: 'RUNTIME_ERROR',
      stderr: err.message || 'Execution error.',
      runtimeMs: Date.now() - startedAt,
    });
  }
}

async function startOnlineInteractiveSession({ sessionId, langKey, code, emit }) {
  const session = {
    id: sessionId,
    mode: 'online',
    aborted: false,
    finished: false,
    idleTimer: null,
    maxTimer: null,
    sendInput: () => false,
    endInput: () => false,
    stop: () => {
      if (session.finished) return;
      session.aborted = true;
      session.finished = true;
      cleanupSession(sessionId);
      emit('done', { verdict: 'RUNTIME_ERROR', stderr: 'Execution stopped by user.', runtimeMs: 0 });
    },
  };
  activeSessions.set(sessionId, session);

  const finishOnline = (payload) => {
    if (session.finished) return;
    session.finished = true;
    cleanupSession(sessionId);
    emit('done', payload);
  };

  session.maxTimer = setTimeout(() => {
    finishOnline({ verdict: 'TIME_LIMIT_EXCEEDED', stderr: 'Session timed out waiting for input.', runtimeMs: 0 });
  }, INTERACTIVE_MAX_TIMEOUT_MS);

  emit('session', { sessionId, mode: 'online', engine: 'online' });

  const needsInput = codeNeedsInput(code, langKey);

  // If the code does not read stdin, run immediately.
  if (!needsInput) {
    emit('status', { phase: 'running', message: 'Compiling and running...', interactive: false });
    const res = await runOnlineFallback(langKey, code, '');
    if (session.aborted || session.finished) return;
    if (res.stdout) emit('stdout', { chunk: res.stdout });
    if (res.stderr) emit('stderr', { chunk: res.stderr });
    finishOnline({ verdict: toPublicVerdict(res.verdict), stderr: res.stderr || '', runtimeMs: res.runtimeMs || 0 });
    return;
  }

  // Step-by-step interactive loop for all online-fallback languages:
  // Python & Java raise EOFError / NoSuchElementException natively;
  // C, C++, Go, and Rust are instrumented in-memory to emit NEED_INPUT_MARKER on stdin EOF.
  const instrumentedCode = prepareInteractiveOnlineCode(langKey, code);
  let accumulatedStdin = '';
  let lastStdout = '';
  let lastResult = null;

  const executeStep = async () => {
    if (session.aborted || session.finished) return;
    emit('status', { phase: 'running', message: 'Running...', interactive: true });
    const res = await runOnlineFallback(langKey, instrumentedCode, accumulatedStdin);
    if (session.aborted || session.finished) return;
    lastResult = res;

    const fullOut = res.stdout || '';
    const deltaOut = fullOut.startsWith(lastStdout) ? fullOut.slice(lastStdout.length) : fullOut;
    lastStdout = fullOut;

    if (deltaOut) emit('stdout', { chunk: deltaOut });

    if (isOnlineEofError(langKey, res)) {
      emit('needs_input', {
        sessionId,
        promptMode: 'line',
        message: 'Waiting for runtime input...',
      });
      return;
    }

    const cleanErr = (res.stderr || '').replace(new RegExp(`${NEED_INPUT_MARKER}\\r?\\n?`, 'g'), '');
    if (cleanErr) emit('stderr', { chunk: cleanErr });
    finishOnline({
      verdict: toPublicVerdict(res.verdict),
      stderr: cleanErr,
      runtimeMs: res.runtimeMs || 0,
    });
  };

  session.sendInput = (text) => {
    if (session.finished || session.aborted) return false;
    accumulatedStdin += text.endsWith('\n') ? text : `${text}\n`;
    executeStep().catch((err) => {
      finishOnline({ verdict: 'RUNTIME_ERROR', stderr: err.message || 'Execution error.', runtimeMs: 0 });
    });
    return true;
  };

  session.endInput = () => {
    if (session.finished || session.aborted) return false;
    const rawErr = lastResult?.stderr || '';
    const cleanErr = rawErr.includes(NEED_INPUT_MARKER)
      ? 'End of input (EOF) reached.'
      : (rawErr || 'End of input (EOF) reached.');
    emit('stderr', { chunk: cleanErr });
    finishOnline({ verdict: 'RUNTIME_ERROR', stderr: cleanErr, runtimeMs: lastResult?.runtimeMs || 0 });
    return true;
  };

  await executeStep();
}

async function startInteractiveSession({ language, code, emit }) {
  const langKey = normalizeLanguage(language);
  if (!langKey) {
    emit('done', { verdict: 'RUNTIME_ERROR', stderr: `Unsupported language: ${language}`, runtimeMs: 0 });
    return null;
  }

  const sessionId = uuidv4();
  const tools = resolveLocalTools(langKey);

  if (tools) {
    await startLocalInteractiveSession({ sessionId, langKey, tools, code: code || '', emit });
  } else {
    await startOnlineInteractiveSession({ sessionId, langKey, code: code || '', emit });
  }
  return sessionId;
}

function sendSessionInput(sessionId, input) {
  const session = activeSessions.get(sessionId);
  if (!session) return false;
  return session.sendInput(input);
}

function endSessionInput(sessionId) {
  const session = activeSessions.get(sessionId);
  if (!session) return false;
  return session.endInput();
}

function stopSession(sessionId) {
  const session = activeSessions.get(sessionId);
  if (!session) return false;
  session.stop();
  return true;
}

// ----- PUBLIC FUNCTION --------------------------------------------------------
// Synchronous one-shot runner used by /compile and problem test-case judge.
async function runCode(language, code, stdin) {
  const langKey = normalizeLanguage(language);
  if (!langKey) {
    return { verdict: 'RUNTIME_ERROR', stdout: '', stderr: `Unsupported language: ${language}`, runtimeMs: 0 };
  }

  // A) Try the compilers installed on this machine.
  try {
    const local = await runLocally(langKey, code || '', stdin || '');
    if (local) return local;
  } catch (err) {
    console.error('[compiler] local run failed:', err);
    // fall through to the online backups
  }

  // B) Not installed locally -> try the online compilers one by one.
  return runOnlineFallback(langKey, code, stdin);
}

// Handy for the /compiler-status check and for debugging.
function getInstalledCompilers() {
  const status = {};
  for (const [key, lang] of Object.entries(LANGUAGES)) {
    const list = lang.compilers || lang.interpreters;
    status[key] = findBinary(list) || null;
  }
  return status;
}

module.exports = {
  runCode,
  getInstalledCompilers,
  normalizeLanguage,
  startInteractiveSession,
  sendSessionInput,
  endSessionInput,
  stopSession,
};

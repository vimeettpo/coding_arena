# Online Compiler - how it works

Files changed / added (everything else is untouched):
- `src/modules/submission/judge/universalCompiler.js`  (NEW - the compiler engine)
- `src/modules/submission/judge/dockerJudgeService.js` (2 small edits: import + use the new engine)
- `test_compiler.js` (NEW - optional self-test: `node test_compiler.js`)

## How it runs your code
1. Uses compilers installed on the machine running the backend (works offline).
2. If a compiler is missing, it falls back to free online compilers (Wandbox, then Piston).
3. Your stdin text is sent to the program, so scanf / cin / input() / Scanner / readline work.

## Install the compilers (so everything runs locally)
Check with `node test_compiler.js` - it prints which compiler was found for each language.

| Language   | Needs                  | Windows                                  | Linux / Mac                         |
|------------|------------------------|------------------------------------------|-------------------------------------|
| C / C++    | gcc, g++               | MSYS2 / MinGW-w64 (add `bin` to PATH)    | `sudo apt install build-essential`  |
| Java       | JDK (javac AND java)   | Install any JDK 17+                      | `sudo apt install default-jdk`      |
| Python     | python3                | python.org (tick "Add to PATH")          | `sudo apt install python3`          |
| JavaScript | node                   | Already installed (backend uses it)      | Already installed                   |
| Go         | go                     | go.dev/dl                                | `sudo apt install golang`           |
| Rust       | rustc                  | rustup.rs                                | rustup.rs                           |

Restart the backend after installing anything.

## Keep in .env
`JUDGE_DISABLED=true`   (this selects the new engine; set to false only if you use the Docker judge)

## Security note
This engine runs code directly on the server (no Docker sandbox). Fine for local / college-lab use.
For a public deployment, use the Docker judge or require login on `POST /api/problems/compile`.

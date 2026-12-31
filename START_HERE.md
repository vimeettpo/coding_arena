# Coding Arena - how to run

1. Backend:   cd backend  && npm install && npm run dev      (runs on http://localhost:8080)
2. Frontend:  cd frontend && npm install && npm run dev      (runs on http://localhost:5173)
3. Keep JUDGE_DISABLED=true in backend/.env
4. Optional compiler check: cd backend && node test_compiler.js
   (install gcc / g++ / JDK / python / go / rust for the languages you want - see backend/README_COMPILER.md)

import api from './api';

const parseSseBlock = (block) => {
  let event = 'message';
  const dataLines = [];
  for (const rawLine of block.split(/\r?\n/)) {
    if (rawLine.startsWith('event:')) {
      event = rawLine.slice(6).trim();
    } else if (rawLine.startsWith('data:')) {
      dataLines.push(rawLine.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  const rawData = dataLines.join('\n');
  try {
    return { event, data: JSON.parse(rawData) };
  } catch {
    return { event, data: rawData };
  }
};

const problemService = {
  list: (params) => api.get('/problems', { params }).then((r) => r.data),
  getBySlug: (slug) => api.get(`/problems/${slug}`).then((r) => r.data),
  compile: (payload) => api.post('/problems/compile', payload).then((r) => r.data),
  compileInput: (payload) => api.post('/problems/compile/input', payload).then((r) => r.data),
  compileEof: (payload) => api.post('/problems/compile/eof', payload).then((r) => r.data),
  compileStop: (payload) => api.post('/problems/compile/stop', payload).then((r) => r.data),
  compileStream: async ({ language, code }, onEvent, signal) => {
    const baseUrl = api.defaults.baseURL || '/api';
    const token = localStorage.getItem('ca_access_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(`${baseUrl}/problems/compile/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ language, code }),
      signal,
    });

    if (!response.ok || !response.body) {
      let msg = `Execution failed (HTTP ${response.status})`;
      try {
        const errJson = await response.json();
        msg = errJson?.message || msg;
      } catch {
        // ignore JSON parse failure
      }
      throw new Error(msg);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || '';
      for (const part of parts) {
        const parsed = parseSseBlock(part);
        if (parsed) onEvent(parsed.event, parsed.data);
      }
    }

    if (buffer.trim()) {
      const parsed = parseSseBlock(buffer);
      if (parsed) onEvent(parsed.event, parsed.data);
    }
  },
  // contestId is optional. When present it is sent as ?contestId=... so the
  // backend can enforce contest rules and save the submission to the contest.
  run: (slug, payload, contestId) =>
    api.post(`/problems/${slug}/run`, payload, { params: contestId ? { contestId } : {} }).then((r) => r.data),
  submit: (slug, payload, contestId) =>
    api.post(`/problems/${slug}/submit`, payload, { params: contestId ? { contestId } : {} }).then((r) => r.data),
  submissions: (slug, contestId) =>
    api.get(`/problems/${slug}/submissions`, { params: contestId ? { contestId } : {} }).then((r) => r.data),
};

export default problemService;

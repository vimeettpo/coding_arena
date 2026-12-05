import { useState, useRef, useEffect, useCallback } from 'react';
import problemService from '@/services/problemService';

export const useInteractiveCompiler = () => {
  const [isRunning, setIsRunning] = useState(false);
  const [promptMode, setPromptMode] = useState('none'); // 'none' | 'interactive' | 'line'
  const [statusMessage, setStatusMessage] = useState('');
  const [terminalEntries, setTerminalEntries] = useState([]); // [{ id, kind: 'stdout' | 'stderr' | 'input', text }]
  const [resultMeta, setResultMeta] = useState(null); // { verdict, runtimeMs, label? }
  const [inputDraft, setInputDraft] = useState('');
  const [isSendingInput, setIsSendingInput] = useState(false);

  const abortRef = useRef(null);
  const sessionIdRef = useRef(null);
  const terminalEndRef = useRef(null);
  const runtimeInputRef = useRef(null);
  const entryCounterRef = useRef(0);

  const appendEntry = useCallback((kind, text) => {
    if (!text) return;
    entryCounterRef.current += 1;
    const id = entryCounterRef.current;
    setTerminalEntries((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.kind === kind) {
        const updated = [...prev];
        updated[updated.length - 1] = { ...last, text: last.text + text };
        return updated;
      }
      return [...prev, { id, kind, text }];
    });
  }, []);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [terminalEntries, promptMode, resultMeta, statusMessage]);

  useEffect(() => {
    if (promptMode !== 'none') {
      runtimeInputRef.current?.focus();
    }
  }, [promptMode, terminalEntries.length]);

  useEffect(() => {
    return () => {
      if (sessionIdRef.current) {
        problemService.compileStop({ sessionId: sessionIdRef.current }).catch(() => {});
      }
      abortRef.current?.abort();
    };
  }, []);

  const stopRun = useCallback(async () => {
    const activeId = sessionIdRef.current;
    sessionIdRef.current = null;
    if (activeId) {
      problemService.compileStop({ sessionId: activeId }).catch(() => {});
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setIsRunning(false);
    setPromptMode('none');
    setStatusMessage('');
  }, []);

  const resetConsole = useCallback(() => {
    setTerminalEntries([]);
    setResultMeta(null);
    setPromptMode('none');
    setStatusMessage('');
    setInputDraft('');
    setIsSendingInput(false);
  }, []);

  const clearConsole = useCallback(() => {
    if (isRunning) {
      stopRun();
    }
    resetConsole();
  }, [isRunning, stopRun, resetConsole]);

  const setStaticStatus = useCallback((message) => {
    resetConsole();
    setIsRunning(true);
    setStatusMessage(message);
  }, [resetConsole]);

  const showStaticResult = useCallback(({ verdict, text, runtimeMs = null, isError = false, label = null }) => {
    setIsRunning(false);
    setPromptMode('none');
    setStatusMessage('');
    setIsSendingInput(false);
    setTerminalEntries([]);
    if (text) {
      appendEntry(isError ? 'stderr' : 'stdout', text);
    }
    setResultMeta({
      verdict: verdict || (isError ? 'RUNTIME_ERROR' : 'ACCEPTED'),
      runtimeMs,
      label,
      isError,
    });
  }, [appendEntry]);

  const startStreamRun = useCallback(async ({ language, code, startingMessage }) => {
    if (isRunning) return;
    resetConsole();
    setIsRunning(true);
    setStatusMessage(startingMessage || 'Starting runtime…');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await problemService.compileStream(
        { language, code },
        (event, data) => {
          if (event === 'session') {
            sessionIdRef.current = data.sessionId || null;
          } else if (event === 'status') {
            setStatusMessage(data.message || 'Running…');
            if (data.interactive && data.phase === 'running') {
              setPromptMode('interactive');
            }
          } else if (event === 'stdout') {
            appendEntry('stdout', data.chunk || '');
          } else if (event === 'stderr') {
            appendEntry('stderr', data.chunk || '');
          } else if (event === 'needs_input') {
            setStatusMessage('');
            setPromptMode(data.promptMode || 'line');
            setIsSendingInput(false);
          } else if (event === 'done') {
            sessionIdRef.current = null;
            setIsRunning(false);
            setPromptMode('none');
            setStatusMessage('');
            setIsSendingInput(false);
            setResultMeta({
              verdict: data.verdict || 'ACCEPTED',
              runtimeMs: data.runtimeMs ?? 0,
            });
          }
        },
        controller.signal
      );
    } catch (err) {
      if (err.name !== 'AbortError') {
        appendEntry('stderr', err.message || 'Execution error.');
        setResultMeta({ verdict: 'RUNTIME_ERROR', runtimeMs: 0 });
      }
    } finally {
      sessionIdRef.current = null;
      setIsRunning(false);
      setPromptMode('none');
      setStatusMessage('');
      setIsSendingInput(false);
      abortRef.current = null;
    }
  }, [isRunning, resetConsole, appendEntry]);

  const sendInput = useCallback(async () => {
    const activeId = sessionIdRef.current;
    if (!activeId || isSendingInput) return;

    const payload = `${inputDraft}\n`;
    appendEntry('input', payload);
    setInputDraft('');

    if (promptMode === 'line') {
      setIsSendingInput(true);
      setPromptMode('none');
      setStatusMessage('Running…');
    }

    try {
      await problemService.compileInput({ sessionId: activeId, input: payload });
    } catch (err) {
      appendEntry('stderr', err.response?.data?.message || err.message || 'Failed to send input.');
    } finally {
      setIsSendingInput(false);
    }
  }, [inputDraft, isSendingInput, promptMode, appendEntry]);

  const sendEof = useCallback(async () => {
    const activeId = sessionIdRef.current;
    if (!activeId) return;
    try {
      await problemService.compileEof({ sessionId: activeId });
    } catch {
      // ignore if session already finished
    }
  }, []);

  return {
    isRunning,
    promptMode,
    statusMessage,
    terminalEntries,
    resultMeta,
    inputDraft,
    setInputDraft,
    isSendingInput,
    terminalEndRef,
    runtimeInputRef,
    startStreamRun,
    stopRun,
    clearConsole,
    resetConsole,
    setStaticStatus,
    showStaticResult,
    sendInput,
    sendEof,
  };
};

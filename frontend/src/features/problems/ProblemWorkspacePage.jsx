import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  Box,
  Paper,
  Typography,
  Tabs,
  Tab,
  Stack,
  Chip,
  Select,
  MenuItem,
  IconButton,
  Button,
  Tooltip,
} from '@mui/material';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import StopRoundedIcon from '@mui/icons-material/StopRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import FullscreenRoundedIcon from '@mui/icons-material/FullscreenRounded';
import FullscreenExitRoundedIcon from '@mui/icons-material/FullscreenExitRounded';
import TextDecreaseRoundedIcon from '@mui/icons-material/TextDecreaseRounded';
import TextIncreaseRoundedIcon from '@mui/icons-material/TextIncreaseRounded';
import VerdictChip from '@/components/common/VerdictChip';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { setLanguage, toggleTheme, setFontSize } from '@/features/editor/editorSlice';
import { defineMonacoThemes, LANGUAGE_BOILERPLATE, MONACO_LANGUAGE_ID } from './monacoConfig';
import { getProblemBySlug } from './mockProblems';
import problemService from '@/services/problemService';

const DIFFICULTY_STYLES = {
  Easy: { color: '#15803D', bgcolor: '#DCFCE7', border: '1px solid #BBF7D0' },
  Medium: { color: '#B45309', bgcolor: '#FEF3C7', border: '1px solid #FDE68A' },
  Hard: { color: '#B91C1C', bgcolor: '#FEE2E2', border: '1px solid #FECACA' },
};

const DEFAULT_PROBLEM = {
  title: 'Loading Problem...',
  difficulty: 'Easy',
  timeLimitMs: 1000,
  memoryLimitMb: 256,
  description: '',
  examples: [],
  constraints: [],
  hints: [],
  tags: [],
};

const PHASE_LABEL = {
  idle: 'Ready',
  compiling: 'Compiling...',
  running: 'Running',
  waiting: 'Awaiting Input',
  done: 'Finished',
};

const MONO = "'JetBrains Mono', monospace";

const RESULT_LABEL = {
  ACCEPTED: 'Execution Success',
  COMPILATION_ERROR: 'Compilation Error',
  RUNTIME_ERROR: 'Runtime Error',
  TIME_LIMIT_EXCEEDED: 'Time Limit Exceeded',
  MEMORY_LIMIT_EXCEEDED: 'Memory Limit Exceeded',
};
const LINE_COLOR = { stdout: '#0F172A', stderr: '#B91C1C', stdin: '#0284C7' };

const ProblemWorkspacePage = () => {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const contestId = searchParams.get('contestId'); // set when opened from a contest
  const navigate = useNavigate();
  const fallbackProblem = getProblemBySlug(slug) || DEFAULT_PROBLEM;
  const [problem, setProblem] = useState(fallbackProblem);
  const dispatch = useAppDispatch();
  const { language, monacoTheme, fontSize } = useAppSelector((s) => s.editor);

  const [code, setCode] = useState(LANGUAGE_BOILERPLATE[language] || '');
  const [leftTab, setLeftTab] = useState('description');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showDescription, setShowDescription] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1500);
  const workspaceRef = useRef(null);

  // Interactive terminal state (same behaviour as the Online Compiler page)
  const [lines, setLines] = useState([]); // [{ type: 'stdout' | 'stderr' | 'stdin', text }]
  const [phase, setPhase] = useState('idle'); // idle | compiling | running | waiting | done
  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState(null); // { verdict, runtimeMs }
  const [inputValue, setInputValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState(null);
  const sessionRef = useRef(null);
  const abortRef = useRef(null);
  const gotStderrRef = useRef(false);
  const termRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    problemService
      .getBySlug(slug)
      .then((res) => {
        if (res.data) {
          setProblem({ ...DEFAULT_PROBLEM, ...res.data });
        }
      })
      .catch(() => {
        const mock = getProblemBySlug(slug);
        if (mock) setProblem(mock);
      });
  }, [slug]);

  // Keep the terminal scrolled to the latest output
  useEffect(() => {
    if (termRef.current) termRef.current.scrollTop = termRef.current.scrollHeight;
  }, [lines, submitResult, phase]);

  // A program that stopped printing in the middle of a line (e.g. "Enter a no.:") is waiting for input
  useEffect(() => {
    if (!isRunning || phase !== 'running') return undefined;
    const last = lines[lines.length - 1];
    if (!last || last.type !== 'stdout' || last.text.endsWith('\n')) return undefined;
    const t = setTimeout(() => setPhase((p) => (p === 'running' ? 'waiting' : p)), 500);
    return () => clearTimeout(t);
  }, [lines, phase, isRunning]);

  // Focus the input box whenever the program can accept input
  useEffect(() => {
    if (isRunning && phase !== 'compiling') inputRef.current?.focus();
  }, [isRunning, phase]);

  // Stop any running session when leaving the page
  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (sessionRef.current) problemService.compileStop({ sessionId: sessionRef.current }).catch(() => {});
    },
    []
  );

  const append = useCallback((type, text) => {
    if (!text) return;
    setLines((prev) => [...prev, { type, text }]);
  }, []);

  const handleLanguageChange = (e) => {
    const lang = e.target.value;
    dispatch(setLanguage(lang));
    setCode(LANGUAGE_BOILERPLATE[lang]);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      workspaceRef.current?.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const stopRun = () => {
    if (sessionRef.current) problemService.compileStop({ sessionId: sessionRef.current }).catch(() => {});
    abortRef.current?.abort();
    setIsRunning(false);
    setPhase('done');
  };

  const handleRun = async () => {
    if (isRunning) {
      stopRun();
      return;
    }
    setLines([]);
    setRunResult(null);
    setSubmitResult(null);
    setInputValue('');
    gotStderrRef.current = false;
    sessionRef.current = null;
    setPhase('compiling');
    setIsRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await problemService.compileStream(
        { language, code },
        (event, data) => {
          switch (event) {
            case 'session':
              sessionRef.current = data.sessionId;
              break;
            case 'status':
              setPhase(data.phase === 'compiling' ? 'compiling' : 'running');
              break;
            case 'stdout':
              append('stdout', data.chunk);
              break;
            case 'stderr':
              gotStderrRef.current = true;
              append('stderr', data.chunk);
              break;
            case 'needs_input':
              setPhase('waiting');
              break;
            case 'done':
              if (data.stderr && !gotStderrRef.current && data.verdict !== 'ACCEPTED') {
                append('stderr', data.stderr);
              }
              setRunResult({ verdict: data.verdict, runtimeMs: data.runtimeMs });
              setIsRunning(false);
              setPhase('done');
              break;
            default:
              break;
          }
        },
        controller.signal
      );
    } catch (err) {
      if (err.name !== 'AbortError') append('stderr', err.message || 'Failed to execute code.');
    } finally {
      setIsRunning(false);
      setPhase((p) => (p === 'idle' ? p : 'done'));
    }
  };

  const sendInput = async () => {
    if (!sessionRef.current) return;
    const text = inputValue;
    setInputValue('');
    append('stdin', `${text}\n`);
    setPhase('running');
    try {
      await problemService.compileInput({ sessionId: sessionRef.current, input: `${text}\n` });
    } catch {
      append('stderr', 'Could not send input to the program.\n');
    }
  };

  const sendEof = async () => {
    if (!sessionRef.current) return;
    try {
      await problemService.compileEof({ sessionId: sessionRef.current });
    } catch {
      // ignore
    }
  };

  const handleSubmit = async () => {
    if (isRunning) stopRun();
    setIsSubmitting(true);
    setLines([]);
    setRunResult(null);
    setSubmitResult(null);
    setPhase('idle');
    try {
      const res = await problemService.submit(slug, { language, code }, contestId);
      const data = res.data || res;
      setSubmitResult({
        verdict: data.verdict || 'ACCEPTED',
        passed: data.testCasesPassed ?? 0,
        total: data.testCasesTotal ?? 0,
        runtimeMs: data.runtimeMs || 0,
        judgeOutput: data.judgeOutput || '',
      });
    } catch (err) {
      setSubmitResult({
        verdict: null,
        message: `Submission failed: ${err.response?.data?.message || err.message || 'please try again.'}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const constraintsList = useMemo(() => {
    if (!problem?.constraints) return [];
    if (Array.isArray(problem.constraints)) return problem.constraints;
    if (typeof problem.constraints === 'string') {
      return problem.constraints.split('\n').map((s) => s.trim()).filter(Boolean);
    }
    return [];
  }, [problem?.constraints]);

  const diffLabel = problem?.difficulty
    ? problem.difficulty.charAt(0).toUpperCase() + problem.difficulty.slice(1).toLowerCase()
    : 'Easy';
  const diffStyle = DIFFICULTY_STYLES[diffLabel] || DIFFICULTY_STYLES.Easy;

  return (
    <Box
      ref={workspaceRef}
      sx={{
        height: isFullscreen ? '100vh' : 'calc(100vh - 80px)',
        p: isFullscreen ? 2 : 0,
        bgcolor: isFullscreen ? '#F8FAFC' : 'transparent',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Header Bar */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        justifyContent="space-between"
        gap={2}
        sx={{ mb: 2 }}
      >
        <Box>
          {contestId && (
            <Button
              size="small"
              onClick={() => navigate(`/contests/${contestId}`)}
              sx={{ textTransform: 'none', mb: 0.5, ml: -1, color: '#475569', fontWeight: 600 }}
            >
              ← Back to contest
            </Button>
          )}
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Typography variant="h5" sx={{ fontWeight: 700, color: '#0F172A', fontSize: '1.3rem' }}>
              {problem.title || 'Coding Problem'}
            </Typography>
            <Chip
              label={diffLabel}
              size="small"
              sx={{
                fontWeight: 700,
                fontSize: '0.75rem',
                height: 24,
                ...diffStyle,
              }}
            />
            {contestId && (
              <Chip
                label="Contest"
                size="small"
                sx={{ fontWeight: 700, fontSize: '0.75rem', height: 24, bgcolor: '#FEF3C7', color: '#B45309' }}
              />
            )}
          </Stack>
          <Stack direction="row" spacing={1} sx={{ mt: 0.5, alignItems: 'center' }}>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 500 }}>
              Time Limit: {problem.timeLimitMs || 1000} ms
            </Typography>
            <Typography variant="caption" sx={{ color: '#CBD5E1' }}>•</Typography>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 500 }}>
              Memory Limit: {problem.memoryLimitMb || 256} MB
            </Typography>
          </Stack>
        </Box>

        <Stack direction="row" spacing={1.5} alignItems="center">
          <Button
            variant="text"
            onClick={() => setShowDescription((v) => !v)}
            sx={{ textTransform: 'none', fontWeight: 600, color: '#475569', display: { xs: 'none', md: 'inline-flex' } }}
          >
            {showDescription ? 'Hide problem' : 'Show problem'}
          </Button>
          <Button
            variant="contained"
            color="primary"
            startIcon={<SendRoundedIcon />}
            onClick={handleSubmit}
            disabled={isSubmitting}
            sx={{
              fontWeight: 700,
              textTransform: 'none',
              px: 3,
              boxShadow: '0 2px 8px rgba(245, 158, 11, 0.25)',
            }}
          >
            {isSubmitting ? 'Submitting...' : 'Submit Solution'}
          </Button>
        </Stack>
      </Stack>

      {/* Main Workspace Panels */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gap: 2,
          gridTemplateColumns: {
            xs: '1fr',
            md: showDescription ? '300px minmax(0, 3fr) minmax(0, 2fr)' : 'minmax(0, 3fr) minmax(0, 2fr)',
          },
          gridAutoRows: { xs: 'auto', md: '100%' },
        }}
      >
        {/* Left: Problem Description Panel (can be hidden to give code + console more room) */}
        {showDescription && (
        <Box sx={{ minHeight: 0, height: { xs: 'auto', md: '100%' } }}>
          <Paper
            elevation={0}
            sx={{
              borderRadius: 3,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid #E2E8F0',
              bgcolor: '#FFFFFF',
            }}
          >
            <Tabs
              value={leftTab}
              onChange={(_, v) => setLeftTab(v)}
              sx={{
                borderBottom: '1px solid #E2E8F0',
                minHeight: 44,
                px: 1.5,
                bgcolor: '#FAFAFA',
                '& .MuiTab-root': {
                  minHeight: 44,
                  textTransform: 'none',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  color: '#64748B',
                  '&.Mui-selected': {
                    color: '#D97706',
                  },
                },
                '& .MuiTabs-indicator': {
                  bgcolor: '#F59E0B',
                  height: 3,
                  borderRadius: '3px 3px 0 0',
                },
              }}
            >
              <Tab value="description" label="Description" />
              <Tab value="hints" label={`Hints (${(problem.hints || []).length})`} />
              <Tab value="submissions" label="Submissions" />
            </Tabs>

            <Box sx={{ p: 3, overflow: 'auto', flex: 1 }}>
              {leftTab === 'description' && (
                <>
                  <Typography variant="body1" sx={{ color: '#334155', lineHeight: 1.8, mb: 3, fontSize: '0.9375rem' }}>
                    {problem.description || 'No description provided.'}
                  </Typography>

                  {(problem.examples || []).length > 0 && (
                    <>
                      <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 700, color: '#0F172A' }}>
                        Examples
                      </Typography>
                      <Stack spacing={2} sx={{ mb: 3 }}>
                        {problem.examples.map((ex, i) => (
                          <Paper
                            key={i}
                            elevation={0}
                            sx={{
                              p: 2,
                              bgcolor: '#F8FAFC',
                              borderRadius: 2,
                              border: '1px solid #E2E8F0',
                            }}
                          >
                            <Typography
                              variant="caption"
                              sx={{
                                display: 'block',
                                color: '#475569',
                                fontFamily: "'JetBrains Mono', monospace",
                                fontWeight: 500,
                              }}
                            >
                              <strong style={{ color: '#0F172A' }}>Input:</strong> {ex.input}
                            </Typography>
                            <Typography
                              variant="caption"
                              sx={{
                                display: 'block',
                                color: '#15803D',
                                fontFamily: "'JetBrains Mono', monospace",
                                fontWeight: 600,
                                mt: 0.75,
                              }}
                            >
                              <strong style={{ color: '#0F172A' }}>Output:</strong> {ex.output}
                            </Typography>
                            {ex.explanation && (
                              <Typography variant="caption" sx={{ display: 'block', mt: 1, color: '#64748B', lineHeight: 1.5 }}>
                                <strong style={{ color: '#0F172A' }}>Explanation:</strong> {ex.explanation}
                              </Typography>
                            )}
                          </Paper>
                        ))}
                      </Stack>
                    </>
                  )}

                  {constraintsList.length > 0 && (
                    <>
                      <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 700, color: '#0F172A' }}>
                        Constraints
                      </Typography>
                      <Stack component="ul" sx={{ pl: 2.5, m: 0 }} spacing={0.75}>
                        {constraintsList.map((c, i) => (
                          <Typography
                            component="li"
                            key={i}
                            variant="caption"
                            sx={{
                              color: '#475569',
                              fontFamily: "'JetBrains Mono', monospace",
                              fontSize: '0.8125rem',
                            }}
                          >
                            {c}
                          </Typography>
                        ))}
                      </Stack>
                    </>
                  )}

                  {(problem.tags || []).length > 0 && (
                    <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mt: 3, pt: 2, borderTop: '1px solid #F1F5F9' }}>
                      {problem.tags.map((t) => (
                        <Chip
                          key={t}
                          size="small"
                          label={t}
                          sx={{
                            bgcolor: '#F1F5F9',
                            color: '#475569',
                            fontSize: '0.75rem',
                            fontWeight: 500,
                            borderRadius: 1,
                          }}
                        />
                      ))}
                    </Stack>
                  )}
                </>
              )}

              {leftTab === 'hints' && (
                <Stack spacing={1.5}>
                  {(problem.hints || []).length > 0 ? (
                    problem.hints.map((h, i) => (
                      <Paper
                        key={i}
                        elevation={0}
                        sx={{
                          p: 2.5,
                          bgcolor: '#FEF3C7',
                          border: '1px solid #FDE68A',
                          borderRadius: 2,
                        }}
                      >
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#92400E', mb: 0.5 }}>
                          Hint {i + 1}
                        </Typography>
                        <Typography variant="body2" sx={{ color: '#78350F', lineHeight: 1.6 }}>
                          {h}
                        </Typography>
                      </Paper>
                    ))
                  ) : (
                    <Typography variant="body2" sx={{ color: '#64748B', py: 2 }}>
                      No hints provided for this problem. You've got this!
                    </Typography>
                  )}
                </Stack>
              )}

              {leftTab === 'submissions' && (
                <Box sx={{ textAlign: 'center', py: 6 }}>
                  <Typography variant="body2" sx={{ color: '#64748B' }}>
                    No previous submissions recorded in this session. Submit your code to see history and analytics here.
                  </Typography>
                </Box>
              )}
            </Box>
          </Paper>
        </Box>

        )}

        {/* Middle: large code editor */}
        <Box sx={{ minHeight: 0, height: { xs: 560, md: '100%' } }}>
          <Paper
            elevation={0}
            sx={{
              borderRadius: 3,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid #E2E8F0',
              bgcolor: '#FFFFFF',
            }}
          >
            {/* Editor Toolbar */}
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              sx={{ px: 2, py: 1, borderBottom: '1px solid #E2E8F0', bgcolor: '#FAFAFA' }}
            >
              <Select
                value={language}
                onChange={handleLanguageChange}
                size="small"
                variant="outlined"
                disabled={isRunning}
                sx={{
                  fontFamily: MONO,
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  bgcolor: '#FFFFFF',
                  borderRadius: 1.5,
                  height: 32,
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#E2E8F0' },
                }}
              >
                <MenuItem value="java">Java 17</MenuItem>
                <MenuItem value="python">Python 3.10</MenuItem>
                <MenuItem value="cpp">C++ 20</MenuItem>
                <MenuItem value="c">C (GCC)</MenuItem>
                <MenuItem value="javascript">JavaScript (Node.js)</MenuItem>
              </Select>

              <Stack direction="row" spacing={0.5} alignItems="center">
                <Tooltip title="Decrease font size">
                  <IconButton size="small" onClick={() => dispatch(setFontSize(Math.max(11, fontSize - 1)))} sx={{ color: '#64748B' }}>
                    <TextDecreaseRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Increase font size">
                  <IconButton size="small" onClick={() => dispatch(setFontSize(Math.min(22, fontSize + 1)))} sx={{ color: '#64748B' }}>
                    <TextIncreaseRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Toggle light/dark editor theme">
                  <IconButton size="small" onClick={() => dispatch(toggleTheme())} sx={{ color: '#64748B' }}>
                    {monacoTheme === 'ca-dark' ? <DarkModeRoundedIcon fontSize="small" /> : <LightModeRoundedIcon fontSize="small" />}
                  </IconButton>
                </Tooltip>
                <Tooltip title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}>
                  <IconButton size="small" onClick={toggleFullscreen} sx={{ color: '#64748B' }}>
                    {isFullscreen ? <FullscreenExitRoundedIcon fontSize="small" /> : <FullscreenRoundedIcon fontSize="small" />}
                  </IconButton>
                </Tooltip>
                <Button
                  size="small"
                  variant="contained"
                  disableElevation
                  startIcon={isRunning ? <StopRoundedIcon /> : <PlayArrowRoundedIcon />}
                  onClick={handleRun}
                  sx={{
                    ml: 1,
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 2,
                    height: 32,
                    ...(isRunning
                      ? { bgcolor: '#DC2626', color: '#FFFFFF', '&:hover': { bgcolor: '#B91C1C' } }
                      : { bgcolor: '#F59E0B', color: '#0F172A', '&:hover': { bgcolor: '#D97706' } }),
                  }}
                >
                  {isRunning ? 'Stop' : 'Run'}
                </Button>
              </Stack>
            </Stack>

            {/* Monaco Editor: takes all the remaining height */}
            <Box sx={{ flex: 1, minHeight: 320 }}>
              <Editor
                height="100%"
                language={MONACO_LANGUAGE_ID[language]}
                theme={monacoTheme}
                value={code}
                onChange={(val) => setCode(val ?? '')}
                beforeMount={defineMonacoThemes}
                options={{
                  fontSize,
                  minimap: { enabled: false },
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                  fontFamily: MONO,
                  padding: { top: 16 },
                }}
              />
            </Box>

          </Paper>
        </Box>

        {/* Right: Execution Output console, next to the code box */}
        <Box sx={{ minHeight: 0, height: { xs: 420, md: '100%' } }}>
          <Paper
            elevation={0}
            sx={{
              borderRadius: 3,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid #E2E8F0',
              bgcolor: '#FFFFFF',
            }}
          >
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                bgcolor: '#F8FAFC',
              }}
            >
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                sx={{ px: 2, py: 0.75, borderBottom: '1px solid #E2E8F0', bgcolor: '#FFFFFF' }}
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                    Execution Output
                  </Typography>
                  {isRunning && (
                    <Chip
                      size="small"
                      label={PHASE_LABEL[phase]}
                      sx={{
                        height: 20,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        bgcolor: phase === 'waiting' ? '#FEF3C7' : phase === 'running' ? '#E0F2FE' : '#F1F5F9',
                        color: phase === 'waiting' ? '#92400E' : phase === 'running' ? '#0284C7' : '#64748B',
                      }}
                    />
                  )}
                </Stack>
                <Tooltip title="Clear output">
                  <span>
                    <IconButton
                      size="small"
                      disabled={isRunning}
                      onClick={() => {
                        setLines([]);
                        setRunResult(null);
                        setSubmitResult(null);
                        setPhase('idle');
                      }}
                      sx={{ color: '#64748B' }}
                    >
                      <DeleteOutlineRoundedIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>

              <Box ref={termRef} sx={{ flex: 1, overflow: 'auto', px: 2, py: 1.25 }}>
                {runResult && !isRunning && (
                  <Chip
                    size="small"
                    label={RESULT_LABEL[runResult.verdict] || runResult.verdict}
                    sx={{
                      mb: 1,
                      height: 22,
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      fontFamily: MONO,
                      bgcolor: runResult.verdict === 'ACCEPTED' ? '#DCFCE7' : '#FEE2E2',
                      color: runResult.verdict === 'ACCEPTED' ? '#15803D' : '#B91C1C',
                    }}
                  />
                )}
                {submitResult && (
                  <Stack spacing={1} sx={{ mb: 1 }}>
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                      {submitResult.verdict && <VerdictChip verdict={submitResult.verdict} />}
                      {submitResult.total > 0 && (
                        <Typography variant="caption" sx={{ color: '#475569', fontWeight: 600 }}>
                          {submitResult.passed}/{submitResult.total} test cases passed · {submitResult.runtimeMs} ms
                        </Typography>
                      )}
                    </Stack>
                    {(submitResult.message || submitResult.judgeOutput) && (
                      <Typography
                        component="pre"
                        sx={{ m: 0, fontFamily: MONO, fontSize: '0.9375rem', color: '#B91C1C', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                      >
                        {submitResult.message || submitResult.judgeOutput}
                      </Typography>
                    )}
                  </Stack>
                )}

                {!submitResult && lines.length === 0 && phase === 'idle' && (
                  <Typography variant="body2" sx={{ color: '#64748B', fontStyle: 'italic' }}>
                    Click Run to execute your code. Output and input prompts will appear here.
                  </Typography>
                )}
                {phase === 'compiling' && lines.length === 0 && (
                  <Typography variant="body2" sx={{ color: '#D97706', fontWeight: 600 }}>
                    Compiling and running...
                  </Typography>
                )}

                <Box component="pre" sx={{ m: 0, fontFamily: MONO, fontSize: '0.9375rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {lines.map((l, i) => (
                    <span key={i} style={{ color: LINE_COLOR[l.type] }}>
                      {l.text}
                    </span>
                  ))}
                  {isRunning && phase !== 'compiling' && (
                    <input
                      ref={inputRef}
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          sendInput();
                        } else if (e.key === 'd' && e.ctrlKey) {
                          e.preventDefault();
                          sendEof(); // Ctrl+D ends input
                        }
                      }}
                      placeholder={phase === 'waiting' ? 'type input & press Enter' : ''}
                      spellCheck={false}
                      autoComplete="off"
                      style={{
                        width: `${Math.max(inputValue.length + 1, phase === 'waiting' ? 24 : 2)}ch`,
                        minWidth: '2ch',
                        maxWidth: '100%',
                        border: 'none',
                        borderBottom: '1px solid #94A3B8',
                        background: 'transparent',
                        outline: 'none',
                        padding: 0,
                        font: 'inherit',
                        color: '#0284C7',
                      }}
                    />
                  )}
                </Box>
                {isRunning && phase !== 'compiling' && (
                  <Typography variant="caption" sx={{ color: '#94A3B8', display: 'block', mt: 0.75 }}>
                    Running...
                  </Typography>
                )}

                {runResult && !isRunning && (
                  <Typography variant="caption" sx={{ display: 'block', mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                    Execution time: {runResult.runtimeMs || 0} ms
                  </Typography>
                )}
              </Box>

            </Box>
          </Paper>
        </Box>
      </Box>
    </Box>
  );
};

export default ProblemWorkspacePage;

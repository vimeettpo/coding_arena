import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Box,
  Typography,
  Paper,
  Stack,
  Button,
  Radio,
  RadioGroup,
  FormControlLabel,
  FormControl,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  Skeleton,
  Tabs,
  Tab,
  Select,
  MenuItem,
  IconButton,
  Tooltip,
} from '@mui/material';

import TimerRoundedIcon from '@mui/icons-material/TimerRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import StopRoundedIcon from '@mui/icons-material/StopRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import CodeRoundedIcon from '@mui/icons-material/CodeRounded';
import QuizRoundedIcon from '@mui/icons-material/QuizRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import TextDecreaseRoundedIcon from '@mui/icons-material/TextDecreaseRounded';
import TextIncreaseRoundedIcon from '@mui/icons-material/TextIncreaseRounded';

import Editor from '@monaco-editor/react';
import { useParams, useNavigate } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { toggleTheme, setFontSize } from '@/features/editor/editorSlice';
import quizService from '@/services/quizService';
import problemService from '@/services/problemService';
import {
  LANGUAGE_BOILERPLATE,
  MONACO_LANGUAGE_ID,
  defineMonacoThemes,
} from '../problems/monacoConfig';
import { useInteractiveCompiler } from '../compiler/useInteractiveCompiler';
import RuntimeConsolePanel from '../compiler/RuntimeConsolePanel';

const ALL_LANGUAGES = [
  { key: 'JAVA', label: 'Java', monaco: 'java', filename: 'Main.java' },
  { key: 'PYTHON', label: 'Python 3', monaco: 'python', filename: 'main.py' },
  { key: 'CPP', label: 'C++', monaco: 'cpp', filename: 'main.cpp' },
  { key: 'C', label: 'C', monaco: 'c', filename: 'main.c' },
  { key: 'JAVASCRIPT', label: 'JavaScript', monaco: 'javascript', filename: 'script.js' },
  { key: 'GO', label: 'Go', monaco: 'go', filename: 'main.go' },
  { key: 'RUST', label: 'Rust', monaco: 'rust', filename: 'main.rs' },
];

const DEFAULT_QUIZ_LANGUAGE_KEYS = [
  'JAVA',
  'PYTHON',
  'CPP',
  'C',
  'JAVASCRIPT',
];

const QuizAttemptPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  const { monacoTheme, fontSize } = useAppSelector((s) => s.editor);
  const isDark = monacoTheme === 'ca-dark';

  const [quiz, setQuiz] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Section navigation: 0 = MCQs, 1 = Coding Problems
  const [activeSection, setActiveSection] = useState(0);

  // MCQ state
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({});

  // Coding Problems state
  const [currentProblemIndex, setCurrentProblemIndex] = useState(0);
  const [codingSolutions, setCodingSolutions] = useState({});
  const [codeDrafts, setCodeDrafts] = useState({});
  const [activeLanguage, setActiveLanguage] = useState('JAVA');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [showProblem, setShowProblem] = useState(true);

  const compiler = useInteractiveCompiler();

  // Timer & Confirmation state
  const [timeLeft, setTimeLeft] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    setLoading(true);

    quizService
      .getDetail(id)
      .then((res) => {
        const quizData = res.data;
        setQuiz(quizData);

        if (quizData.allowedLanguages && quizData.allowedLanguages.length > 0) {
          setActiveLanguage(String(quizData.allowedLanguages[0]).toUpperCase());
        }

        if (
          (!quizData.questions || quizData.questions.length === 0) &&
          quizData.codingProblems?.length > 0
        ) {
          setActiveSection(1);
        }

        if (quizData.attempted) {
          return quizService.getResult(id).then((rRes) => setResult(rRes.data));
        } else {
          const nowMs = Date.now();
          const durationMs = (quizData.durationMinutes || 30) * 60 * 1000;
          const endMs = quizData.endTime
            ? new Date(quizData.endTime).getTime()
            : nowMs + durationMs;

          const targetMs = Math.min(nowMs + durationMs, endMs);
          const remainingSecs = Math.max(
            0,
            Math.floor((targetMs - nowMs) / 1000)
          );

          setTimeLeft(remainingSecs);
        }
      })
      .catch((err) =>
        setError(err.response?.data?.message || 'Failed to load test.')
      )
      .finally(() => setLoading(false));
  }, [id]);

  // Filter allowed languages based on Admin test configuration
  const selectableLanguages = useMemo(() => {
    const allowed = Array.isArray(quiz?.allowedLanguages)
      ? quiz.allowedLanguages.map((l) => String(l).toUpperCase())
      : [];

    if (allowed.length === 0) {
      return ALL_LANGUAGES.filter((l) =>
        DEFAULT_QUIZ_LANGUAGE_KEYS.includes(l.key)
      );
    }

    const filtered = ALL_LANGUAGES.filter((l) => allowed.includes(l.key));

    return filtered.length > 0
      ? filtered
      : ALL_LANGUAGES.filter((l) =>
          DEFAULT_QUIZ_LANGUAGE_KEYS.includes(l.key)
        );
  }, [quiz?.allowedLanguages]);

  useEffect(() => {
    if (
      selectableLanguages.length > 0 &&
      !selectableLanguages.some((l) => l.key === activeLanguage)
    ) {
      setActiveLanguage(selectableLanguages[0].key);
    }
  }, [selectableLanguages, activeLanguage]);

  const activeLangMeta = useMemo(
    () =>
      selectableLanguages.find((l) => l.key === activeLanguage) ||
      selectableLanguages[0] ||
      ALL_LANGUAGES[0],
    [selectableLanguages, activeLanguage]
  );

  // Current coding problem
  const currentCodingProblem = useMemo(() => {
    if (!quiz?.codingProblems || quiz.codingProblems.length === 0) {
      return null;
    }

    return (
      quiz.codingProblems[currentProblemIndex] || quiz.codingProblems[0]
    );
  }, [quiz?.codingProblems, currentProblemIndex]);

  const monacoLangId =
    activeLangMeta?.monaco ||
    MONACO_LANGUAGE_ID[activeLanguage.toLowerCase()] ||
    'java';

  const getBoilerplate = (lang) =>
    LANGUAGE_BOILERPLATE[lang.toLowerCase()] || '';

  // Current code in editor
  const currentCode = useMemo(() => {
    if (!currentCodingProblem) return '';

    const draft =
      codeDrafts[currentCodingProblem.problemId]?.[activeLanguage];

    return draft !== undefined ? draft : getBoilerplate(activeLanguage);
  }, [codeDrafts, currentCodingProblem, activeLanguage]);

  const handleSelectOption = (questionId, optionIndex) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: Number(optionIndex),
    }));
  };

  // Save code separately for every problem and language
  const handleCodeChange = (newCode) => {
    if (!currentCodingProblem) return;

    const pId = currentCodingProblem.problemId;

    setCodeDrafts((prev) => ({
      ...prev,
      [pId]: {
        ...(prev[pId] || {}),
        [activeLanguage]: newCode ?? '',
      },
    }));
  };

  const handleLanguageChange = (nextLang) => {
    if (!selectableLanguages.some((l) => l.key === nextLang)) return;

    if (compiler.isRunning) {
      compiler.stopRun();
    }

    setActiveLanguage(nextLang);
    compiler.resetConsole();
  };

  const handleSelectProblem = (idx) => {
    if (compiler.isRunning) {
      compiler.stopRun();
    }

    setCurrentProblemIndex(idx);
    compiler.resetConsole();
  };

  // Run with sample input
  const runProgramWithSample = async (inputText) => {
    if (!currentCodingProblem || compiler.isRunning || verifyingCode) return;

    setVerifyingCode(true);
    compiler.setStaticStatus('Running with sample input…');

    try {
      const slug = currentCodingProblem.slug;
      let res;

      if (slug) {
        res = await problemService.run(slug, {
          language: activeLanguage,
          code: currentCode,
          customInput: inputText,
        });
      } else {
        res = await problemService.compile({
          language: activeLanguage,
          code: currentCode,
          stdin: inputText,
        });
      }

      const data = res.data || res;
      const output = data.output || data.stdout || data.stderr || '';
      const failed = Boolean(
        data.verdict && data.verdict !== 'ACCEPTED'
      );

      compiler.showStaticResult({
        verdict: data.verdict || (failed ? 'RUNTIME_ERROR' : 'ACCEPTED'),
        text: output.trim()
          ? output
          : '(Program finished without printing anything)',
        runtimeMs: data.runtimeMs ?? 0,
        isError: failed,
      });
    } catch (err) {
      compiler.showStaticResult({
        verdict: 'RUNTIME_ERROR',
        text:
          err.response?.data?.message ||
          err.message ||
          'Execution error.',
        isError: true,
      });
    } finally {
      setVerifyingCode(false);
    }
  };

  // Run button
  const handleRunCode = () => {
    if (!currentCodingProblem || verifyingCode) return;

    compiler.startStreamRun({
      language: activeLanguage.toLowerCase(),
      code: currentCode,
      startingMessage: `Preparing ${
        activeLangMeta?.label || activeLanguage
      } runtime…`,
    });
  };

  // Submit and verify code
  const handleSaveProblemCode = async () => {
    if (!currentCodingProblem || compiler.isRunning || verifyingCode) return;

    setVerifyingCode(true);
    compiler.setStaticStatus('Validating solution against test cases…');

    try {
      const slug = currentCodingProblem.slug;
      let res;

      if (slug) {
        res = await problemService.submit(slug, {
          language: activeLanguage,
          code: currentCode,
        });
      } else {
        res = await problemService.compile({
          language: activeLanguage,
          code: currentCode,
          stdin: '',
        });
      }

      const data = res.data || res;
      const isAccepted =
        data.verdict === 'ACCEPTED' || data.success;

      const points = isAccepted
        ? currentCodingProblem.points || 20
        : 0;

      setCodingSolutions((prev) => ({
        ...prev,
        [currentCodingProblem.problemId]: {
          problemId: currentCodingProblem.problemId,
          code: currentCode,
          language: activeLanguage,
          score: points,
          status: isAccepted
            ? 'ACCEPTED'
            : data.verdict || 'WRONG_ANSWER',
        },
      }));

      compiler.showStaticResult({
        verdict: isAccepted
          ? 'ACCEPTED'
          : data.verdict || 'WRONG_ANSWER',
        label: isAccepted
          ? 'Solution Verified'
          : 'Verification Failed',
        text: isAccepted
          ? `✓ Accepted! All test cases passed (${points}/${
              currentCodingProblem.points || 20
            } points awarded).`
          : `✗ Test evaluation: ${
              data.judgeOutput ||
              data.verdict ||
              'Wrong Answer or Runtime Error'
            }`,
        runtimeMs: data.runtimeMs ?? null,
        isError: !isAccepted,
      });
    } catch (err) {
      compiler.showStaticResult({
        verdict: 'RUNTIME_ERROR',
        label: 'Verification Error',
        text:
          err.response?.data?.message || 'Verification error.',
        isError: true,
      });
    } finally {
      setVerifyingCode(false);
    }
  };

  // Final Assessment Submit
  const handleFinalSubmit = useCallback(() => {
    if (submitting) return;

    setSubmitting(true);
    setShowConfirm(false);

    const touchedIds = Array.from(
      new Set([
        ...Object.keys(codingSolutions),
        ...Object.keys(codeDrafts),
      ])
    );

    const codingSubmissionsArray = touchedIds.map((pId) => {
      const verified = codingSolutions[pId];

      if (verified) {
        return {
          problemId: pId,
          code: verified.code || '',
          language: verified.language || activeLanguage,
          score: verified.score || 0,
          status: verified.status || 'SUBMITTED',
        };
      }

      const draftLang =
        Object.keys(codeDrafts[pId] || {})[0] || activeLanguage;

      return {
        problemId: pId,
        code: codeDrafts[pId]?.[draftLang] || '',
        language: draftLang,
        score: 0,
        status: 'SUBMITTED',
      };
    });

    quizService
      .submit(id, {
        answers,
        codingSubmissions: codingSubmissionsArray,
      })
      .then((res) => {
        setResult(res.data);
      })
      .catch((err) =>
        alert(
          err.response?.data?.message || 'Failed to submit test.'
        )
      )
      .finally(() => setSubmitting(false));
  }, [
    submitting,
    codingSolutions,
    codeDrafts,
    activeLanguage,
    id,
    answers,
  ]);

  // Countdown timer effect
  useEffect(() => {
    if (result || timeLeft === null || quiz?.attempted) return;

    if (timeLeft <= 0) {
      handleFinalSubmit();
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft, result, quiz, handleFinalSubmit]);

  const formatTime = (secs) => {
    if (secs === null || secs === undefined) return '00:00';

    const m = Math.floor(secs / 60);
    const s = secs % 60;

    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <Box sx={{ maxWidth: 900, mx: 'auto', p: 3 }}>
        <Skeleton
          variant="text"
          width={300}
          height={40}
          sx={{ mb: 2 }}
        />
        <Skeleton
          variant="rounded"
          height={320}
          sx={{ borderRadius: 3 }}
        />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ maxWidth: 900, mx: 'auto', p: 3 }}>
        <Button
          startIcon={<ArrowBackRoundedIcon />}
          onClick={() => navigate('/quizzes')}
          sx={{ mb: 2 }}
        >
          Back to Tests
        </Button>

        <Typography color="error">{error}</Typography>
      </Box>
    );
  }

  // VIEW 1: SCORECARD / COMPLETED TEST
  if (result) {
    const isPassed =
      result.percentage >= (quiz?.passingPercentage || 40);

    return (
      <Box sx={{ maxWidth: 900, mx: 'auto', pb: 5 }}>
        <Button
          startIcon={<ArrowBackRoundedIcon />}
          onClick={() => navigate('/quizzes')}
          sx={{
            mb: 2.5,
            color: '#64748B',
            fontWeight: 600,
            textTransform: 'none',
          }}
        >
          Back to All Tests
        </Button>

        <Paper
          elevation={0}
          sx={{
            p: 4,
            mb: 3,
            borderRadius: 3,
            bgcolor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            textAlign: 'center',
          }}
        >
          <Box
            sx={{
              display: 'inline-flex',
              p: 2,
              borderRadius: '50%',
              bgcolor: isPassed
                ? 'rgba(16, 185, 129, 0.1)'
                : 'rgba(239, 68, 68, 0.1)',
              color: isPassed ? '#10B981' : '#EF4444',
              mb: 2,
            }}
          >
            {isPassed ? (
              <CheckCircleRoundedIcon sx={{ fontSize: 48 }} />
            ) : (
              <CancelRoundedIcon sx={{ fontSize: 48 }} />
            )}
          </Box>

          <Typography
            variant="h5"
            sx={{
              fontWeight: 800,
              color: '#0F172A',
              mb: 0.5,
            }}
          >
            {isPassed
              ? 'Assessment Completed Successfully!'
              : 'Assessment Concluded'}
          </Typography>

          <Typography
            variant="body2"
            sx={{ color: 'text.secondary', mb: 3 }}
          >
            {result.quizTitle || quiz?.title}
          </Typography>

          <Stack
            direction="row"
            justifyContent="center"
            spacing={{ xs: 2, sm: 4 }}
            divider={<Divider orientation="vertical" flexItem />}
            sx={{ mb: 3 }}
          >
            <Box>
              <Typography
                variant="h4"
                sx={{ fontWeight: 800, color: '#0F172A' }}
              >
                {result.score} / {result.totalMarks}
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: '#64748B', fontWeight: 600 }}
              >
                TOTAL SCORE
              </Typography>
            </Box>

            <Box>
              <Typography
                variant="h4"
                sx={{
                  fontWeight: 800,
                  color: isPassed ? '#10B981' : '#EF4444',
                }}
              >
                {result.percentage}%
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: '#64748B', fontWeight: 600 }}
              >
                PERCENTAGE
              </Typography>
            </Box>

            {result.mcqScore !== undefined &&
              result.codingScore !== undefined && (
                <Box>
                  <Typography
                    variant="h5"
                    sx={{ fontWeight: 800, color: '#7C5CFF' }}
                  >
                    {result.mcqScore} + {result.codingScore}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ color: '#64748B', fontWeight: 600 }}
                  >
                    MCQ + CODING
                  </Typography>
                </Box>
              )}
          </Stack>

          <Chip
            label={
              isPassed
                ? `PASSED (Cutoff: ${quiz?.passingPercentage || 40}%)`
                : `BELOW CUTOFF (${quiz?.passingPercentage || 40}%)`
            }
            sx={{
              bgcolor: isPassed ? '#DCFCE7' : '#FEE2E2',
              color: isPassed ? '#15803D' : '#B91C1C',
              fontWeight: 800,
              fontSize: '0.8rem',
            }}
          />
        </Paper>

        {result.questionResults &&
          result.questionResults.length > 0 && (
            <Paper
              elevation={0}
              sx={{
                p: 3.5,
                borderRadius: 3,
                bgcolor: '#FFFFFF',
                border: '1px solid #E2E8F0',
              }}
            >
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 700,
                  color: '#0F172A',
                  mb: 2,
                }}
              >
                MCQ Questions Review
              </Typography>

              <Stack spacing={2.5}>
                {result.questionResults.map((qr, idx) => (
                  <Paper
                    key={idx}
                    elevation={0}
                    sx={{
                      p: 2.5,
                      borderRadius: 2,
                      border: '1px solid #E2E8F0',
                      bgcolor: qr.isCorrect
                        ? 'rgba(16, 185, 129, 0.03)'
                        : 'rgba(239, 68, 68, 0.03)',
                    }}
                  >
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{ mb: 1.5 }}
                    >
                      <Typography
                        variant="body2"
                        sx={{ fontWeight: 700, color: '#0F172A' }}
                      >
                        {idx + 1}. {qr.questionText}
                      </Typography>

                      <Chip
                        size="small"
                        label={
                          qr.isCorrect
                            ? `+${qr.pointsEarned} Marks`
                            : qr.pointsEarned < 0
                              ? `${qr.pointsEarned} Marks`
                              : '0 Marks'
                        }
                        sx={{
                          fontWeight: 700,
                          bgcolor: qr.isCorrect
                            ? '#DCFCE7'
                            : '#FEE2E2',
                          color: qr.isCorrect
                            ? '#15803D'
                            : '#B91C1C',
                        }}
                      />
                    </Stack>

                    <Stack spacing={1}>
                      {qr.options?.map((opt, oIdx) => {
                        const isUserChoice =
                          qr.selectedOptionIndex === oIdx;
                        const isCorrectChoice =
                          qr.correctOptionIndex === oIdx;

                        let borderColor = '#E2E8F0';
                        let bgColor = '#FAFAFA';

                        if (isCorrectChoice) {
                          borderColor = '#10B981';
                          bgColor = '#DCFCE7';
                        } else if (isUserChoice && !qr.isCorrect) {
                          borderColor = '#EF4444';
                          bgColor = '#FEE2E2';
                        }

                        return (
                          <Box
                            key={oIdx}
                            sx={{
                              p: 1.25,
                              px: 2,
                              borderRadius: 1.5,
                              border: `1px solid ${borderColor}`,
                              bgcolor: bgColor,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <Typography
                              variant="body2"
                              sx={{
                                fontWeight:
                                  isUserChoice || isCorrectChoice
                                    ? 600
                                    : 400,
                              }}
                            >
                              {String.fromCharCode(65 + oIdx)}. {opt}
                            </Typography>

                            {isCorrectChoice && (
                              <Typography
                                variant="caption"
                                sx={{
                                  color: '#15803D',
                                  fontWeight: 700,
                                }}
                              >
                                ✓ Correct Answer
                              </Typography>
                            )}

                            {isUserChoice && !isCorrectChoice && (
                              <Typography
                                variant="caption"
                                sx={{
                                  color: '#B91C1C',
                                  fontWeight: 700,
                                }}
                              >
                                ✗ Your Choice
                              </Typography>
                            )}
                          </Box>
                        );
                      })}
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            </Paper>
          )}
      </Box>
    );
  }

  // VIEW 2: ACTIVE TEST TAKING WORKSPACE
  const hasMcqs = quiz?.questions && quiz.questions.length > 0;
  const hasCoding =
    quiz?.codingProblems && quiz.codingProblems.length > 0;

  const answeredCount = Object.keys(answers).length;
  const currentMcq = hasMcqs
    ? quiz.questions[currentQuestionIndex]
    : null;

  return (
    <Box
      sx={{
        maxWidth: activeSection === 1 ? '100%' : 900,
        mx: 'auto',
        pb: 6,
      }}
    >
      {/* Top Test Navigation Bar */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          mb: 2.5,
          borderRadius: 3,
          bgcolor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          position: 'sticky',
          top: 75,
          zIndex: 10,
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems="center"
          spacing={2}
        >
          <Box>
            <Typography
              variant="h6"
              sx={{
                fontWeight: 800,
                color: '#0F172A',
                fontSize: '1.1rem',
              }}
            >
              {quiz.title}
            </Typography>

            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{ mt: 0.25 }}
            >
              <Typography
                variant="caption"
                sx={{ color: '#64748B' }}
              >
                Total: {quiz.totalMarks} Marks
              </Typography>

              {quiz.negativeMarking && (
                <Chip
                  size="small"
                  label={`-${quiz.negativeMarks || 1} Penalty per wrong MCQ`}
                  sx={{
                    height: 18,
                    fontSize: '0.65rem',
                    bgcolor: '#FEE2E2',
                    color: '#B91C1C',
                    fontWeight: 700,
                  }}
                />
              )}
            </Stack>
          </Box>

          <Stack
            direction="row"
            spacing={2}
            alignItems="center"
          >
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{
                px: 2,
                py: 0.75,
                bgcolor:
                  timeLeft && timeLeft < 300
                    ? '#FEE2E2'
                    : '#F1F5F9',
                color:
                  timeLeft && timeLeft < 300
                    ? '#DC2626'
                    : '#0F172A',
                borderRadius: 2,
                border: '1px solid #E2E8F0',
              }}
            >
              <TimerRoundedIcon sx={{ fontSize: 20 }} />

              <Typography
                variant="body2"
                sx={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 700,
                }}
              >
                {formatTime(timeLeft)}
              </Typography>
            </Stack>

            <Button
              variant="contained"
              color="success"
              onClick={() => setShowConfirm(true)}
              sx={{
                fontWeight: 700,
                textTransform: 'none',
                px: 3,
                bgcolor: '#10B981',
                '&:hover': { bgcolor: '#059669' },
                borderRadius: 2,
              }}
            >
              Finish & Submit
            </Button>
          </Stack>
        </Stack>

        {hasMcqs && hasCoding && (
          <Tabs
            value={activeSection}
            onChange={(_, v) => setActiveSection(v)}
            sx={{
              mt: 2,
              borderTop: '1px solid #F1F5F9',
              minHeight: 40,
              '& .MuiTab-root': {
                minHeight: 40,
                fontWeight: 700,
                textTransform: 'none',
              },
            }}
          >
            <Tab
              icon={<QuizRoundedIcon sx={{ fontSize: 18 }} />}
              iconPosition="start"
              label={`MCQ Questions (${quiz.questions.length})`}
            />

            <Tab
              icon={<CodeRoundedIcon sx={{ fontSize: 18 }} />}
              iconPosition="start"
              label={`Coding Problems (${quiz.codingProblems.length})`}
            />
          </Tabs>
        )}
      </Paper>

      {/* SECTION 1: MCQs */}
      {activeSection === 0 && hasMcqs && (
        <Paper
          elevation={0}
          sx={{
            p: 3.5,
            borderRadius: 3,
            bgcolor: '#FFFFFF',
            border: '1px solid #E2E8F0',
          }}
        >
          <Box sx={{ mb: 3 }}>
            <Stack
              direction="row"
              spacing={1}
              flexWrap="wrap"
              sx={{ gap: 1 }}
            >
              {quiz.questions.map((q, idx) => {
                const isAnswered = answers[q.id] !== undefined;
                const isCurrent = idx === currentQuestionIndex;

                return (
                  <Chip
                    key={q.id}
                    label={`Q${idx + 1}`}
                    onClick={() => setCurrentQuestionIndex(idx)}
                    sx={{
                      cursor: 'pointer',
                      fontWeight: 700,
                      bgcolor: isCurrent
                        ? '#F59E0B'
                        : isAnswered
                          ? '#DCFCE7'
                          : '#F8FAFC',
                      color: isCurrent
                        ? '#FFFFFF'
                        : isAnswered
                          ? '#15803D'
                          : '#475569',
                      border: isCurrent
                        ? '1px solid #D97706'
                        : '1px solid #E2E8F0',
                    }}
                  />
                );
              })}
            </Stack>
          </Box>

          <Divider sx={{ mb: 3 }} />

          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="flex-start"
            sx={{ mb: 2 }}
          >
            <Typography
              variant="h6"
              sx={{ fontWeight: 700, color: '#0F172A' }}
            >
              Question {currentQuestionIndex + 1} of {quiz.questions.length}
            </Typography>

            <Chip
              label={`${currentMcq.points || 5} Points`}
              size="small"
              sx={{
                bgcolor: '#FEF3C7',
                color: '#B45309',
                fontWeight: 700,
              }}
            />
          </Stack>

          <Typography
            variant="body1"
            sx={{
              color: '#1E293B',
              mb: 3,
              fontSize: '1.05rem',
              lineHeight: 1.6,
            }}
          >
            {currentMcq.questionText}
          </Typography>

          <FormControl
            component="fieldset"
            sx={{ width: '100%', mb: 4 }}
          >
            <RadioGroup
              value={
                answers[currentMcq.id] !== undefined
                  ? answers[currentMcq.id]
                  : ''
              }
              onChange={(e) =>
                handleSelectOption(currentMcq.id, e.target.value)
              }
            >
              <Stack spacing={1.5}>
                {currentMcq.options?.map((opt, oIdx) => {
                  const isSelected =
                    answers[currentMcq.id] === oIdx;

                  return (
                    <Paper
                      key={oIdx}
                      elevation={0}
                      onClick={() =>
                        handleSelectOption(currentMcq.id, oIdx)
                      }
                      sx={{
                        p: 1.75,
                        px: 2.5,
                        borderRadius: 2,
                        cursor: 'pointer',
                        border: '1px solid',
                        borderColor: isSelected
                          ? '#F59E0B'
                          : '#E2E8F0',
                        bgcolor: isSelected
                          ? 'rgba(245, 158, 11, 0.08)'
                          : '#FAFAFA',
                        transition: 'all 0.15s ease',
                        '&:hover': {
                          borderColor: isSelected
                            ? '#F59E0B'
                            : '#CBD5E1',
                        },
                      }}
                    >
                      <FormControlLabel
                        value={oIdx}
                        control={
                          <Radio
                            size="small"
                            sx={{
                              color: '#94A3B8',
                              '&.Mui-checked': {
                                color: '#D97706',
                              },
                            }}
                          />
                        }
                        label={
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: isSelected ? 700 : 500,
                              color: '#0F172A',
                            }}
                          >
                            {String.fromCharCode(65 + oIdx)}. {opt}
                          </Typography>
                        }
                        sx={{ width: '100%', m: 0 }}
                      />
                    </Paper>
                  );
                })}
              </Stack>
            </RadioGroup>
          </FormControl>

          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
          >
            <Button
              startIcon={<ArrowBackRoundedIcon />}
              disabled={currentQuestionIndex === 0}
              onClick={() =>
                setCurrentQuestionIndex((prev) => prev - 1)
              }
              sx={{
                color: '#64748B',
                fontWeight: 600,
                textTransform: 'none',
              }}
            >
              Previous Question
            </Button>

            {currentQuestionIndex < quiz.questions.length - 1 ? (
              <Button
                variant="contained"
                endIcon={<ArrowForwardRoundedIcon />}
                onClick={() =>
                  setCurrentQuestionIndex((prev) => prev + 1)
                }
                sx={{
                  bgcolor: '#F59E0B',
                  '&:hover': { bgcolor: '#D97706' },
                  color: '#FFFFFF',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 3,
                }}
              >
                Next Question
              </Button>
            ) : hasCoding ? (
              <Button
                variant="contained"
                endIcon={<CodeRoundedIcon />}
                onClick={() => setActiveSection(1)}
                sx={{
                  bgcolor: '#10B981',
                  '&:hover': { bgcolor: '#059669' },
                  color: '#FFFFFF',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 3,
                }}
              >
                Proceed to Coding Section
              </Button>
            ) : (
              <Button
                variant="contained"
                onClick={() => setShowConfirm(true)}
                sx={{
                  bgcolor: '#10B981',
                  '&:hover': { bgcolor: '#059669' },
                  color: '#FFFFFF',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 3,
                }}
              >
                Submit Test
              </Button>
            )}
          </Stack>
        </Paper>
      )}

      {/* SECTION 2: CODING CHALLENGES */}
      {activeSection === 1 && hasCoding && currentCodingProblem && (
        <Box>
          {quiz.codingProblems.length > 1 && (
            <Paper
              elevation={0}
              sx={{
                p: 1.5,
                mb: 2,
                borderRadius: 2,
                bgcolor: '#FFFFFF',
                border: '1px solid #E2E8F0',
              }}
            >
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                flexWrap="wrap"
                useFlexGap
              >
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: '#64748B',
                    mr: 1,
                  }}
                >
                  CHALLENGES:
                </Typography>

                {quiz.codingProblems.map((cp, idx) => {
                  const isCurrent = idx === currentProblemIndex;
                  const sol = codingSolutions[cp.problemId];

                  return (
                    <Chip
                      key={cp.problemId}
                      label={`Problem ${idx + 1}: ${cp.title} (${cp.points || 20} pts)`}
                      onClick={() => handleSelectProblem(idx)}
                      color={
                        isCurrent
                          ? 'primary'
                          : sol
                            ? 'success'
                            : 'default'
                      }
                      variant={isCurrent ? 'filled' : 'outlined'}
                      sx={{
                        cursor: 'pointer',
                        fontWeight: isCurrent ? 700 : 500,
                        bgcolor: isCurrent ? '#F59E0B' : 'transparent',
                        color: isCurrent
                          ? '#FFFFFF'
                          : 'text.primary',
                      }}
                    />
                  );
                })}
              </Stack>
            </Paper>
          )}

          {/* ONLINE COMPILER WORKSPACE */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: showProblem
                ? {
                    xs: 'minmax(0, 1fr)',
                    md: 'minmax(280px, 32fr) minmax(0, 68fr)',
                  }
                : 'minmax(0, 1fr)',
              columnGap: { xs: 0, md: '32px' },
              rowGap: '24px',
              width: '100%',
              height: { md: 'calc(100vh - 260px)' },
              minHeight: { md: 560 },
              boxSizing: 'border-box',
              alignItems: 'stretch',
            }}
          >
            {/* LEFT: Problem Statement */}
            {showProblem && (
              <Paper
                elevation={0}
                sx={{
                  p: 3,
                  borderRadius: 3,
                  bgcolor: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  minWidth: 0,
                  minHeight: { xs: 300, md: 0 },
                  maxHeight: { xs: 360, md: 'none' },
                  overflowY: 'auto',
                  boxSizing: 'border-box',
                }}
              >
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ mb: 1 }}
                >
                  <Typography
                    variant="h6"
                    sx={{ fontWeight: 800, color: '#0F172A' }}
                  >
                    {currentCodingProblem.title}
                  </Typography>

                  <Chip
                    label={`${currentCodingProblem.points || 20} Marks`}
                    size="small"
                    sx={{
                      bgcolor: '#DCFCE7',
                      color: '#15803D',
                      fontWeight: 700,
                    }}
                  />
                </Stack>

                <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
                  <Chip
                    size="small"
                    label={currentCodingProblem.difficulty || 'Medium'}
                    variant="outlined"
                  />
                  <Chip
                    size="small"
                    label={`${currentCodingProblem.timeLimitMs || 1000} ms`}
                    variant="outlined"
                  />
                </Stack>

                <Divider sx={{ mb: 2 }} />

                <Typography
                  variant="subtitle2"
                  sx={{
                    fontWeight: 700,
                    color: '#0F172A',
                    mb: 1,
                  }}
                >
                  Description:
                </Typography>

                <Typography
                  variant="body2"
                  sx={{
                    color: '#334155',
                    whiteSpace: 'pre-line',
                    mb: 2.5,
                    lineHeight: 1.6,
                  }}
                >
                  {currentCodingProblem.description ||
                    'No description provided.'}
                </Typography>

                {currentCodingProblem.constraints && (
                  <Box sx={{ mb: 2.5 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{
                        fontWeight: 700,
                        color: '#0F172A',
                        mb: 0.5,
                      }}
                    >
                      Constraints:
                    </Typography>

                    <Paper
                      elevation={0}
                      sx={{
                        p: 1.5,
                        bgcolor: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        borderRadius: 2,
                      }}
                    >
                      <Typography
                        variant="caption"
                        sx={{
                          fontFamily: "'JetBrains Mono', monospace",
                          color: '#334155',
                        }}
                      >
                        {currentCodingProblem.constraints}
                      </Typography>
                    </Paper>
                  </Box>
                )}

                {currentCodingProblem.sampleTestCases &&
                  currentCodingProblem.sampleTestCases.length > 0 && (
                    <Box>
                      <Typography
                        variant="subtitle2"
                        sx={{
                          fontWeight: 700,
                          color: '#0F172A',
                          mb: 1,
                        }}
                      >
                        Sample Test Cases:
                      </Typography>

                      {currentCodingProblem.sampleTestCases.map(
                        (stc, sIdx) => (
                          <Paper
                            key={sIdx}
                            elevation={0}
                            sx={{
                              p: 1.5,
                              mb: 1.5,
                              bgcolor: '#F8FAFC',
                              border: '1px solid #E2E8F0',
                              borderRadius: 2,
                            }}
                          >
                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="center"
                            >
                              <Typography
                                variant="caption"
                                sx={{
                                  fontWeight: 700,
                                  color: '#64748B',
                                }}
                              >
                                Input:
                              </Typography>

                              <Button
                                size="small"
                                disabled={
                                  compiler.isRunning || verifyingCode
                                }
                                onClick={() =>
                                  runProgramWithSample(stc.input || '')
                                }
                                sx={{
                                  textTransform: 'none',
                                  fontSize: '0.7rem',
                                  minWidth: 0,
                                  py: 0,
                                }}
                              >
                                Run with this input
                              </Button>
                            </Stack>

                            <Typography
                              variant="caption"
                              sx={{
                                fontFamily: "'JetBrains Mono', monospace",
                                display: 'block',
                                mb: 1,
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {stc.input || '(empty)'}
                            </Typography>

                            <Typography
                              variant="caption"
                              sx={{
                                fontWeight: 700,
                                color: '#64748B',
                                display: 'block',
                              }}
                            >
                              Expected Output:
                            </Typography>

                            <Typography
                              variant="caption"
                              sx={{
                                fontFamily: "'JetBrains Mono', monospace",
                                color: '#10B981',
                                fontWeight: 600,
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {stc.expectedOutput || '(empty)'}
                            </Typography>
                          </Paper>
                        )
                      )}
                    </Box>
                  )}
              </Paper>
            )}

            {/* RIGHT: Compiler */}
            <Box
              sx={{
                minWidth: 0,
                minHeight: { xs: 600, md: 0 },
                display: 'grid',
                gridTemplateColumns: {
                  xs: 'minmax(0, 1fr)',
                  lg: 'minmax(0, 1fr) minmax(280px, 40%)',
                },
                columnGap: { xs: 0, lg: '32px' },
                rowGap: '24px',
                alignItems: 'stretch',
                boxSizing: 'border-box',
              }}
            >
              {/* Editor Panel */}
              <Paper
                elevation={0}
                sx={{
                  minWidth: 0,
                  minHeight: { xs: 400, lg: 0 },
                  borderRadius: 3,
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  bgcolor: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                }}
              >
                {/* Header Bar */}
                <Stack
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  flexWrap="wrap"
                  gap={1}
                  sx={{
                    px: 2,
                    py: 1.2,
                    borderBottom: '1px solid #E2E8F0',
                    bgcolor: '#FAFAFA',
                  }}
                >
                  <Stack
                    direction="row"
                    alignItems="center"
                    spacing={1}
                    flexWrap="wrap"
                  >
                    <Button
                      size="small"
                      onClick={() => setShowProblem((v) => !v)}
                      startIcon={<MenuBookRoundedIcon />}
                      sx={{
                        color: '#475569',
                        textTransform: 'none',
                        fontWeight: 600,
                        borderRadius: 1.5,
                        '&:hover': {
                          bgcolor: '#F1F5F9',
                          color: '#0F172A',
                        },
                      }}
                    >
                      {showProblem ? 'Hide Problem' : 'Show Problem'}
                    </Button>

                    <Chip
                      label={activeLangMeta.filename}
                      size="small"
                      sx={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontWeight: 600,
                        fontSize: '0.75rem',
                        borderRadius: 1.5,
                        bgcolor: '#FFFFFF',
                        color: '#0F172A',
                        border: '1px solid #E2E8F0',
                      }}
                    />

                    <Select
                      size="small"
                      value={activeLanguage}
                      onChange={(e) =>
                        handleLanguageChange(e.target.value)
                      }
                      disabled={selectableLanguages.length <= 1}
                      sx={{
                        height: 30,
                        bgcolor: '#FFFFFF',
                        color: '#0F172A',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        borderRadius: 1.5,
                        '& .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#E2E8F0',
                        },
                        '&:hover .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#CBD5E1',
                        },
                        '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#F59E0B',
                        },
                      }}
                    >
                      {selectableLanguages.map((lang) => (
                        <MenuItem key={lang.key} value={lang.key}>
                          {lang.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </Stack>

                  <Stack
                    direction="row"
                    spacing={0.75}
                    alignItems="center"
                    flexWrap="wrap"
                  >
                    <Tooltip title="Decrease font size">
                      <IconButton
                        size="small"
                        onClick={() =>
                          dispatch(
                            setFontSize(Math.max(11, fontSize - 1))
                          )
                        }
                        sx={{ color: '#64748B' }}
                      >
                        <TextDecreaseRoundedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>

                    <Tooltip title="Increase font size">
                      <IconButton
                        size="small"
                        onClick={() =>
                          dispatch(
                            setFontSize(Math.min(22, fontSize + 1))
                          )
                        }
                        sx={{ color: '#64748B' }}
                      >
                        <TextIncreaseRoundedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>

                    <Tooltip title="Toggle theme">
                      <IconButton
                        size="small"
                        onClick={() => dispatch(toggleTheme())}
                        sx={{ color: '#64748B' }}
                      >
                        {isDark ? (
                          <DarkModeRoundedIcon fontSize="small" />
                        ) : (
                          <LightModeRoundedIcon fontSize="small" />
                        )}
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </Stack>

                {/* ACTION BAR: Run / Verify & Save */}
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    columnGap: '24px',
                    rowGap: '12px',
                    px: 2,
                    py: 1.5,
                    borderBottom: '1px solid #E2E8F0',
                    bgcolor: '#FFFFFF',
                    width: '100%',
                    boxSizing: 'border-box',
                  }}
                >
                  {compiler.isRunning ? (
                    <Button
                      variant="contained"
                      color="error"
                      disableElevation
                      startIcon={<StopRoundedIcon />}
                      onClick={compiler.stopRun}
                      sx={{
                        px: 3,
                        py: 1,
                        minWidth: 110,
                        borderRadius: 2,
                        fontWeight: 700,
                        textTransform: 'none',
                        flex: '0 0 auto',
                      }}
                    >
                      Stop
                    </Button>
                  ) : (
                    <Button
                      variant="contained"
                      color="primary"
                      startIcon={<PlayArrowRoundedIcon />}
                      onClick={handleRunCode}
                      disabled={verifyingCode}
                      sx={{
                        px: 3,
                        py: 1,
                        minWidth: 110,
                        borderRadius: 2,
                        fontWeight: 700,
                        textTransform: 'none',
                        boxShadow: '0 2px 8px rgba(245, 158, 11, 0.25)',
                        flex: '0 0 auto',
                      }}
                    >
                      Run
                    </Button>
                  )}

                  <Button
                    variant="contained"
                    disableElevation
                    startIcon={<SendRoundedIcon />}
                    onClick={handleSaveProblemCode}
                    disabled={compiler.isRunning || verifyingCode}
                    sx={{
                      px: 3,
                      py: 1,
                      minWidth: 160,
                      borderRadius: 2,
                      fontWeight: 700,
                      textTransform: 'none',
                      bgcolor: '#16A34A',
                      color: '#FFFFFF',
                      boxShadow: '0 2px 8px rgba(22, 163, 74, 0.3)',
                      flex: '0 0 auto',
                      '&:hover': {
                        bgcolor: '#15803D',
                      },
                      '&.Mui-disabled': {
                        bgcolor: '#BBF7D0',
                        color: '#FFFFFF',
                        boxShadow: 'none',
                      },
                    }}
                  >
                    {verifyingCode ? 'Verifying…' : 'Verify & Save'}
                  </Button>
                </Box>

                {/* Monaco Editor */}
                <Box sx={{ flex: 1, minHeight: 0 }}>
                  <Editor
                    height="100%"
                    language={monacoLangId}
                    theme={monacoTheme}
                    beforeMount={defineMonacoThemes}
                    value={currentCode}
                    onChange={handleCodeChange}
                    options={{
                      fontSize,
                      minimap: { enabled: false },
                      scrollBeyondLastLine: false,
                      tabSize: 4,
                      automaticLayout: true,
                      fontFamily: "'JetBrains Mono', monospace",
                      padding: { top: 14 },
                    }}
                  />
                </Box>
              </Paper>

              {/* Unified Runtime Console Panel */}
              <RuntimeConsolePanel
                compiler={compiler}
                isDark={isDark}
                sx={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: { xs: 300, lg: 0 },
                  boxSizing: 'border-box',
                }}
              />
            </Box>
          </Box>
        </Box>
      )}

      {/* Confirmation Submit Modal */}
      <Dialog
        open={showConfirm}
        onClose={() => setShowConfirm(false)}
      >
        <DialogTitle sx={{ fontWeight: 800 }}>
          Confirm Assessment Submission
        </DialogTitle>

        <DialogContent>
          <Typography
            variant="body2"
            sx={{ mb: 1.5, color: '#334155' }}
          >
            Are you sure you want to finish and submit your test?
          </Typography>

          <Stack
            spacing={0.5}
            sx={{
              p: 2,
              bgcolor: '#F8FAFC',
              borderRadius: 2,
              border: '1px solid #E2E8F0',
            }}
          >
            {hasMcqs && (
              <Typography
                variant="caption"
                sx={{ fontWeight: 600 }}
              >
                • MCQs Answered: {answeredCount} / {quiz.questions.length}
              </Typography>
            )}

            {hasCoding && (
              <Typography
                variant="caption"
                sx={{ fontWeight: 600 }}
              >
                • Coding Solutions Saved:{' '}
                {Object.keys(codingSolutions).length} /{' '}
                {quiz.codingProblems.length}
              </Typography>
            )}
          </Stack>
        </DialogContent>

        <DialogActions sx={{ p: 2 }}>
          <Button
            onClick={() => setShowConfirm(false)}
            sx={{ color: 'text.secondary' }}
          >
            Continue Working
          </Button>

          <Button
            variant="contained"
            onClick={handleFinalSubmit}
            disabled={submitting}
            sx={{
              bgcolor: '#10B981',
              '&:hover': {
                bgcolor: '#059669',
              },
              color: '#FFFFFF',
              fontWeight: 700,
            }}
          >
            {submitting ? 'Submitting...' : 'Yes, Submit Test'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default QuizAttemptPage;
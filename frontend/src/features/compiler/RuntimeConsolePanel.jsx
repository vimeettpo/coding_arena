import {
  Box,
  Paper,
  Typography,
  Stack,
  IconButton,
  Button,
  Tooltip,
  Chip,
} from '@mui/material';
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded';
import KeyboardReturnRoundedIcon from '@mui/icons-material/KeyboardReturnRounded';

const VERDICT_META = {
  COMPILATION_ERROR: { label: 'Compilation Error', isError: true },
  RUNTIME_ERROR: { label: 'Runtime Error', isError: true },
  TIME_LIMIT_EXCEEDED: { label: 'Time Limit Exceeded', isError: true },
  WRONG_ANSWER: { label: 'Wrong Answer', isError: true },
  SUCCESS: { label: 'Execution Success', isError: false },
  ACCEPTED: { label: 'Execution Success', isError: false },
};

const RuntimeConsolePanel = ({ compiler, isDark, sx = {} }) => {
  const {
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
    clearConsole,
    sendInput,
    sendEof,
  } = compiler;

  const baseVerdict = resultMeta ? VERDICT_META[resultMeta.verdict] || VERDICT_META.RUNTIME_ERROR : null;
  const verdictInfo = resultMeta
    ? {
        label: resultMeta.label || baseVerdict.label,
        isError: resultMeta.isError !== undefined ? resultMeta.isError : baseVerdict.isError,
      }
    : null;

  const hasStreamContent = terminalEntries.length > 0;
  const lastText = hasStreamContent ? terminalEntries[terminalEntries.length - 1].text : '';
  const showInlineSameLine =
    isRunning &&
    (promptMode === 'interactive' || promptMode === 'line') &&
    hasStreamContent &&
    !lastText.endsWith('\n') &&
    !lastText.endsWith('\r');

  const handleConsoleClick = () => {
    if (promptMode !== 'none') {
      runtimeInputRef.current?.focus();
    }
  };

  return (
    <Paper
      elevation={0}
      sx={{
        borderRadius: 3,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        bgcolor: '#FFFFFF',
        border: '1px solid #E2E8F0',
        ...sx,
      }}
    >
      {/* Header Bar */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ px: 2, py: 1.2, borderBottom: '1px solid #E2E8F0', bgcolor: '#FAFAFA' }}
      >
        <Stack direction="row" alignItems="center" spacing={1}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
            Execution Output
          </Typography>
          {isRunning && (
            <Chip
              label={promptMode !== 'none' ? 'Awaiting Input' : 'Running'}
              size="small"
              sx={{
                height: 20,
                fontSize: '0.7rem',
                fontWeight: 700,
                bgcolor: promptMode !== 'none' ? '#FEF3C7' : '#DBEAFE',
                color: promptMode !== 'none' ? '#B45309' : '#1D4ED8',
              }}
            />
          )}
        </Stack>
        <Tooltip title="Clear output">
          <IconButton size="small" onClick={clearConsole} sx={{ color: '#64748B' }}>
            <DeleteSweepRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>

      {/* Unified Output + Runtime Input Display Area */}
      <Box
        onClick={handleConsoleClick}
        sx={{
          flex: 1,
          minHeight: 0,
          p: 2,
          overflow: 'auto',
          bgcolor: isDark ? '#0F172A' : '#F8FAFC',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '0.84rem',
          color: isDark ? '#F8FAFC' : '#0F172A',
          cursor: promptMode !== 'none' ? 'text' : 'default',
        }}
      >
        {/* Empty idle state */}
        {!isRunning && !hasStreamContent && !resultMeta && (
          <Typography variant="body2" sx={{ color: '#64748B', fontStyle: 'italic' }}>
            Click <strong>Run</strong> to execute your code. Program output and runtime input prompts will appear here.
          </Typography>
        )}

        {/* Status / Verdict Header when completed */}
        {!isRunning && verdictInfo && (
          <Box sx={{ mb: 1.5 }}>
            <Chip
              label={verdictInfo.label}
              size="small"
              sx={{
                bgcolor: verdictInfo.isError
                  ? isDark ? 'rgba(220,38,38,0.2)' : '#FEE2E2'
                  : isDark ? 'rgba(34,197,94,0.18)' : '#DCFCE7',
                color: verdictInfo.isError
                  ? isDark ? '#FCA5A5' : '#B91C1C'
                  : isDark ? '#86EFAC' : '#15803D',
                border: verdictInfo.isError
                  ? isDark ? '1px solid #7F1D1D' : '1px solid #FECACA'
                  : isDark ? '1px solid #166534' : '1px solid #BBF7D0',
                fontWeight: 700,
                width: 'fit-content',
              }}
            />
          </Box>
        )}

        {/* Terminal Stream Output + Inline Input */}
        {(hasStreamContent || isRunning || resultMeta) && (
          <Box
            sx={{
              lineHeight: 1.65,
              p: 1.5,
              bgcolor: isDark ? '#111C2E' : '#FFFFFF',
              border: isDark ? '1px solid #1E293B' : '1px solid #E2E8F0',
              borderRadius: 1.5,
            }}
          >
            {hasStreamContent ? (
              <Box
                component="pre"
                sx={{
                  m: 0,
                  fontFamily: 'inherit',
                  fontSize: 'inherit',
                  lineHeight: 'inherit',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {terminalEntries.map((entry) => (
                  <Box
                    key={entry.id}
                    component="span"
                    sx={{
                      color:
                        entry.kind === 'stderr'
                          ? isDark ? '#FCA5A5' : '#DC2626'
                          : entry.kind === 'input'
                          ? isDark ? '#FBBF24' : '#D97706'
                          : isDark ? '#E2E8F0' : '#0F172A',
                      fontWeight: entry.kind === 'input' ? 600 : 400,
                    }}
                  >
                    {entry.text}
                  </Box>
                ))}
                {showInlineSameLine && (
                  <Box
                    component="span"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.5,
                      minWidth: 160,
                      verticalAlign: 'baseline',
                    }}
                  >
                    <Box
                      ref={runtimeInputRef}
                      component="input"
                      type="text"
                      value={inputDraft}
                      onChange={(e) => setInputDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          sendInput();
                        } else if (e.key === 'd' && e.ctrlKey) {
                          e.preventDefault();
                          sendEof();
                        }
                      }}
                      placeholder="type input & press Enter…"
                      disabled={isSendingInput}
                      sx={{
                        width: Math.max(180, (inputDraft.length + 2) * 8.5),
                        maxWidth: '100%',
                        border: 'none',
                        borderBottom: `1.5px solid ${isDark ? '#FBBF24' : '#F59E0B'}`,
                        outline: 'none',
                        bgcolor: 'transparent',
                        color: isDark ? '#FBBF24' : '#B45309',
                        fontFamily: 'inherit',
                        fontSize: 'inherit',
                        fontWeight: 600,
                        px: 0.25,
                      }}
                    />
                  </Box>
                )}
              </Box>
            ) : (
              !isRunning &&
              resultMeta && (
                <Typography variant="body2" sx={{ color: '#64748B', fontStyle: 'italic' }}>
                  Program executed with no output.
                </Typography>
              )
            )}

            {/* Fallback Single-Line Runtime Prompt (when output ended with newline or nothing printed yet) */}
            {isRunning && (promptMode === 'interactive' || promptMode === 'line') && !showInlineSameLine && (
              <Box
                sx={{
                  mt: hasStreamContent ? 1 : 0,
                  pt: hasStreamContent ? 1 : 0,
                  borderTop: hasStreamContent ? `1px dashed ${isDark ? '#334155' : '#CBD5E1'}` : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                }}
              >
                <Typography
                  component="span"
                  sx={{
                    color: '#F59E0B',
                    fontWeight: 800,
                    fontFamily: 'inherit',
                    userSelect: 'none',
                  }}
                >
                  &gt;
                </Typography>
                <Box
                  ref={runtimeInputRef}
                  component="input"
                  type="text"
                  value={inputDraft}
                  onChange={(e) => setInputDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      sendInput();
                    } else if (e.key === 'd' && e.ctrlKey) {
                      e.preventDefault();
                      sendEof();
                    }
                  }}
                  placeholder="Type input and press Enter…"
                  disabled={isSendingInput}
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    border: 'none',
                    outline: 'none',
                    bgcolor: 'transparent',
                    color: isDark ? '#FBBF24' : '#B45309',
                    fontFamily: 'inherit',
                    fontSize: 'inherit',
                    fontWeight: 600,
                  }}
                />
                <Tooltip title="Send input line (Enter)">
                  <IconButton
                    size="small"
                    onClick={sendInput}
                    disabled={isSendingInput}
                    sx={{ color: '#D97706' }}
                  >
                    <KeyboardReturnRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                {promptMode === 'interactive' && (
                  <Tooltip title="Send End-of-Input / EOF (Ctrl+D)">
                    <Button
                      size="small"
                      variant="text"
                      onClick={sendEof}
                      sx={{
                        minWidth: 'auto',
                        px: 1,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        color: '#64748B',
                        textTransform: 'none',
                      }}
                    >
                      EOF
                    </Button>
                  </Tooltip>
                )}
              </Box>
            )}

            {/* Status line while compiling / executing */}
            {isRunning && statusMessage && (
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  mt: hasStreamContent || promptMode !== 'none' ? 1 : 0,
                  color: '#D97706',
                  fontWeight: 600,
                }}
              >
                {statusMessage}
              </Typography>
            )}
          </Box>
        )}

        {/* Execution time footer */}
        {!isRunning && resultMeta && resultMeta.runtimeMs !== null && resultMeta.runtimeMs !== undefined && (
          <Typography variant="caption" sx={{ display: 'block', mt: 1.25, color: '#64748B', fontWeight: 500 }}>
            Execution time: {resultMeta.runtimeMs} ms
          </Typography>
        )}

        <Box ref={terminalEndRef} />
      </Box>
    </Paper>
  );
};

export default RuntimeConsolePanel;

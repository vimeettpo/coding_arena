
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Box,
  Typography,
  Paper,
  Chip,
  Stack,
  Button,
  Skeleton,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import contestService from '@/services/contestService';
import ContestLeaderboardModal from '@/components/common/ContestLeaderboardModal';

const PHASE_STYLE = {
  LIVE: { label: 'Live Now', color: '#15803D', bgcolor: '#DCFCE7' },
  UPCOMING: { label: 'Upcoming', color: '#0284C7', bgcolor: '#E0F2FE' },
  ENDED: { label: 'Ended', color: '#64748B', bgcolor: '#F1F5F9' },
};

const DIFFICULTY_COLOR = {
  EASY: '#15803D',
  MEDIUM: '#B45309',
  HARD: '#DC2626',
};

const formatClock = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  return [h, m, s]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
};

const getPhase = (contest, now) => {
  if (now < new Date(contest.startTime).getTime()) {
    return 'UPCOMING';
  }

  if (now <= new Date(contest.endTime).getTime()) {
    return 'LIVE';
  }

  return 'ENDED';
};

const ContestArenaPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [contest, setContest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [needsRegister, setNeedsRegister] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [expiryHandled, setExpiryHandled] = useState(false);

  const load = useCallback(() => {
    return Promise.resolve()
      .then(() => contestService.arena(id))
      .then((res) => {
        setContest(res.data);
        setError(null);
        setNeedsRegister(false);
      })
      .catch((err) => {
        const msg =
          err.response?.data?.message ||
          err.message ||
          'Failed to load the contest.';

        if (/register/i.test(msg)) {
          setNeedsRegister(true);
        } else {
          setError(msg);
        }
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Update the local clock every second.
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const phase = contest ? getPhase(contest, now) : null;

  const attemptStatus = contest?.attemptStatus;

  const isAttemptActive =
    attemptStatus === 'IN_PROGRESS' &&
    Boolean(contest?.expiresAt) &&
    new Date(contest.expiresAt).getTime() > now;

  const isExpired =
    attemptStatus === 'EXPIRED' ||
    (
      attemptStatus === 'IN_PROGRESS' &&
      Boolean(contest?.expiresAt) &&
      new Date(contest.expiresAt).getTime() <= now
    );

  const isFinished =
    contest?.finished ||
    attemptStatus === 'FINISHED' ||
    isExpired;

  const isUpcoming = phase === 'UPCOMING';

  // The student's individual expiry controls the active attempt.
  // Global end time only controls whether a new attempt can start.
  const msLeft = contest?.expiresAt
    ? new Date(contest.expiresAt).getTime() - now
    : 0;

  const locked =
    isUpcoming ||
    !isAttemptActive ||
    isFinished ||
    expiryHandled;

  // When the contest starts, reload to obtain its problems and start
  // the individual attempt on the first arena entry.
  useEffect(() => {
    if (!contest || !phase) return;

    const hidden =
      phase !== 'UPCOMING' &&
      contest.problems.length === 0 &&
      contest.problemCount > 0;

    if (hidden) {
      load();
    }
  }, [phase, contest, load]);

  const handleRegister = () => {
    contestService
      .register(id)
      .then(load)
      .catch((err) =>
        window.alert(
          err.response?.data?.message || 'Could not register.'
        )
      );
  };

  const handleFinish = useCallback(async (automatic = false) => {
    if (finishing || expiryHandled) return;

    setFinishing(true);

    try {
      await contestService.finish(id);

      setConfirmOpen(false);
      setExpiryHandled(true);

      await load();
    } catch (err) {
      window.alert(
        err.response?.data?.message ||
        'Could not submit the contest.'
      );
    } finally {
      setFinishing(false);
    }
  }, [id, finishing, expiryHandled, load]);

  // Automatically finish when the individual timer reaches zero.
  useEffect(() => {
    if (
      !contest ||
      !contest.expiresAt ||
      attemptStatus !== 'IN_PROGRESS' ||
      msLeft > 0 ||
      finishing ||
      expiryHandled
    ) {
      return;
    }

    handleFinish(true);
  }, [
    contest,
    attemptStatus,
    msLeft,
    finishing,
    expiryHandled,
    handleFinish,
  ]);

  const openProblem = (slug) => {
    if (locked) return;

    navigate(`/problems/${slug}?contestId=${id}`);
  };

  if (loading) {
    return (
      <Skeleton
        variant="rounded"
        height={260}
        sx={{ borderRadius: 3 }}
      />
    );
  }

  if (needsRegister) {
    return (
      <Paper
        elevation={0}
        sx={{
          p: 5,
          textAlign: 'center',
          borderRadius: 3,
          border: '1px solid #E2E8F0',
        }}
      >
        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
          You are not registered for this contest
        </Typography>

        <Button
          variant="contained"
          onClick={handleRegister}
          sx={{ textTransform: 'none', fontWeight: 700 }}
        >
          Register Now
        </Button>
      </Paper>
    );
  }

  if (error) {
    return <Typography color="error">{error}</Typography>;
  }

  if (!contest) {
    return <Typography>Contest not found.</Typography>;
  }

  const style = PHASE_STYLE[phase];
  const solvedCount = contest.problems.filter((p) => p.solved).length;

  return (
    <Box>
      <Button
        startIcon={<ArrowBackRoundedIcon />}
        onClick={() => navigate('/contests')}
        sx={{ textTransform: 'none', mb: 1.5, color: '#475569' }}
      >
        All contests
      </Button>

      <Paper
        elevation={0}
        sx={{
          p: 3,
          mb: 3,
          borderRadius: 3,
          border: '1px solid #E2E8F0',
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          spacing={2}
        >
          <Box>
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ mb: 0.5 }}
            >
              <Typography
                variant="h5"
                sx={{ fontWeight: 700, color: '#0F172A' }}
              >
                {contest.title}
              </Typography>

              <Chip
                size="small"
                label={style.label}
                sx={{
                  color: style.color,
                  bgcolor: style.bgcolor,
                  fontWeight: 700,
                }}
              />
            </Stack>

            {contest.description && (
              <Typography
                variant="body2"
                sx={{ color: '#64748B', maxWidth: 640 }}
              >
                {contest.description}
              </Typography>
            )}

            {contest.negativeMarking && (
              <Typography
                variant="caption"
                sx={{ color: '#DC2626', fontWeight: 600 }}
              >
                Wrong submissions are penalised.
              </Typography>
            )}

            {contest.durationMinutes && (
              <Typography
                variant="caption"
                display="block"
                sx={{ color: '#64748B', mt: 0.5 }}
              >
                Individual duration: {contest.durationMinutes} minutes
              </Typography>
            )}
          </Box>

          <Box sx={{ textAlign: { xs: 'left', md: 'right' } }}>
            {isUpcoming ? (
              <>
                <Typography variant="caption" sx={{ color: '#64748B' }}>
                  Contest starts in
                </Typography>

                <Typography
                  sx={{
                    fontFamily: 'monospace',
                    fontSize: '2rem',
                    fontWeight: 700,
                    color: '#0F172A',
                  }}
                >
                  {formatClock(
                    new Date(contest.startTime).getTime() - now
                  )}
                </Typography>
              </>
            ) : isAttemptActive ? (
              <>
                <Typography variant="caption" sx={{ color: '#64748B' }}>
                  Your individual time remaining
                </Typography>

                <Typography
                  sx={{
                    fontFamily: 'monospace',
                    fontSize: '2rem',
                    fontWeight: 700,
                    color: msLeft <= 60000 ? '#DC2626' : '#0F172A',
                  }}
                >
                  {formatClock(msLeft)}
                </Typography>
              </>
            ) : null}

            <Stack
              direction="row"
              spacing={1}
              justifyContent={{ xs: 'flex-start', md: 'flex-end' }}
            >
              <Button
                variant="outlined"
                startIcon={
                  <EmojiEventsRoundedIcon sx={{ color: '#F59E0B' }} />
                }
                onClick={() => setLeaderboardOpen(true)}
                sx={{
                  textTransform: 'none',
                  fontWeight: 700,
                  borderColor: '#E2E8F0',
                  color: '#0F172A',
                }}
              >
                Leaderboard
              </Button>

              {isAttemptActive && (
                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => setConfirmOpen(true)}
                  startIcon={<TaskAltRoundedIcon />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    px: 2.5,
                    bgcolor: '#16A34A',
                    color: '#FFFFFF',
                    boxShadow: '0 2px 8px rgba(22, 163, 74, 0.35)',
                    '&:hover': { bgcolor: '#15803D' },
                  }}
                >
                  Submit Contest
                </Button>
              )}
            </Stack>

            {isFinished && (
              <Chip
                size="small"
                label={
                  isExpired
                    ? 'Individual time expired'
                    : 'You have submitted this contest'
                }
                sx={{
                  mt: 1,
                  fontWeight: 700,
                  bgcolor: isExpired ? '#FEE2E2' : '#DCFCE7',
                  color: isExpired ? '#B91C1C' : '#15803D',
                }}
              />
            )}
          </Box>
        </Stack>
      </Paper>

      {isUpcoming ? (
        <Paper
          elevation={0}
          sx={{
            p: 5,
            textAlign: 'center',
            borderRadius: 3,
            border: '1px solid #E2E8F0',
          }}
        >
          <Typography sx={{ color: '#64748B', fontWeight: 500 }}>
            You are registered. {contest.problemCount} problems will unlock
            when the contest starts. Your individual timer has not started.
          </Typography>
        </Paper>
      ) : (
        <Paper
          elevation={0}
          sx={{
            borderRadius: 3,
            border: '1px solid #E2E8F0',
            overflow: 'hidden',
          }}
        >
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                <TableCell sx={{ fontWeight: 700 }}>#</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Problem</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Difficulty</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>

            <TableBody>
              {contest.problems.map((p, i) => (
                <TableRow key={p.id} hover>
                  <TableCell>{i + 1}</TableCell>

                  <TableCell sx={{ fontWeight: 600 }}>
                    {p.title}
                  </TableCell>

                  <TableCell>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 700,
                        color:
                          DIFFICULTY_COLOR[p.difficulty] || '#475569',
                      }}
                    >
                      {p.difficulty}
                    </Typography>
                  </TableCell>

                  <TableCell>
                    {p.solved ? (
                      <Stack
                        direction="row"
                        spacing={0.5}
                        alignItems="center"
                        sx={{ color: '#15803D' }}
                      >
                        <CheckCircleRoundedIcon fontSize="small" />
                        <Typography
                          variant="body2"
                          sx={{ fontWeight: 600 }}
                        >
                          Solved
                        </Typography>
                      </Stack>
                    ) : (
                      <Typography
                        variant="body2"
                        sx={{ color: '#94A3B8' }}
                      >
                        Unsolved
                      </Typography>
                    )}
                  </TableCell>

                  <TableCell align="right">
                    <Button
                      variant="contained"
                      size="small"
                      disabled={locked}
                      onClick={() => openProblem(p.slug)}
                      sx={{
                        textTransform: 'none',
                        fontWeight: 700,
                        bgcolor: '#F59E0B',
                        color: '#0F172A',
                        '&:hover': { bgcolor: '#D97706' },
                      }}
                    >
                      {p.solved ? 'Open' : 'Solve'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}

              {contest.problems.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
                    <Typography
                      variant="body2"
                      sx={{ color: '#64748B', py: 2 }}
                    >
                      No problems are currently available.
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Paper>
      )}

      <Dialog
        open={confirmOpen}
        onClose={() => !finishing && setConfirmOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          Submit contest?
        </DialogTitle>

        <DialogContent>
          <DialogContentText>
            You have solved {solvedCount} of {contest.problemCount} problems.
            After you submit, you cannot submit any more solutions in this
            contest. This cannot be undone.
          </DialogContentText>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setConfirmOpen(false)}
            disabled={finishing}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            Keep working
          </Button>

          <Button
            variant="contained"
            disableElevation
            onClick={() => handleFinish(false)}
            disabled={finishing}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              bgcolor: '#16A34A',
              color: '#FFFFFF',
              '&:hover': { bgcolor: '#15803D' },
            }}
          >
            {finishing ? 'Submitting...' : 'Yes, submit contest'}
          </Button>
        </DialogActions>
      </Dialog>

      <ContestLeaderboardModal
        open={leaderboardOpen}
        contestId={contest.id}
        contestTitle={contest.title}
        onClose={() => setLeaderboardOpen(false)}
      />
    </Box>
  );
};

export default ContestArenaPage;

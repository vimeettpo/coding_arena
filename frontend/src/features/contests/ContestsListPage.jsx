
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Grid,
  Paper,
  Chip,
  Stack,
  Button,
  Skeleton,
} from '@mui/material';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import contestService from '@/services/contestService';
import ContestLeaderboardModal from '@/components/common/ContestLeaderboardModal';

const STATUS_STYLE = {
  LIVE: {
    label: 'Live Now',
    color: '#15803D',
    bgcolor: '#DCFCE7',
    border: '1px solid #BBF7D0',
  },
  UPCOMING: {
    label: 'Upcoming',
    color: '#0284C7',
    bgcolor: '#E0F2FE',
    border: '1px solid #BAE6FD',
  },
  ENDED: {
    label: 'Ended',
    color: '#64748B',
    bgcolor: '#F1F5F9',
    border: '1px solid #E2E8F0',
  },
};

const formatContestTiming = (contest) => {
  if (!contest.startTime) return 'Scheduled';

  const now = new Date();
  const start = new Date(contest.startTime);
  const end = new Date(contest.endTime);

  if (now > end || contest.status === 'ENDED') {
    return 'Ended';
  }

  if ((now >= start && now <= end) || contest.status === 'LIVE') {
    return 'Live Now';
  }

  const diffHours = Math.floor((start - now) / 3600000);

  if (diffHours < 24) {
    return `Starts in ${
      diffHours <= 1 ? 'less than an hour' : `${diffHours} hours`
    }`;
  }

  const days = Math.floor(diffHours / 24);

  return `Starts in ${days} day${days > 1 ? 's' : ''}`;
};

const ContestsListPage = () => {
  const navigate = useNavigate();

  const [registeredIds, setRegisteredIds] = useState([]);
  const [contests, setContests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [enteringId, setEnteringId] = useState(null);
  const [registeringId, setRegisteringId] = useState(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [selectedContest, setSelectedContest] = useState(null);

  const loadContests = async () => {
    try {
      const res = await contestService.list();
      setContests(res.data || []);
      setError(null);
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to load contests.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContests();
  }, []);

  const handleRegister = async (id) => {
    if (registeringId || enteringId) return;

    setRegisteringId(id);

    try {
      await contestService.register(id);

      setRegisteredIds((prev) =>
        prev.includes(id) ? prev : [...prev, id]
      );

      await loadContests();
    } catch (err) {
      window.alert(
        err.response?.data?.message || 'Could not register.'
      );
    } finally {
      setRegisteringId(null);
    }
  };

  const handleEnter = async (id) => {
    if (enteringId || registeringId) return;

    setEnteringId(id);

    try {
      // Registration does not start the individual timer.
      // The first arena request starts the timer.
      await contestService.register(id);

      navigate(`/contests/${id}`);
    } catch (err) {
      window.alert(
        err.response?.data?.message || 'Could not enter the contest.'
      );
    } finally {
      setEnteringId(null);
    }
  };

  const getAttemptState = (contest) => {
    const status = contest.attemptStatus;

    const active =
      contest.canResume === true ||
      (
        status === 'IN_PROGRESS' &&
        contest.expiresAt &&
        new Date(contest.expiresAt).getTime() > Date.now()
      );

    const completed =
      contest.finished === true ||
      status === 'FINISHED' ||
      status === 'EXPIRED';

    return { active, completed };
  };

  return (
    <Box>
      <Box sx={{ mb: 3.5 }}>
        <Typography
          variant="h4"
          sx={{ fontWeight: 700, color: '#0F172A', mb: 0.5 }}
        >
          Competitive Arenas & Contests
        </Typography>

        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Compete live against peer coders in timed rounds, improve your
          rating, or practice on past problem sets.
        </Typography>
      </Box>

      {error ? (
        <Typography color="error">{error}</Typography>
      ) : loading ? (
        <Grid container spacing={2.5}>
          {[1, 2, 3, 4].map((i) => (
            <Grid item xs={12} md={6} key={i}>
              <Skeleton
                variant="rounded"
                height={180}
                sx={{ borderRadius: 3 }}
              />
            </Grid>
          ))}
        </Grid>
      ) : contests.length > 0 ? (
        <Grid container spacing={2.5}>
          {contests.map((c) => {
            const statusKey = c.status || 'UPCOMING';

            const style =
              STATUS_STYLE[statusKey] || STATUS_STYLE.UPCOMING;

            const { active, completed } = getAttemptState(c);

            const isRegistered =
              c.registered === true || registeredIds.includes(c.id);

            // A live contest can be entered even if the student
            // has not registered yet. handleEnter registers first.
            const canEnter =
              statusKey === 'LIVE' && !completed;

            const canRegister =
              statusKey === 'UPCOMING' && !isRegistered;

            const canResume = active && !completed;

            return (
              <Grid item xs={12} md={6} key={c.id}>
                <Paper
                  elevation={0}
                  sx={{
                    p: 3,
                    borderRadius: 3,
                    bgcolor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    transition: 'all 0.2s ease',
                    '&:hover': {
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
                      borderColor: '#CBD5E1',
                    },
                  }}
                >
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="flex-start"
                    sx={{ mb: 1.5 }}
                  >
                    <Box sx={{ pr: 1.5 }}>
                      <Typography
                        variant="h6"
                        sx={{
                          fontWeight: 700,
                          color: '#0F172A',
                          fontSize: '1.05rem',
                          mb: 0.5,
                        }}
                      >
                        {c.title}
                      </Typography>

                      <Stack
                        direction="row"
                        spacing={0.75}
                        alignItems="center"
                        sx={{ color: '#64748B' }}
                      >
                        <ScheduleRoundedIcon
                          sx={{ fontSize: 16, color: '#94A3B8' }}
                        />

                        <Typography
                          variant="caption"
                          sx={{ fontWeight: 500 }}
                        >
                          {formatContestTiming(c)}
                        </Typography>
                      </Stack>
                    </Box>

                    <Chip
                      size="small"
                      label={style.label}
                      sx={{
                        color: style.color,
                        bgcolor: style.bgcolor,
                        border: style.border,
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        height: 24,
                      }}
                    />
                  </Stack>

                  <Stack
                    direction="row"
                    spacing={1}
                    flexWrap="wrap"
                    sx={{ gap: 0.75, my: 2 }}
                  >
                    <Chip
                      size="small"
                      label={`${c.problemCount || 4} Problems`}
                      sx={{
                        bgcolor: '#FEF3C7',
                        color: '#B45309',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                      }}
                    />

                    <Chip
                      size="small"
                      label={
                        c.allowedLanguages?.length > 0
                          ? c.allowedLanguages.join(', ')
                          : 'All Languages'
                      }
                      variant="outlined"
                      sx={{
                        borderColor:
                          c.allowedLanguages?.length > 0
                            ? '#F59E0B'
                            : '#CBD5E1',
                        color:
                          c.allowedLanguages?.length > 0
                            ? '#B45309'
                            : '#64748B',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                      }}
                    />

                    {c.targetBranch && c.targetBranch !== 'ALL' && (
                      <Chip
                        size="small"
                        label={c.targetBranch}
                        sx={{
                          bgcolor: '#F1F5F9',
                          color: '#334155',
                          fontWeight: 600,
                          fontSize: '0.75rem',
                        }}
                      />
                    )}

                    {c.targetYear && (
                      <Chip
                        size="small"
                        label={`Year ${c.targetYear}`}
                        sx={{
                          bgcolor: '#F1F5F9',
                          color: '#334155',
                          fontWeight: 600,
                          fontSize: '0.75rem',
                        }}
                      />
                    )}

                    {c.durationMinutes && (
                      <Chip
                        size="small"
                        label={`${c.durationMinutes} min per attempt`}
                        sx={{
                          bgcolor: '#F3E8FF',
                          color: '#7E22CE',
                          fontWeight: 600,
                          fontSize: '0.75rem',
                        }}
                      />
                    )}
                  </Stack>

                  <Stack
                    direction="row"
                    spacing={2.5}
                    sx={{ mb: 2, color: '#64748B' }}
                  >
                    <Typography
                      variant="body2"
                      sx={{ fontWeight: 500, color: '#475569' }}
                    >
                      {c.participantCount || 0} participants registered
                    </Typography>

                    {c.negativeMarking && (
                      <>
                        <Typography
                          variant="body2"
                          sx={{ color: '#CBD5E1' }}
                        >
                          •
                        </Typography>

                        <Typography
                          variant="body2"
                          sx={{
                            color: '#DC2626',
                            fontWeight: 600,
                            fontSize: '0.8rem',
                          }}
                        >
                          Wrong Submission Penalty
                        </Typography>
                      </>
                    )}
                  </Stack>

                  <Stack spacing={1} sx={{ mt: 1 }}>
                    {canResume && (
                      <Button
                        fullWidth
                        variant="contained"
                        disabled={enteringId === c.id}
                        onClick={() => handleEnter(c.id)}
                        sx={{
                          fontWeight: 700,
                          textTransform: 'none',
                          py: 1,
                          borderRadius: 2,
                          bgcolor: '#F59E0B',
                          color: '#0F172A',
                          '&:hover': { bgcolor: '#D97706' },
                        }}
                      >
                        {enteringId === c.id ? 'Opening...' : 'Resume Contest'}
                      </Button>
                    )}

                    {!canResume && canEnter && (
                      <Button
                        fullWidth
                        variant="contained"
                        disabled={enteringId === c.id}
                        onClick={() => handleEnter(c.id)}
                        sx={{
                          fontWeight: 700,
                          textTransform: 'none',
                          py: 1,
                          borderRadius: 2,
                          bgcolor: '#F59E0B',
                          color: '#0F172A',
                          boxShadow: '0 2px 8px rgba(245, 158, 11, 0.25)',
                          '&:hover': { bgcolor: '#D97706' },
                        }}
                      >
                        {enteringId === c.id
                          ? 'Opening...'
                          : 'Enter Contest Arena'}
                      </Button>
                    )}

                    {canRegister && (
                      <Button
                        fullWidth
                        variant="outlined"
                        disabled={registeringId === c.id}
                        onClick={() => handleRegister(c.id)}
                        sx={{
                          fontWeight: 700,
                          textTransform: 'none',
                          py: 1,
                          borderRadius: 2,
                          borderColor: '#F59E0B',
                          color: '#D97706',
                          bgcolor: 'rgba(245, 158, 11, 0.04)',
                          '&:hover': {
                            borderColor: '#D97706',
                            bgcolor: 'rgba(245, 158, 11, 0.1)',
                          },
                        }}
                      >
                        {registeringId === c.id
                          ? 'Registering...'
                          : 'Register Now'}
                      </Button>
                    )}

                    {isRegistered &&
                      !active &&
                      !completed &&
                      statusKey === 'UPCOMING' && (
                        <Button
                          fullWidth
                          variant="outlined"
                          disabled
                          sx={{
                            fontWeight: 700,
                            textTransform: 'none',
                            py: 1,
                            borderRadius: 2,
                          }}
                        >
                          Registered ✓
                        </Button>
                      )}

                    {completed && (
                      <Button
                        fullWidth
                        variant="outlined"
                        disabled
                        sx={{
                          fontWeight: 700,
                          textTransform: 'none',
                          py: 1,
                          borderRadius: 2,
                        }}
                      >
                        Attempt Completed
                      </Button>
                    )}

                    {statusKey === 'ENDED' &&
                      !canResume &&
                      !completed && (
                        <Button
                          fullWidth
                          variant="outlined"
                          disabled
                          sx={{
                            fontWeight: 700,
                            textTransform: 'none',
                            py: 1,
                            borderRadius: 2,
                          }}
                        >
                          Contest Ended
                        </Button>
                      )}

                    <Button
                      fullWidth
                      variant="outlined"
                      startIcon={
                        <EmojiEventsRoundedIcon sx={{ color: '#F59E0B' }} />
                      }
                      onClick={() => {
                        setSelectedContest(c);
                        setLeaderboardOpen(true);
                      }}
                      sx={{
                        fontWeight: 700,
                        textTransform: 'none',
                        py: 0.85,
                        borderRadius: 2,
                        borderColor: '#E2E8F0',
                        color: '#0F172A',
                        '&:hover': {
                          borderColor: '#F59E0B',
                          bgcolor: 'rgba(245, 158, 11, 0.05)',
                        },
                      }}
                    >
                      View Contest Leaderboard
                    </Button>
                  </Stack>
                </Paper>
              </Grid>
            );
          })}
        </Grid>
      ) : (
        <Paper
          elevation={0}
          sx={{
            p: 6,
            borderRadius: 3,
            textAlign: 'center',
            bgcolor: '#FFFFFF',
            border: '1px solid #E2E8F0',
          }}
        >
          <Typography
            variant="body1"
            sx={{ color: '#64748B', fontWeight: 500 }}
          >
            No contests currently available. Check back soon for the next weekend sprint!
          </Typography>
        </Paper>
      )}

      <ContestLeaderboardModal
        open={leaderboardOpen}
        contestId={selectedContest?.id}
        contestTitle={selectedContest?.title}
        onClose={() => setLeaderboardOpen(false)}
      />
    </Box>
  );
};

export default ContestsListPage;

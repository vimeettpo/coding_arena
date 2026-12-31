import { Component, useCallback, useEffect, useState } from 'react';
import {
  Box,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';
import contestService from '@/services/contestService';

const STATUS_STYLE = {
  LIVE: { label: 'Live', color: '#15803D', bgcolor: '#DCFCE7' },
  UPCOMING: { label: 'Upcoming', color: '#0284C7', bgcolor: '#E0F2FE' },
  ENDED: { label: 'Ended', color: '#64748B', bgcolor: '#F1F5F9' },
};

const MEDAL = { 1: '#F59E0B', 2: '#94A3B8', 3: '#B45309' };

const HEAD_CELL = { fontWeight: 700, fontSize: '0.8125rem', color: '#475569', bgcolor: '#F8FAFC' };

// If anything inside the table throws, show a message here instead of blanking the whole app.
class SafeBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err) {
    console.error('Leaderboard failed to render:', err);
  }

  render() {
    if (this.state.failed) {
      return <Typography color="error">The leaderboard could not be displayed. Please try again.</Typography>;
    }
    return this.props.children;
  }
}

const formatRuntime = (ms) => {
  const n = Number(ms) || 0;
  return n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${n} ms`;
};

const LeaderboardBody = ({ data }) => {
  const standings = Array.isArray(data?.standings) ? data.standings : [];
  const total = data?.totalProblems ?? 0;

  if (standings.length === 0) {
    return (
      <Typography sx={{ py: 5, textAlign: 'center', color: '#64748B' }}>
        No participants yet. Register for the contest to appear here.
      </Typography>
    );
  }

  return (
    <TableContainer sx={{ maxHeight: '60vh', border: '1px solid #E2E8F0', borderRadius: 2 }}>
      <Table stickyHeader size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={HEAD_CELL} width={64}>Rank</TableCell>
            <TableCell sx={HEAD_CELL}>Name</TableCell>
            <TableCell sx={HEAD_CELL}>College ID</TableCell>
            <TableCell sx={HEAD_CELL}>Branch</TableCell>
            <TableCell sx={HEAD_CELL} align="center">Solved</TableCell>
            <TableCell sx={HEAD_CELL} align="right">Score</TableCell>
            <TableCell sx={HEAD_CELL} align="right">Time</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {standings.map((row, i) => {
            const rank = row.rank ?? i + 1;
            return (
              <TableRow key={row.userId || i} hover>
                <TableCell>
                  {MEDAL[rank] ? (
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <EmojiEventsRoundedIcon sx={{ fontSize: 18, color: MEDAL[rank] }} />
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>{rank}</Typography>
                    </Stack>
                  ) : (
                    <Typography variant="body2" sx={{ fontWeight: 600, color: '#475569' }}>{rank}</Typography>
                  )}
                </TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{row.name || 'Student'}</TableCell>
                <TableCell>{row.collegeId || '—'}</TableCell>
                <TableCell>{row.branch || '—'}</TableCell>
                <TableCell align="center">
                  {row.problemsSolved ?? 0}/{total}
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 700, color: '#0F172A' }}>
                  {row.score ?? 0}
                </TableCell>
                <TableCell align="right" sx={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '0.8125rem', color: '#64748B' }}>
                  {formatRuntime(row.totalRuntimeMs)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
};

const ContestLeaderboardModal = ({ open, contestId, contestTitle, onClose }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(
    (showSpinner) => {
      if (!contestId) return Promise.resolve();
      if (showSpinner) setLoading(true);
      return Promise.resolve()
        .then(() => contestService.getLeaderboard(contestId))
        .then((res) => {
          setData(res?.data ?? res ?? null);
          setError(null);
        })
        .catch((err) => setError(err.response?.data?.message || err.message || 'Failed to load the leaderboard.'))
        .finally(() => setLoading(false));
    },
    [contestId]
  );

  // Load when opened; refresh every 10 s while open so scores update during a live contest
  useEffect(() => {
    if (!open) return undefined;
    setData(null);
    setError(null);
    load(true);
    const t = setInterval(() => load(false), 10000);
    return () => clearInterval(t);
  }, [open, load]);

  const status = STATUS_STYLE[data?.status];

  return (
    <Dialog open={Boolean(open)} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <EmojiEventsRoundedIcon sx={{ color: '#F59E0B' }} />
          <Typography component="span" sx={{ fontWeight: 700, fontSize: '1.15rem' }}>
            {data?.contestTitle || contestTitle || 'Contest'} Leaderboard
          </Typography>
          {status && (
            <Chip size="small" label={status.label} sx={{ fontWeight: 700, color: status.color, bgcolor: status.bgcolor }} />
          )}
        </Stack>
        <IconButton onClick={onClose} aria-label="Close" sx={{ position: 'absolute', right: 12, top: 12 }}>
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers={false} sx={{ pb: 3 }}>
        {loading ? (
          <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
            <CircularProgress size={32} />
          </Box>
        ) : error ? (
          <Typography color="error">{error}</Typography>
        ) : (
          <SafeBoundary>
            <LeaderboardBody data={data} />
          </SafeBoundary>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ContestLeaderboardModal;

import { useEffect, useState } from 'react';
import { Box, Typography, Grid, Paper, Chip, Stack, Button, Skeleton } from '@mui/material';
import WorkspacePremiumRoundedIcon from '@mui/icons-material/WorkspacePremiumRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import certificateService from '@/services/certificateService';

const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

const CertificateCard = ({ item, busy, onDownload }) => {
  const issued = item.status === 'ISSUED';
  const pending = item.status === 'PENDING';

  return (
    <Paper
      elevation={0}
      sx={{
        p: 3,
        borderRadius: 3,
        border: '1px solid #E2E8F0',
        bgcolor: '#FFFFFF',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        opacity: issued || pending ? 1 : 0.8,
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mb: 1.5 }}>
        <Box
          sx={{
            p: 1.25,
            borderRadius: 2,
            display: 'flex',
            bgcolor: issued ? '#FEF3C7' : '#F1F5F9',
            color: issued ? '#D97706' : '#94A3B8',
          }}
        >
          <WorkspacePremiumRoundedIcon />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, fontSize: '1.05rem', color: '#0F172A' }}>
            {item.contestTitle}
          </Typography>
          <Typography variant="caption" sx={{ color: '#64748B' }}>
            {issued ? `Contest held ${formatDate(item.contestEnd)}` : `Ends ${formatDate(item.contestEnd)}`}
          </Typography>
        </Box>
        {issued && item.achievement && (
          <Chip size="small" label={`Top ${item.rank}`} sx={{ fontWeight: 700, bgcolor: '#FEF3C7', color: '#B45309' }} />
        )}
        {pending && (
          <Chip size="small" icon={<ScheduleRoundedIcon />} label="Pending" sx={{ fontWeight: 700, bgcolor: '#E0F2FE', color: '#0284C7' }} />
        )}
      </Stack>

      {issued ? (
        <>
          <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ gap: 0.75, mb: 1.5 }}>
            <Chip size="small" label={`Rank ${item.rank} of ${item.totalParticipants}`} sx={{ fontWeight: 600, bgcolor: '#F1F5F9' }} />
            <Chip size="small" label={`${item.problemsSolved}/${item.totalProblems} solved`} sx={{ fontWeight: 600, bgcolor: '#F1F5F9' }} />
            <Chip size="small" label={`Score ${item.score}`} sx={{ fontWeight: 600, bgcolor: '#F1F5F9' }} />
          </Stack>
          <Typography variant="caption" sx={{ color: '#94A3B8', fontFamily: "'JetBrains Mono', monospace", mb: 2 }}>
            {item.certId}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mt: 'auto' }}>
            <Button
              fullWidth
              variant="contained"
              disableElevation
              disabled={busy}
              startIcon={<DownloadRoundedIcon />}
              onClick={() => onDownload(item)}
              sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#F59E0B', color: '#0F172A', '&:hover': { bgcolor: '#D97706' } }}
            >
              {busy ? 'Preparing...' : 'Download PDF'}
            </Button>
            <Button
              variant="outlined"
              startIcon={<VerifiedRoundedIcon />}
              href={`/verify/${item.certId}`}
              target="_blank"
              rel="noopener"
              sx={{ textTransform: 'none', fontWeight: 600, borderColor: '#E2E8F0', color: '#0F172A', whiteSpace: 'nowrap' }}
            >
              Verify
            </Button>
          </Stack>
        </>
      ) : (
        <Typography variant="body2" sx={{ color: '#64748B', mt: 'auto' }}>
          {item.message}
        </Typography>
      )}
    </Paper>
  );
};

const CertificatesPage = () => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    Promise.resolve()
      .then(() => certificateService.mine())
      .then((res) => setItems(Array.isArray(res?.data) ? res.data : []))
      .catch((err) => setError(err.response?.data?.message || err.message || 'Failed to load certificates.'))
      .finally(() => setLoading(false));
  }, []);

  const handleDownload = async (item) => {
    setBusyId(item.certId);
    try {
      const blob = await certificateService.downloadPdf(item.certId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Certificate-${item.certId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      window.alert('Could not download the certificate. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const issuedCount = items.filter((i) => i.status === 'ISSUED').length;

  return (
    <Box>
      <Box sx={{ mb: 3.5 }}>
        <Typography variant="h4" sx={{ fontWeight: 700, color: '#0F172A', mb: 0.5 }}>
          Certificates
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {loading
            ? 'Loading your certificates...'
            : `You have earned ${issuedCount} certificate${issuedCount === 1 ? '' : 's'}. Each one carries a QR code that anyone can scan to verify it.`}
        </Typography>
      </Box>

      {error ? (
        <Typography color="error">{error}</Typography>
      ) : loading ? (
        <Grid container spacing={2.5}>
          {[1, 2].map((i) => (
            <Grid item xs={12} md={6} key={i}>
              <Skeleton variant="rounded" height={190} sx={{ borderRadius: 3 }} />
            </Grid>
          ))}
        </Grid>
      ) : items.length === 0 ? (
        <Paper elevation={0} sx={{ p: 6, borderRadius: 3, textAlign: 'center', border: '1px solid #E2E8F0', bgcolor: '#FFFFFF' }}>
          <WorkspacePremiumRoundedIcon sx={{ fontSize: 48, color: '#CBD5E1', mb: 1 }} />
          <Typography sx={{ color: '#475569', fontWeight: 600 }}>No certificates yet</Typography>
          <Typography variant="body2" sx={{ color: '#94A3B8', mt: 0.5 }}>
            Take part in a contest and your certificate appears here once the contest ends.
          </Typography>
        </Paper>
      ) : (
        <Grid container spacing={2.5}>
          {items.map((item) => (
            <Grid item xs={12} md={6} key={item.certId || item.contestId}>
              <CertificateCard item={item} busy={busyId === item.certId} onDownload={handleDownload} />
            </Grid>
          ))}
        </Grid>
      )}
    </Box>
  );
};

export default CertificatesPage;

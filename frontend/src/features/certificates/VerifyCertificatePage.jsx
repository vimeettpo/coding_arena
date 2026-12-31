import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Box, Chip, CircularProgress, Container, Paper, Stack, Typography } from '@mui/material';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
import GppBadRoundedIcon from '@mui/icons-material/GppBadRounded';
import certificateService from '@/services/certificateService';

const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

const Row = ({ label, value }) => (
  <Stack direction="row" justifyContent="space-between" sx={{ py: 1, borderBottom: '1px solid #F1F5F9' }}>
    <Typography variant="body2" sx={{ color: '#64748B' }}>{label}</Typography>
    <Typography variant="body2" sx={{ fontWeight: 600, color: '#0F172A', textAlign: 'right' }}>{value}</Typography>
  </Stack>
);

// Public page opened by scanning the QR code on a certificate (no login needed).
const VerifyCertificatePage = () => {
  const { certId } = useParams();
  const [cert, setCert] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    Promise.resolve()
      .then(() => certificateService.verify(certId))
      .then((res) => setCert(res?.data || null))
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [certId]);

  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Paper elevation={0} sx={{ p: 4, borderRadius: 3, border: '1px solid #E2E8F0', bgcolor: '#FFFFFF' }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress /></Box>
        ) : notFound || !cert ? (
          <Stack alignItems="center" spacing={1.5} sx={{ py: 2, textAlign: 'center' }}>
            <GppBadRoundedIcon sx={{ fontSize: 56, color: '#DC2626' }} />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>Certificate not found</Typography>
            <Typography variant="body2" sx={{ color: '#64748B' }}>
              No certificate matches the ID <b>{certId}</b>. It may be mistyped or not genuine.
            </Typography>
          </Stack>
        ) : (
          <>
            <Stack alignItems="center" spacing={1} sx={{ mb: 3, textAlign: 'center' }}>
              <VerifiedRoundedIcon sx={{ fontSize: 56, color: '#16A34A' }} />
              <Typography variant="h5" sx={{ fontWeight: 700 }}>Valid certificate</Typography>
              <Chip
                size="small"
                label={cert.achievement ? 'Certificate of Achievement' : 'Certificate of Participation'}
                sx={{ fontWeight: 700, bgcolor: '#DCFCE7', color: '#15803D' }}
              />
            </Stack>
            <Row label="Awarded to" value={cert.name} />
            <Row label="Contest" value={cert.contestTitle} />
            <Row label="Contest date" value={formatDate(cert.contestEnd)} />
            <Row label="Rank" value={`${cert.rank} of ${cert.totalParticipants}`} />
            <Row label="Problems solved" value={`${cert.problemsSolved} of ${cert.totalProblems}`} />
            <Row label="Score" value={cert.score} />
            <Row label="Issued on" value={formatDate(cert.issuedAt)} />
            <Row label="Certificate ID" value={cert.certId} />
          </>
        )}
      </Paper>
    </Container>
  );
};

export default VerifyCertificatePage;

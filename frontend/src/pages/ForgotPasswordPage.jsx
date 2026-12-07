import { useState, useEffect } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import {
  Container,
  Paper,
  TextField,
  Button,
  Typography,
  Box,
  Alert,
  Stack,
  Link,
  IconButton,
  InputAdornment,
  Stepper,
  Step,
  StepLabel,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import Visibility from '@mui/icons-material/VisibilityRounded';
import VisibilityOff from '@mui/icons-material/VisibilityOffRounded';
import authService from '@/services/authService';

const STEPS = ['Email', 'Verify OTP', 'New Password'];

const ForgotPasswordPage = () => {
  const navigate = useNavigate();

  const [step, setStep] = useState(0); // 0 = email, 1 = otp, 2 = new password
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const requestOtp = async () => {
    setError('');
    setInfoMessage('');
    setDevOtp('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Please enter your registered email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await authService.forgotPassword(normalizedEmail);
      const data = res?.data || {};
      setEmail(normalizedEmail);
      setStep(1);
      setResendCooldown(30);
      setInfoMessage(data.message || res?.message || 'A 6-digit OTP has been sent to your email.');
      if (data.devOtp) {
        setDevOtp(data.devOtp);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtpSubmit = (e) => {
    e.preventDefault();
    requestOtp();
  };

  const handleVerifyOtpSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Please enter the 6-digit OTP.');
      return;
    }

    setLoading(true);
    try {
      await authService.verifyResetOtp({ email, code: cleanOtp });
      setOtp(cleanOtp);
      setDevOtp('');
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid or expired OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword.length > 72) {
      setError('New password must be 72 characters or fewer.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await authService.resetPassword({
        email,
        code: otp,
        newPassword,
      });
      navigate('/login', {
        replace: true,
        state: { passwordReset: true, email },
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Container maxWidth="xs" sx={{ py: { xs: 8, md: 12 } }}>
      <Paper
        elevation={0}
        sx={{
          p: { xs: 3, sm: 4 },
          borderRadius: 4,
          bgcolor: '#FFFFFF',
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.03)',
        }}
      >
        <Typography variant="h4" sx={{ fontSize: '1.5rem', mb: 0.5, color: '#0F172A', fontWeight: 800 }}>
          Reset password
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5 }}>
          Verify your email with a 6-digit OTP to set a new password.
        </Typography>

        <Stepper
          activeStep={step}
          alternativeLabel
          sx={{
            mb: 3,
            '& .MuiStepIcon-root.Mui-active': { color: '#F59E0B' },
            '& .MuiStepIcon-root.Mui-completed': { color: '#10B981' },
            '& .MuiStepLabel-label': { fontSize: '0.75rem', fontWeight: 600 },
          }}
        >
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {error && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
            {error}
          </Alert>
        )}

        {infoMessage && (
          <Alert severity="success" sx={{ mb: 2, borderRadius: 2 }}>
            {infoMessage}
          </Alert>
        )}

        {devOtp && step === 1 && (
          <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
            Local Dev OTP: <strong>{devOtp}</strong>
          </Alert>
        )}

        {/* STEP 1: Enter Email */}
        {step === 0 && (
          <Box component="form" onSubmit={handleSendOtpSubmit}>
            <Stack spacing={2.5}>
              <TextField
                label="Registered Email"
                type="email"
                required
                fullWidth
                placeholder="e.g. student@gmail.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError('');
                }}
                autoComplete="email"
                autoFocus
                InputLabelProps={{ sx: { color: 'text.secondary' } }}
              />
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={loading}
                sx={{
                  fontWeight: 700,
                  py: 1.25,
                  bgcolor: '#F59E0B',
                  color: '#0F172A',
                  '&:hover': { bgcolor: '#E58E00' },
                }}
              >
                {loading ? 'Sending OTP…' : 'Send OTP'}
              </Button>
            </Stack>
          </Box>
        )}

        {/* STEP 2: Verify 6-Digit OTP */}
        {step === 1 && (
          <Box component="form" onSubmit={handleVerifyOtpSubmit}>
            <Stack spacing={2.5}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1.5}>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>
                  OTP sent to <strong>{email}</strong>
                </Typography>
                <Link
                  component="button"
                  type="button"
                  variant="caption"
                  onClick={() => {
                    setStep(0);
                    setOtp('');
                    setError('');
                    setInfoMessage('');
                    setDevOtp('');
                  }}
                  sx={{ color: '#D97706', fontWeight: 700 }}
                >
                  Change email
                </Link>
              </Stack>

              <TextField
                label="6-Digit OTP"
                type="text"
                required
                fullWidth
                placeholder="Enter 6-digit code"
                value={otp}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtp(digitsOnly);
                  if (error) setError('');
                }}
                autoFocus
                inputProps={{
                  maxLength: 6,
                  inputMode: 'numeric',
                  style: {
                    fontFamily: "'JetBrains Mono', monospace",
                    letterSpacing: '0.35em',
                    fontWeight: 700,
                    fontSize: '1.1rem',
                    textAlign: 'center',
                  },
                }}
                InputLabelProps={{ sx: { color: 'text.secondary' } }}
              />

              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={loading || otp.length !== 6}
                sx={{
                  fontWeight: 700,
                  py: 1.25,
                  bgcolor: '#F59E0B',
                  color: '#0F172A',
                  '&:hover': { bgcolor: '#E58E00' },
                }}
              >
                {loading ? 'Verifying…' : 'Verify OTP'}
              </Button>

              <Button
                type="button"
                variant="text"
                size="small"
                disabled={loading || resendCooldown > 0}
                onClick={requestOtp}
                sx={{ color: '#D97706', fontWeight: 600, textTransform: 'none' }}
              >
                {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
              </Button>
            </Stack>
          </Box>
        )}

        {/* STEP 3: Set New Password */}
        {step === 2 && (
          <Box component="form" onSubmit={handleResetPasswordSubmit}>
            <Stack spacing={2.5}>
              <TextField
                label="New Password"
                type={showNewPassword ? 'text' : 'password'}
                required
                fullWidth
                placeholder="Minimum 8 characters"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError('');
                }}
                autoComplete="new-password"
                autoFocus
                InputLabelProps={{ sx: { color: 'text.secondary' } }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowNewPassword((s) => !s)} edge="end" aria-label="Toggle password visibility">
                        {showNewPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />

              <TextField
                label="Confirm New Password"
                type={showConfirmPassword ? 'text' : 'password'}
                required
                fullWidth
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                autoComplete="new-password"
                InputLabelProps={{ sx: { color: 'text.secondary' } }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowConfirmPassword((s) => !s)} edge="end" aria-label="Toggle confirm password visibility">
                        {showConfirmPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />

              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={loading}
                sx={{
                  fontWeight: 700,
                  py: 1.25,
                  bgcolor: '#F59E0B',
                  color: '#0F172A',
                  '&:hover': { bgcolor: '#E58E00' },
                }}
              >
                {loading ? 'Updating Password…' : 'Update Password'}
              </Button>
            </Stack>
          </Box>
        )}

        <Box sx={{ mt: 3, textAlign: 'center' }}>
          <Link
            component={RouterLink}
            to="/login"
            variant="body2"
            sx={{ color: 'text.secondary', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
          >
            <ArrowBackRoundedIcon fontSize="small" /> Back to Sign in
          </Link>
        </Box>
      </Paper>
    </Container>
  );
};

export default ForgotPasswordPage;

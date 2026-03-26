import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Logo from '../Logo';
import toast from 'react-hot-toast';
import api from '../api';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', { username, password });
      localStorage.setItem('rapidsend_token', data.token);
      localStorage.setItem('rapidsend_user', data.username);
      navigate('/');
    } catch {
      toast.error('Invalid username or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.center}>
        {/* Logo */}
        <div style={styles.logoBox}>
          <Logo width={38} height={38} />
        </div>
        <div style={styles.appName}>RapidSend</div>
        <div style={styles.subtitle}>WhatsApp Automation Platform</div>

        {/* Card */}
        <div style={styles.card}>
          <div style={styles.heading}>Welcome back</div>
          <div style={styles.subheading}>Sign in to continue</div>

          <form onSubmit={handleSubmit}>
            <label style={styles.label}>USERNAME</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={styles.input}
              autoComplete="username"
              required
              autoFocus
              onFocus={(e) => { e.target.style.borderColor = '#25D366'; e.target.style.boxShadow = '0 0 0 3px rgba(37,211,102,0.08)'; }}
              onBlur={(e) => { e.target.style.borderColor = 'rgba(48,54,61,0.8)'; e.target.style.boxShadow = 'none'; }}
            />

            <label style={{ ...styles.label, marginTop: 16 }}>PASSWORD</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={styles.input}
              autoComplete="current-password"
              required
              onFocus={(e) => { e.target.style.borderColor = '#25D366'; e.target.style.boxShadow = '0 0 0 3px rgba(37,211,102,0.08)'; }}
              onBlur={(e) => { e.target.style.borderColor = 'rgba(48,54,61,0.8)'; e.target.style.boxShadow = 'none'; }}
            />

            <button
              type="submit"
              disabled={loading}
              style={{
                ...styles.button,
                ...(loading ? styles.buttonLoading : {}),
              }}
              onMouseEnter={(e) => { if (!loading) e.target.style.background = '#4DDB80'; }}
              onMouseLeave={(e) => { if (!loading) e.target.style.background = '#25D366'; }}
              onMouseDown={(e) => { e.target.style.transform = 'scale(0.98)'; }}
              onMouseUp={(e) => { e.target.style.transform = 'scale(1)'; }}
            >
              {loading ? (
                <span style={styles.spinner}></span>
              ) : (
                'Sign In'
              )}
            </button>
          </form>
        </div>

        <div style={styles.footer}>RapidSend v2.0 · Admin Access Only</div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@600;700&display=swap');

        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .login-input:focus {
          border-color: #25D366 !important;
          box-shadow: 0 0 0 3px rgba(37,211,102,0.08) !important;
          outline: none;
        }
      `}</style>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: '#080B10',
    backgroundImage: 'radial-gradient(circle, rgba(48,54,61,0.4) 1px, transparent 1px)',
    backgroundSize: '24px 24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  center: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    animation: 'fadeUp 0.3s ease forwards',
  },
  logoBox: {
    width: 52,
    height: 52,
    background: '#0D2818',
    border: '1px solid rgba(37,211,102,0.3)',
    borderRadius: 14,
    boxShadow: '0 0 32px rgba(37,211,102,0.15)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  appName: {
    fontFamily: "'IBM Plex Mono', monospace",
    fontSize: 26,
    fontWeight: 700,
    color: '#E6EDF3',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    color: '#484F58',
    marginBottom: 28,
  },
  card: {
    background: '#0D1117',
    border: '1px solid rgba(48,54,61,0.8)',
    borderRadius: 14,
    padding: '32px 28px',
    width: 500,
    maxWidth: 300,
  },
  heading: {
    fontSize: 18,
    fontWeight: 600,
    color: '#E6EDF3',
    marginBottom: 4,
    textAlign: 'center',
  },
  subheading: {
    fontSize: 13,
    color: '#8B949E',
    marginBottom: 28,
    textAlign: 'center',
  },
  label: {
    display: 'block',
    fontSize: 11,
    fontWeight: 600,
    color: '#484F58',
    textTransform: 'uppercase',
    letterSpacing: '0.1em',
    marginBottom: 6,
  },
  input: {
    width: '100%',
    background: '#080B10',
    border: '1px solid rgba(48,54,61,0.8)',
    borderRadius: 8,
    padding: '10px 14px',
    fontSize: 13,
    color: '#E6EDF3',
    outline: 'none',
    boxSizing: 'border-box',
    transition: 'border-color 0.15s, box-shadow 0.15s',
  },
  button: {
    width: '100%',
    background: '#25D366',
    color: '#000',
    border: 'none',
    borderRadius: 8,
    padding: 11,
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    marginTop: 8,
    transition: 'background 0.15s, transform 0.1s',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLoading: {
    background: '#1A7A3C',
    cursor: 'not-allowed',
  },
  spinner: {
    display: 'inline-block',
    width: 16,
    height: 16,
    border: '2px solid rgba(0,0,0,0.2)',
    borderTopColor: '#000',
    borderRadius: '50%',
    animation: 'spin 0.6s linear infinite',
  },
  footer: {
    fontSize: 11,
    color: '#30363D',
    textAlign: 'center',
    marginTop: 24,
  },
};

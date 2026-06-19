import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle, History, KeyRound, Lock, QrCode, ShieldCheck, User } from 'lucide-react'

const LoginCard = forwardRef(function LoginCard(
  {
    username,
    password,
    error,
    loading,
    successMessage,
    onUsernameChange,
    onPasswordChange,
    onSubmit,
  },
  usernameRef,
) {
  return (
    <div className="login-card">
      <div className="login-card-topline">
        <span><KeyRound size={18} aria-hidden="true" /> Secure sign in</span>
      </div>

      <div className="login-card-header">
        <h2 id="login-title">Welcome Back</h2>
        <p>Sign in to access your digital campus services.</p>
      </div>

      {error && (
        <div className="login-alert login-alert-error" role="alert">
          <ShieldCheck size={17} aria-hidden="true" />
          {error}
        </div>
      )}
      {!error && successMessage && (
        <div className="login-alert login-alert-success" role="status">
          <CheckCircle size={17} aria-hidden="true" />
          {successMessage}
        </div>
      )}

      <form id="login-form" className="login-form" onSubmit={onSubmit} noValidate>
        <div className="login-field">
          <label htmlFor="username">Username</label>
          <div className="login-input-wrap">
            <User size={18} aria-hidden="true" />
            <input
              id="username"
              ref={usernameRef}
              className="auth-input"
              type="text"
              value={username}
              onChange={onUsernameChange}
              placeholder="e.g. ETS02315/14"
              autoComplete="username"
              required
            />
          </div>
        </div>

        <div className="login-field">
          <label htmlFor="password">Password</label>
          <div className="login-input-wrap">
            <Lock size={18} aria-hidden="true" />
            <input
              id="password"
              className="auth-input"
              type="password"
              value={password}
              onChange={onPasswordChange}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />
          </div>
        </div>

        <div className="login-forgot-row">
          <Link to="/forgot-password">Forgot Password?</Link>
        </div>

        <button className="login-submit-button" type="submit" disabled={loading}>
          {loading ? (
            <span className="login-button-inner">
              <span className="login-spinner" />
              Signing in
            </span>
          ) : (
            <span className="login-button-inner">
              Sign In
              <ArrowRight size={18} aria-hidden="true" />
            </span>
          )}
        </button>
      </form>

      <Link to="/activate" className="login-activate-button">
        Activate Account
      </Link>

      <div className="login-trust-row" aria-label="Security highlights">
        <span><QrCode size={15} aria-hidden="true" /> QR verified</span>
        <span><History size={15} aria-hidden="true" /> Live status</span>
        <span><ShieldCheck size={15} aria-hidden="true" /> Role based</span>
      </div>
    </div>
  )
})

export default LoginCard

import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import API from '../api/axios'
import AASTUFooter from '../components/AASTUFooter'
import LoginCard from '../components/digital-campus/LoginCard'
import Navbar from '../components/digital-campus/Navbar'
import { useAuth } from '../context/AuthContext'

export default function LoginSignIn() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const usernameRef = useRef(null)
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { i18n } = useTranslation()
  const successMessage = location.state?.message || ''
  const currentLang = i18n.language?.startsWith('am') ? 'am' : 'en'

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await API.post('/auth/login', { username: username.trim(), password })
      login(res.data.user, res.data.token)
      const role = res.data.user.role
      if (role === 'STUDENT') navigate('/student')
      else if (role === 'GUARD') navigate('/guard')
      else if (role === 'ADMIN') navigate('/admin')
      else navigate('/officer')
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page-shell">
      <Navbar
        currentLang={currentLang}
        onChangeLanguage={(language) => i18n.changeLanguage(language)}
        signInActive
      />

      <main className="login-isolated-main" aria-labelledby="login-title">
        <LoginCard
          ref={usernameRef}
          username={username}
          password={password}
          error={error}
          loading={loading}
          successMessage={successMessage}
          onUsernameChange={e => setUsername(e.target.value)}
          onPasswordChange={e => setPassword(e.target.value)}
          onSubmit={handleSubmit}
        />
      </main>

      <AASTUFooter />
    </div>
  )
}

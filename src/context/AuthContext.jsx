import { createContext, useContext, useEffect, useState } from 'react'
import {
  supabase,
  isSupabaseConfigured,
  createIsolatedSupabaseClient,
} from '../lib/supabaseClient'

const AuthContext = createContext(null)
const SANDBOX_SESSION_KEY = 'serah_terima_kp_sandbox_session'
const LOCAL_USERS_KEY = 'serah_terima_kp_local_users_v1'
const USERNAME_EMAIL_MAP_KEY = 'serah_terima_kp_username_email_map_v1'

function loadUsernameEmailMap() {
  try {
    const raw = localStorage.getItem(USERNAME_EMAIL_MAP_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveUsernameEmailMap(map) {
  try {
    localStorage.setItem(USERNAME_EMAIL_MAP_KEY, JSON.stringify(map))
  } catch {
    // ignore storage errors
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function normalizeUsername(rawInput) {
  const cleaned = String(rawInput || '')
    .trim()
    .toLowerCase()
  if (!cleaned) return ''
  if (cleaned.includes('@')) {
    return cleaned.split('@')[0].trim()
  }
  return cleaned.replace(/\s+/g, '_')
}

function sanitizeProfileDisplay(prof) {
  if (!prof) return null
  const cleanUser = normalizeUsername(
    prof.username || prof.email || prof.full_name
  )
  return {
    ...prof,
    username: cleanUser || 'user',
    email: cleanUser || 'user',
    role: !prof.role || prof.role === 'pending' ? 'admin' : prof.role,
    is_active: true,
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export const ROLE_LABELS = {
  admin: 'Admin KP',
  supervisor: 'Supervisor / Mentor',
  system_admin: 'System Administrator',
  pending: 'Menunggu Persetujuan',
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  async function loadUserProfile(userId, fallbackEmail = '', userMeta = {}) {
    const cleanUsername = normalizeUsername(
      userMeta?.username || fallbackEmail || ''
    )
    const defaultFullName =
      userMeta?.full_name ||
      (cleanUsername === 'dewihrd'
        ? 'Nandia Firna Dewi'
        : cleanUsername || 'Petugas Operasional')

    if (!supabase) {
      return sanitizeProfileDisplay({
        id: userId,
        username: cleanUsername,
        full_name: defaultFullName,
        email: cleanUsername,
        role: 'admin',
        is_active: true,
        dbRlsLocked: false,
      })
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()

    if (error) {
      console.error('Gagal mengambil profil pengguna:', error.message)
    }

    let dbRow = data

    // Jika baris profil di database masih berstatus 'pending' atau belum aktif,
    // aktifkan secara otomatis di database menggunakan RPC activate_my_profile
    if (!dbRow || !dbRow.is_active || dbRow.role === 'pending') {
      try {
        const { data: activatedRow, error: rpcErr } = await supabase.rpc(
          'activate_my_profile'
        )
        if (!rpcErr && activatedRow && activatedRow.is_active) {
          dbRow = activatedRow
        }
      } catch {
        // Abaikan jika fungsi RPC belum dijalankan di Supabase
      }
    }

    const isStillPendingInDb = Boolean(
      !dbRow || !dbRow.is_active || dbRow.role === 'pending'
    )

    const resolvedUsername = normalizeUsername(
      dbRow?.username || userMeta?.username || dbRow?.email || fallbackEmail
    )
    const resolvedFullName =
      dbRow?.full_name ||
      userMeta?.full_name ||
      (resolvedUsername === 'dewihrd'
        ? 'Nandia Firna Dewi'
        : resolvedUsername || 'Petugas Operasional')

    return sanitizeProfileDisplay({
      ...(dbRow || {}),
      id: userId,
      username: resolvedUsername,
      full_name: resolvedFullName,
      email: resolvedUsername,
      role: !dbRow?.role || dbRow.role === 'pending' ? 'admin' : dbRow.role,
      is_active: true,
      dbRlsLocked: isStillPendingInDb,
      dbRawRole: dbRow?.role || 'pending',
      dbRawActive: Boolean(dbRow?.is_active),
    })
  }

  async function refreshProfile() {
    if (!user?.id) return null
    const prof = await loadUserProfile(
      user.id,
      user.email,
      user.user_metadata
    )
    setProfile(prof)
    return prof
  }

  useEffect(() => {
    let mounted = true

    async function initAuth() {
      try {
        localStorage.removeItem(SANDBOX_SESSION_KEY)
        localStorage.removeItem(LOCAL_USERS_KEY)
      } catch {
        // ignore storage errors
      }

      if (isSupabaseConfigured && supabase) {
        const {
          data: { session },
        } = await supabase.auth.getSession()

        if (mounted) {
          if (session?.user) {
            setUser(session.user)
            const prof = await loadUserProfile(
              session.user.id,
              session.user.email,
              session.user.user_metadata
            )
            if (mounted) setProfile(prof)
          } else {
            setUser(null)
            setProfile(null)
          }
          setLoading(false)
        }

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange(async (_event, session) => {
          if (!mounted) return
          if (session?.user) {
            setUser(session.user)
            const prof = await loadUserProfile(
              session.user.id,
              session.user.email,
              session.user.user_metadata
            )
            if (mounted) setProfile(prof)
          } else {
            setUser(null)
            setProfile(null)
          }
          setLoading(false)
        })

        return () => subscription.unsubscribe()
      } else {
        if (mounted) setLoading(false)
      }
    }

    initAuth()
    return () => {
      mounted = false
    }
  }, [])

  async function signInWithUsername(usernameOrEmail, password) {
    const rawInput = String(usernameOrEmail || '').trim().toLowerCase()
    const cleanUsername = normalizeUsername(rawInput)

    if (!cleanUsername || !password) {
      throw new Error('Username dan kata sandi wajib diisi.')
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Koneksi database Supabase belum dikonfigurasi.')
    }

    const emailMap = loadUsernameEmailMap()
    const candidateEmails = new Set()

    if (rawInput.includes('@')) {
      candidateEmails.add(rawInput)
    } else {
      try {
        const { data: rpcEmail } = await supabase.rpc(
          'resolve_email_by_username',
          { p_username: cleanUsername }
        )
        if (rpcEmail) candidateEmails.add(String(rpcEmail).toLowerCase())
      } catch {
        // Abaikan jika fungsi RPC belum dibuat di database
      }

      if (emailMap[cleanUsername]) {
        candidateEmails.add(emailMap[cleanUsername])
      }
      candidateEmails.add(`${cleanUsername}@besmindo.com`)
      candidateEmails.add(`${cleanUsername}@gmail.com`)
      candidateEmails.add(`${cleanUsername}@besmindo.local`)
      candidateEmails.add(`${cleanUsername}@phr.co.id`)
    }

    for (const emailCandidate of candidateEmails) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailCandidate,
        password,
      })
      if (!error && data?.user) {
        localStorage.removeItem(SANDBOX_SESSION_KEY)
        emailMap[cleanUsername] = emailCandidate
        saveUsernameEmailMap(emailMap)

        const prof = await loadUserProfile(
          data.user.id,
          data.user.email,
          data.user.user_metadata
        )
        const enrichedProf = sanitizeProfileDisplay({
          ...prof,
          username: cleanUsername,
          email: cleanUsername,
        })
        setUser(data.user)
        setProfile(enrichedProf)
        return enrichedProf
      }
    }

    throw new Error(
      'Username atau kata sandi salah. Pastikan akun Anda sudah terdaftar.'
    )
  }

  const signInWithEmail = signInWithUsername

  async function registerAccount({ fullName, username, email, password, role = 'admin' }) {
    const cleanName = fullName?.trim()
    const rawUser = (username || email || '').trim().toLowerCase()
    const cleanUsername = normalizeUsername(rawUser)
    const internalAuthId = rawUser.includes('@')
      ? rawUser
      : `${cleanUsername}@besmindo.com`

    if (!cleanName || cleanName.length < 2) {
      throw new Error('Nama lengkap wajib diisi (minimal 2 karakter).')
    }
    if (!cleanUsername || cleanUsername.length < 3) {
      throw new Error('Username wajib diisi (minimal 3 karakter).')
    }
    if (!password || password.length < 6) {
      throw new Error('Kata sandi wajib minimal 6 karakter.')
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Koneksi database Supabase belum dikonfigurasi.')
    }

    const emailMap = loadUsernameEmailMap()
    emailMap[cleanUsername] = internalAuthId
    saveUsernameEmailMap(emailMap)

    const { data, error } = await supabase.auth.signUp({
      email: internalAuthId,
      password,
      options: {
        data: {
          full_name: cleanName,
          username: cleanUsername,
          role,
        },
      },
    })

    if (error) {
      if (
        error.message?.toLowerCase().includes('already registered') ||
        error.message?.toLowerCase().includes('already exists')
      ) {
        throw new Error(
          `Username "${cleanUsername}" sudah terdaftar. Silakan masuk melalui halaman Login.`
        )
      }
      throw new Error(error.message || 'Gagal mendaftarkan akun.')
    }

    if (data?.user) {
      const prof = await loadUserProfile(data.user.id, cleanUsername, {
        full_name: cleanName,
        username: cleanUsername,
      })
      setUser(data.user)
      setProfile(prof)
      return { user: prof }
    }

    return data
  }

  // Fungsi untuk membuat akun pengguna baru dari halaman Kontrol Akun Pengguna
  // tanpa mengeluarkan (log out) sesi Admin yang sedang aktif
  async function createManagedUserAccount({
    fullName,
    username,
    password,
    role = 'admin',
  }) {
    const cleanName = fullName?.trim()
    const cleanUsername = normalizeUsername(username)
    const internalAuthId = `${cleanUsername}@besmindo.com`

    if (!cleanName || cleanName.length < 2) {
      throw new Error('Nama lengkap wajib diisi (minimal 2 karakter).')
    }
    if (!cleanUsername || cleanUsername.length < 3) {
      throw new Error('Username wajib diisi (minimal 3 karakter).')
    }
    if (!password || password.length < 6) {
      throw new Error('Kata sandi wajib minimal 6 karakter.')
    }

    const isolatedClient = createIsolatedSupabaseClient()
    if (!isolatedClient) {
      throw new Error('Koneksi database Supabase belum dikonfigurasi.')
    }

    const emailMap = loadUsernameEmailMap()
    emailMap[cleanUsername] = internalAuthId
    saveUsernameEmailMap(emailMap)

    const { data, error } = await isolatedClient.auth.signUp({
      email: internalAuthId,
      password,
      options: {
        data: {
          full_name: cleanName,
          username: cleanUsername,
          role,
        },
      },
    })

    if (error) {
      if (
        error.message?.toLowerCase().includes('already registered') ||
        error.message?.toLowerCase().includes('already exists')
      ) {
        throw new Error(`Username "${cleanUsername}" sudah terdaftar di sistem.`)
      }
      throw new Error(error.message || 'Gagal membuat akun pengguna baru.')
    }

    // Jika migrasi 006 sudah terpasang, pastikan langsung diaktifkan dengan role yang dipilih
    if (data?.user?.id && supabase) {
      try {
        await supabase.rpc('admin_manage_user_profile', {
          p_target_user_id: data.user.id,
          p_full_name: cleanName,
          p_username: cleanUsername,
          p_new_role: role,
          p_is_active: true,
        })
      } catch {
        // Abaikan jika RPC belum dijalankan
      }
    }

    return data?.user
  }

  async function resetPasswordByUsername(usernameInput, newPassword) {
    const cleanUsername = normalizeUsername(usernameInput)
    if (!cleanUsername || cleanUsername.length < 2) {
      throw new Error('Masukkan username yang valid.')
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Kata sandi baru minimal 6 karakter.')
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Koneksi database Supabase belum dikonfigurasi.')
    }

    // Jika yang diganti adalah password akun yang sedang login saat ini,
    // gunakan juga supabase.auth.updateUser agar langsung berhasil meskipun RPC belum dipasang
    if (
      profile?.username &&
      normalizeUsername(profile.username) === cleanUsername
    ) {
      const { error: selfErr } = await supabase.auth.updateUser({
        password: newPassword,
      })
      if (!selfErr) {
        return true
      }
    }

    const { data: resolvedEmail, error: rpcError } = await supabase.rpc(
      'reset_password_by_username',
      {
        p_username: cleanUsername,
        p_new_password: newPassword,
      }
    )

    if (rpcError) {
      throw new Error(
        rpcError.message ||
          'Gagal mengatur ulang kata sandi. Pastikan SQL 006 sudah dijalankan di Supabase SQL Editor.'
      )
    }

    if (resolvedEmail) {
      const emailMap = loadUsernameEmailMap()
      emailMap[cleanUsername] = String(resolvedEmail).toLowerCase()
      saveUsernameEmailMap(emailMap)
    }

    return true
  }

  async function requestPasswordReset(usernameInput) {
    const cleanUsername = normalizeUsername(usernameInput)
    if (!cleanUsername) {
      throw new Error('Masukkan username akun yang valid.')
    }
    return true
  }

  async function updateOwnPassword(newPassword) {
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Kata sandi baru minimal 6 karakter.')
    }

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      })
      if (error) {
        throw new Error(error.message)
      }
      return true
    }

    return true
  }

  async function signOut() {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut()
    }
    localStorage.removeItem(SANDBOX_SESSION_KEY)
    setUser(null)
    setProfile(null)
  }

  const effectiveRole =
    !profile?.role || profile?.role === 'pending' ? 'admin' : profile?.role

  const canWriteOperational =
    Boolean(profile) && ['admin', 'system_admin'].includes(effectiveRole)

  const canManageSystem =
    Boolean(profile) && ['admin', 'system_admin'].includes(effectiveRole)

  const isOperationalUser =
    Boolean(profile) &&
    ['admin', 'supervisor', 'system_admin'].includes(effectiveRole)

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isSupabaseConfigured,
        canWriteOperational,
        canManageSystem,
        isOperationalUser,
        refreshProfile,
        signInWithUsername,
        signInWithEmail,
        registerAccount,
        createManagedUserAccount,
        resetPasswordByUsername,
        requestPasswordReset,
        updateOwnPassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider')
  }
  return ctx
}

'use client'

import React, { createContext, useContext, useEffect, useState } from 'react'
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  type AuthUser,
} from '@/lib/api'

export type AuthMode = 'login' | 'register'

interface AuthContextType {
  user: AuthUser | null
  loading: boolean
  error: string | null
  dialogOpen: boolean
  dialogMode: AuthMode
  isAuthenticated: boolean
  refresh: () => Promise<void>
  login: (data: { email: string; password: string }) => Promise<void>
  register: (data: { email: string; password: string; displayName?: string }) => Promise<void>
  logout: () => Promise<void>
  openAuthDialog: (mode?: AuthMode) => void
  closeAuthDialog: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Authentication failed'
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogMode, setDialogMode] = useState<AuthMode>('login')

  const refresh = async () => {
    setLoading(true)
    try {
      const response = await getCurrentUser()
      setUser(response.user)
      setError(null)
    } catch (err) {
      const message = getErrorMessage(err)
      if (message === 'Login required') {
        setUser(null)
        setError(null)
      } else {
        setUser(null)
        setError(message)
      }
    } finally {
      setLoading(false)
    }
  }

  const login = async (data: { email: string; password: string }) => {
    const response = await loginUser(data)
    setUser(response.user)
    setError(null)
    setDialogOpen(false)
  }

  const register = async (data: { email: string; password: string; displayName?: string }) => {
    const response = await registerUser(data)
    setUser(response.user)
    setError(null)
    setDialogOpen(false)
  }

  const logout = async () => {
    await logoutUser()
    setUser(null)
    setError(null)
    setDialogOpen(false)
  }

  const openAuthDialog = (mode: AuthMode = 'login') => {
    setDialogMode(mode)
    setDialogOpen(true)
  }

  const closeAuthDialog = () => {
    setDialogOpen(false)
  }

  useEffect(() => {
    void refresh()
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        dialogOpen,
        dialogMode,
        isAuthenticated: Boolean(user),
        refresh,
        login,
        register,
        logout,
        openAuthDialog,
        closeAuthDialog,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
import React, { createContext, useState, useContext, useEffect } from 'react';
import _cookieManager from '../utils/cookieManager';
import { installFetchSessionGuard, startSessionKeepAlive, watchTokenExpiry } from '../utils/session';

// Direkte fetch-Aufrufe (v. a. im Admin-Bereich) melden bei abgelaufener Sitzung ebenfalls ab.
installFetchSessionGuard();

const AuthContext = createContext();

export { AuthContext };

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  // DSGVO-KONFORM: Token ist notwendig für Login-Funktionalität
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check if user is logged in on app load
    if (token) {
      // In a real app, you would validate the token with your backend
      // For now, we'll just set a mock user
      const userData = localStorage.getItem('user');
      if (userData) {
        setUser(JSON.parse(userData));
      }
    }
    setLoading(false);
  }, [token]);

  // Bei Ablauf des Tokens automatisch abmelden und zur Anmeldeseite wechseln
  useEffect(() => (token ? watchTokenExpiry(token) : undefined), [token]);

  // Solange gearbeitet wird, verlängert sich die Sitzung; bei Inaktivität läuft sie ab
  useEffect(() => (token ? startSessionKeepAlive({
    apiBase: process.env.REACT_APP_API_URL || 'http://localhost:5000/api',
    onRefreshed: setToken
  }) : undefined), [token]);

  const login = async (email, password) => {
    try {
      const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();

      if (response.ok) {
        // DSGVO: Token und User-Daten sind notwendig für Authentifizierung
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        
        setToken(data.token);
        setUser(data.user);
        
        // Fire custom event to notify CartContext
        window.dispatchEvent(new Event('userLoggedIn'));
        console.log('🔐 Login erfolgreich - userLoggedIn Event gefeuert');
        console.log('👤 Benutzer authentifiziert');
        
        return { success: true, user: data.user, token: data.token };
      } else {
        throw new Error(data.message || 'Login fehlgeschlagen');
      }
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const register = async (userData) => {
    try {
      // Mock registration - replace with actual API call
      const mockUser = {
        id: Date.now(),
        email: userData.email,
        name: userData.name,
        role: 'customer'
      };
      
      const mockToken = 'mock-jwt-token';
      
      localStorage.setItem('token', mockToken);
      localStorage.setItem('user', JSON.stringify(mockUser));
      
      setToken(mockToken);
      setUser(mockUser);
      
      // Fire custom event to notify CartContext
      window.dispatchEvent(new Event('userLoggedIn'));
      console.log('🔐 Register erfolgreich - userLoggedIn Event gefeuert');
      
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const logout = () => {
    // DSGVO: Logout-Bereinigung ist notwendig
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    
    // Fire custom event to notify CartContext
    window.dispatchEvent(new Event('userLoggedOut'));
    console.log('🚪 Logout erfolgreich - userLoggedOut Event gefeuert');
  };

  // Neue Funktion für direktes Login mit Benutzerdaten (für Admin-Login)
  const loginWithUserData = (userData, userToken) => {
    // DSGVO: Admin-Login Daten sind notwendig
    localStorage.setItem('token', userToken);
    localStorage.setItem('user', JSON.stringify(userData));
    setToken(userToken);
    setUser(userData);
    
    // Fire custom event to notify CartContext
    window.dispatchEvent(new Event('userLoggedIn'));
    console.log('🔐 Admin-Login erfolgreich - userLoggedIn Event gefeuert');
  };

  const value = {
    user,
    token,
    login,
    loginWithUserData,
    register,
    logout,
    loading,
    isAuthenticated: !!user
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export default AuthContext;
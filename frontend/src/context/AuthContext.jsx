"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { getCurrentUser, login as loginRequest, logout as logoutRequest, updateLanguagePreference, updateMyProfile, uploadMyProfilePhoto, removeMyProfilePhoto } from "@/services/authService";
import { hasPermission } from "@/utils/permissions";
import { useLanguage } from "@/i18n/LanguageContext";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const initialized = useRef(false);
  const { language, setLanguage, hydrated } = useLanguage();

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    getCurrentUser()
      .then((profile) => {
        setUser(profile);
        if (profile && hydrated && profile.preferredLanguage) setLanguage(profile.preferredLanguage);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (hydrated && user) {
      updateLanguagePreference(language).catch(() => {});
    }
  }, [language, hydrated, user?.id]);

  async function login(email, password) {
    const profile = await loginRequest(email, password);
    setUser(profile);
    return profile;
  }

  async function logout() {
    await logoutRequest();
    setUser(null);
  }

  async function saveProfile(changes) {
    const profile = await updateMyProfile(changes);
    setUser(profile);
    return profile;
  }

  async function saveProfilePhoto(file) {
    const profile = await uploadMyProfilePhoto(file);
    setUser(profile);
    return profile;
  }

  async function clearProfilePhoto() {
    const profile = await removeMyProfilePhoto();
    setUser(profile);
    return profile;
  }

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      login,
      logout,
      saveProfile,
      saveProfilePhoto,
      clearProfilePhoto,
      isAuthenticated: Boolean(user),
      hasPermission: (permission) => hasPermission(user?.permissions, permission)
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

export function usePermissions() {
  const { user, hasPermission } = useAuth();
  return { role: user?.role || null, hasPermission };
}

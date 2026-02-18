// web/src/App.tsx - 教师专用版本（ClareCourseWare）
import React, { useState, useEffect } from "react";
import { LoginScreen } from "./components/LoginScreen";
import { TeacherDashboard } from "./components/TeacherDashboard";
import { Toaster } from "./components/ui/sonner";

export interface User {
  name: string;
  email: string;
}

// ✅ localStorage helpers for user profile
function profileStorageKey(email: string) {
  return `teacher_profile::${email}`;
}

function hydrateUserFromStorage(base: User): User {
  try {
    const raw = localStorage.getItem(profileStorageKey(base.email));
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<User>;
    return { ...base, ...saved };
  } catch {
    return base;
  }
}

function App() {
  const [user, setUser] = useState<User | null>(null);

  // ✅ persist user profile whenever it changes (per-email)
  useEffect(() => {
    if (!user?.email) return;
    try {
      localStorage.setItem(profileStorageKey(user.email), JSON.stringify(user));
    } catch {
      // ignore
    }
  }, [user]);

  // ✅ 教师专用：登录后直接进入 TeacherDashboard
  const handleLogin = (newUser: User) => {
    const hydrated = hydrateUserFromStorage(newUser);
    setUser(hydrated);
  };

  if (!user) return <LoginScreen onLogin={handleLogin} />;

  // ✅ 教师专用：只显示 TeacherDashboard，移除所有学生界面
  return (
    <div className="fixed inset-0 w-full bg-background overflow-hidden">
      <Toaster />
      <TeacherDashboard onBack={() => setUser(null)} />
    </div>
  );
}

export default App;

import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import {
  LayoutDashboard, MessageSquare, Smartphone, Users,
  Megaphone, UserCheck, Settings, Menu, X, LogOut
} from 'lucide-react';
import socket from './socket';

import Logo from './Logo';

// Pages
import Dashboard from './pages/Dashboard';
import Messages from './pages/Messages';
import WhatsApp from './pages/WhatsApp';
import Contacts from './pages/Contacts';
import Campaigns from './pages/Campaigns';
import Leads from './pages/Leads';
import SettingsPage from './pages/Settings';
import Login from './pages/Login';

const NAV = [
  { path: '/',          icon: LayoutDashboard, label: 'Dashboard'  },
  { path: '/messages',  icon: MessageSquare,   label: 'Messages'   },
  { path: '/whatsapp',  icon: Smartphone,      label: 'WhatsApp'   },
  { path: '/contacts',  icon: Users,           label: 'Contacts'   },
  { path: '/campaigns', icon: Megaphone,       label: 'Campaigns'  },
  { path: '/leads',     icon: UserCheck,       label: 'Leads'      },
  { path: '/settings',  icon: Settings,        label: 'Settings'   },
];

function PrivateRoute({ children }) {
  const token = localStorage.getItem('rapidsend_token');
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

function handleLogout() {
  localStorage.removeItem('rapidsend_token');
  localStorage.removeItem('rapidsend_user');
  window.location.href = '/login';
}

function Sidebar({ mobile, onClose }) {
  const location = useLocation();
  return (
    <div className="flex flex-col h-full bg-[#080B10] border-r border-[rgba(48,54,61,0.8)]">
      {/* Logo */}
      <div className="h-[64px] flex items-center px-4 border-b border-[rgba(48,54,61,0.6)]">
        <div className="flex items-center gap-2.5 transition-transform hover:scale-105 cursor-default">
          <Logo width={38} height={38} />
          <span className="text-[19px] font-extrabold text-[#E6EDF3] tracking-tight">RapidSend</span>
        </div>
        {mobile && (
          <button onClick={onClose} className="ml-auto p-1 text-[#8B949E] hover:text-[#E6EDF3]">
            <X size={18} />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-2 px-2 space-y-0.5 overflow-y-auto">
        {NAV.map(item => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={mobile ? onClose : undefined}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150
                ${isActive
                  ? 'bg-[#0D2818] text-[#25D366] border border-[rgba(37,211,102,0.15)]'
                  : 'text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#161B22] border border-transparent'
                }`}
            >
              <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="px-3 py-3 border-t border-[rgba(48,54,61,0.6)]">
        <button
          onClick={handleLogout}
          className="logout-btn flex items-center gap-2 w-full px-2.5 py-[7px] rounded-md text-[12px] font-medium text-[#484F58] bg-transparent border-none cursor-pointer transition-all duration-150 hover:text-[#EF4444] hover:bg-[rgba(239,68,68,0.08)]"
        >
          <LogOut size={14} />
          <span>Logout</span>
        </button>
        <div className="text-[10px] text-[#484F58] uppercase tracking-wider mt-2">v2.0 • WhatsApp Automation</div>
      </div>
    </div>
  );
}

function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-screen bg-[#080B10]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-[220px] flex-shrink-0">
        <Sidebar />
      </aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[220px] flex-shrink-0">
            <Sidebar mobile onClose={() => setSidebarOpen(false)} />
          </div>
          <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 overflow-hidden flex flex-col min-w-0">
        {/* Mobile topbar with hamburger */}
        <div className="lg:hidden h-[60px] flex items-center px-3 border-b border-[rgba(48,54,61,0.6)] bg-[#080B10]">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-md text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#161B22]"
          >
            <Menu size={22} />
          </button>
          <div className="ml-2 flex items-center gap-2.5">
            <Logo width={34} height={34} />
            <span className="text-[17px] font-extrabold text-[#E6EDF3] tracking-tight">RapidSend</span>
          </div>
        </div>

        {/* Page content */}
        <div className="flex-1 overflow-y-auto" id="main-scroll">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/messages" element={<Messages />} />
            <Route path="/whatsapp" element={<WhatsApp />} />
            <Route path="/contacts" element={<Contacts />} />
            <Route path="/campaigns" element={<Campaigns />} />
            <Route path="/leads" element={<Leads />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </div>

        {/* Mobile bottom tab bar */}
        <MobileTabBar />
      </main>
    </div>
  );
}

function MobileTabBar() {
  const location = useLocation();
  const tabs = NAV.slice(0, 5);

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#080B10] border-t border-[rgba(48,54,61,0.8)] flex items-center justify-around px-2 py-1.5 safe-bottom">
      {tabs.map(item => {
        const Icon = item.icon;
        const isActive = location.pathname === item.path;
        return (
          <NavLink
            key={item.path}
            to={item.path}
            className="flex flex-col items-center gap-0.5 p-2 rounded-lg min-w-[44px]"
          >
            <Icon size={18} strokeWidth={isActive ? 2.2 : 1.6} style={{ color: isActive ? '#25D366' : '#484F58' }} />
            <span className={`text-[9px] font-medium ${isActive ? 'text-[#25D366]' : 'text-[#484F58]'}`}>
              {item.label}
            </span>
          </NavLink>
        );
      })}
    </nav>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/*" element={
          <PrivateRoute>
            <AppLayout />
          </PrivateRoute>
        } />
      </Routes>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            background: '#161B22',
            color: '#E6EDF3',
            border: '1px solid rgba(48,54,61,0.8)',
            fontSize: '13px',
            fontFamily: 'DM Sans, sans-serif',
            borderRadius: '8px',
            padding: '10px 14px',
          },
          success: {
            iconTheme: { primary: '#25D366', secondary: '#0D2818' },
            style: { borderColor: 'rgba(26,122,60,0.4)' },
          },
          error: {
            iconTheme: { primary: '#EF4444', secondary: '#2D0A0A' },
            style: { borderColor: 'rgba(153,27,27,0.4)' },
          },
        }}
      />
    </BrowserRouter>
  );
}

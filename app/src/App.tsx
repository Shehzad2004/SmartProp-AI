import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2, Home as HomeIcon } from 'lucide-react';
import Layout from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import Home from './pages/Home';
import SearchPage from './pages/Search';
import AIPredictor from './pages/AIPredictor';
import MortgageCalculator from './pages/Calculator';
import AuthPage from './pages/Auth';
import PropertyDetail from './pages/PropertyDetail';
import ManageProperties from './pages/ManageProperties';
import Messaging from './pages/Messages';
import BuyerDashboard from './pages/BuyerDashboard';
import AgentDashboard from './pages/AgentDashboard';

function AppRoutes() {
  const { user, authReady, profileLoading, isAgent } = useAuth();

  if (!authReady || (user && profileLoading)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-4">
        <div className="w-14 h-14 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-200">
          <HomeIcon className="h-7 w-7 text-white" />
        </div>
        <div className="flex items-center gap-2 text-slate-600 text-xs font-black uppercase tracking-widest">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          <span>Loading SmartProp AI...</span>
        </div>
      </div>
    );
  }

  // Entry Gate: Unauthenticated visitors sign up or sign in first (choosing Buyer/Seller or Agent)
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<AuthPage />} />
        <Route path="*" element={<AuthPage />} />
      </Routes>
    );
  }

  return (
    <Layout>
      <Routes>
        <Route
          path="/"
          element={isAgent ? <Navigate to="/agent" replace /> : <Home />}
        />
        <Route path="/agent" element={<AgentDashboard />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/property/:id" element={<PropertyDetail />} />
        <Route path="/predict" element={<AIPredictor />} />
        <Route path="/calculator" element={<MortgageCalculator />} />
        <Route path="/my-properties" element={<ManageProperties />} />
        <Route path="/list-property" element={<ManageProperties />} />
        <Route path="/buyer-dashboard" element={<BuyerDashboard />} />
        <Route path="/messages" element={<Messaging />} />
        <Route path="/login" element={<AuthPage />} />
        <Route
          path="*"
          element={<Navigate to={isAgent ? '/agent' : '/'} replace />}
        />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Router>
          <AppRoutes />
        </Router>
      </AuthProvider>
    </ErrorBoundary>
  );
}

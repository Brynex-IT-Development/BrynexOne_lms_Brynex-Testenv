import { Component, useCallback, useEffect, useRef, useState } from 'react';
import { Route, Routes, useNavigate, Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import './App.css';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import HashLoader from "react-spinners/HashLoader";


import { lazy, Suspense } from 'react';
const Home = lazy(() => import('./pages/Home/Home'));
const Login = lazy(() => import('./pages/Login/Login'));
const Assessments = lazy(() => import('./pages/Assessments/Assessments'));
const Branch = lazy(() => import('./pages/Branch/Branch'));
const BranchAudit = lazy(() => import('./pages/Branch/BranchAudit/BranchAudit.jsx'));
const BranchAuditForm = lazy(() => import('./pages/Branch/BranchAudit/BranchAuditForm.jsx'));
const BranchAuditProfile = lazy(() => import('./pages/Branch/BranchAudit/BranchAuditProfile.jsx'));
const Employee = lazy(() => import('./pages/Employee/Employee'));
const CreateEmployee = lazy(() => import('./pages/Employee/CreateEmployee'));
const Module = lazy(() => import('./pages/Modules/Module'));
const Training = lazy(() => import('./pages/Training/Training'));
const Setting = lazy(() => import('./pages/Setting/Setting'));
const CreateTraining = lazy(() => import('./pages/Training/CreateTraining'));
const AssignedTrainings = lazy(() => import('./pages/Training/AssignedTrainings'));
const AssingOrdelete = lazy(() => import('./pages/Training/AssingOrdelete'));
const CreateModule = lazy(() => import('./pages/Modules/createmodule/CreateModule'));
const CreateTrainings = lazy(() => import('./pages/Training/createTraining/CreateTrainings'));
const Reassign = lazy(() => import('./pages/Training/Reassign/Reassign'));
const MandatoryTraining = lazy(() => import('./pages/Training/Mandatorytraining/Mandatorytraining'));
const UserTrainingProgress = lazy(() => import('./pages/Training/UserTrainingProgress/UserTrainingProgress'));
const CreateAssessment = lazy(() => import('./pages/Assessments/CreateAssessment/CreateAssessment'));
const AssessmentsAssign = lazy(() => import('./pages/Assessments/AssessmentsAssign/AssessmentsAssign'));
const AssignAssessment = lazy(() => import('./pages/Assessments/AssignAssessment/AssignAssessment'));
// Test component removed - no longer needed
const Notifications = lazy(() => import('./pages/Notification/Notifications.jsx'))
const AddBranch = lazy(() => import('./pages/Branch/AddBranch.jsx'))
const AssessmentOverDuedata = lazy(() => import('./pages/OverDue/AssessmentOverDuedata.jsx'))
const TraningOverDuedata = lazy(() => import('./pages/OverDue/TraningOverDuedata.jsx'))
const EmployeeDetaile = lazy(() => import('./pages/Employee/EmployeeDetaile/EmployeeDetaile.jsx'))
const BranchDetails = lazy(() => import('./pages/Branch/BranchDetails/BranchDetails.jsx'))
const Profile = lazy(() => import('./pages/profile/Profile.jsx'))
const LoginAnalytics = lazy(() => import('./pages/Setting/LoginAnalytics.jsx'))
const WalkinList = lazy(() => import('./pages/Walkin/WalkinList.jsx'))
const WalkinReport = lazy(() => import('./pages/Walkin/WalkinReport.jsx'))
const WalkinCount = lazy(() => import('./pages/Walkin/WalkinCount.jsx'))
const Customization = lazy(() => import('./pages/Customization/Customization.jsx'));
const TaskManagement = lazy(() => import('./pages/Task/TaskManagement.jsx'))
const CreateTask = lazy(() => import('./pages/Task/CreateTask.jsx'))
const AutoTask = lazy(() => import('./pages/Task/AutoTask.jsx'))
const ExistingUsers = lazy(() => import('./pages/Setting/UserManagement/ExistingUsers.jsx'))
const CreateNewUser = lazy(() => import('./pages/Setting/UserManagement/CreateNewUser.jsx'))
const CreateNotificationPage = lazy(() => import('./pages/Setting/CreateNotificationPage.jsx'))
const DSRReport = lazy(() => import('./pages/StoreAnalysis/DSRReport.jsx'))
const GrowthComparison = lazy(() => import('./pages/StoreAnalysis/GrowthComparison.jsx'))
const GoogleReviewTask = lazy(() => import('./pages/StoreAnalysis/GoogleReviewTask.jsx'))
const StoreInsights = lazy(() => import('./pages/StoreAnalysis/StoreInsights.jsx'))

import { setUser, logout } from './features/auth/authSlice.js';

// Custom Components
import ProtectedRoute from './components/ProtectedRoute';
import PublicRoute from './components/PublicRoute';
import Header from './components/Header/Header';
import NotificationPoller from './components/Notification/NotificationPoller';
import NewYearSplash, { isNewYearCelebrationPeriod } from './components/NewYearSplash/NewYearSplash';

import baseUrl from './api/api';

class AppErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError(error) {
    console.error("Caught component error in AppErrorBoundary:", error);
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("AppErrorBoundary error details:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      // Return children or clean graceful fallback without full-page modal overlay
      return this.props.children || null;
    }

    return this.props.children;
  }
}

// Layout wrapper that adds the global header to all protected pages
const ProtectedLayout = ({ children, hideForRoles }) => {
  const user = useSelector((state) => state.auth.user);
  if (user && user.role === 'warehouse_admin') {
    if (window.location.pathname === '/') {
      return <Navigate to="/customization" replace />;
    }
  }
  if (user && hideForRoles && hideForRoles.includes(user.role)) {
    const defaultPath = user.role === 'warehouse_admin' ? '/customization' : '/';
    return <Navigate to={defaultPath} replace />;
  }
  return (
    <ProtectedRoute>
      <Header />
      <div style={{ paddingTop: '60px' }}>{children}</div>
    </ProtectedRoute>
  );
};

const preloadProtectedRoutes = () => {
  const routes = [
    () => import('./pages/Assessments/Assessments'),
    () => import('./pages/Branch/Branch'),
    () => import('./pages/Branch/BranchAudit/BranchAudit.jsx'),
    () => import('./pages/Branch/BranchAudit/BranchAuditForm.jsx'),
    () => import('./pages/Branch/BranchAudit/BranchAuditProfile.jsx'),
    () => import('./pages/Branch/AddBranch.jsx'),
    () => import('./pages/Employee/Employee'),
    () => import('./pages/Employee/CreateEmployee'),
    () => import('./pages/Modules/Module'),
    () => import('./pages/Training/Training'),
    () => import('./pages/Setting/Setting'),
    () => import('./pages/Training/CreateTraining'),
    () => import('./pages/Training/AssignedTrainings'),
    () => import('./pages/Training/AssingOrdelete'),
    () => import('./pages/Modules/createmodule/CreateModule'),
    () => import('./pages/Training/createTraining/CreateTrainings'),
    () => import('./pages/Training/Reassign/Reassign'),
    () => import('./pages/Training/Mandatorytraining/Mandatorytraining'),
    () => import('./pages/Training/UserTrainingProgress/UserTrainingProgress'),
    () => import('./pages/Assessments/CreateAssessment/CreateAssessment'),
    () => import('./pages/Assessments/AssessmentsAssign/AssessmentsAssign'),
    () => import('./pages/Assessments/AssignAssessment/AssignAssessment'),
    () => import('./pages/Notification/Notifications.jsx'),
    () => import('./pages/OverDue/AssessmentOverDuedata.jsx'),
    () => import('./pages/OverDue/TraningOverDuedata.jsx'),
    () => import('./pages/Employee/EmployeeDetaile/EmployeeDetaile.jsx'),
    () => import('./pages/Branch/BranchDetails/BranchDetails.jsx'),
    () => import('./pages/profile/Profile.jsx'),
    () => import('./pages/Setting/LoginAnalytics.jsx'),
    () => import('./pages/Walkin/WalkinList.jsx'),
    () => import('./pages/Walkin/WalkinReport.jsx'),
    () => import('./pages/Task/TaskManagement.jsx'),
    () => import('./pages/Task/CreateTask.jsx'),
    () => import('./pages/Setting/UserManagement/ExistingUsers.jsx'),
    () => import('./pages/Setting/UserManagement/CreateNewUser.jsx'),
    () => import('./pages/Setting/CreateNotificationPage.jsx'),
    () => import('./pages/StoreAnalysis/DSRReport.jsx'),
    () => import('./pages/StoreAnalysis/GrowthComparison.jsx'),
    () => import('./pages/StoreAnalysis/GoogleReviewTask.jsx'),
    () => import('./pages/StoreAnalysis/StoreInsights.jsx'),
  ];

  const run = () => {
    routes.forEach((load) => {
      load().catch(() => {});
    });
  };

  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 2000 });
  } else {
    setTimeout(run, 0);
  }
};




function App() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);

  const [isNewYearMode] = useState(() => isNewYearCelebrationPeriod());
  const [showSplash, setShowSplash] = useState(true);
  const [splashFade, setSplashFade] = useState(false);
  const dismissTimerRef = useRef(null);

  const dismissSplash = useCallback(() => {
    setSplashFade(true);
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = setTimeout(() => setShowSplash(false), 500);
  }, []);

  useEffect(() => {
    const duration = isNewYearMode ? 3600 : 2200;
    let hideTimer;
    const fadeTimer = setTimeout(() => {
      setSplashFade(true);
      hideTimer = setTimeout(() => setShowSplash(false), 600);
    }, duration);
    return () => {
      clearTimeout(fadeTimer);
      if (hideTimer) clearTimeout(hideTimer);
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    };
  }, [isNewYearMode]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      navigate('/login');
    } else {
      const verifyToken = async () => {
        try {
          const response = await fetch(`${baseUrl.baseUrl}api/admin/admin/verifyToken`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
            },
          });

          if (!response.ok) {
            // Only force logout if server explicitly rejects token as invalid or forbidden
            if (response.status === 401 || response.status === 403) {
              dispatch(logout());
              navigate('/login');
            } else {
              console.warn(`Token verification returned status ${response.status}. Session preserved.`);
            }
            return;
          }

          const request = await response.json();

          if (request.user) {
            dispatch(setUser({
              userId: request.user.userId,
              role: request.user.role,
              username: request.user.username,
              branches: request.user.branches || [],
            }));
          } else {
            console.error('No user data in token verification response');
          }

        } catch (error) {
          // Do not logout on network errors, CORS preflight blocks, or server cold-starts (e.g. 502 Bad Gateway)
          console.error('Error verifying token (network or server error):', error);
        }
      };

      verifyToken();
    }

    preloadProtectedRoutes();
  }, [dispatch, navigate]);

  // C + S and C + W keyboard shortcut listener to open Store Insights / Add Walkin
  useEffect(() => {
    const pressedKeys = new Set();
    let lastKey = "";
    let lastKeyTime = 0;

    const handleKeyDown = (e) => {
      const activeEl = document.activeElement;
      if (activeEl && (
        activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.isContentEditable
      )) {
        return;
      }

      const key = (e.key || "").toLowerCase();
      if (!key) return;
      pressedKeys.add(key);

      const isCAndS = pressedKeys.has("c") && pressedKeys.has("s");
      const isCAndW = pressedKeys.has("c") && pressedKeys.has("w");
      const isCAndD = pressedKeys.has("c") && pressedKeys.has("d");

      const now = Date.now();
      const isSeqCAndS = (lastKey === "c" && key === "s" && (now - lastKeyTime < 500));
      const isSeqCAndW = (lastKey === "c" && key === "w" && (now - lastKeyTime < 500));
      const isSeqCAndD = (lastKey === "c" && key === "d" && (now - lastKeyTime < 500));

      if (isCAndS || isSeqCAndS) {
        navigate("/store-insights");
        pressedKeys.clear();
        lastKey = "";
      } else if (isCAndW || isSeqCAndW) {
        // Prevent default browser behavior if needed
        e.preventDefault();
        navigate("/walkin/list", { state: { openAdd: true } });
        pressedKeys.clear();
        lastKey = "";
      } else if (isCAndD || isSeqCAndD) {
        e.preventDefault();
        navigate("/store-analysis/dsr-report");
        pressedKeys.clear();
        lastKey = "";
      } else {
        lastKey = key;
        lastKeyTime = now;
      }
    };

    const handleKeyUp = (e) => {
      if (e.key) {
        pressedKeys.delete(e.key.toLowerCase());
      }
    };

    const handleBlur = () => {
      pressedKeys.clear();
      lastKey = "";
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [navigate]);

  return (
    <>
      {showSplash && (
        isNewYearMode ? (
          <NewYearSplash fadeOut={splashFade} onDismiss={dismissSplash} />
        ) : (
          <div className={`brynex-splash-overlay ${splashFade ? 'fade-out' : ''}`}>
            <div className="brynex-splash-logo-container">
              <div className="brynex-neon-ring" />
              <img src="/logo.png" className="brynex-splash-logo select-none" alt="Logo" />
            </div>
            <h1 className="brynex-splash-title">BRYNEX ONE</h1>
            <span className="brynex-splash-subtitle">Brynex Apparel Pvt.Ltd</span>
            <div className="brynex-splash-progress-track">
              <div className="brynex-splash-progress-bar" />
            </div>
          </div>
        )
      )}
      <AppErrorBoundary>
        <Suspense fallback={<div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh" }}>
          <HashLoader color="#016E5B" size={50} />
        </div>}>
          <Routes>
            {/* Public Route */}
            <Route
              path="/login"
              element={
                <PublicRoute>
                  <Login />
                </PublicRoute>
              }
            />

            {/* Protected Routes */}
            <Route path="/" element={<ProtectedLayout><StoreInsights /></ProtectedLayout>} />
            <Route path="/training-dashboard" element={<ProtectedLayout><Home /></ProtectedLayout>} />
            <Route path="/assessments" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><Assessments /></ProtectedLayout>} />

            <Route path="/branch" element={<ProtectedLayout hideForRoles={['telecaller']}><Branch /></ProtectedLayout>} />
            <Route path="/branch/audit" element={<ProtectedLayout hideForRoles={['telecaller']}><BranchAudit /></ProtectedLayout>} />
            <Route path="/branch/audit/create" element={<ProtectedLayout hideForRoles={['telecaller']}><BranchAuditForm /></ProtectedLayout>} />
            <Route path="/branch/audit/:id" element={<ProtectedLayout hideForRoles={['telecaller']}><BranchAuditProfile /></ProtectedLayout>} />
            <Route path="/Addbranch" element={<ProtectedLayout hideForRoles={['telecaller']}><AddBranch /></ProtectedLayout>} />

            <Route path="/employee" element={<ProtectedLayout hideForRoles={['telecaller']}><Employee /></ProtectedLayout>} />
            <Route path="/employee/create" element={<ProtectedLayout hideForRoles={['telecaller']}><CreateEmployee /></ProtectedLayout>} />
            <Route path="/module" element={<ProtectedLayout hideForRoles={['telecaller']}><Module /></ProtectedLayout>} />
            <Route path="/settings" element={<ProtectedLayout hideForRoles={['telecaller']}><Setting /></ProtectedLayout>} />
            <Route path="/settings/users" element={<ProtectedLayout hideForRoles={['telecaller']}><ExistingUsers /></ProtectedLayout>} />
            <Route path="/settings/create-user" element={<ProtectedLayout hideForRoles={['telecaller']}><CreateNewUser /></ProtectedLayout>} />
            <Route path="/settings/create-notification" element={<ProtectedLayout hideForRoles={['telecaller']}><CreateNotificationPage /></ProtectedLayout>} />
            <Route path="/alltraining" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><Training /></ProtectedLayout>} />
            <Route path="/training" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><CreateTraining /></ProtectedLayout>} />
            <Route path="/assigdata" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><AssignedTrainings /></ProtectedLayout>} />
            <Route path="/assigtraining/:id" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><AssingOrdelete /></ProtectedLayout>} />
            <Route path="/createmodule" element={<ProtectedLayout hideForRoles={['telecaller']}><CreateModule /></ProtectedLayout>} />
            <Route path="/createmodule/:id" element={<ProtectedLayout hideForRoles={['telecaller']}><CreateModule /></ProtectedLayout>} />
            <Route path="/createnewtraining" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><CreateTrainings /></ProtectedLayout>} />
            <Route path="/createnewtraining/:id" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><CreateTrainings /></ProtectedLayout>} />
            <Route path="/reassign/:id" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><Reassign /></ProtectedLayout>} />
            <Route path="/create/mandatorytraining" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><MandatoryTraining /></ProtectedLayout>} />
            <Route path="/trainingdetails/:id" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><UserTrainingProgress /></ProtectedLayout>} />
            <Route path="/create/assessment" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><CreateAssessment /></ProtectedLayout>} />
            <Route path="/assessment/assign/:id" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><AssessmentsAssign /></ProtectedLayout>} />
            <Route path="/assign/assessment" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><AssignAssessment /></ProtectedLayout>} />
            {/* Test route removed - no longer needed */}
            <Route path="/admin/Notification" element={<ProtectedLayout hideForRoles={['telecaller']}><Notifications /></ProtectedLayout>} />

            <Route path="/admin/overdue/assessment" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><AssessmentOverDuedata /></ProtectedLayout>} />
            <Route path="/admin/overdue/training" element={<ProtectedLayout hideForRoles={['store_admin', 'telecaller']}><TraningOverDuedata /></ProtectedLayout>} />
            <Route path="/detailed/:id" element={<ProtectedLayout hideForRoles={['telecaller']}><EmployeeDetaile /></ProtectedLayout>} />

            <Route path="/branch/detailed/:id" element={<ProtectedLayout hideForRoles={['telecaller']}><BranchDetails /></ProtectedLayout>} />
            <Route path="/admin/profile" element={<ProtectedLayout><Profile /></ProtectedLayout>} />
            <Route path="/admin/login-analytics" element={<ProtectedLayout hideForRoles={['telecaller']}><LoginAnalytics /></ProtectedLayout>} />
            <Route path="/walkin/list" element={<ProtectedLayout><WalkinList /></ProtectedLayout>} />
            <Route path="/walkin/report" element={<ProtectedLayout><WalkinReport /></ProtectedLayout>} />
            <Route path="/walkin/count" element={<ProtectedLayout><WalkinCount /></ProtectedLayout>} />
            <Route path="/customization" element={<ProtectedLayout><Customization /></ProtectedLayout>} />
            <Route path="/task" element={<ProtectedLayout><TaskManagement /></ProtectedLayout>} />
            <Route path="/task/create" element={<ProtectedLayout hideForRoles={['telecaller']}><CreateTask /></ProtectedLayout>} />
            <Route path="/task/auto-schedule" element={<ProtectedLayout hideForRoles={['telecaller']}><AutoTask /></ProtectedLayout>} />
            <Route path="/store-analysis/dsr-report" element={<ProtectedLayout hideForRoles={['telecaller']}><DSRReport /></ProtectedLayout>} />
            <Route path="/store-analysis/growth-comparison" element={<ProtectedLayout hideForRoles={['telecaller']}><GrowthComparison /></ProtectedLayout>} />
            <Route path="/store-analysis/google-review-task" element={<ProtectedLayout hideForRoles={['telecaller']}><GoogleReviewTask /></ProtectedLayout>} />
            <Route path="/store-analysis/store-rating" element={<ProtectedLayout hideForRoles={['telecaller']}><BranchAudit /></ProtectedLayout>} />
            <Route path="/store-analysis/store-rating/create" element={<ProtectedLayout hideForRoles={['telecaller']}><BranchAuditForm /></ProtectedLayout>} />
            <Route path="/store-analysis/store-rating/:id" element={<ProtectedLayout hideForRoles={['telecaller']}><BranchAuditProfile /></ProtectedLayout>} />
            <Route path="/store-insights" element={<ProtectedLayout hideForRoles={['telecaller']}><StoreInsights /></ProtectedLayout>} />

          </Routes>
        </Suspense>
      </AppErrorBoundary>
      <ToastContainer />
      <NotificationPoller />
    </>
  );
}

export default App;

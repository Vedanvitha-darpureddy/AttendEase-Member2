import React, { useCallback, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import TrainerDashboard from "./trainer/TrainerDashboard";
import AssignedBatches from "./trainer/AssignedBatches";
import MarkAttendance from "./trainer/MarkAttendance";
import AttendanceHistory from "./trainer/AttendanceHistory";
import AttendanceCorrection from "./trainer/AttendanceCorrection";
import TrainerLeaveRequests from "./trainer/TrainerLeaveRequests";
import TrainerSmartCalendar from "./trainer/TrainerSmartCalendar";
import TrainerLogin from "./trainer/TrainerLogin";
import LearnerLeavePortal, { LearnerLogin } from "./leave/LearnerLeavePortal";
import LearnerDashboard from "./learner/LearnerDashboard";
import LearnerAttendance from "./learner/LearnerAttendance";
import LearnerCalendar from "./learner/LearnerCalendar";
import ChangePassword from "./learner/ChangePassword";
import ForgotPassword from "./learner/ForgotPassword";
import ResetPassword from "./learner/ResetPassword";
import AdminLeaveManagement, { AdminLogin } from "./leave/AdminLeaveManagement";
import AdminDashboard from "./admin/AdminDashboard";
import AdminBatches from "./admin/AdminBatches";
import AdminTrainers from "./admin/AdminTrainers";
import AdminLearners from "./admin/AdminLearners";
import AdminHolidays from "./admin/AdminHolidays";
import AdminSmartCalendar from "./admin/AdminSmartCalendar";
import AdminReports from "./admin/AdminReports";
import WelcomePage from "./WelcomePage";
import SplashScreen from "./components/SplashScreen";
import { getAuthToken } from "./trainer/services/trainerApi";
import {
  getAdminToken,
  getLearnerToken,
  getLearnerUser,
} from "./leave/leaveApi";

function TrainerProtectedRoute({ children }) {
  const location = useLocation();
  const token = getAuthToken();

  if (!token) {
    return <Navigate to="/trainer/login" state={{ from: location }} replace />;
  }

  return children;
}

function TrainerPublicRoute({ children }) {
  const token = getAuthToken();

  if (token) {
    return <Navigate to="/trainer" replace />;
  }

  return children;
}

function LearnerProtectedRoute({ children }) {
  if (!getLearnerToken()) {
    return <Navigate to="/learner/login" replace />;
  }
  if (getLearnerUser()?.must_change_password) {
    return <Navigate to="/learner/change-password" replace />;
  }
  return children;
}

function LearnerPasswordChangeRoute({ children }) {
  if (!getLearnerToken()) {
    return <Navigate to="/learner/login" replace />;
  }
  if (!getLearnerUser()?.must_change_password) {
    return <Navigate to="/learner" replace />;
  }
  return children;
}

function LearnerPublicRoute({ children }) {
  if (getLearnerToken()) {
    return (
      <Navigate
        to={
          getLearnerUser()?.must_change_password
            ? "/learner/change-password"
            : "/learner"
        }
        replace
      />
    );
  }
  return children;
}

function AdminProtectedRoute({ children }) {
  if (!getAdminToken()) {
    return <Navigate to="/admin/login" replace />;
  }
  return children;
}

function AdminPublicRoute({ children }) {
  if (getAdminToken()) {
    return <Navigate to="/admin" replace />;
  }
  return children;
}

let hasPlayedSplashInPageLoad = false;

function HomeRoute() {
  const [showSplash, setShowSplash] = useState(() => !hasPlayedSplashInPageLoad);

  const handleSplashComplete = useCallback(() => {
    hasPlayedSplashInPageLoad = true;
    setShowSplash(false);
  }, []);

  return (
    <>
      {showSplash && <SplashScreen onComplete={handleSplashComplete} />}
      <WelcomePage />
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route
          path="/login"
          element={<Navigate to="/trainer/login" replace />}
        />
        <Route
          path="/trainer/login"
          element={
            <TrainerPublicRoute>
              <TrainerLogin />
            </TrainerPublicRoute>
          }
        />
        <Route
          path="/trainer"
          element={
            <TrainerProtectedRoute>
              <TrainerDashboard />
            </TrainerProtectedRoute>
          }
        />
        <Route
          path="/trainer/batches"
          element={
            <TrainerProtectedRoute>
              <AssignedBatches />
            </TrainerProtectedRoute>
          }
        />
        <Route
          path="/trainer/attendance"
          element={
            <TrainerProtectedRoute>
              <MarkAttendance />
            </TrainerProtectedRoute>
          }
        />
        <Route
          path="/trainer/history"
          element={
            <TrainerProtectedRoute>
              <AttendanceHistory />
            </TrainerProtectedRoute>
          }
        />
        <Route
          path="/trainer/calendar"
          element={
            <TrainerProtectedRoute>
              <TrainerSmartCalendar />
            </TrainerProtectedRoute>
          }
        />
        <Route
          path="/trainer/correction"
          element={
            <TrainerProtectedRoute>
              <AttendanceCorrection />
            </TrainerProtectedRoute>
          }
        />
        <Route
          path="/trainer/leaves"
          element={
            <TrainerProtectedRoute>
              <TrainerLeaveRequests />
            </TrainerProtectedRoute>
          }
        />
        <Route
          path="/learner/login"
          element={
            <LearnerPublicRoute>
              <LearnerLogin />
            </LearnerPublicRoute>
          }
        />
        <Route
          path="/learner/forgot-password"
          element={
            <LearnerPublicRoute>
              <ForgotPassword />
            </LearnerPublicRoute>
          }
        />
        <Route path="/learner/reset-password" element={<ResetPassword />} />
        <Route
          path="/learner/change-password"
          element={
            <LearnerPasswordChangeRoute>
              <ChangePassword />
            </LearnerPasswordChangeRoute>
          }
        />
        <Route
          path="/learner"
          element={
            <LearnerProtectedRoute>
              <LearnerDashboard />
            </LearnerProtectedRoute>
          }
        />
        <Route
          path="/learner/attendance"
          element={
            <LearnerProtectedRoute>
              <LearnerAttendance />
            </LearnerProtectedRoute>
          }
        />
        <Route
          path="/learner/calendar"
          element={
            <LearnerProtectedRoute>
              <LearnerCalendar />
            </LearnerProtectedRoute>
          }
        />
        <Route
          path="/learner/leaves"
          element={
            <LearnerProtectedRoute>
              <LearnerLeavePortal />
            </LearnerProtectedRoute>
          }
        />
        <Route
          path="/admin/login"
          element={
            <AdminPublicRoute>
              <AdminLogin />
            </AdminPublicRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <AdminProtectedRoute>
              <AdminDashboard />
            </AdminProtectedRoute>
          }
        />
        <Route
          path="/admin/batches"
          element={
            <AdminProtectedRoute>
              <AdminBatches />
            </AdminProtectedRoute>
          }
        />
        <Route
          path="/admin/trainers"
          element={
            <AdminProtectedRoute>
              <AdminTrainers />
            </AdminProtectedRoute>
          }
        />
        <Route
          path="/admin/learners"
          element={
            <AdminProtectedRoute>
              <AdminLearners />
            </AdminProtectedRoute>
          }
        />
        <Route
          path="/admin/leaves"
          element={
            <AdminProtectedRoute>
              <AdminLeaveManagement />
            </AdminProtectedRoute>
          }
        />
        <Route
          path="/admin/holidays"
          element={
            <AdminProtectedRoute>
              <AdminHolidays />
            </AdminProtectedRoute>
          }
        />
        <Route
          path="/admin/calendar"
          element={
            <AdminProtectedRoute>
              <AdminSmartCalendar />
            </AdminProtectedRoute>
          }
        />
        <Route
          path="/admin/reports"
          element={
            <AdminProtectedRoute>
              <AdminReports />
            </AdminProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

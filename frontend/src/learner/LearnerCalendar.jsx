import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import LearnerLayout from "./LearnerLayout";
import SmartAttendanceCalendar from "../components/SmartAttendanceCalendar";
import {
  clearLearnerSession,
  fetchLearnerCalendar,
  fetchLearnerProfile,
} from "./services/learnerApi";

function getCurrentYearMonth() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function LearnerCalendar() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => getCurrentYearMonth());
  const [batchId, setBatchId] = useState("");
  const [profile, setProfile] = useState(null);
  const [calendarData, setCalendarData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let isMounted = true;
    fetchLearnerProfile()
      .then((res) => {
        if (isMounted) setProfile(res?.learner || null);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    const params = { month };
    if (batchId) params.batch_id = batchId;

    fetchLearnerCalendar(params)
      .then((res) => {
        if (!isMounted) return;
        setCalendarData(res || null);
        setError("");
      })
      .catch((err) => {
        if (!isMounted) return;
        if (err?.mustChangePassword) {
          navigate("/learner/change-password", { replace: true });
          return;
        }
        if (err?.status === 401 || err?.status === 403) {
          clearLearnerSession();
          navigate("/learner/login", { replace: true });
          return;
        }
        setError(err?.message || "Unable to load attendance calendar.");
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [batchId, month, refreshTick, navigate]);

  const enrollments = Array.isArray(profile?.enrollments)
    ? profile.enrollments
    : [];

  const batchFilterSlot =
    enrollments.length > 1 ? (
      <div className="filter-toolbar">
        <div className="control-field">
          <label htmlFor="lr-cal-batch">Enrolled Batch</label>
          <select
            id="lr-cal-batch"
            aria-label="Filter by batch"
            className="filter-select"
            value={batchId}
            onChange={(e) => {
              setLoading(true);
              setBatchId(e.target.value);
            }}
          >
            <option value="">All Enrolled Batches</option>
            {enrollments.map((en) => (
              <option key={en.batch_id} value={en.batch_id}>
                {en.phase_name} — {en.batch_name}
              </option>
            ))}
          </select>
        </div>
      </div>
    ) : null;

  return (
    <LearnerLayout
      title="My Attendance Calendar"
      subtitle="Personal monthly calendar, visual timeline & holiday details"
      learnerProfile={profile}
    >
      <section className="page-intro-card">
        <div>
          <span className="page-eyebrow">Read-Only Personal Tracker</span>
          <h2>My Attendance Calendar &amp; Timeline</h2>
          <p>
            Track your daily attendance status, approved leave days, Sundays, and
            academy holidays. Click any date tile or timeline entry for full
            details.
          </p>
        </div>
      </section>

      <SmartAttendanceCalendar
        month={month}
        onMonthChange={(nextM) => {
          setLoading(true);
          setMonth(nextM);
        }}
        loading={loading}
        error={error}
        onRetry={() => {
          setLoading(true);
          setRefreshTick((t) => t + 1);
        }}
        summary={calendarData?.summary}
        holidays={calendarData?.holidays || []}
        records={calendarData?.attendance || []}
        dailyOverview={calendarData?.daily_overview || []}
        approvedLeaves={calendarData?.approved_leaves || []}
        corrections={calendarData?.corrections || []}
        mode="individual"
        filterSlot={batchFilterSlot}
        calendarTitle="My Attendance Calendar"
        calendarSubtitle="Color-coded daily status, Sundays, festival holidays & approved leaves"
        canViewAuditDetails
      />
    </LearnerLayout>
  );
}

export default LearnerCalendar;

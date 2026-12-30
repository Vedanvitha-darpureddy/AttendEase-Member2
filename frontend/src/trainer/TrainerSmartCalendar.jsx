import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FilterX, Search, X } from "lucide-react";
import TrainerLayout from "./TrainerLayout";
import SmartAttendanceCalendar from "../components/SmartAttendanceCalendar";
import {
  clearAuthSession,
  fetchAssignedBatches,
  fetchBatchStudents,
  fetchTrainerSmartCalendar,
} from "./services/trainerApi";

function getCurrentMonthIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function TrainerSmartCalendar() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => getCurrentMonthIso());
  const [trainerProfile, setTrainerProfile] = useState(null);
  const [batches, setBatches] = useState([]);
  const [batchId, setBatchId] = useState("");
  const [students, setStudents] = useState([]);
  const [learnerSearch, setLearnerSearch] = useState("");
  const [learnerId, setLearnerId] = useState("");

  const [calendarData, setCalendarData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  // Load ONLY batches assigned to authenticated trainer
  useEffect(() => {
    let isMounted = true;
    fetchAssignedBatches()
      .then((res) => {
        if (!isMounted) return;
        const list = Array.isArray(res?.batches) ? res.batches : [];
        setBatches(list);
        setTrainerProfile(res?.trainer || null);
      })
      .catch((err) => {
        if (!isMounted) return;
        if (err?.status === 401 || err?.status === 403) {
          clearAuthSession();
          navigate("/trainer/login", { replace: true });
        }
      });
    return () => {
      isMounted = false;
    };
  }, [navigate]);

  // Load enrolled learners when a specific assigned batch is chosen
  useEffect(() => {
    if (!batchId) {
      return;
    }
    let isMounted = true;
    fetchBatchStudents(batchId)
      .then((res) => {
        if (!isMounted) return;
        const list = Array.isArray(res?.students) ? res.students : [];
        setStudents(list);
      })
      .catch(() => {
        if (isMounted) setStudents([]);
      });
    return () => {
      isMounted = false;
    };
  }, [batchId]);

  // Load trainer calendar scoped to assigned batches
  useEffect(() => {
    let isMounted = true;
    const params = { month };
    if (batchId) params.batch_id = batchId;
    if (learnerId) params.learner_id = learnerId;

    fetchTrainerSmartCalendar(params)
      .then((res) => {
        if (!isMounted) return;
        setCalendarData(res || null);
        setError("");
      })
      .catch((err) => {
        if (!isMounted) return;
        if (err?.status === 401) {
          clearAuthSession();
          navigate("/trainer/login", { replace: true });
          return;
        }
        setError(err?.message || "Failed to load trainer attendance calendar.");
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [month, batchId, learnerId, refreshTick, navigate]);

  const filteredStudents = useMemo(() => {
    if (!batchId) return [];
    const q = learnerSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        String(s.name || "").toLowerCase().includes(q) ||
        String(s.student_id || "").toLowerCase().includes(q)
    );
  }, [batchId, students, learnerSearch]);

  const selectedLearnerInfo = useMemo(() => {
    if (!learnerId || !batchId) return null;
    const st = students.find((s) => String(s.learner_id) === String(learnerId));
    const b = batches.find((x) => String(x.batch_id) === String(batchId));
    if (!st) return null;
    return {
      name: st.name,
      student_id: st.student_id || String(st.learner_id),
      phase_name: b?.phase_name || "",
      batch_name: b?.batch_name || "",
    };
  }, [learnerId, batchId, students, batches]);

  function handleClearFilters() {
    setLoading(true);
    setBatchId("");
    setStudents([]);
    setLearnerSearch("");
    setLearnerId("");
  }

  const filterBar = (
    <div className="history-filters-grid">
      <div className="control-field">
        <label htmlFor="tr-cal-batch">Assigned Batch</label>
        <select
          id="tr-cal-batch"
          className="filter-select"
          value={batchId}
          onChange={(e) => {
            const nextVal = e.target.value;
            setLoading(true);
            setBatchId(nextVal);
            if (!nextVal) setStudents([]);
            setLearnerId("");
            setLearnerSearch("");
          }}
        >
          <option value="">
            All Assigned Batches ({batches.length})
          </option>
          {batches.map((b) => (
            <option key={b.batch_id} value={b.batch_id}>
              {b.phase_name} — {b.batch_name}
            </option>
          ))}
        </select>
      </div>

      <div className="control-field history-search-field">
        <label htmlFor="tr-cal-search">Search Learner in Batch</label>
        <div className="search-input-wrap">
          <Search size={15} className="search-input-icon" />
          <input
            id="tr-cal-search"
            type="text"
            className="search-input"
            value={learnerSearch}
            disabled={!batchId}
            onChange={(e) => setLearnerSearch(e.target.value)}
            placeholder={
              batchId ? "Name or learner ID..." : "Select a batch first..."
            }
          />
          {learnerSearch && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setLearnerSearch("")}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="control-field">
        <label htmlFor="tr-cal-learner">Select Learner (Optional)</label>
        <select
          id="tr-cal-learner"
          className="filter-select"
          value={learnerId}
          disabled={!batchId}
          onChange={(e) => {
            setLoading(true);
            setLearnerId(e.target.value);
          }}
        >
          <option value="">
            {batchId
              ? `Batch Overview (${filteredStudents.length} learners)`
              : "Choose an assigned batch first"}
          </option>
          {filteredStudents.map((s) => (
            <option key={s.learner_id} value={s.learner_id}>
              {s.name} ({s.student_id || s.learner_id})
            </option>
          ))}
        </select>
      </div>

      {(batchId || learnerId || learnerSearch) && (
        <div className="control-field">
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={handleClearFilters}
          >
            <FilterX size={14} />
            <span>Reset Filters</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <TrainerLayout
      title="Smart Attendance Calendar"
      subtitle="Assigned-batch calendar, timeline & leave visibility"
      trainerProfile={trainerProfile}
    >
      <section className="page-intro-card">
        <div>
          <span className="page-eyebrow">Assigned Batch View</span>
          <h2>Smart Attendance Calendar &amp; Timeline</h2>
          <p>
            Track attendance across your assigned batches, drill down to any
            learner, and view Sundays, academy holidays, approved leaves, and
            corrections.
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
        records={calendarData?.records || []}
        dailyOverview={calendarData?.daily_overview || []}
        approvedLeaves={calendarData?.approved_leaves || []}
        corrections={calendarData?.corrections || []}
        mode={learnerId ? "individual" : "aggregate"}
        selectedLearnerInfo={selectedLearnerInfo}
        filterSlot={filterBar}
        calendarTitle={
          selectedLearnerInfo
            ? `${selectedLearnerInfo.name}'s Calendar`
            : "Assigned Batches Calendar"
        }
        calendarSubtitle={
          selectedLearnerInfo
            ? "Learner daily status, approved leaves, holidays & correction history"
            : "Batch attendance percentages, holidays & approved leave coverage"
        }
        canViewAuditDetails
      />
    </TrainerLayout>
  );
}

export default TrainerSmartCalendar;

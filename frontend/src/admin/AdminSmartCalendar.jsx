import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FilterX, Search, X } from "lucide-react";
import AdminLayout from "./AdminLayout";
import SmartAttendanceCalendar from "../components/SmartAttendanceCalendar";
import {
  clearAdminSession,
  fetchAdminAttendanceCalendar,
  fetchAdminBatches,
  fetchAdminLearners,
  fetchAdminPhases,
  fetchAdminTrainers,
} from "./services/adminApi";

function getCurrentMonthIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function AdminSmartCalendar() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => getCurrentMonthIso());

  const [phases, setPhases] = useState([]);
  const [batches, setBatches] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [learners, setLearners] = useState([]);

  const [phaseId, setPhaseId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [trainerId, setTrainerId] = useState("");
  const [learnerSearch, setLearnerSearch] = useState("");
  const [learnerId, setLearnerId] = useState("");

  const [calendarData, setCalendarData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  // Load metadata selectors
  useEffect(() => {
    let isMounted = true;
    Promise.all([
      fetchAdminPhases(),
      fetchAdminBatches({ status: "all" }),
      fetchAdminTrainers({ status: "all" }),
      fetchAdminLearners({ status: "active" }),
    ])
      .then(([pRes, bRes, tRes, lRes]) => {
        if (!isMounted) return;
        setPhases(Array.isArray(pRes?.phases) ? pRes.phases : []);
        setBatches(Array.isArray(bRes?.batches) ? bRes.batches : []);
        setTrainers(Array.isArray(tRes?.trainers) ? tRes.trainers : []);
        setLearners(Array.isArray(lRes?.learners) ? lRes.learners : []);
      })
      .catch((err) => {
        if (!isMounted) return;
        if (err?.status === 401 || err?.status === 403) {
          clearAdminSession();
          navigate("/admin/login", { replace: true });
        }
      });
    return () => {
      isMounted = false;
    };
  }, [navigate]);

  // Fetch calendar data
  useEffect(() => {
    let isMounted = true;
    const params = { month };
    if (phaseId) params.phase_id = phaseId;
    if (batchId) params.batch_id = batchId;
    if (trainerId) params.trainer_id = trainerId;
    if (learnerId) params.learner_id = learnerId;

    fetchAdminAttendanceCalendar(params)
      .then((res) => {
        if (!isMounted) return;
        setCalendarData(res || null);
        setError("");
      })
      .catch((err) => {
        if (!isMounted) return;
        if (err?.status === 401 || err?.status === 403) {
          clearAdminSession();
          navigate("/admin/login", { replace: true });
          return;
        }
        setError(err?.message || "Failed to load academy calendar.");
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [month, phaseId, batchId, trainerId, learnerId, refreshTick, navigate]);

  const filteredBatches = useMemo(() => {
    if (!phaseId) return batches;
    return batches.filter((b) => String(b.phase_id) === String(phaseId));
  }, [batches, phaseId]);

  const filteredLearners = useMemo(() => {
    let list = learners;
    if (phaseId) {
      list = list.filter((l) => String(l.phase_id) === String(phaseId));
    }
    if (batchId) {
      list = list.filter((l) => String(l.batch_id) === String(batchId));
    }
    const q = learnerSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (l) =>
          String(l.name || "").toLowerCase().includes(q) ||
          String(l.student_id || "").toLowerCase().includes(q) ||
          String(l.email || "").toLowerCase().includes(q)
      );
    }
    return list;
  }, [learners, phaseId, batchId, learnerSearch]);

  const selectedLearnerObj = useMemo(() => {
    if (!learnerId) return null;
    return (
      learners.find((l) => String(l.learner_id) === String(learnerId)) || null
    );
  }, [learners, learnerId]);

  function handleClearFilters() {
    setLoading(true);
    setPhaseId("");
    setBatchId("");
    setTrainerId("");
    setLearnerSearch("");
    setLearnerId("");
  }

  const hasFilters = Boolean(
    phaseId || batchId || trainerId || learnerSearch || learnerId
  );

  const filterBar = (
    <div className="history-filters-grid">
      <div className="control-field">
        <label htmlFor="adm-cal-phase">Phase</label>
        <select
          id="adm-cal-phase"
          className="filter-select"
          value={phaseId}
          onChange={(e) => {
            setLoading(true);
            setPhaseId(e.target.value);
            setBatchId("");
            setLearnerId("");
          }}
        >
          <option value="">All Phases (Academy-wide)</option>
          {phases.map((p) => (
            <option key={p.phase_id} value={p.phase_id}>
              {p.phase_name}
            </option>
          ))}
        </select>
      </div>

      <div className="control-field">
        <label htmlFor="adm-cal-batch">Batch</label>
        <select
          id="adm-cal-batch"
          className="filter-select"
          value={batchId}
          onChange={(e) => {
            setLoading(true);
            setBatchId(e.target.value);
            setLearnerId("");
          }}
        >
          <option value="">All Batches</option>
          {filteredBatches.map((b) => (
            <option key={b.batch_id} value={b.batch_id}>
              {b.phase_name} — {b.batch_name}
            </option>
          ))}
        </select>
      </div>

      <div className="control-field">
        <label htmlFor="adm-cal-trainer">Trainer</label>
        <select
          id="adm-cal-trainer"
          className="filter-select"
          value={trainerId}
          onChange={(e) => {
            setLoading(true);
            setTrainerId(e.target.value);
          }}
        >
          <option value="">All Trainers</option>
          {trainers.map((t) => (
            <option key={t.trainer_id} value={t.trainer_id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="control-field history-search-field">
        <label htmlFor="adm-cal-search">Search Learner (Name or ID)</label>
        <div className="search-input-wrap">
          <Search size={15} className="search-input-icon" />
          <input
            id="adm-cal-search"
            type="text"
            className="search-input"
            value={learnerSearch}
            onChange={(e) => setLearnerSearch(e.target.value)}
            placeholder="Filter learner dropdown..."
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
        <label htmlFor="adm-cal-learner">Select Learner (Optional)</label>
        <select
          id="adm-cal-learner"
          className="filter-select"
          value={learnerId}
          onChange={(e) => {
            setLoading(true);
            setLearnerId(e.target.value);
          }}
        >
          <option value="">
            Overview Mode ({filteredLearners.length} learners)
          </option>
          {filteredLearners.slice(0, 150).map((l) => (
            <option key={l.learner_id} value={l.learner_id}>
              {l.name} ({l.student_id}) — {l.batch_name}
            </option>
          ))}
        </select>
      </div>

      {hasFilters && (
        <div className="control-field">
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={handleClearFilters}
          >
            <FilterX size={14} />
            <span>Clear Filters</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <AdminLayout
      title="Smart Attendance Calendar"
      subtitle="Academy-wide calendar, timeline & audit inspection"
    >
      <section className="page-intro-card">
        <div>
          <span className="page-eyebrow">Visual Analytics</span>
          <h2>Smart Attendance Calendar &amp; Timeline</h2>
          <p>
            Inspect daily academy attendance, filter by phase, batch, trainer, or
            individual learner, and click any date to view holidays, approved
            leave, and correction logs.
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
        selectedLearnerInfo={selectedLearnerObj}
        filterSlot={filterBar}
        calendarTitle={
          selectedLearnerObj
            ? `${selectedLearnerObj.name}'s Calendar`
            : "Academy Attendance Calendar"
        }
        calendarSubtitle={
          selectedLearnerObj
            ? "Individual learner daily status, holidays, approved leaves & audit trail"
            : "Daily attendance rates, approved leaves, holidays & correction activity"
        }
        canViewAuditDetails
      />
    </AdminLayout>
  );
}

export default AdminSmartCalendar;

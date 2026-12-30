import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Download,
  Edit3,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import AdminLayout from "./AdminLayout";
import {
  clearAdminSession,
  createAdminHoliday,
  deleteAdminHoliday,
  fetchAdminHolidayPresets,
  fetchAdminHolidays,
  importAdminHolidays,
  updateAdminHoliday,
} from "./services/adminApi";

const MONTHS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

const HOLIDAY_TYPE_OPTIONS = [
  { value: "FESTIVAL", label: "Festival Holiday" },
  { value: "PUBLIC", label: "Public Holiday" },
  { value: "SPECIAL", label: "Special Holiday" },
];

function isSundayIso(dateIso) {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(y, m - 1, d).getDay() === 0;
}

function typeBadgeClass(holidayType) {
  switch (String(holidayType || "").toUpperCase()) {
    case "WEEKLY":
      return "badge-pill badge-neutral";
    case "PUBLIC":
      return "badge-pill badge-indigo";
    case "SPECIAL":
      return "badge-pill badge-amber";
    case "FESTIVAL":
    default:
      return "badge-pill badge-lavender";
  }
}

function AdminHolidays() {
  const navigate = useNavigate();
  const [initialYear] = useState(() => new Date().getFullYear());
  const [initialMonth] = useState(() => new Date().getMonth() + 1);

  const [year, setYear] = useState(initialYear);
  const [month, setMonth] = useState(initialMonth);
  const [typeFilter, setTypeFilter] = useState("ALL");

  const [holidays, setHolidays] = useState([]);
  const [summary, setSummary] = useState({
    total_holidays: 0,
    weekly_holidays: 0,
    festival_holidays: 0,
    public_holidays: 0,
    special_holidays: 0,
    manual_holidays: 0,
  });
  const [selectedDay, setSelectedDay] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [formDate, setFormDate] = useState("");
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState("FESTIVAL");
  const [formDesc, setFormDesc] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Import AP year presets modal
  const [importOpen, setImportOpen] = useState(false);
  const [importYear, setImportYear] = useState(initialYear);
  const [presetRows, setPresetRows] = useState([]);
  const [hasVariableDates, setHasVariableDates] = useState(true);
  const [loadingPresets, setLoadingPresets] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");

  const handleAuthRedirect = useCallback(
    (err) => {
      if (err?.status === 401 || err?.status === 403) {
        clearAdminSession();
        navigate("/admin/login", { replace: true });
        return true;
      }
      return false;
    },
    [navigate]
  );

  const reloadHolidays = useCallback(() => {
    setLoading(true);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetchAdminHolidays({
      year,
      month,
      type: typeFilter,
    })
      .then((res) => {
        if (!isMounted) return;
        setHolidays(Array.isArray(res?.holidays) ? res.holidays : []);
        setSummary(
          res?.summary || {
            total_holidays: 0,
            weekly_holidays: 0,
            festival_holidays: 0,
            public_holidays: 0,
            special_holidays: 0,
            manual_holidays: 0,
          }
        );
        setError("");
      })
      .catch((err) => {
        if (!isMounted) return;
        if (handleAuthRedirect(err)) return;
        setError(err?.message || "Failed to load holiday calendar.");
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [year, month, typeFilter, refreshTick, handleAuthRedirect]);

  const holidayMap = useMemo(() => {
    const map = {};
    for (const h of holidays) {
      map[h.holiday_date] = h;
    }
    return map;
  }, [holidays]);

  const monthTitle = useMemo(() => {
    return new Date(year, month - 1, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
  }, [year, month]);

  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekday = new Date(year, month - 1, 1).getDay();

  const selectedDateIso = selectedDay
    ? `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(
        selectedDay
      ).padStart(2, "0")}`
    : null;
  const selectedHoliday = selectedDateIso ? holidayMap[selectedDateIso] : null;

  function openAddModal(prefillDate = "") {
    setEditingHoliday(null);
    setFormDate(
      prefillDate ||
        `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`
    );
    setFormName("");
    setFormType("FESTIVAL");
    setFormDesc("");
    setFormError("");
    setFormOpen(true);
  }

  function openEditModal(holiday) {
    if (!holiday || !holiday.is_editable) return;
    setEditingHoliday(holiday);
    setFormDate(holiday.holiday_date);
    setFormName(holiday.holiday_name);
    setFormType(holiday.holiday_type || "FESTIVAL");
    setFormDesc(holiday.description || "");
    setFormError("");
    setFormOpen(true);
  }

  async function handleSaveHoliday(e) {
    e.preventDefault();
    setFormError("");
    if (!formDate) {
      setFormError("Please select a holiday date.");
      return;
    }
    if (isSundayIso(formDate)) {
      setFormError(
        "Sundays are automatically observed as Weekly Holidays and cannot be added or edited manually."
      );
      return;
    }
    if (!formName.trim()) {
      setFormError("Please enter a holiday name.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        holiday_date: formDate,
        holiday_name: formName.trim(),
        holiday_type: formType,
        description: formDesc.trim(),
      };
      if (editingHoliday?.holiday_id) {
        await updateAdminHoliday(editingHoliday.holiday_id, payload);
        setToast(`Holiday "${formName.trim()}" updated successfully.`);
      } else {
        await createAdminHoliday(payload);
        setToast(`Holiday "${formName.trim()}" added successfully.`);
      }
      setFormOpen(false);
      reloadHolidays();
    } catch (err) {
      if (handleAuthRedirect(err)) return;
      setFormError(err?.message || "Failed to save holiday.");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget?.holiday_id) return;
    setDeleting(true);
    try {
      await deleteAdminHoliday(deleteTarget.holiday_id);
      setToast(`Holiday "${deleteTarget.holiday_name}" deleted.`);
      setDeleteTarget(null);
      reloadHolidays();
    } catch (err) {
      if (handleAuthRedirect(err)) return;
      setError(err?.message || "Failed to delete holiday.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const loadPresetsForYear = useCallback(
    async (targetYear) => {
      setLoadingPresets(true);
      setImportError("");
      try {
        const res = await fetchAdminHolidayPresets({ year: targetYear });
        const list = Array.isArray(res?.presets) ? res.presets : [];
        setHasVariableDates(Boolean(res?.has_variable_lunar_dates));
        setPresetRows(
          list.map((p) => ({
            ...p,
            selected: Boolean(p.default_selected),
          }))
        );
      } catch (err) {
        if (handleAuthRedirect(err)) return;
        setImportError(err?.message || "Unable to load festival presets.");
      } finally {
        setLoadingPresets(false);
      }
    },
    [handleAuthRedirect]
  );

  function openImportModal() {
    setImportYear(year);
    setImportOpen(true);
    loadPresetsForYear(year);
  }

  async function handleConfirmImport() {
    const selected = presetRows.filter((r) => r.selected);
    if (selected.length === 0) {
      setImportError("Select at least one holiday to import.");
      return;
    }
    setImporting(true);
    setImportError("");
    try {
      const res = await importAdminHolidays({
        holidays: selected.map((r) => ({
          holiday_date: r.holiday_date,
          holiday_name: r.holiday_name,
          holiday_type: r.holiday_type,
          description: r.description,
        })),
      });
      setToast(res?.message || "Official academy holidays imported.");
      setImportOpen(false);
      reloadHolidays();
    } catch (err) {
      if (handleAuthRedirect(err)) return;
      setImportError(err?.message || "Failed to import holiday list.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <AdminLayout
      title="Holiday Management"
      subtitle="Automatic Sundays, Andhra Pradesh festivals & official holidays"
    >
      <section className="page-intro-card">
        <div>
          <span className="page-eyebrow">Academy Calendar</span>
          <h2>Holiday Management ({monthTitle})</h2>
          <p>
            Every Sunday is automatically treated as a Weekly Holiday. Manage
            year-specific Andhra Pradesh festivals, public holidays, and special
            academy closures below.
          </p>
        </div>

        <div className="attendance-submit-group">
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={openImportModal}
          >
            <Download size={15} />
            <span>Import Official Year Holidays</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => openAddModal()}
          >
            <Plus size={15} />
            <span>Add Holiday</span>
          </button>
        </div>
      </section>

      {toast && (
        <div className="status-banner success" role="status">
          <div className="status-banner-content">
            <CheckCircle2 size={18} />
            <div>
              <strong>Success</strong>
              <p>{toast}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-xs btn-outline"
            onClick={() => setToast("")}
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="status-banner error" role="alert">
          <div className="status-banner-content">
            <AlertCircle size={18} />
            <div>
              <strong>Holiday Error</strong>
              <p>{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <section className="panel-card toolbar-card">
        <div className="filter-toolbar">
          <select
            aria-label="Filter by month"
            className="filter-select"
            value={month}
            onChange={(e) => {
              setLoading(true);
              setMonth(Number(e.target.value));
              setSelectedDay(null);
            }}
          >
            {MONTHS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by year"
            className="filter-select"
            value={year}
            onChange={(e) => {
              setLoading(true);
              setYear(Number(e.target.value));
              setSelectedDay(null);
            }}
          >
            {[2025, 2026, 2027, 2028].map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by holiday type"
            className="filter-select"
            value={typeFilter}
            onChange={(e) => {
              setLoading(true);
              setTypeFilter(e.target.value);
            }}
          >
            <option value="ALL">All Holiday Types</option>
            <option value="WEEKLY">Weekly Holiday (Sundays)</option>
            <option value="FESTIVAL">Festival Holiday</option>
            <option value="PUBLIC">Public Holiday</option>
            <option value="SPECIAL">Special Holiday</option>
          </select>
        </div>
      </section>

      {/* Summary KPI Cards */}
      <section className="kpi-grid">
        <article className="kpi-card">
          <div className="kpi-icon tone-violet">
            <CalendarDays size={20} />
          </div>
          <div className="kpi-body">
            <span className="kpi-label">Total Month Holidays</span>
            <strong className="kpi-value">{summary.total_holidays}</strong>
            <span className="kpi-hint">{monthTitle}</span>
          </div>
        </article>
        <article className="kpi-card">
          <div className="kpi-icon tone-indigo">
            <Lock size={20} />
          </div>
          <div className="kpi-body">
            <span className="kpi-label">Sundays (Auto)</span>
            <strong className="kpi-value">{summary.weekly_holidays}</strong>
            <span className="kpi-hint">Weekly Holidays</span>
          </div>
        </article>
        <article className="kpi-card">
          <div className="kpi-icon tone-lavender">
            <Sparkles size={20} />
          </div>
          <div className="kpi-body">
            <span className="kpi-label">Festival Holidays</span>
            <strong className="kpi-value">{summary.festival_holidays}</strong>
            <span className="kpi-hint">Year-specific AP list</span>
          </div>
        </article>
        <article className="kpi-card">
          <div className="kpi-icon tone-amber">
            <CalendarPlus size={20} />
          </div>
          <div className="kpi-body">
            <span className="kpi-label">Public &amp; Special</span>
            <strong className="kpi-value">
              {Number(summary.public_holidays || 0) +
                Number(summary.special_holidays || 0)}
            </strong>
            <span className="kpi-hint">Approved closures</span>
          </div>
        </article>
      </section>

      {/* Monthly Calendar View */}
      <section className="panel-card">
        <div className="panel-header">
          <div>
            <h3>Monthly Holiday Calendar — {monthTitle}</h3>
            <p>
              Click any date to inspect holiday details or schedule a new holiday
              on an open working day.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="panel-loading">
            <Loader2 size={20} className="spin-icon" />
            <span>Loading {monthTitle}...</span>
          </div>
        ) : (
          <>
            <div className="learner-cal-weekdays">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div className="learner-cal-weekday" key={d}>
                  {d}
                </div>
              ))}
            </div>

            <div className="learner-cal-grid">
              {Array.from({ length: firstWeekday }).map((_, idx) => (
                <div className="learner-cal-empty" key={`empty-${idx}`} />
              ))}

              {Array.from({ length: daysInMonth }, (_, idx) => {
                const day = idx + 1;
                const iso = `${String(year).padStart(4, "0")}-${String(
                  month
                ).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const hol = holidayMap[iso];
                const isSunday = new Date(year, month - 1, day).getDay() === 0;
                const cls = hol
                  ? hol.holiday_type === "WEEKLY"
                    ? "st-sunday"
                    : "st-holiday"
                  : isSunday
                    ? "st-sunday"
                    : "st-unmarked";
                const tagLabel = hol
                  ? hol.holiday_type === "WEEKLY"
                    ? "Sunday"
                    : hol.holiday_name
                  : isSunday
                    ? "Sunday"
                    : "Working";

                return (
                  <button
                    key={day}
                    type="button"
                    className={`learner-cal-day ${cls} ${
                      selectedDay === day ? "is-selected" : ""
                    }`}
                    onClick={() => setSelectedDay(day)}
                    title={hol ? hol.holiday_name : iso}
                  >
                    <span className="learner-cal-num">{day}</span>
                    <span className="learner-cal-tag">{tagLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="learner-cal-legend">
              <span className="learner-cal-legend-item">
                <span className="learner-cal-swatch sunday" />
                Sunday / Weekly Holiday (Auto)
              </span>
              <span className="learner-cal-legend-item">
                <span className="learner-cal-swatch holiday" />
                Festival / Public / Special Holiday
              </span>
              <span className="learner-cal-legend-item">
                <span className="learner-cal-swatch unmarked" />
                Working Day
              </span>
            </div>
          </>
        )}
      </section>

      {selectedDateIso && (
        <section className="panel-card">
          <div className="panel-header">
            <div>
              <h3>Selected Date: {selectedDateIso}</h3>
            </div>
            {!selectedHoliday && !isSundayIso(selectedDateIso) && (
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => openAddModal(selectedDateIso)}
              >
                <Plus size={14} />
                <span>Add Holiday on {selectedDateIso}</span>
              </button>
            )}
          </div>

          {selectedHoliday ? (
            <div className="confirm-details-box">
              <div className="confirm-detail-row">
                <span>Holiday Name</span>
                <strong>{selectedHoliday.holiday_name}</strong>
              </div>
              <div className="confirm-detail-row">
                <span>Holiday Type</span>
                <span className={typeBadgeClass(selectedHoliday.holiday_type)}>
                  {selectedHoliday.holiday_type_label}
                </span>
              </div>
              {selectedHoliday.description && (
                <div className="confirm-detail-row stack">
                  <span>Description</span>
                  <p>{selectedHoliday.description}</p>
                </div>
              )}
              {selectedHoliday.is_editable && (
                <div className="attendance-submit-group">
                  <button
                    type="button"
                    className="btn btn-xs btn-outline"
                    onClick={() => openEditModal(selectedHoliday)}
                  >
                    <Edit3 size={13} />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary-light"
                    onClick={() => setDeleteTarget(selectedHoliday)}
                  >
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="confirm-note">
              {isSundayIso(selectedDateIso)
                ? "Automatic Weekly Holiday (Sunday). Attendance marking is disabled."
                : "No holiday scheduled on this date. Attendance marking is allowed."}
            </p>
          )}
        </section>
      )}

      {/* Holiday List Table + Mobile Cards */}
      <section className="panel-card">
        <div className="panel-header">
          <div>
            <h3>Holidays List ({holidays.length})</h3>
            <p>
              Sundays are generated automatically and locked. Manual festival,
              public, and special holidays can be edited or removed.
            </p>
          </div>
        </div>

        {holidays.length === 0 ? (
          <div className="empty-state">
            <CalendarDays size={26} />
            <h4>No holidays matching the filter</h4>
            <p>Change the holiday type filter or add a new academy holiday.</p>
          </div>
        ) : (
          <>
            <div className="table-wrap desktop-only-table">
              <table className="trainer-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Day</th>
                    <th>Holiday Name</th>
                    <th>Type</th>
                    <th>Description</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {holidays.map((h) => (
                    <tr key={`${h.holiday_date}-${h.holiday_id || "auto"}`}>
                      <td>
                        <strong>{h.holiday_date}</strong>
                      </td>
                      <td>{h.day_name}</td>
                      <td>
                        <div className="cell-primary">{h.holiday_name}</div>
                      </td>
                      <td>
                        <span className={typeBadgeClass(h.holiday_type)}>
                          {h.holiday_type_label}
                        </span>
                      </td>
                      <td className="reason-cell">{h.description || "—"}</td>
                      <td className="text-right">
                        {h.is_editable ? (
                          <div className="table-actions">
                            <button
                              type="button"
                              className="btn btn-xs btn-outline"
                              onClick={() => openEditModal(h)}
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-secondary-light"
                              onClick={() => setDeleteTarget(h)}
                            >
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </button>
                          </div>
                        ) : (
                          <span className="badge-pill badge-neutral">
                            Auto Sunday
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mobile-card-list">
              {holidays.map((h) => (
                <div
                  className="mobile-data-card"
                  key={`m-${h.holiday_date}-${h.holiday_id || "auto"}`}
                >
                  <div className="mobile-card-top">
                    <div>
                      <strong>{h.holiday_name}</strong>
                      <span className="cell-secondary">
                        {h.holiday_date} · {h.day_name}
                      </span>
                    </div>
                    <span className={typeBadgeClass(h.holiday_type)}>
                      {h.holiday_type_label}
                    </span>
                  </div>
                  {h.description && (
                    <div className="history-mobile-meta">
                      <span>{h.description}</span>
                    </div>
                  )}
                  <div className="mobile-card-actions">
                    {h.is_editable ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-xs btn-outline"
                          onClick={() => openEditModal(h)}
                        >
                          <Edit3 size={13} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary-light"
                          onClick={() => setDeleteTarget(h)}
                        >
                          <Trash2 size={13} />
                          <span>Delete</span>
                        </button>
                      </>
                    ) : (
                      <span className="badge-pill badge-neutral">
                        Auto Sunday
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Add / Edit Holiday Modal */}
      {formOpen && (
        <div
          className="trainer-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setFormOpen(false)}
        >
          <div className="trainer-modal" onClick={(e) => e.stopPropagation()}>
            <div className="trainer-modal-head">
              <div>
                <h3>{editingHoliday ? "Edit Holiday" : "Add Holiday"}</h3>
                <p>
                  {editingHoliday
                    ? "Update holiday details and recalculate attendance summaries automatically."
                    : "Schedule a new festival, public, or special holiday."}
                </p>
              </div>
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => setFormOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="status-banner error" role="alert">
                <div className="status-banner-content">
                  <AlertCircle size={17} />
                  <p>{formError}</p>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveHoliday} className="admin-form-stack">
              <div className="control-field">
                <label htmlFor="hol-date">Holiday Date</label>
                <input
                  id="hol-date"
                  type="date"
                  className="filter-select"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  required
                />
                {formDate && isSundayIso(formDate) && (
                  <span className="auth-field-error">
                    Selected date is a Sunday (already an automatic Weekly
                    Holiday).
                  </span>
                )}
              </div>

              <div className="control-field">
                <label htmlFor="hol-name">Holiday Name</label>
                <input
                  id="hol-name"
                  type="text"
                  className="inline-detail-input"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Ugadi, Makara Sankranti, Dasara"
                  maxLength={150}
                  required
                />
              </div>

              <div className="control-field">
                <label htmlFor="hol-type">Holiday Type</label>
                <select
                  id="hol-type"
                  className="filter-select"
                  value={formType}
                  onChange={(e) => setFormType(e.target.value)}
                >
                  {HOLIDAY_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="control-field">
                <label htmlFor="hol-desc">Description / Remarks (optional)</label>
                <textarea
                  id="hol-desc"
                  rows={3}
                  className="correction-textarea"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Optional description or academy note..."
                  maxLength={255}
                />
              </div>

              <div className="trainer-modal-foot">
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => setFormOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-sm btn-primary"
                  disabled={saving || isSundayIso(formDate)}
                >
                  {saving ? "Saving..." : editingHoliday ? "Save Changes" : "Add Holiday"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="trainer-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setDeleteTarget(null)}
        >
          <div className="trainer-modal" onClick={(e) => e.stopPropagation()}>
            <div className="trainer-modal-head">
              <div>
                <h3>Delete Holiday</h3>
                <p>Confirm removal of this manually scheduled holiday.</p>
              </div>
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete dialog"
              >
                <X size={18} />
              </button>
            </div>

            <div className="confirm-details-box">
              <div className="confirm-detail-row">
                <span>Holiday</span>
                <strong>{deleteTarget.holiday_name}</strong>
              </div>
              <div className="confirm-detail-row">
                <span>Date</span>
                <strong>{deleteTarget.holiday_date}</strong>
              </div>
              <div className="confirm-detail-row">
                <span>Type</span>
                <strong>{deleteTarget.holiday_type_label}</strong>
              </div>
            </div>

            <p className="confirm-note">
              Deleting this holiday restores {deleteTarget.holiday_date} to a
              normal working day and automatically recalculates attendance
              percentages.
            </p>

            <div className="trainer-modal-foot">
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import AP Official Year Holidays Modal */}
      {importOpen && (
        <div
          className="trainer-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setImportOpen(false)}
        >
          <div
            className="trainer-modal admin-modal-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="trainer-modal-head">
              <div>
                <h3>Import Official Year Holiday Calendar (Andhra Pradesh)</h3>
                <p>
                  Select and customize approved academy holidays for a specific
                  year. Sundays and duplicate dates are skipped automatically.
                </p>
              </div>
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => setImportOpen(false)}
                aria-label="Close import modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="filter-toolbar">
              <label htmlFor="preset-year" className="filter-group-label">
                Calendar Year:
              </label>
              <select
                id="preset-year"
                className="filter-select"
                value={importYear}
                onChange={(e) => {
                  const nextYr = Number(e.target.value);
                  setImportYear(nextYr);
                  loadPresetsForYear(nextYr);
                }}
              >
                {[2025, 2026, 2027, 2028].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            {!hasVariableDates && (
              <div className="status-banner info">
                <div className="status-banner-content">
                  <AlertCircle size={17} />
                  <p>
                    Year {importYear} includes fixed national holidays. Add or
                    edit lunar festival dates individually for {importYear} after
                    importing.
                  </p>
                </div>
              </div>
            )}

            {importError && (
              <div className="status-banner error" role="alert">
                <div className="status-banner-content">
                  <AlertCircle size={17} />
                  <p>{importError}</p>
                </div>
              </div>
            )}

            {loadingPresets ? (
              <div className="panel-loading">
                <Loader2 size={18} className="spin-icon" />
                <span>Loading official holiday presets...</span>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="trainer-table">
                  <thead>
                    <tr>
                      <th>Select</th>
                      <th>Date</th>
                      <th>Holiday Name</th>
                      <th>Type</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {presetRows.map((row, idx) => {
                      const locked = row.is_sunday || row.already_exists;
                      return (
                        <tr key={`${row.holiday_date}-${row.holiday_name}`}>
                          <td>
                            <input
                              type="checkbox"
                              checked={row.selected}
                              disabled={locked}
                              aria-label={`Select ${row.holiday_name}`}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setPresetRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, selected: checked }
                                      : item
                                  )
                                );
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="date"
                              className="filter-select compact"
                              value={row.holiday_date}
                              disabled={locked}
                              aria-label={`Date for ${row.holiday_name}`}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPresetRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, holiday_date: val }
                                      : item
                                  )
                                );
                              }}
                            />
                          </td>
                          <td>
                            <div className="cell-primary">
                              {row.holiday_name}
                            </div>
                            <span className="cell-secondary">
                              {row.day_name}
                            </span>
                          </td>
                          <td>
                            <span className={typeBadgeClass(row.holiday_type)}>
                              {row.holiday_type_label}
                            </span>
                          </td>
                          <td>
                            {row.already_exists ? (
                              <span className="badge-pill badge-lavender">
                                Already Imported
                              </span>
                            ) : row.is_sunday ? (
                              <span className="badge-pill badge-neutral">
                                Covered (Auto Sunday)
                              </span>
                            ) : (
                              <span className="cell-secondary">
                                {row.description}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="trainer-modal-foot">
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setImportOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={importing || loadingPresets}
                onClick={handleConfirmImport}
              >
                {importing ? "Importing..." : "Import Selected Holidays"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

export default AdminHolidays;

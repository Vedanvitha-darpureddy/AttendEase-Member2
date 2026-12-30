import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileEdit,
  Loader2,
  Percent,
  RefreshCw,
  Sparkles,
  UserCheck,
  UserMinus,
  UserX,
  X,
} from "lucide-react";
import "../learner/learner.css";

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getCurrentMonthIso() {
  return getTodayIso().slice(0, 7);
}

function shiftMonth(monthStr, delta) {
  const [y, m] = String(monthStr).split("-").map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function formatReadableDate(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getWeekdayName(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
  });
}

function getStatusPillClass(status) {
  switch (String(status || "").toUpperCase()) {
    case "PRESENT":
      return "status-pill status-success";
    case "ABSENT":
      return "status-pill status-danger";
    case "LATE":
      return "status-pill status-warning";
    case "ON_LEAVE":
    case "APPROVED":
      return "status-pill status-indigo";
    case "HOLIDAY":
    case "FESTIVAL":
    case "SPECIAL":
      return "status-pill status-lavender";
    default:
      return "status-pill status-neutral";
  }
}

function getIndividualDayStyle(status, holiday) {
  if (holiday) {
    const hType = String(holiday.holiday_type || "").toUpperCase();
    if (hType === "WEEKLY" || hType === "PUBLIC") {
      return {
        cls: "st-sunday",
        label: hType === "WEEKLY" ? "Sunday" : holiday.holiday_name,
        tone: "grey",
      };
    }
    return {
      cls: "st-holiday",
      label: holiday.holiday_name || "Holiday",
      tone: "purple",
    };
  }
  switch (String(status || "").toUpperCase()) {
    case "PRESENT":
      return { cls: "st-present", label: "Present", tone: "green" };
    case "ABSENT":
      return { cls: "st-absent", label: "Absent", tone: "red" };
    case "LATE":
      return { cls: "st-late", label: "Late", tone: "yellow" };
    case "ON_LEAVE":
      return { cls: "st-leave", label: "Leave", tone: "blue" };
    default:
      return { cls: "st-empty-white", label: "—", tone: "white" };
  }
}

function getAggregateDayStyle(dayOv, hasApprovedLeave, holiday) {
  if (holiday) {
    const hType = String(holiday.holiday_type || "").toUpperCase();
    if (hType === "WEEKLY" || hType === "PUBLIC") {
      return {
        cls: "st-sunday",
        label: hType === "WEEKLY" ? "Sunday" : holiday.holiday_name,
        tone: "grey",
      };
    }
    return {
      cls: "st-holiday",
      label: holiday.holiday_name || "Holiday",
      tone: "purple",
    };
  }
  if (dayOv && dayOv.total > 0) {
    const pct = Number(dayOv.attendance_percentage ?? 0);
    if (dayOv.present === 0 && dayOv.late === 0 && dayOv.absent === 0 && dayOv.on_leave > 0) {
      return { cls: "st-leave", label: `${dayOv.on_leave} Leave`, tone: "blue" };
    }
    if (pct >= 85) {
      return { cls: "st-present", label: `${pct}% (${dayOv.total})`, tone: "green" };
    }
    if (pct >= 65) {
      return { cls: "st-late", label: `${pct}% (${dayOv.total})`, tone: "yellow" };
    }
    return { cls: "st-absent", label: `${pct}% (${dayOv.total})`, tone: "red" };
  }
  if (hasApprovedLeave) {
    return { cls: "st-leave", label: "Leave", tone: "blue" };
  }
  return { cls: "st-empty-white", label: "—", tone: "white" };
}

function SmartAttendanceCalendar({
  month,
  onMonthChange,
  loading = false,
  error = null,
  onRetry = null,
  summary = null,
  holidays = [],
  records = [],
  dailyOverview = [],
  approvedLeaves = [],
  corrections = [],
  mode = "individual",
  selectedLearnerInfo = null,
  filterSlot = null,
  calendarTitle = "Smart Attendance Calendar",
  calendarSubtitle = "Monthly attendance overview with holidays, approved leave, and timeline details",
  canViewAuditDetails = true,
}) {
  const [todayIso] = useState(() => getTodayIso());
  const [currentMonthIso] = useState(() => getCurrentMonthIso());
  const [popupDateIso, setPopupDateIso] = useState(null);
  const [timelineOrder, setTimelineOrder] = useState("desc");
  const [timelineFilter, setTimelineFilter] = useState("ALL");

  const [yearNum, monthNum] = String(month || currentMonthIso)
    .split("-")
    .map(Number);
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const firstWeekday = new Date(yearNum, monthNum - 1, 1).getDay();
  const monthHeading = new Date(yearNum, monthNum - 1, 1).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric" }
  );

  const holidayMap = useMemo(() => {
    const map = {};
    for (const h of holidays || []) {
      const key = h.holiday_date || h.date;
      if (key) map[key] = h;
    }
    return map;
  }, [holidays]);

  const recordsByDate = useMemo(() => {
    const map = {};
    for (const r of records || []) {
      if (!map[r.date]) map[r.date] = [];
      map[r.date].push(r);
    }
    return map;
  }, [records]);

  const overviewByDate = useMemo(() => {
    const map = {};
    for (const d of dailyOverview || []) {
      map[d.date] = d;
    }
    return map;
  }, [dailyOverview]);

  const leavesByDate = useMemo(() => {
    const map = {};
    const mStart = `${String(yearNum).padStart(4, "0")}-${String(monthNum).padStart(2, "0")}-01`;
    const mEnd = `${String(yearNum).padStart(4, "0")}-${String(monthNum).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
    for (const lv of approvedLeaves || []) {
      const s = lv.start_date > mStart ? lv.start_date : mStart;
      const e = lv.end_date < mEnd ? lv.end_date : mEnd;
      if (s > e) continue;
      const [sy, sm, sd] = s.split("-").map(Number);
      const [ey, em, ed] = e.split("-").map(Number);
      const cursorDt = new Date(sy, sm - 1, sd);
      const endDt = new Date(ey, em - 1, ed);
      while (cursorDt <= endDt) {
        const iso = `${cursorDt.getFullYear()}-${String(
          cursorDt.getMonth() + 1
        ).padStart(2, "0")}-${String(cursorDt.getDate()).padStart(2, "0")}`;
        if (!map[iso]) map[iso] = [];
        map[iso].push(lv);
        cursorDt.setDate(cursorDt.getDate() + 1);
      }
    }
    return map;
  }, [approvedLeaves, yearNum, monthNum, daysInMonth]);

  const correctionsByDate = useMemo(() => {
    const map = {};
    for (const c of corrections || []) {
      if (!c.date) continue;
      if (!map[c.date]) map[c.date] = [];
      map[c.date].push(c);
    }
    return map;
  }, [corrections]);

  // Build chronological timeline entries strictly from actual month records/holidays/leaves
  const timelineEvents = useMemo(() => {
    const events = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${String(yearNum).padStart(4, "0")}-${String(
        monthNum
      ).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const hol = holidayMap[iso] || null;
      const dayRecs = recordsByDate[iso] || [];
      const dayOv = overviewByDate[iso] || null;
      const dayLeaves = leavesByDate[iso] || [];
      const dayCorrs = correctionsByDate[iso] || [];

      if (mode === "individual") {
        const primaryRec = dayRecs[0] || null;
        if (hol && !primaryRec) {
          const isGrey =
            hol.holiday_type === "WEEKLY" || hol.holiday_type === "PUBLIC";
          events.push({
            key: `hol-${iso}`,
            date: iso,
            kind: "HOLIDAY",
            tone: isGrey ? "grey" : "purple",
            statusLabel: hol.holiday_name,
            pillClass: getStatusPillClass(
              isGrey ? "WEEKLY" : "FESTIVAL"
            ),
            subtitle: `${hol.holiday_type_label || "Holiday"}${
              hol.description ? ` · ${hol.description}` : ""
            }`,
            holiday: hol,
          });
        } else if (primaryRec) {
          const stInfo = getIndividualDayStyle(primaryRec.status, hol);
          events.push({
            key: `att-${iso}-${primaryRec.attendance_id}`,
            date: iso,
            kind: hol ? "HOLIDAY" : primaryRec.status === "ON_LEAVE" ? "LEAVE" : "ATTENDANCE",
            tone: stInfo.tone,
            statusLabel: hol ? `${hol.holiday_name} (${primaryRec.status})` : primaryRec.status,
            pillClass: getStatusPillClass(hol ? "FESTIVAL" : primaryRec.status),
            subtitle: `${primaryRec.phase_name} — ${primaryRec.batch_name}${
              primaryRec.arrival_time ? ` · Arrived ${primaryRec.arrival_time}` : ""
            }${primaryRec.absence_reason ? ` · ${primaryRec.absence_reason}` : ""}`,
            correctionCount: dayCorrs.length || primaryRec.correction_count || 0,
            leave: dayLeaves[0] || null,
            holiday: hol,
          });
        } else if (dayLeaves.length > 0) {
          const lv = dayLeaves[0];
          events.push({
            key: `lv-${iso}`,
            date: iso,
            kind: "LEAVE",
            tone: "blue",
            statusLabel: "Approved Leave",
            pillClass: getStatusPillClass("ON_LEAVE"),
            subtitle: `${lv.phase_name} — ${lv.batch_name} · Approved by ${lv.approved_by}${
              lv.reason ? ` · ${lv.reason}` : ""
            }`,
            leave: lv,
          });
        }
      } else {
        if (hol) {
          const isGrey =
            hol.holiday_type === "WEEKLY" || hol.holiday_type === "PUBLIC";
          events.push({
            key: `hol-${iso}`,
            date: iso,
            kind: "HOLIDAY",
            tone: isGrey ? "grey" : "purple",
            statusLabel: hol.holiday_name,
            pillClass: getStatusPillClass(isGrey ? "WEEKLY" : "FESTIVAL"),
            subtitle: `${hol.holiday_type_label || "Holiday"}${
              hol.description ? ` · ${hol.description}` : ""
            }`,
            holiday: hol,
          });
        } else if (dayOv && dayOv.total > 0) {
          const stInfo = getAggregateDayStyle(dayOv, dayLeaves.length > 0, null);
          events.push({
            key: `ov-${iso}`,
            date: iso,
            kind: "ATTENDANCE",
            tone: stInfo.tone,
            statusLabel: `${dayOv.attendance_percentage}% (${dayOv.present}P · ${dayOv.late}L · ${dayOv.absent}A · ${dayOv.on_leave} Leave)`,
            pillClass:
              stInfo.tone === "green"
                ? "status-pill status-success"
                : stInfo.tone === "yellow"
                  ? "status-pill status-warning"
                  : stInfo.tone === "blue"
                    ? "status-pill status-indigo"
                    : "status-pill status-danger",
            subtitle: `${dayOv.batches.slice(0, 3).join(", ")}${
              dayOv.batches.length > 3 ? ` +${dayOv.batches.length - 3} more` : ""
            }`,
            correctionCount: dayOv.correction_count || dayCorrs.length,
            leaveCount: dayLeaves.length,
          });
        } else if (dayLeaves.length > 0) {
          events.push({
            key: `lv-${iso}`,
            date: iso,
            kind: "LEAVE",
            tone: "blue",
            statusLabel: `${dayLeaves.length} Approved Leave(s)`,
            pillClass: getStatusPillClass("ON_LEAVE"),
            subtitle: dayLeaves
              .slice(0, 2)
              .map((l) => `${l.learner_name} (${l.batch_name})`)
              .join(" · "),
          });
        }
      }
    }

    const filtered =
      timelineFilter === "ALL"
        ? events
        : events.filter((ev) => ev.kind === timelineFilter);

    return timelineOrder === "desc" ? [...filtered].reverse() : filtered;
  }, [
    daysInMonth,
    yearNum,
    monthNum,
    holidayMap,
    recordsByDate,
    overviewByDate,
    leavesByDate,
    correctionsByDate,
    mode,
    timelineFilter,
    timelineOrder,
  ]);

  const safeSummary = summary || {
    working_days: 0,
    present_days: 0,
    absent_days: 0,
    late_days: 0,
    approved_leave_days: 0,
    holidays: holidays?.length || 0,
    attendance_percentage: 0,
  };

  const summaryCards = [
    {
      label: "Total Working Days",
      value: safeSummary.working_days ?? 0,
      icon: CalendarCheck2,
      tone: "violet",
      hint: `${safeSummary.holidays ?? 0} holiday(s) in month`,
    },
    {
      label: "Present Days",
      value: safeSummary.present_days ?? 0,
      icon: UserCheck,
      tone: "emerald",
      hint: "On-time marks",
    },
    {
      label: "Absent Days",
      value: safeSummary.absent_days ?? 0,
      icon: UserX,
      tone: "rose",
      hint: "Holidays excluded",
    },
    {
      label: "Late Days",
      value: safeSummary.late_days ?? 0,
      icon: Clock,
      tone: "amber",
      hint: "Counted as attended",
    },
    {
      label: "Approved Leave Days",
      value: safeSummary.approved_leave_days ?? 0,
      icon: UserMinus,
      tone: "indigo",
      hint: "Excluded from working total",
    },
    {
      label: "Attendance %",
      value: `${Number(safeSummary.attendance_percentage ?? 0).toFixed(1)}%`,
      icon: Percent,
      tone: "lavender",
      hint: "Official formula",
    },
  ];

  // Popup state derivations
  const popupHoliday = popupDateIso ? holidayMap[popupDateIso] || null : null;
  const popupRecords = popupDateIso ? recordsByDate[popupDateIso] || [] : [];
  const popupOverview = popupDateIso ? overviewByDate[popupDateIso] || null : null;
  const popupLeaves = popupDateIso ? leavesByDate[popupDateIso] || [] : [];
  const popupCorrections = popupDateIso ? correctionsByDate[popupDateIso] || [] : [];
  const isPopupFutureOrEmpty =
    popupDateIso &&
    !popupHoliday &&
    popupRecords.length === 0 &&
    (!popupOverview || popupOverview.total === 0) &&
    popupLeaves.length === 0;

  return (
    <>
      {/* Optional Role Filter Slot */}
      {filterSlot && (
        <section className="panel-card toolbar-card">{filterSlot}</section>
      )}

      {/* Selected Learner Banner (Admin/Trainer drill-down) */}
      {selectedLearnerInfo && (
        <div className="status-banner preview" role="status">
          <div className="status-banner-content">
            <Sparkles size={18} />
            <div>
              <strong>
                Viewing Individual Learner Calendar: {selectedLearnerInfo.name} (
                {selectedLearnerInfo.student_id})
              </strong>
              <p>
                {selectedLearnerInfo.phase_name} — {selectedLearnerInfo.batch_name}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 7. Monthly Summary Cards */}
      <section className="kpi-grid" aria-label="Monthly attendance summary">
        {loading
          ? Array.from({ length: 6 }).map((_, idx) => (
              <div className="kpi-card skeleton-card" key={idx}>
                <div className="skeleton-circle" />
                <div className="skeleton-lines">
                  <div className="skeleton-line short" />
                  <div className="skeleton-line tall" />
                </div>
              </div>
            ))
          : summaryCards.map((card) => {
              const Icon = card.icon;
              return (
                <article className="kpi-card" key={card.label}>
                  <div className={`kpi-icon tone-${card.tone}`}>
                    <Icon size={20} />
                  </div>
                  <div className="kpi-body">
                    <span className="kpi-label">{card.label}</span>
                    <strong className="kpi-value">{card.value}</strong>
                    <span className="kpi-hint">{card.hint}</span>
                  </div>
                </article>
              );
            })}
      </section>

      {error && (
        <div className="status-banner error" role="alert">
          <div className="status-banner-content">
            <AlertCircle size={18} />
            <div>
              <strong>Calendar Load Error</strong>
              <p>{error}</p>
            </div>
          </div>
          {onRetry && (
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={onRetry}
            >
              <RefreshCw size={14} />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* 1. Smart Monthly Attendance Calendar Grid */}
      <section className="panel-card">
        <div className="panel-header">
          <div>
            <h3>
              <CalendarDays
                size={17}
                style={{ verticalAlign: "middle", marginRight: 6 }}
              />
              {calendarTitle} — {monthHeading}
            </h3>
            <p>{calendarSubtitle}</p>
          </div>

          <div className="cal-month-nav">
            <button
              type="button"
              className="btn btn-xs btn-outline"
              onClick={() => {
                setPopupDateIso(null);
                onMonthChange(shiftMonth(month, -1));
              }}
              aria-label="Previous month"
            >
              <ChevronLeft size={15} />
              <span>Prev</span>
            </button>
            <input
              type="month"
              aria-label="Select calendar month"
              className="filter-select compact"
              value={month}
              onChange={(e) => {
                if (!e.target.value) return;
                setPopupDateIso(null);
                onMonthChange(e.target.value);
              }}
            />
            <button
              type="button"
              className="btn btn-xs btn-outline"
              onClick={() => {
                setPopupDateIso(null);
                onMonthChange(shiftMonth(month, 1));
              }}
              aria-label="Next month"
            >
              <span>Next</span>
              <ChevronRight size={15} />
            </button>
            {month !== currentMonthIso && (
              <button
                type="button"
                className="btn btn-xs btn-ghost-violet"
                onClick={() => {
                  setPopupDateIso(null);
                  onMonthChange(currentMonthIso);
                }}
              >
                Today
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="panel-loading history-loading">
            <Loader2 size={20} className="spin-icon" />
            <span>Loading {monthHeading} calendar...</span>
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
                <div className="learner-cal-empty" key={`emp-${idx}`} />
              ))}

              {Array.from({ length: daysInMonth }, (_, idx) => {
                const day = idx + 1;
                const iso = `${String(yearNum).padStart(4, "0")}-${String(
                  monthNum
                ).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const isToday = iso === todayIso;
                const hol = holidayMap[iso] || null;
                const dayRecs = recordsByDate[iso] || [];
                const dayOv = overviewByDate[iso] || null;
                const dayLeaves = leavesByDate[iso] || [];

                let styleMeta;
                if (mode === "individual") {
                  const rec = dayRecs[0];
                  const effectiveStatus =
                    rec?.status || (dayLeaves.length > 0 ? "ON_LEAVE" : "");
                  styleMeta = getIndividualDayStyle(effectiveStatus, hol);
                } else {
                  styleMeta = getAggregateDayStyle(
                    dayOv,
                    dayLeaves.length > 0,
                    hol
                  );
                }

                return (
                  <button
                    key={day}
                    type="button"
                    className={`learner-cal-day ${styleMeta.cls} ${
                      isToday ? "is-today" : ""
                    } ${popupDateIso === iso ? "is-selected" : ""}`}
                    onClick={() => setPopupDateIso(iso)}
                    title={`${iso} — ${styleMeta.label}`}
                  >
                    <div className="cal-day-badges">
                      <span className="learner-cal-num">{day}</span>
                      {isToday && <span className="cal-today-dot">Today</span>}
                    </div>
                    <span className="learner-cal-tag">{styleMeta.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="learner-cal-legend">
              {[
                ["present", "Present"],
                ["absent", "Absent"],
                ["late", "Late"],
                ["leave", "Approved Leave"],
                ["sunday", "Sunday / Public Holiday"],
                ["holiday", "Festival / Special Holiday"],
                ["unmarked", "No Record / Future"],
              ].map(([cls, label]) => (
                <span className="learner-cal-legend-item" key={label}>
                  <span className={`learner-cal-swatch ${cls}`} />
                  {label}
                </span>
              ))}
            </div>
          </>
        )}
      </section>

      {/* 2. Visual Attendance Timeline */}
      <section className="panel-card">
        <div className="panel-header">
          <div>
            <h3>Visual Attendance Timeline — {monthHeading}</h3>
            <p>
              Chronological activity feed synced directly from attendance, leave,
              and holiday records. Click any item to inspect full details.
            </p>
          </div>

          <div className="cal-month-nav">
            <div className="filter-pills-group">
              {[
                ["ALL", "All"],
                ["ATTENDANCE", "Attendance"],
                ["HOLIDAY", "Holidays"],
                ["LEAVE", "Leaves"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`filter-pill ${
                    timelineFilter === key ? "active" : ""
                  }`}
                  onClick={() => setTimelineFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-xs btn-outline"
              onClick={() =>
                setTimelineOrder((o) => (o === "desc" ? "asc" : "desc"))
              }
            >
              {timelineOrder === "desc" ? "Newest First" : "Oldest First"}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="panel-loading">Building timeline...</div>
        ) : timelineEvents.length === 0 ? (
          <div className="empty-state">
            <CalendarOff size={28} />
            <h4>No timeline events for {monthHeading}</h4>
            <p>
              No matching attendance marks, leaves, or holidays found for the
              selected filters.
            </p>
          </div>
        ) : (
          <div className="smart-timeline">
            {timelineEvents.map((ev) => (
              <button
                type="button"
                className="timeline-item"
                key={ev.key}
                onClick={() => setPopupDateIso(ev.date)}
              >
                <span
                  className={`timeline-marker tone-${ev.tone}`}
                  aria-hidden="true"
                />
                <div className="timeline-item-top">
                  <div className="timeline-date-wrap">
                    <span className="timeline-date-title">
                      {formatReadableDate(ev.date)}
                    </span>
                    <span className="timeline-day-name">
                      {getWeekdayName(ev.date)}
                    </span>
                  </div>
                  <span className={ev.pillClass}>{ev.statusLabel}</span>
                </div>

                <div className="timeline-meta-row">
                  <span>{ev.subtitle}</span>
                  {ev.correctionCount > 0 && (
                    <span className="timeline-chip">
                      <FileEdit size={11} />
                      Updated ({ev.correctionCount}x)
                    </span>
                  )}
                  {ev.leave && ev.kind !== "LEAVE" && (
                    <span className="timeline-chip">
                      <CheckCircle2 size={11} />
                      Approved Leave
                    </span>
                  )}
                  {ev.leaveCount > 0 && (
                    <span className="timeline-chip">
                      {ev.leaveCount} Leave(s)
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 6. Date Details Popup Modal */}
      {popupDateIso && (
        <div
          className="trainer-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="date-popup-title"
          onClick={() => setPopupDateIso(null)}
        >
          <div className="trainer-modal" onClick={(e) => e.stopPropagation()}>
            <div className="trainer-modal-head">
              <div>
                <h3 id="date-popup-title">
                  {formatReadableDate(popupDateIso)}
                </h3>
                <p>
                  {getWeekdayName(popupDateIso)} · {popupDateIso}
                </p>
              </div>
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => setPopupDateIso(null)}
                aria-label="Close date details"
              >
                <X size={18} />
              </button>
            </div>

            {popupHoliday && (
              <div className="status-banner preview" role="status">
                <div className="status-banner-content">
                  <CalendarOff size={18} />
                  <div>
                    <strong>
                      {popupHoliday.holiday_name} (
                      {popupHoliday.holiday_type_label || "Holiday"})
                    </strong>
                    <p>Holiday – Attendance marking is not required.</p>
                    {popupHoliday.description && (
                      <p style={{ marginTop: 4 }}>{popupHoliday.description}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {isPopupFutureOrEmpty && (
              <div className="empty-state" style={{ padding: "18px 12px" }}>
                <CalendarDays size={26} />
                <h4>No Attendance Record</h4>
                <p>No attendance record available for this date.</p>
              </div>
            )}

            {/* Individual Records Breakdown */}
            {popupRecords.length > 0 && (
              <div className="confirm-details-box">
                {popupRecords.map((rec) => (
                  <React.Fragment key={rec.attendance_id}>
                    <div className="confirm-detail-row">
                      <span>Attendance Status</span>
                      <span className={getStatusPillClass(rec.status)}>
                        {rec.status}
                      </span>
                    </div>
                    <div className="confirm-detail-row">
                      <span>Phase &amp; Batch</span>
                      <strong>
                        {rec.phase_name} — {rec.batch_name}
                      </strong>
                    </div>
                    {rec.trainer_name && (
                      <div className="confirm-detail-row">
                        <span>Marked By</span>
                        <strong>{rec.trainer_name}</strong>
                      </div>
                    )}
                    {rec.arrival_time && (
                      <div className="confirm-detail-row">
                        <span>Arrival Time</span>
                        <strong>{rec.arrival_time}</strong>
                      </div>
                    )}
                    {(rec.absence_reason || rec.remarks) && (
                      <div className="confirm-detail-row stack">
                        <span>Remarks / Reason</span>
                        <p>{rec.absence_reason || rec.remarks}</p>
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* Aggregate Batch / Academy Breakdown */}
            {mode === "aggregate" && popupOverview && popupOverview.total > 0 && (
              <>
                <div className="confirm-summary-grid">
                  <div className="confirm-stat emerald">
                    <span>Present</span>
                    <strong>{popupOverview.present}</strong>
                  </div>
                  <div className="confirm-stat rose">
                    <span>Absent</span>
                    <strong>{popupOverview.absent}</strong>
                  </div>
                  <div className="confirm-stat amber">
                    <span>Late</span>
                    <strong>{popupOverview.late}</strong>
                  </div>
                  <div className="confirm-stat violet">
                    <span>Leave</span>
                    <strong>{popupOverview.on_leave}</strong>
                  </div>
                  <div className="confirm-stat">
                    <span>Rate</span>
                    <strong>{popupOverview.attendance_percentage}%</strong>
                  </div>
                </div>
                <div className="confirm-details-box">
                  <div className="confirm-detail-row stack">
                    <span>Marked Batches ({popupOverview.batches.length})</span>
                    <p>{popupOverview.batches.join(", ")}</p>
                  </div>
                </div>
              </>
            )}

            {/* Approved Leave Details */}
            {popupLeaves.length > 0 && (
              <div className="confirm-details-box">
                <div className="confirm-detail-row">
                  <span>Approved Leave Details</span>
                  <span className="status-pill status-indigo">
                    {popupLeaves.length} record(s)
                  </span>
                </div>
                {popupLeaves.map((lv, idx) => (
                  <div
                    className="confirm-detail-row stack"
                    key={`${lv.source}-${lv.leave_id || lv.permission_id || idx}`}
                  >
                    <strong>
                      {lv.learner_name} ({lv.student_id}) — {lv.batch_name}
                    </strong>
                    <p>
                      {lv.start_date} to {lv.end_date} · Approved by{" "}
                      {lv.approved_by}
                      {lv.reason ? ` · ${lv.reason}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Authorized Correction History */}
            {canViewAuditDetails && popupCorrections.length > 0 && (
              <div className="confirm-details-box">
                <div className="confirm-detail-row">
                  <span>Correction Audit History</span>
                  <span className="status-pill status-lavender">
                    {popupCorrections.length} change(s)
                  </span>
                </div>
                {popupCorrections.map((c) => (
                  <div className="confirm-detail-row stack" key={c.audit_id}>
                    <strong>
                      {c.learner_name} ({c.old_status} → {c.new_status})
                    </strong>
                    <p>
                      Reason: {c.correction_reason} · By {c.trainer_name} (
                      {c.corrected_at})
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="trainer-modal-foot">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setPopupDateIso(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default SmartAttendanceCalendar;

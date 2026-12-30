"""
Shared Smart Attendance Calendar aggregation service for Admin, Trainer, and Learner portals.

Reuses existing MySQL tables (`attendance`, `attendance_audit_logs`, `leave_applications`,
`official_leave_permissions`, `holidays`, `batches`, `phases`, `learners`, `users`, `trainers`)
and enforces consistent holiday/leave exclusions from `holiday_service`.
"""

from calendar import monthrange
from datetime import date, datetime, timedelta
import re

from services.holiday_service import get_holidays_for_month

MONTH_PATTERN = re.compile(r"^\d{4}-\d{2}$")


def _iso(val):
    if val is None:
        return None
    if hasattr(val, "isoformat"):
        return val.isoformat()
    return str(val)


def _time_str(val):
    if val is None:
        return None
    if hasattr(val, "total_seconds"):
        total = int(val.total_seconds())
        return f"{(total // 3600) % 24:02d}:{(total % 3600) // 60:02d}:{total % 60:02d}"
    return str(val)


def parse_month_param(raw_month):
    """Parse YYYY-MM (default current month) into (month_str, month_start, month_end_excl, err)."""
    month_str = (raw_month or date.today().strftime("%Y-%m")).strip()
    if not MONTH_PATTERN.match(month_str):
        return None, None, None, "month must be in YYYY-MM format."
    try:
        month_start = datetime.strptime(f"{month_str}-01", "%Y-%m-%d").date()
    except ValueError:
        return None, None, None, "Invalid calendar month."
    _, last_day = monthrange(month_start.year, month_start.month)
    month_end_incl = date(month_start.year, month_start.month, last_day)
    month_end_excl = month_end_incl + timedelta(days=1)
    return month_str, month_start, month_end_excl, None


def compute_attendance_pct(present, absent, late):
    """Canonical attendance formula: (present + late) / (present + absent + late) * 100."""
    denom = int(present) + int(absent) + int(late)
    if denom <= 0:
        return 0.0
    return round(((int(present) + int(late)) / denom) * 100, 1)


def build_monthly_calendar_payload(
    cursor,
    month_str,
    month_start,
    month_end_excl,
    *,
    phase_id=None,
    batch_id=None,
    trainer_id=None,
    learner_id=None,
    allowed_batch_ids=None,
):
    """
    Build unified calendar + timeline + summary payload for the requested month and scope.
    When `allowed_batch_ids` is set (e.g. Trainer role), only records in those batches are returned.
    """
    month_end_incl = month_end_excl - timedelta(days=1)
    holidays, holiday_summary = get_holidays_for_month(
        cursor, month_start.year, month_start.month
    )
    holiday_by_date = {h["holiday_date"]: h for h in holidays}

    # If restricted to an empty set of batches, return clean empty month with holidays intact.
    if allowed_batch_ids is not None and len(allowed_batch_ids) == 0:
        return {
            "month": month_str,
            "summary": {
                "working_days": 0,
                "present_days": 0,
                "absent_days": 0,
                "late_days": 0,
                "approved_leave_days": 0,
                "holidays": holiday_summary["total_holidays"],
                "attendance_percentage": 0.0,
            },
            "holidays": holidays,
            "holiday_summary": holiday_summary,
            "records": [],
            "daily_overview": [],
            "approved_leaves": [],
            "corrections_by_attendance": {},
        }

    where_att = ["a.attendance_date >= %s", "a.attendance_date < %s"]
    params_att = [month_start, month_end_excl]

    if allowed_batch_ids is not None:
        placeholders = ",".join(["%s"] * len(allowed_batch_ids))
        where_att.append(f"a.batch_id IN ({placeholders})")
        params_att.extend(allowed_batch_ids)
    if phase_id is not None:
        where_att.append("b.phase_id = %s")
        params_att.append(phase_id)
    if batch_id is not None:
        where_att.append("a.batch_id = %s")
        params_att.append(batch_id)
    if trainer_id is not None:
        where_att.append("a.trainer_id = %s")
        params_att.append(trainer_id)
    if learner_id is not None:
        where_att.append("a.learner_id = %s")
        params_att.append(learner_id)

    att_where_sql = " AND ".join(where_att)
    cursor.execute(
        f"""
        SELECT
            a.attendance_id,
            a.learner_id,
            l.learner_code,
            u.full_name AS learner_name,
            a.batch_id,
            b.batch_name,
            b.phase_id,
            p.phase_name,
            a.trainer_id,
            tu.full_name AS trainer_name,
            a.attendance_date,
            a.attendance_status,
            a.arrival_time,
            a.absence_reason,
            a.remarks,
            a.marked_at
        FROM attendance a
        INNER JOIN batches b ON b.batch_id = a.batch_id
        INNER JOIN phases p ON p.phase_id = b.phase_id
        INNER JOIN learners l ON l.learner_id = a.learner_id
        INNER JOIN users u ON u.user_id = l.user_id
        INNER JOIN trainers tr ON tr.trainer_id = a.trainer_id
        INNER JOIN users tu ON tu.user_id = tr.user_id
        WHERE {att_where_sql}
        ORDER BY a.attendance_date ASC, p.phase_id ASC, b.batch_id ASC, u.full_name ASC
        """,
        tuple(params_att),
    )
    att_rows = cursor.fetchall()

    # Fetch audit corrections for these attendance rows
    attendance_ids = [r["attendance_id"] for r in att_rows]
    corrections_map = {}
    if attendance_ids:
        id_placeholders = ",".join(["%s"] * len(attendance_ids))
        cursor.execute(
            f"""
            SELECT
                aal.audit_id,
                aal.attendance_id,
                a.attendance_date,
                a.learner_id,
                l.learner_code,
                u.full_name AS learner_name,
                b.batch_name,
                p.phase_name,
                aal.old_status,
                aal.new_status,
                aal.correction_reason,
                aal.corrected_at,
                tu.full_name AS trainer_name
            FROM attendance_audit_logs aal
            INNER JOIN attendance a ON a.attendance_id = aal.attendance_id
            INNER JOIN learners l ON l.learner_id = a.learner_id
            INNER JOIN users u ON u.user_id = l.user_id
            INNER JOIN batches b ON b.batch_id = a.batch_id
            INNER JOIN phases p ON p.phase_id = b.phase_id
            INNER JOIN trainers t ON t.trainer_id = aal.trainer_id
            INNER JOIN users tu ON tu.user_id = t.user_id
            WHERE aal.attendance_id IN ({id_placeholders})
            ORDER BY aal.corrected_at DESC, aal.audit_id DESC
            """,
            tuple(attendance_ids),
        )
        corrections_list = []
        for c in cursor.fetchall():
            aid = c["attendance_id"]
            item = {
                "audit_id": c["audit_id"],
                "attendance_id": aid,
                "date": _iso(c["attendance_date"]),
                "learner_id": c["learner_id"],
                "student_id": c["learner_code"] or str(c["learner_id"]),
                "learner_name": c["learner_name"],
                "batch_name": c["batch_name"],
                "phase_name": c["phase_name"],
                "old_status": c["old_status"],
                "new_status": c["new_status"],
                "correction_reason": c["correction_reason"],
                "trainer_name": c["trainer_name"],
                "corrected_at": _iso(c["corrected_at"]),
            }
            corrections_map.setdefault(aid, []).append(item)
            corrections_list.append(item)
    else:
        corrections_list = []

    # Fetch approved leave applications & official permissions in the same scope
    where_leave = [
        "la.leave_status = 'APPROVED'",
        "la.start_date <= %s",
        "la.end_date >= %s",
    ]
    params_leave = [month_end_incl, month_start]
    if allowed_batch_ids is not None:
        placeholders = ",".join(["%s"] * len(allowed_batch_ids))
        where_leave.append(f"la.batch_id IN ({placeholders})")
        params_leave.extend(allowed_batch_ids)
    if phase_id is not None:
        where_leave.append("b.phase_id = %s")
        params_leave.append(phase_id)
    if batch_id is not None:
        where_leave.append("la.batch_id = %s")
        params_leave.append(batch_id)
    if learner_id is not None:
        where_leave.append("la.learner_id = %s")
        params_leave.append(learner_id)

    cursor.execute(
        f"""
        SELECT
            la.leave_id,
            la.learner_id,
            l.learner_code,
            u.full_name AS learner_name,
            la.batch_id,
            b.batch_name,
            p.phase_name,
            la.start_date,
            la.end_date,
            la.leave_reason,
            la.reviewer_remarks,
            ru.full_name AS reviewer_name
        FROM leave_applications la
        INNER JOIN batches b ON b.batch_id = la.batch_id
        INNER JOIN phases p ON p.phase_id = b.phase_id
        INNER JOIN learners l ON l.learner_id = la.learner_id
        INNER JOIN users u ON u.user_id = l.user_id
        LEFT JOIN users ru ON ru.user_id = la.reviewed_by
        WHERE {' AND '.join(where_leave)}
        ORDER BY la.start_date ASC, la.leave_id ASC
        """,
        tuple(params_leave),
    )
    approved_leave_rows = cursor.fetchall()

    where_olp = ["olp.start_date <= %s", "olp.end_date >= %s"]
    params_olp = [month_end_incl, month_start]
    if allowed_batch_ids is not None:
        placeholders = ",".join(["%s"] * len(allowed_batch_ids))
        where_olp.append(f"olp.batch_id IN ({placeholders})")
        params_olp.extend(allowed_batch_ids)
    if phase_id is not None:
        where_olp.append("b.phase_id = %s")
        params_olp.append(phase_id)
    if batch_id is not None:
        where_olp.append("olp.batch_id = %s")
        params_olp.append(batch_id)
    if learner_id is not None:
        where_olp.append("olp.learner_id = %s")
        params_olp.append(learner_id)

    cursor.execute(
        f"""
        SELECT
            olp.permission_id,
            olp.learner_id,
            l.learner_code,
            u.full_name AS learner_name,
            olp.batch_id,
            b.batch_name,
            p.phase_name,
            olp.start_date,
            olp.end_date,
            olp.reason,
            olp.approved_by_name
        FROM official_leave_permissions olp
        INNER JOIN batches b ON b.batch_id = olp.batch_id
        INNER JOIN phases p ON p.phase_id = b.phase_id
        INNER JOIN learners l ON l.learner_id = olp.learner_id
        INNER JOIN users u ON u.user_id = l.user_id
        WHERE {' AND '.join(where_olp)}
        ORDER BY olp.start_date ASC, olp.permission_id ASC
        """,
        tuple(params_olp),
    )
    official_perm_rows = cursor.fetchall()

    approved_leaves = []
    for lv in approved_leave_rows:
        approved_leaves.append(
            {
                "source": "APPLICATION",
                "leave_id": lv["leave_id"],
                "learner_id": lv["learner_id"],
                "student_id": lv["learner_code"] or str(lv["learner_id"]),
                "learner_name": lv["learner_name"],
                "batch_id": lv["batch_id"],
                "batch_name": lv["batch_name"],
                "phase_name": lv["phase_name"],
                "start_date": _iso(lv["start_date"]),
                "end_date": _iso(lv["end_date"]),
                "reason": lv["leave_reason"],
                "approved_by": lv["reviewer_name"] or "Admin",
                "remarks": lv["reviewer_remarks"],
                "status": "APPROVED",
            }
        )
    for olp in official_perm_rows:
        approved_leaves.append(
            {
                "source": "OFFICIAL_PERMISSION",
                "permission_id": olp["permission_id"],
                "learner_id": olp["learner_id"],
                "student_id": olp["learner_code"] or str(olp["learner_id"]),
                "learner_name": olp["learner_name"],
                "batch_id": olp["batch_id"],
                "batch_name": olp["batch_name"],
                "phase_name": olp["phase_name"],
                "start_date": _iso(olp["start_date"]),
                "end_date": _iso(olp["end_date"]),
                "reason": olp["reason"],
                "approved_by": olp["approved_by_name"],
                "remarks": "Official Academy Leave Permission",
                "status": "APPROVED",
            }
        )

    # Aggregate daily summary & counts (excluding Sundays + holidays from countable working days)
    daily_map = {}
    valid_present = 0
    valid_absent = 0
    valid_late = 0
    valid_leave = 0
    working_dates_set = set()

    records_out = []
    for r in att_rows:
        dt = r["attendance_date"]
        dt_iso = _iso(dt)
        hol = holiday_by_date.get(dt_iso)
        is_hol = hol is not None
        st = r["attendance_status"]
        corrs = corrections_map.get(r["attendance_id"], [])

        if not is_hol:
            working_dates_set.add(dt_iso)
            if st == "PRESENT":
                valid_present += 1
            elif st == "ABSENT":
                valid_absent += 1
            elif st == "LATE":
                valid_late += 1
            elif st == "ON_LEAVE":
                valid_leave += 1

        bucket = daily_map.setdefault(
            dt_iso,
            {
                "date": dt_iso,
                "present": 0,
                "absent": 0,
                "late": 0,
                "on_leave": 0,
                "total": 0,
                "correction_count": 0,
                "batches": set(),
            },
        )
        if st == "PRESENT":
            bucket["present"] += 1
        elif st == "ABSENT":
            bucket["absent"] += 1
        elif st == "LATE":
            bucket["late"] += 1
        elif st == "ON_LEAVE":
            bucket["on_leave"] += 1
        bucket["total"] += 1
        bucket["correction_count"] += len(corrs)
        bucket["batches"].add(f"{r['phase_name']} — {r['batch_name']}")

        records_out.append(
            {
                "attendance_id": r["attendance_id"],
                "date": dt_iso,
                "status": st,
                "learner_id": r["learner_id"],
                "student_id": r["learner_code"] or str(r["learner_id"]),
                "learner_name": r["learner_name"],
                "batch_id": r["batch_id"],
                "batch_name": r["batch_name"],
                "phase_name": r["phase_name"],
                "trainer_name": r["trainer_name"],
                "arrival_time": _time_str(r["arrival_time"]),
                "absence_reason": r["absence_reason"],
                "remarks": r["remarks"],
                "marked_at": _iso(r["marked_at"]),
                "is_holiday": is_hol,
                "holiday_name": hol["holiday_name"] if hol else None,
                "holiday_type": hol["holiday_type"] if hol else None,
                "corrections": corrs,
                "correction_count": len(corrs),
                "last_correction_reason": corrs[0]["correction_reason"] if corrs else None,
            }
        )

    daily_overview = []
    for dt_iso in sorted(daily_map.keys()):
        b = daily_map[dt_iso]
        hol = holiday_by_date.get(dt_iso)
        daily_overview.append(
            {
                "date": dt_iso,
                "present": b["present"],
                "absent": b["absent"],
                "late": b["late"],
                "on_leave": b["on_leave"],
                "total": b["total"],
                "correction_count": b["correction_count"],
                "batches": sorted(b["batches"]),
                "attendance_percentage": 0.0 if hol else compute_attendance_pct(
                    b["present"], b["absent"], b["late"]
                ),
            }
        )

    working_days_count = (
        len(working_dates_set)
        if learner_id is None
        else (valid_present + valid_absent + valid_late + valid_leave)
    )

    return {
        "month": month_str,
        "summary": {
            "working_days": working_days_count,
            "present_days": valid_present,
            "absent_days": valid_absent,
            "late_days": valid_late,
            "approved_leave_days": valid_leave,
            "holidays": holiday_summary["total_holidays"],
            "attendance_percentage": compute_attendance_pct(
                valid_present, valid_absent, valid_late
            ),
        },
        "holidays": holidays,
        "holiday_summary": holiday_summary,
        "records": records_out if learner_id is not None else [],
        "daily_overview": daily_overview,
        "approved_leaves": approved_leaves,
        "corrections": corrections_list,
        "corrections_by_attendance": corrections_map,
    }

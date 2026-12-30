"""
Shared Holiday Management helpers for Calibo AttendEase.

Provides consistent holiday detection (automatic Sundays + DB holidays),
month/year holiday calendar merging, upcoming holidays lookup, and
year-specific Andhra Pradesh festival presets.
"""

from calendar import monthrange
from datetime import date, timedelta

HOLIDAY_TYPE_LABELS = {
    "WEEKLY": "Weekly Holiday",
    "FESTIVAL": "Festival Holiday",
    "PUBLIC": "Public Holiday",
    "SPECIAL": "Special Holiday",
}

MANUAL_HOLIDAY_TYPES = {"FESTIVAL", "PUBLIC", "SPECIAL"}
ALL_HOLIDAY_TYPES = {"WEEKLY", "FESTIVAL", "PUBLIC", "SPECIAL"}

# Year-specific variable lunar/festival dates observed in Andhra Pradesh
AP_VARIABLE_FESTIVALS = {
    2025: [
        ("2025-01-13", "Bhogi", "FESTIVAL", "Eve of Makara Sankranti"),
        ("2025-01-14", "Makara Sankranti", "FESTIVAL", "Harvest festival of Andhra Pradesh"),
        ("2025-01-15", "Kanuma", "FESTIVAL", "Third day of Sankranti celebrations"),
        ("2025-02-26", "Maha Shivaratri", "FESTIVAL", "Sacred night dedicated to Lord Shiva"),
        ("2025-03-14", "Holi", "FESTIVAL", "Festival of colors"),
        ("2025-03-30", "Ugadi", "FESTIVAL", "Telugu New Year"),
        ("2025-04-18", "Good Friday", "PUBLIC", "Public holiday"),
        ("2025-08-27", "Vinayaka Chavithi", "FESTIVAL", "Ganesh Chaturthi festival"),
        ("2025-10-02", "Vijaya Dashami (Dasara)", "FESTIVAL", "Tenth day of Navaratri celebrations"),
        ("2025-10-20", "Diwali", "FESTIVAL", "Festival of lights"),
    ],
    2026: [
        ("2026-01-14", "Bhogi", "FESTIVAL", "Eve of Makara Sankranti"),
        ("2026-01-15", "Makara Sankranti", "FESTIVAL", "Harvest festival of Andhra Pradesh"),
        ("2026-01-16", "Kanuma", "FESTIVAL", "Third day of Sankranti celebrations"),
        ("2026-02-15", "Maha Shivaratri", "FESTIVAL", "Sacred night dedicated to Lord Shiva"),
        ("2026-03-04", "Holi", "FESTIVAL", "Festival of colors"),
        ("2026-03-20", "Ugadi", "FESTIVAL", "Telugu New Year"),
        ("2026-04-03", "Good Friday", "PUBLIC", "Public holiday"),
        ("2026-09-14", "Vinayaka Chavithi", "FESTIVAL", "Ganesh Chaturthi festival"),
        ("2026-10-20", "Dasara / Vijayadashami", "FESTIVAL", "Tenth day of Navaratri celebrations"),
        ("2026-11-08", "Diwali", "FESTIVAL", "Festival of lights"),
    ],
    2027: [
        ("2027-01-14", "Bhogi", "FESTIVAL", "Eve of Makara Sankranti"),
        ("2027-01-15", "Makara Sankranti", "FESTIVAL", "Harvest festival of Andhra Pradesh"),
        ("2027-01-16", "Kanuma", "FESTIVAL", "Third day of Sankranti celebrations"),
        ("2027-03-06", "Maha Shivaratri", "FESTIVAL", "Sacred night dedicated to Lord Shiva"),
        ("2027-03-22", "Holi", "FESTIVAL", "Festival of colors"),
        ("2027-04-07", "Ugadi", "FESTIVAL", "Telugu New Year"),
        ("2027-03-26", "Good Friday", "PUBLIC", "Public holiday"),
        ("2027-09-04", "Vinayaka Chavithi", "FESTIVAL", "Ganesh Chaturthi festival"),
        ("2027-10-09", "Dasara / Vijayadashami", "FESTIVAL", "Tenth day of Navaratri celebrations"),
        ("2027-10-29", "Diwali", "FESTIVAL", "Festival of lights"),
    ],
}


def normalize_holiday_type(raw_type, allow_weekly=False):
    """Normalize display labels or enum codes into WEEKLY/FESTIVAL/PUBLIC/SPECIAL."""
    if raw_type is None:
        return None
    cleaned = str(raw_type).strip().upper()
    alias_map = {
        "WEEKLY": "WEEKLY",
        "WEEKLY HOLIDAY": "WEEKLY",
        "SUNDAY": "WEEKLY",
        "FESTIVAL": "FESTIVAL",
        "FESTIVAL HOLIDAY": "FESTIVAL",
        "PUBLIC": "PUBLIC",
        "PUBLIC HOLIDAY": "PUBLIC",
        "SPECIAL": "SPECIAL",
        "SPECIAL HOLIDAY": "SPECIAL",
    }
    normalized = alias_map.get(cleaned)
    if not normalized:
        return None
    if normalized == "WEEKLY" and not allow_weekly:
        return None
    return normalized


def format_holiday_type_label(holiday_type):
    return HOLIDAY_TYPE_LABELS.get(str(holiday_type or "").upper(), "Festival Holiday")


def _iso_str(val):
    if val is None:
        return None
    if hasattr(val, "isoformat"):
        return val.isoformat()
    return str(val)


def build_sunday_holiday(target_date):
    """Build standard automatic Sunday holiday payload."""
    iso = _iso_str(target_date)
    return {
        "holiday_id": None,
        "holiday_date": iso,
        "date": iso,
        "holiday_name": "Sunday (Weekly Holiday)",
        "name": "Sunday (Weekly Holiday)",
        "holiday_type": "WEEKLY",
        "holiday_type_label": HOLIDAY_TYPE_LABELS["WEEKLY"],
        "description": "Automatic weekly academy holiday.",
        "is_auto_sunday": True,
        "is_editable": False,
        "is_deletable": False,
        "day_name": "Sunday",
        "status": "HOLIDAY",
    }


def serialize_db_holiday(row):
    """Serialize a row from the `holidays` MySQL table into unified JSON shape."""
    dt = row["holiday_date"]
    iso = _iso_str(dt)
    htype = str(row.get("holiday_type") or "FESTIVAL").upper()
    day_name = dt.strftime("%A") if hasattr(dt, "strftime") else ""
    return {
        "holiday_id": row["holiday_id"],
        "holiday_date": iso,
        "date": iso,
        "holiday_name": row["holiday_name"],
        "name": row["holiday_name"],
        "holiday_type": htype,
        "holiday_type_label": format_holiday_type_label(htype),
        "description": row.get("description") or "",
        "created_by": row.get("created_by"),
        "created_at": _iso_str(row.get("created_at")),
        "updated_at": _iso_str(row.get("updated_at")),
        "is_auto_sunday": False,
        "is_editable": htype != "WEEKLY",
        "is_deletable": htype != "WEEKLY",
        "day_name": day_name,
        "status": "HOLIDAY",
    }


def get_holiday_for_date(cursor, target_date):
    """
    Determine whether `target_date` (datetime.date) is a holiday.
    Checks explicit academy holidays first, then automatic Sunday rule.
    """
    if target_date is None:
        return None

    cursor.execute(
        """
        SELECT
            holiday_id,
            holiday_date,
            holiday_name,
            holiday_type,
            description,
            created_by,
            created_at,
            updated_at
        FROM holidays
        WHERE holiday_date = %s
        LIMIT 1
        """,
        (target_date,),
    )
    row = cursor.fetchone()
    if row:
        return serialize_db_holiday(row)

    if hasattr(target_date, "weekday") and target_date.weekday() == 6:
        return build_sunday_holiday(target_date)

    return None


def get_holidays_in_range(cursor, start_date, end_date, holiday_type=None):
    """
    Return all holidays in [start_date, end_date] inclusive, merging manual DB
    holidays and automatic Sundays, optionally filtered by `holiday_type`.
    """
    cursor.execute(
        """
        SELECT
            holiday_id,
            holiday_date,
            holiday_name,
            holiday_type,
            description,
            created_by,
            created_at,
            updated_at
        FROM holidays
        WHERE holiday_date BETWEEN %s AND %s
        ORDER BY holiday_date ASC
        """,
        (start_date, end_date),
    )
    db_rows = cursor.fetchall()

    by_date = {}
    for row in db_rows:
        item = serialize_db_holiday(row)
        by_date[item["holiday_date"]] = item

    cur_dt = start_date
    while cur_dt <= end_date:
        iso = cur_dt.isoformat()
        if cur_dt.weekday() == 6 and iso not in by_date:
            by_date[iso] = build_sunday_holiday(cur_dt)
        cur_dt += timedelta(days=1)

    all_items = [by_date[k] for k in sorted(by_date.keys())]

    summary = {
        "total_holidays": len(all_items),
        "weekly_holidays": sum(1 for h in all_items if h["holiday_type"] == "WEEKLY"),
        "festival_holidays": sum(1 for h in all_items if h["holiday_type"] == "FESTIVAL"),
        "public_holidays": sum(1 for h in all_items if h["holiday_type"] == "PUBLIC"),
        "special_holidays": sum(1 for h in all_items if h["holiday_type"] == "SPECIAL"),
        "manual_holidays": sum(1 for h in all_items if not h["is_auto_sunday"]),
    }

    if holiday_type and holiday_type != "ALL":
        filtered = [h for h in all_items if h["holiday_type"] == holiday_type]
    else:
        filtered = all_items

    return filtered, summary


def get_holidays_for_month(cursor, year, month, holiday_type=None):
    """Convenience wrapper returning merged holidays + summary for a calendar month."""
    _, last_day = monthrange(year, month)
    return get_holidays_in_range(
        cursor,
        date(year, month, 1),
        date(year, month, last_day),
        holiday_type=holiday_type,
    )


def get_upcoming_holidays(cursor, limit=6, days_ahead=60):
    """Return upcoming holidays from today onward (including Sundays and DB holidays)."""
    today = date.today()
    horizon = today + timedelta(days=days_ahead)
    items, _ = get_holidays_in_range(cursor, today, horizon)

    # Include any manual holiday beyond horizon if fewer than limit
    if len(items) < limit:
        cursor.execute(
            """
            SELECT
                holiday_id,
                holiday_date,
                holiday_name,
                holiday_type,
                description,
                created_by,
                created_at,
                updated_at
            FROM holidays
            WHERE holiday_date > %s
            ORDER BY holiday_date ASC
            LIMIT %s
            """,
            (horizon, limit),
        )
        for row in cursor.fetchall():
            items.append(serialize_db_holiday(row))

    return items[:limit]


def get_ap_festival_presets(year, cursor=None):
    """
    Build the year-specific Andhra Pradesh academy holiday preset list.
    Includes fixed national dates plus lunar/festival dates when known for `year`.
    """
    fixed_holidays = [
        (f"{year:04d}-01-26", "Republic Day", "PUBLIC", "National Public Holiday"),
        (f"{year:04d}-05-01", "May Day", "PUBLIC", "International Workers' Day"),
        (f"{year:04d}-08-15", "Independence Day", "PUBLIC", "National Public Holiday"),
        (f"{year:04d}-10-02", "Gandhi Jayanti", "PUBLIC", "Birth anniversary of Mahatma Gandhi"),
        (f"{year:04d}-12-25", "Christmas", "FESTIVAL", "Christmas holiday"),
    ]
    variable = AP_VARIABLE_FESTIVALS.get(year, [])
    combined = sorted(fixed_holidays + variable, key=lambda x: x[0])

    existing_dates = set()
    if cursor is not None:
        cursor.execute(
            "SELECT holiday_date FROM holidays WHERE YEAR(holiday_date) = %s",
            (year,),
        )
        for row in cursor.fetchall():
            existing_dates.add(_iso_str(row["holiday_date"]))

    presets = []
    for dt_str, name, htype, desc in combined:
        parsed = date.fromisoformat(dt_str)
        is_sun = parsed.weekday() == 6
        presets.append(
            {
                "holiday_date": dt_str,
                "holiday_name": name,
                "holiday_type": htype,
                "holiday_type_label": format_holiday_type_label(htype),
                "description": desc,
                "day_name": parsed.strftime("%A"),
                "is_sunday": is_sun,
                "already_exists": dt_str in existing_dates,
                "default_selected": (not is_sun) and (dt_str not in existing_dates),
            }
        )

    return {
        "year": year,
        "has_variable_lunar_dates": year in AP_VARIABLE_FESTIVALS,
        "presets": presets,
    }

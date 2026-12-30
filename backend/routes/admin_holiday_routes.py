from datetime import date, datetime
import re

from flask import Blueprint, g, jsonify, request
import mysql.connector

from config.database import get_db_connection
from middleware.auth import admin_required
from services.holiday_service import (
    ALL_HOLIDAY_TYPES,
    format_holiday_type_label,
    get_ap_festival_presets,
    get_holidays_for_month,
    normalize_holiday_type,
    serialize_db_holiday,
)

admin_holiday_bp = Blueprint(
    "admin_holiday_bp", __name__, url_prefix="/api/admin/holidays"
)

DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _close_db(cursor, connection):
    if cursor is not None:
        try:
            cursor.close()
        except mysql.connector.Error:
            pass
    if connection is not None:
        try:
            if connection.is_connected():
                connection.close()
        except mysql.connector.Error:
            pass


def _parse_date(raw_date):
    if not isinstance(raw_date, str) or not DATE_PATTERN.match(raw_date.strip()):
        return None, "holiday_date must be in YYYY-MM-DD format."
    try:
        return datetime.strptime(raw_date.strip(), "%Y-%m-%d").date(), None
    except ValueError:
        return None, "Invalid holiday_date calendar date."


def _parse_month_year_params(args):
    today = date.today()
    raw_year = args.get("year")
    raw_month = args.get("month")
    try:
        year = int(raw_year) if raw_year not in (None, "") else today.year
        month = int(raw_month) if raw_month not in (None, "") else today.month
        if year < 2000 or year > 2100 or month < 1 or month > 12:
            raise ValueError
    except (TypeError, ValueError):
        return None, None, "Valid month (1-12) and year (2000-2100) are required."
    return year, month, None


def _record_activity(cursor, user_id, message):
    try:
        cursor.execute(
            "INSERT INTO activity_log (actor_user_id, message) VALUES (%s, %s)",
            (user_id, str(message)[:255]),
        )
    except mysql.connector.Error:
        pass


@admin_holiday_bp.route("", methods=["GET"])
@admin_required
def list_admin_holidays():
    year, month, err = _parse_month_year_params(request.args)
    if err:
        return jsonify({"error": err}), 400

    raw_type = (request.args.get("type") or request.args.get("holiday_type") or "ALL").strip().upper()
    if raw_type == "ALL":
        type_filter = "ALL"
    else:
        type_filter = normalize_holiday_type(raw_type, allow_weekly=True)
        if not type_filter or type_filter not in ALL_HOLIDAY_TYPES:
            return jsonify({"error": "Invalid holiday_type filter."}), 400

    connection = get_db_connection()
    if not connection:
        return jsonify({"error": "Database connection unavailable."}), 503

    cursor = None
    try:
        cursor = connection.cursor(dictionary=True)
        holidays, summary = get_holidays_for_month(
            cursor, year, month, holiday_type=type_filter
        )
        return (
            jsonify(
                {
                    "year": year,
                    "month": month,
                    "month_year": f"{year:04d}-{month:02d}",
                    "holiday_type_filter": type_filter,
                    "summary": summary,
                    "total_holidays": summary["total_holidays"],
                    "holidays": holidays,
                }
            ),
            200,
        )
    except mysql.connector.Error:
        return jsonify({"error": "Failed to fetch holidays."}), 500
    finally:
        _close_db(cursor, connection)


@admin_holiday_bp.route("", methods=["POST"])
@admin_required
def create_admin_holiday():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON request body."}), 400

    parsed_date, date_err = _parse_date(data.get("holiday_date"))
    if date_err:
        return jsonify({"error": date_err}), 400

    if parsed_date.weekday() == 6:
        return (
            jsonify(
                {
                    "error": "Sundays are automatically observed as Weekly Holidays and do not need to be added manually."
                }
            ),
            400,
        )

    raw_name = data.get("holiday_name")
    if not isinstance(raw_name, str) or not raw_name.strip():
        return jsonify({"error": "holiday_name is required."}), 400
    holiday_name = raw_name.strip()[:150]

    raw_type = data.get("holiday_type") or "FESTIVAL"
    holiday_type = normalize_holiday_type(raw_type, allow_weekly=False)
    if not holiday_type:
        return (
            jsonify(
                {
                    "error": "holiday_type must be FESTIVAL, PUBLIC, or SPECIAL. Weekly Sundays are generated automatically."
                }
            ),
            400,
        )

    raw_desc = data.get("description")
    description = (
        str(raw_desc).strip()[:255]
        if raw_desc is not None and str(raw_desc).strip()
        else None
    )

    connection = get_db_connection()
    if not connection:
        return jsonify({"error": "Database connection unavailable."}), 503

    cursor = None
    try:
        connection.autocommit = False
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            "SELECT holiday_id, holiday_name FROM holidays WHERE holiday_date = %s LIMIT 1",
            (parsed_date,),
        )
        existing = cursor.fetchone()
        if existing:
            connection.rollback()
            return (
                jsonify(
                    {
                        "error": f"A holiday ({existing['holiday_name']}) is already scheduled for {parsed_date.isoformat()}."
                    }
                ),
                409,
            )

        cursor.execute(
            """
            INSERT INTO holidays (holiday_date, holiday_name, holiday_type, description, created_by)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (parsed_date, holiday_name, holiday_type, description, g.user_id),
        )
        new_id = cursor.lastrowid

        cursor.execute(
            """
            SELECT holiday_id, holiday_date, holiday_name, holiday_type, description, created_by, created_at, updated_at
            FROM holidays
            WHERE holiday_id = %s
            LIMIT 1
            """,
            (new_id,),
        )
        created = cursor.fetchone()
        _record_activity(
            cursor,
            g.user_id,
            f"Added holiday: {holiday_name} ({parsed_date.isoformat()})",
        )
        connection.commit()

        return (
            jsonify(
                {
                    "message": "Holiday added successfully.",
                    "holiday": serialize_db_holiday(created),
                }
            ),
            201,
        )
    except mysql.connector.IntegrityError:
        connection.rollback()
        return jsonify({"error": "A holiday already exists for this date."}), 409
    except mysql.connector.Error:
        connection.rollback()
        return jsonify({"error": "Failed to add holiday."}), 500
    finally:
        _close_db(cursor, connection)


@admin_holiday_bp.route("/<int:holiday_id>", methods=["PUT"])
@admin_required
def update_admin_holiday(holiday_id):
    if holiday_id <= 0:
        return jsonify({"error": "Invalid holiday_id."}), 400

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON request body."}), 400

    parsed_date, date_err = _parse_date(data.get("holiday_date"))
    if date_err:
        return jsonify({"error": date_err}), 400

    if parsed_date.weekday() == 6:
        return (
            jsonify(
                {
                    "error": "Sundays are automatically observed as Weekly Holidays and cannot be set for a manual holiday."
                }
            ),
            400,
        )

    raw_name = data.get("holiday_name")
    if not isinstance(raw_name, str) or not raw_name.strip():
        return jsonify({"error": "holiday_name is required."}), 400
    holiday_name = raw_name.strip()[:150]

    raw_type = data.get("holiday_type") or "FESTIVAL"
    holiday_type = normalize_holiday_type(raw_type, allow_weekly=False)
    if not holiday_type:
        return (
            jsonify(
                {
                    "error": "holiday_type must be FESTIVAL, PUBLIC, or SPECIAL."
                }
            ),
            400,
        )

    raw_desc = data.get("description")
    description = (
        str(raw_desc).strip()[:255]
        if raw_desc is not None and str(raw_desc).strip()
        else None
    )

    connection = get_db_connection()
    if not connection:
        return jsonify({"error": "Database connection unavailable."}), 503

    cursor = None
    try:
        connection.autocommit = False
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT holiday_id, holiday_type, holiday_name, holiday_date
            FROM holidays
            WHERE holiday_id = %s
            LIMIT 1
            FOR UPDATE
            """,
            (holiday_id,),
        )
        target = cursor.fetchone()
        if not target:
            connection.rollback()
            return jsonify({"error": "Holiday not found."}), 404

        if str(target.get("holiday_type") or "").upper() == "WEEKLY":
            connection.rollback()
            return jsonify({"error": "Weekly Sunday holidays cannot be modified."}), 400

        cursor.execute(
            """
            SELECT holiday_id, holiday_name
            FROM holidays
            WHERE holiday_date = %s
              AND holiday_id <> %s
            LIMIT 1
            """,
            (parsed_date, holiday_id),
        )
        conflict = cursor.fetchone()
        if conflict:
            connection.rollback()
            return (
                jsonify(
                    {
                        "error": f"Another holiday ({conflict['holiday_name']}) is already scheduled for {parsed_date.isoformat()}."
                    }
                ),
                409,
            )

        cursor.execute(
            """
            UPDATE holidays
            SET holiday_date = %s,
                holiday_name = %s,
                holiday_type = %s,
                description = %s
            WHERE holiday_id = %s
            """,
            (parsed_date, holiday_name, holiday_type, description, holiday_id),
        )

        cursor.execute(
            """
            SELECT holiday_id, holiday_date, holiday_name, holiday_type, description, created_by, created_at, updated_at
            FROM holidays
            WHERE holiday_id = %s
            LIMIT 1
            """,
            (holiday_id,),
        )
        updated = cursor.fetchone()
        _record_activity(
            cursor,
            g.user_id,
            f"Updated holiday #{holiday_id}: {holiday_name} ({parsed_date.isoformat()})",
        )
        connection.commit()

        return (
            jsonify(
                {
                    "message": "Holiday updated successfully.",
                    "holiday": serialize_db_holiday(updated),
                }
            ),
            200,
        )
    except mysql.connector.IntegrityError:
        connection.rollback()
        return jsonify({"error": "A holiday already exists for this date."}), 409
    except mysql.connector.Error:
        connection.rollback()
        return jsonify({"error": "Failed to update holiday."}), 500
    finally:
        _close_db(cursor, connection)


@admin_holiday_bp.route("/<int:holiday_id>", methods=["DELETE"])
@admin_required
def delete_admin_holiday(holiday_id):
    if holiday_id <= 0:
        return jsonify({"error": "Invalid holiday_id."}), 400

    connection = get_db_connection()
    if not connection:
        return jsonify({"error": "Database connection unavailable."}), 503

    cursor = None
    try:
        connection.autocommit = False
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            "SELECT holiday_id, holiday_date, holiday_name, holiday_type FROM holidays WHERE holiday_id = %s LIMIT 1 FOR UPDATE",
            (holiday_id,),
        )
        target = cursor.fetchone()
        if not target:
            connection.rollback()
            return jsonify({"error": "Holiday not found."}), 404

        if str(target.get("holiday_type") or "").upper() == "WEEKLY":
            connection.rollback()
            return jsonify({"error": "Weekly Sunday holidays cannot be deleted."}), 400

        cursor.execute("DELETE FROM holidays WHERE holiday_id = %s", (holiday_id,))
        _record_activity(
            cursor,
            g.user_id,
            f"Deleted holiday: {target['holiday_name']} ({target['holiday_date']})",
        )
        connection.commit()

        return jsonify({"message": "Holiday deleted successfully."}), 200
    except mysql.connector.Error:
        connection.rollback()
        return jsonify({"error": "Failed to delete holiday."}), 500
    finally:
        _close_db(cursor, connection)


@admin_holiday_bp.route("/presets", methods=["GET"])
@admin_required
def list_ap_holiday_presets():
    raw_year = request.args.get("year")
    try:
        year = int(raw_year) if raw_year not in (None, "") else date.today().year
        if year < 2000 or year > 2100:
            raise ValueError
    except (TypeError, ValueError):
        return jsonify({"error": "Valid year (2000-2100) is required."}), 400

    connection = get_db_connection()
    if not connection:
        return jsonify({"error": "Database connection unavailable."}), 503

    cursor = None
    try:
        cursor = connection.cursor(dictionary=True)
        payload = get_ap_festival_presets(year, cursor=cursor)
        return jsonify(payload), 200
    except mysql.connector.Error:
        return jsonify({"error": "Failed to load festival presets."}), 500
    finally:
        _close_db(cursor, connection)


@admin_holiday_bp.route("/import", methods=["POST"])
@admin_required
def import_admin_holidays():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("holidays"), list):
        return jsonify({"error": "holidays must be a non-empty list."}), 400

    entries = data["holidays"]
    if len(entries) == 0:
        return jsonify({"error": "Please select at least one holiday to import."}), 400

    validated = []
    seen_dates = set()
    skipped = []

    for item in entries:
        if not isinstance(item, dict):
            return jsonify({"error": "Each holiday entry must be an object."}), 400
        parsed_date, date_err = _parse_date(item.get("holiday_date"))
        if date_err:
            return jsonify({"error": date_err}), 400

        iso = parsed_date.isoformat()
        raw_name = item.get("holiday_name")
        if not isinstance(raw_name, str) or not raw_name.strip():
            return jsonify({"error": f"Holiday name is required for {iso}."}), 400
        holiday_name = raw_name.strip()[:150]

        if parsed_date.weekday() == 6:
            skipped.append({"date": iso, "name": holiday_name, "reason": "Sunday (Automatic Weekly Holiday)"})
            continue

        if iso in seen_dates:
            skipped.append({"date": iso, "name": holiday_name, "reason": "Duplicate date in request"})
            continue

        holiday_type = normalize_holiday_type(item.get("holiday_type") or "FESTIVAL", allow_weekly=False)
        if not holiday_type:
            return jsonify({"error": f"Invalid holiday_type for {iso}."}), 400

        raw_desc = item.get("description")
        description = (
            str(raw_desc).strip()[:255]
            if raw_desc is not None and str(raw_desc).strip()
            else f"Official {format_holiday_type_label(holiday_type)}"
        )

        seen_dates.add(iso)
        validated.append((parsed_date, holiday_name, holiday_type, description))

    connection = get_db_connection()
    if not connection:
        return jsonify({"error": "Database connection unavailable."}), 503

    cursor = None
    try:
        connection.autocommit = False
        cursor = connection.cursor(dictionary=True)

        inserted = []
        for parsed_date, holiday_name, holiday_type, description in validated:
            cursor.execute(
                "SELECT holiday_id, holiday_name FROM holidays WHERE holiday_date = %s LIMIT 1",
                (parsed_date,),
            )
            existing = cursor.fetchone()
            if existing:
                skipped.append(
                    {
                        "date": parsed_date.isoformat(),
                        "name": holiday_name,
                        "reason": f"Already exists ({existing['holiday_name']})",
                    }
                )
                continue

            cursor.execute(
                """
                INSERT INTO holidays (holiday_date, holiday_name, holiday_type, description, created_by)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (parsed_date, holiday_name, holiday_type, description, g.user_id),
            )
            inserted.append(
                {
                    "holiday_id": cursor.lastrowid,
                    "holiday_date": parsed_date.isoformat(),
                    "holiday_name": holiday_name,
                    "holiday_type": holiday_type,
                }
            )

        if inserted:
            _record_activity(
                cursor,
                g.user_id,
                f"Imported {len(inserted)} official academy holiday(s).",
            )
        connection.commit()

        return (
            jsonify(
                {
                    "message": f"Imported {len(inserted)} holiday(s); skipped {len(skipped)}.",
                    "inserted_count": len(inserted),
                    "skipped_count": len(skipped),
                    "inserted": inserted,
                    "skipped": skipped,
                }
            ),
            201 if inserted else 200,
        )
    except mysql.connector.Error:
        connection.rollback()
        return jsonify({"error": "Failed to import holiday list."}), 500
    finally:
        _close_db(cursor, connection)

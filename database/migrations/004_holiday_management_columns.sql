-- Migration: Extend holidays table with holiday_type, created_by, and timestamps
-- Safely preserves existing rows and unique holiday_date constraint.
USE attendease_db;

SET @has_holiday_type = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'holidays'
      AND COLUMN_NAME = 'holiday_type'
);
SET @sql_holiday_type = IF(
    @has_holiday_type = 0,
    "ALTER TABLE holidays ADD COLUMN holiday_type ENUM('WEEKLY', 'FESTIVAL', 'PUBLIC', 'SPECIAL') NOT NULL DEFAULT 'FESTIVAL' AFTER holiday_name",
    "SELECT 'holiday_type already exists' AS info"
);
PREPARE stmt FROM @sql_holiday_type;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_created_by = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'holidays'
      AND COLUMN_NAME = 'created_by'
);
SET @sql_created_by = IF(
    @has_created_by = 0,
    "ALTER TABLE holidays ADD COLUMN created_by INT NULL AFTER description, ADD CONSTRAINT fk_holidays_created_by FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL",
    "SELECT 'created_by already exists' AS info"
);
PREPARE stmt FROM @sql_created_by;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_created_at = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'holidays'
      AND COLUMN_NAME = 'created_at'
);
SET @sql_created_at = IF(
    @has_created_at = 0,
    "ALTER TABLE holidays ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER created_by",
    "SELECT 'created_at already exists' AS info"
);
PREPARE stmt FROM @sql_created_at;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_updated_at = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'holidays'
      AND COLUMN_NAME = 'updated_at'
);
SET @sql_updated_at = IF(
    @has_updated_at = 0,
    "ALTER TABLE holidays ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at",
    "SELECT 'updated_at already exists' AS info"
);
PREPARE stmt FROM @sql_updated_at;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Ensure reporting view excludes Sundays (DAYOFWEEK = 1) and academy holidays
CREATE OR REPLACE VIEW learner_attendance_summary AS
SELECT
    a.learner_id,
    a.batch_id,
    COUNT(*) AS total_recorded_days,
    SUM(a.attendance_status = 'PRESENT') AS present_days,
    SUM(a.attendance_status = 'ABSENT') AS absent_days,
    SUM(a.attendance_status = 'LATE') AS late_days,
    SUM(a.attendance_status = 'ON_LEAVE') AS leave_days,
    ROUND(
        (
            SUM(a.attendance_status IN ('PRESENT', 'LATE'))
            / NULLIF(
                SUM(a.attendance_status IN ('PRESENT', 'ABSENT', 'LATE')),
                0
            )
        ) * 100,
        2
    ) AS attendance_percentage
FROM attendance a
LEFT JOIN holidays h ON h.holiday_date = a.attendance_date
WHERE DAYOFWEEK(a.attendance_date) <> 1
  AND h.holiday_id IS NULL
GROUP BY a.learner_id, a.batch_id;

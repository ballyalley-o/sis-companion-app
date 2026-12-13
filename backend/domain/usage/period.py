"""Calendar boundaries and chart buckets, independent of HTTP and persistence."""
from datetime import date, timedelta
from zoneinfo import ZoneInfo

BRISBANE = ZoneInfo('Australia/Brisbane')


def period_window(period, anchor):
    if period == 'week':
        start = anchor - timedelta(days=anchor.weekday())
        end = start + timedelta(days=7)
    elif period == 'month':
        start = anchor.replace(day=1)
        end = date(start.year + (start.month == 12), 1 if start.month == 12 else start.month + 1, 1)
    else:
        start, end = date(anchor.year, 1, 1), date(anchor.year + 1, 1, 1)
    return start, end


def bucket_dates(period, start, end):
    cursor = start
    while cursor < end:
        yield cursor.isoformat()[:7] if period == 'year' else cursor.isoformat()
        cursor = date(cursor.year + (cursor.month == 12), 1 if cursor.month == 12 else cursor.month + 1, 1) if period == 'year' else cursor + timedelta(days=1)

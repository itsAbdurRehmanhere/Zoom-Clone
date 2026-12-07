from datetime import datetime, timezone, timedelta


MEETING_MINUTES = 2

def ends_at(room) -> datetime | None:
    if room.started_at is None:
        return None
    return room.started_at + timedelta(minutes=MEETING_MINUTES)

def is_ended(room) -> bool:
    if room.ended_at is not None:
        return True
    end = ends_at(room)
    return end is not None and datetime.now(timezone.utc) >= end
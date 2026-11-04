from datetime import datetime

from pydantic import BaseModel, field_serializer

from app.schemas.common import as_utc


class BalanceOut(BaseModel):
    suggestion_credits: int      # bought, no expiry date
    free_suggestion_left: int    # 0 or 1 this calendar month (UTC)
    resets_at: datetime          # start of next month, UTC (the free suggestion)
    export_tokens: int
    alignment_tokens: int
    details_unlocked: bool       # suggestion_credits > 0

    @field_serializer("resets_at")
    def _ser_resets(self, v: datetime) -> str:
        return as_utc(v).isoformat()

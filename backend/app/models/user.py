import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    password_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    email_verified_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Retired with the Pro plan (docs/API_CONTRACT.md, "Pricing and payments"); kept, unused.
    plan: Mapped[str] = mapped_column(String(20), nullable=False, default="free")
    # Bought items still to spend (never negative: spent only by an atomic UPDATE ... WHERE > 0).
    suggestion_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    export_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    alignment_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # Carried in every access token; bumping it ends all of the user's sessions.
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    google_id: Mapped[Optional[str]] = mapped_column(
        String(255), unique=True, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    cv = relationship(
        "CV", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )

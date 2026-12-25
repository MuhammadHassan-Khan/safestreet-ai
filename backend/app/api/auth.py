from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.security import create_access_token, hash_password, verify_password
from app.database.seed import DEMO_USERS
from app.database.session import get_db
from app.models.entities import Role, User
from app.schemas.schemas import Token, UserLogin, UserOut, UserRegister
from app.services.audit import record_audit

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _token_for(user: User) -> Token:
    token = create_access_token(user.id, user.email, user.role.name)
    return Token(access_token=token, user=UserOut.model_validate(user))


@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    if db.scalar(select(User).where(User.email == email)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")
    role = db.scalar(select(Role).where(Role.name == "citizen"))
    if role is None:
        role = Role(name="citizen", description="Citizen role", permissions=["incident:create", "incident:read"])
        db.add(role)
        db.flush()
    user = User(name=payload.name.strip(), email=email, password_hash=hash_password(payload.password), role_id=role.id)
    db.add(user)
    record_audit(db, actor_id=user.id, actor_name=email, action="auth.register", target_type="user", target_id=user.id)
    db.commit()
    db.refresh(user)
    return _token_for(user)


@router.post("/login", response_model=Token)
def login(payload: UserLogin, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password", headers={"WWW-Authenticate": "Bearer"})
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")
    return _token_for(user)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.get("/demo-accounts")
def demo_accounts():
    """Only exposed in Demo Mode so the login screen can offer one-click demo access."""
    if not get_settings().demo_mode:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not available")
    return {
        "demo_mode": True,
        "accounts": [
            {"name": u["name"], "email": u["email"], "password": u["password"], "role": u["role"]}
            for u in DEMO_USERS
        ],
        "warning": "Demo accounts use publicly known passwords. Never enable Demo Mode in production.",
    }

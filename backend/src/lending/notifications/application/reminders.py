"""Repayment and offer reminders (ADR 0012).

Runs often (every few minutes); each reminder is sent once, because its notification key names
the loan, the instalment and the reminder (`reminder:<loan>:<instalment>:<kind>[:<day>]`).

- `repayment_due_3d` once when the next instalment is 1 to 3 days away;
- `repayment_due_today` on its due date;
- `repayment_overdue` on days 1, 3 and 7 after it. If the job did not run on one of those
  days, the latest step reached is sent (never a backlog of several).
- `offer_expiring` once when an approved offer has less than a day left.
- `finish_signup` on days 1, 3 and 7 after sign-up to a borrower who has not sent their ID for
  checking yet (push and inbox only). As with overdue steps, a missed day sends only the latest.

"Today" is the borrower's day in Uganda (UTC+3). Reminders go out only between 08:00 and 20:00
there, so nobody is woken by one; at night the job does nothing and the next run catches up.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from lending.notifications.application.notifier import Notifier
from lending.notifications.application.ports import (
    DueLoan,
    DueLoans,
    ExpiringOffers,
    UnfinishedSignups,
)
from lending.notifications.domain.notification import (
    OVERDUE_DAYS,
    SIGNUP_REMINDER_DAYS,
    NotificationKind,
)

K = NotificationKind
KAMPALA = timezone(timedelta(hours=3), "EAT")
OFFER_WARNING = timedelta(hours=24)
# Look back one day past the last sign-up step, so a day the job missed is still caught.
SIGNUP_LOOKBACK = timedelta(days=SIGNUP_REMINDER_DAYS[-1] + 1)


class ReminderJob:
    def __init__(
        self,
        *,
        loans: DueLoans,
        offers: ExpiringOffers,
        notifier: Notifier,
        tz: timezone = KAMPALA,
        quiet_before: int = 8,
        quiet_from: int = 20,
        signups: UnfinishedSignups | None = None,
    ) -> None:
        self._signups = signups
        self._loans = loans
        self._offers = offers
        self._notifier = notifier
        self._tz = tz
        self._quiet_before = quiet_before
        self._quiet_from = quiet_from

    def run(self, now: datetime) -> int:
        """Send every reminder that is due at `now`; returns how many were new."""
        local = now.astimezone(self._tz)
        if not self._quiet_before <= local.hour < self._quiet_from:
            return 0
        today = local.date()
        sent = 0
        for loan in self._loans.due_facts(today.isoformat()):
            sent += self._loan_reminder(loan, today)
        for offer in self._offers.expiring_before(now, now + OFFER_WARNING):
            sent += self._notifier.notify(
                source_key=f"reminder:{offer.application_id}:offer_expiring",
                borrower_id=offer.borrower_id,
                kind=K.OFFER_EXPIRING,
                params={
                    "application_id": offer.application_id,
                    "amount": offer.amount,
                    "currency": offer.currency,
                    "expires_at": offer.expires_at,
                },
            )
        sent += self._signup_reminders(now)
        return sent

    def _signup_reminders(self, now: datetime) -> int:
        if self._signups is None:
            return 0
        sent = 0
        for signup in self._signups.unfinished_between(now - SIGNUP_LOOKBACK, now):
            days = (now - signup.signed_up_at).days
            reached = [day for day in SIGNUP_REMINDER_DAYS if days >= day]
            if not reached:
                continue
            step = max(reached)
            sent += self._notifier.notify(
                source_key=f"reminder:signup:{signup.borrower_id}:{step}",
                borrower_id=signup.borrower_id,
                kind=K.FINISH_SIGNUP,
                params={"days": str(step), "name": signup.name},
            )
        return sent

    def _loan_reminder(self, loan: DueLoan, today: date) -> int:
        params = {
            "loan_id": loan.loan_id,
            "amount": loan.amount_due,
            "currency": loan.currency,
            "due_date": loan.due_date,
        }
        key = f"reminder:{loan.loan_id}:{loan.instalment_number}"
        if loan.days_overdue > 0:
            reached = [day for day in OVERDUE_DAYS if loan.days_overdue >= day]
            if not reached:
                return 0
            step = max(reached)
            kind, key = K.REPAYMENT_OVERDUE, f"{key}:{K.REPAYMENT_OVERDUE.value}:{step}"
            params["days_overdue"] = str(step)
        else:
            until = (date.fromisoformat(loan.due_date) - today).days
            if until == 0:
                kind = K.REPAYMENT_DUE_TODAY
            elif 1 <= until <= 3:
                kind = K.REPAYMENT_DUE_3D
            else:
                return 0
            key = f"{key}:{kind.value}"
        return int(
            self._notifier.notify(
                source_key=key, borrower_id=loan.borrower_id, kind=kind, params=params
            )
        )

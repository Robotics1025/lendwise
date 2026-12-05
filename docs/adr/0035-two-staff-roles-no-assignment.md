# 0035. Two staff roles, and no assigning work to people

Date: 2026-12-05
Status: accepted

## Context

The console had seven staff roles (loan officer, credit manager, product manager, product
approver, operations, auditor, admin) and two ways of handing work to a named person: an
application had to be assigned before it could be reviewed, and a late loan could be given
an owner for follow-up. The client runs a small team. The product owner asked for both
assignment features to be removed completely and for the roles to be cut to one kind of
customer and two kinds of staff.

## Decision

- Roles are `borrower` (the customer), `admin` and `auditor`.
  - `admin` does every staff action: decides applications and ID checks, sends and
    reconciles payouts, adjusts borrowing limits, drafts and publishes limit policies,
    answers chats, decides data requests, records follow-ups and manages staff. Admins see
    whole mobile money numbers.
  - `auditor` reads everything an admin reads and changes nothing. Auditors see masked
    numbers and cannot manage staff, view ID document images or mark chats read.
- Maker-checker on limit policies stays: the admin who drafted a version cannot publish it,
  so a second admin must.
- Applications are not assigned. `POST /v1/loan-applications/{id}/assignment`, the
  `assignee` list filter and `assignee_id` are gone; staff decide any open application.
  `in_review` remains only for applications stored before this change.
- Late loans are not assigned. `PUT /v1/loans/{id}/assignee` and the follow-up owner are gone;
  follow-up notes remain.
- Migration 0028 maps existing staff: anyone who held an acting role becomes `admin`; an
  account that was only an auditor stays `auditor`. It drops `assignee_id` and
  `servicing.loan_assignments`. The old roles cannot be restored by a downgrade.

## Consequences

- Fewer permission rules to test and explain; every staff member who acts can do everything.
- Separation of duties now rests on the policy maker-checker and the audit log, not on roles.
- Assignment history is lost when the migration runs.

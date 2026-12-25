# Healtheasy: Roles and Permission Matrix

Status: draft for owner approval, 2026-12-25.

## 1. How access is decided

The API allows an action only when every check passes:

1. The employee is active, logged in and has completed 2FA if their role requires it.
2. Their role has the permission.
3. For Managers and Staff, the module has been assigned to them.
4. The record is within their scope.

Hiding a button in the admin panel is only a convenience. The API makes the decision.

## 2. Scope

| Scope | Meaning | Default for |
|---|---|---|
| All | Every record in the module | Superadmin, Admin |
| Team | Records assigned to the Manager or to employees who report to them, plus unassigned records | Manager |
| Own | Records assigned to that employee | Staff |

Scope applies to orders, quotes, returns, refunds, business accounts, leads, reminders and complaints. A customer record is visible when the employee can access one of that customer's orders, leads or complaints.

Products, stock and CMS content are not assigned to individuals, so access there depends on the module and action only.

## 3. Default matrix

**C** create, **R** read, **U** update, **D** delete or archive, **X** export, **A** approve, **S** assign. A dash means no access. Manager and Staff entries apply only to modules assigned to them.

| Module | Superadmin | Admin | Manager | Staff |
|---|---|---|---|---|
| Dashboard | R | R | R (team) | R (own) |
| Products, categories, brands | CRUDXA | CRUDXA | CRUX | CRU |
| Compliance review | CRUDXA | CRUDXA | R | R |
| Price lists, discounts, coupons | CRUDXA | CRUDXA | R | R |
| Tax rates | CRUDX | R | R | - |
| Stock and batches | CRUXA | CRUXA | CRUX | CRU |
| Batch recall | CRUXA | CRUXA | R | R |
| Orders | CRUXAS | CRUXAS | CRUXS (team) | RU (own) |
| Quotes | CRUXAS | CRUXAS | CRUXAS (team) | CRU (own) |
| Bank transfer confirmation | RUA | RUA | RU (team) | - |
| Returns | CRUXAS | CRUXAS | CRUXAS (team) | CRU (own) |
| Refunds | CRXA | CRXA | CRA (team) | CR (own) |
| Invoices and credit notes | CRX | CRX | R (team) | R (own) |
| Customers | CRUDX | CRUDX | RU (team) | R (own) |
| Business accounts | CRUDXAS | CRUDXAS | RUAS (team) | RU (own) |
| Leads and reminders | CRUDXAS | CRUDXAS | CRUDXS (team) | CRU (own) |
| Complaints | CRUXS | CRUXS | CRUS (team) | RU (own) |
| CMS pages, articles, media | CRUDA | CRUDA | CRUDA | CRU |
| Product review moderation | RUDA | RUDA | RUDA | R |
| Reports | RX | RX | R (team) | - |
| Employees | CRUD | CRUD (Manager and Staff only) | R (team) | - |
| Roles, permissions, module assignment | CRUD | R | - | - |
| 2FA policy and 2FA reset | RU | - | - | - |
| Notification templates | CRUD | CRUD | R | - |
| Business settings | RU | RU | - | - |
| Integration and security settings | RU | - | - | - |
| Audit log | RX | R | - | - |

In the CMS row, **A** means publish. Staff prepare drafts, and a Manager or Admin publishes them.

## 4. Protected rules

These cannot be switched off in the matrix:

1. Only a Superadmin can change roles, permissions, module assignments or 2FA policy.
2. An Admin cannot view, edit, disable or reset a Superadmin account beyond seeing its name.
3. Nobody can raise their own access.
4. The last active Superadmin cannot be disabled or demoted.
5. Nobody can edit or delete audit logs or stock movements.
6. A refund above the approval limit needs a different person from the one who requested it (A-012). A lone Superadmin may approve their own request with a written reason, which is highlighted in the audit log.
7. An order cannot be edited after its invoice is issued. Corrections use a credit note.

## 5. New employees and lost 2FA devices

- An Admin can create Manager and Staff accounts. Those accounts see nothing until a Superadmin assigns their modules.
- New employees receive a single-use invitation link and set their own password.
- An employee who loses their device uses a recovery code. Without one, a Superadmin resets their 2FA after confirming their identity.
- For the Superadmin, we recommend two separate Superadmin accounts held by trusted people, so one lost device cannot lock the business out.

## 6. How it is tested

An automated test runs every admin API route against every role, with and without module access, and with records inside and outside scope. A new route without a declared permission fails the build.

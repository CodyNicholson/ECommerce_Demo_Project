-- =====================================================================
-- Harbor & Pine Co. (demo) - user accounts and roles
-- One sign-in account per person, with a role that decides what they can do:
--   CUSTOMER  shop and manage their own account (linked to shop.customers)
--   EMPLOYEE  everything a customer can, plus view the analytics dashboard (linked to shop.employees)
--   ADMIN     everything, plus view users and change their roles
-- Permissions per role are defined in the DIL (model/UserDtos.kt) and served at GET /api/admin/v1/roles.
-- Demo-grade: there are no passwords; sign-in checks only that the email has an account.
--
-- Safe to run more than once. Apply to an existing database:
--   docker exec -i ecommerce-demo-db psql -U ecommerce -d ecommerce_demo < EcommerceDIL/Database/04_users.sql
-- =====================================================================

DO $$
BEGIN
    CREATE TYPE shop.user_role AS ENUM ('CUSTOMER', 'EMPLOYEE', 'ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS shop.users (
    user_id         SERIAL PRIMARY KEY,
    email           VARCHAR(200) NOT NULL,
    display_name    VARCHAR(130) NOT NULL,
    role            shop.user_role NOT NULL DEFAULT 'CUSTOMER',
    customer_id     INT UNIQUE REFERENCES shop.customers(customer_id),  -- shopping profile, if any
    employee_id     INT UNIQUE REFERENCES shop.employees(employee_id),  -- staff record, if any
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    role_updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON shop.users (lower(email));
CREATE INDEX IF NOT EXISTS ix_users_role ON shop.users (role);

-- Audit trail: every role change, who made it and why.
CREATE TABLE IF NOT EXISTS shop.user_role_changes (
    change_id   SERIAL PRIMARY KEY,
    user_id     INT NOT NULL REFERENCES shop.users(user_id),
    old_role    shop.user_role NOT NULL,
    new_role    shop.user_role NOT NULL,
    changed_by  VARCHAR(200) NOT NULL,
    reason      VARCHAR(300),
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_role_changes_user ON shop.user_role_changes (user_id, changed_at DESC);

-- ---------------------------------------------------------------------
-- Seed: every customer and employee gets an account; plus one demo admin.
-- ---------------------------------------------------------------------
INSERT INTO shop.users (email, display_name, role, customer_id, created_at, role_updated_at)
SELECT c.email, c.first_name || ' ' || c.last_name, 'CUSTOMER', c.customer_id, c.created_at, c.created_at
FROM shop.customers c
ON CONFLICT DO NOTHING;

INSERT INTO shop.users (email, display_name, role, employee_id, is_active, created_at, role_updated_at)
SELECT e.email, e.first_name || ' ' || e.last_name, 'EMPLOYEE', e.employee_id, e.is_active, e.hired_on::timestamptz, e.hired_on::timestamptz
FROM shop.employees e
ON CONFLICT DO NOTHING;

INSERT INTO shop.users (email, display_name, role)
VALUES ('admin@harborpine.example.com', 'Demo Admin', 'ADMIN')
ON CONFLICT DO NOTHING;

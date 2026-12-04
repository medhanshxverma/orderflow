"""Bootstrap registry privileges for the loopback listener after Django migrations."""

import psycopg


def main():
    with psycopg.connect() as conn:
        if not conn.execute(
            "SELECT 1 FROM pg_roles WHERE rolname='orderflow_app'"
        ).fetchone():
            conn.execute(
                "CREATE ROLE orderflow_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
            )
        conn.execute("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
        conn.execute("GRANT USAGE ON SCHEMA public TO orderflow_app")
        conn.execute(
            "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO orderflow_app"
        )
        conn.execute(
            "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO orderflow_app"
        )
        row = conn.execute(
            "SELECT rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname='orderflow_app'"
        ).fetchone()
        if any(row):
            raise RuntimeError(
                "Web database role has unexpected administrative privileges."
            )


if __name__ == "__main__":
    main()

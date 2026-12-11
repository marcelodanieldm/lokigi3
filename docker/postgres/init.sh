#!/bin/sh
# Corre una sola vez, al crear el volumen de Postgres.
# - lokigi_app: rol de la app, sin superusuario ni BYPASSRLS, así RLS aplica siempre.
# - n8n: base y rol propios para n8n, separados de los datos de Lokigi3.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE lokigi_app LOGIN PASSWORD '${APP_DB_PASSWORD}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE ROLE n8n LOGIN PASSWORD '${N8N_DB_PASSWORD}' NOSUPERUSER;
CREATE DATABASE n8n OWNER n8n;
REVOKE ALL ON DATABASE n8n FROM PUBLIC;
REVOKE CONNECT ON DATABASE ${POSTGRES_DB} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO lokigi_app;
SQL

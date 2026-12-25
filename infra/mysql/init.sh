#!/bin/bash
# Runs once, when the local database is first created.
# MySQL's start script may run this file inside its own shell, so strict mode stays in a subshell.
(
set -euo pipefail

MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot <<SQL
CREATE DATABASE healtheasy CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE healtheasy_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER 'healtheasy_migrator'@'%' IDENTIFIED BY '${MYSQL_MIGRATOR_PASSWORD}';
GRANT ALL PRIVILEGES ON healtheasy.* TO 'healtheasy_migrator'@'%';
GRANT ALL PRIVILEGES ON healtheasy_shadow.* TO 'healtheasy_migrator'@'%';

-- Phase 2 replaces this with table-level grants, so audit logs can only be added and read.
CREATE USER 'healtheasy_app'@'%' IDENTIFIED BY '${MYSQL_APP_PASSWORD}';
GRANT SELECT, INSERT, UPDATE, DELETE ON healtheasy.* TO 'healtheasy_app'@'%';
SQL
)

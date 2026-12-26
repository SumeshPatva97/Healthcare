#!/bin/bash
# Runs once, when the local database is first created.
# MySQL's start script may run this file inside its own shell, so strict mode stays in a subshell.
(
set -euo pipefail

MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot <<SQL
CREATE DATABASE healtheasy CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE healtheasy_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE healtheasy_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER 'healtheasy_migrator'@'%' IDENTIFIED BY '${MYSQL_MIGRATOR_PASSWORD}';
GRANT ALL PRIVILEGES ON healtheasy.* TO 'healtheasy_migrator'@'%' WITH GRANT OPTION;
GRANT ALL PRIVILEGES ON healtheasy_test.* TO 'healtheasy_migrator'@'%' WITH GRANT OPTION;
GRANT ALL PRIVILEGES ON healtheasy_shadow.* TO 'healtheasy_migrator'@'%';

-- Table rights are set by healthcare-api/scripts/apply-grants.ts after each migration.
CREATE USER 'healtheasy_app'@'%' IDENTIFIED BY '${MYSQL_APP_PASSWORD}';
GRANT USAGE ON *.* TO 'healtheasy_app'@'%';
SQL
)

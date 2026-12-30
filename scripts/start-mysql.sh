#!/bin/sh
set -eu
umask 077
if [ ! -d /var/lib/mysql/mysql ]; then
    mysqld --initialize-insecure --skip-log-bin
fi

# The socket volume is shared read-only with the web process. Rotate its password at every boot.
password=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
test "${#password}" = 64
cat >/tmp/bootstrap.sql <<SQL
ALTER USER 'root'@'localhost' IDENTIFIED WITH auth_socket;
CREATE USER IF NOT EXISTS 'stealth'@'localhost' IDENTIFIED BY '$password';
ALTER USER 'stealth'@'localhost' IDENTIFIED BY '$password';
CREATE DATABASE IF NOT EXISTS stealth CHARACTER SET utf8mb4;
CREATE TABLE IF NOT EXISTS stealth.workspaces (owner VARCHAR(64) PRIMARY KEY, revision BIGINT NOT NULL, manifest MEDIUMBLOB NOT NULL, bytes_used BIGINT NOT NULL, db_count INT NOT NULL) ENGINE=InnoDB;
GRANT SELECT, INSERT, UPDATE ON stealth.workspaces TO 'stealth'@'localhost';
GRANT CREATE, DROP, SELECT, INSERT, DELETE ON \`stealthdb%\`.* TO 'stealth'@'localhost';
CREATE USER IF NOT EXISTS 'mysql'@'localhost' IDENTIFIED WITH auth_socket;
GRANT SELECT ON \`stealth%\`.* TO 'mysql'@'localhost';
SQL
printf '%s' "$password" >/run/mysqld/client.tmp
chmod 444 /run/mysqld/client.tmp
mv -f /run/mysqld/client.tmp /run/mysqld/client
exec mysqld --skip-networking --mysqlx=OFF --skip-log-bin --local-infile=OFF \
    --secure-file-priv=NULL --plugin-load-add=auth_socket.so --init-file=/tmp/bootstrap.sql \
    --performance-schema=OFF --max-connections=16 --innodb-buffer-pool-size=64M \
    --innodb-redo-log-capacity=32M --max-execution-time=4000 --socket=/run/mysqld/mysql.sock \
    --pid-file=/run/mysqld/mysql.pid --skip-name-resolve

#!/bin/bash
# Fix Postgres configuration unquoted asterisk issue
sed -i "s/listen_addresses = \*/listen_addresses = '*'/g" /etc/postgresql/16/main/postgresql.conf
service postgresql start

#!/bin/sh
set -e

echo "Aplicando migraciones de Prisma..."
./node_modules/.bin/prisma migrate deploy

echo "Iniciando API de Gym Tonic..."
exec node dist/server.js

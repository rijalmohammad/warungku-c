#!/bin/sh
set -e

echo "[WarungKu] Menjalankan migrasi database..."
npx prisma migrate deploy

echo "[WarungKu] Menyalakan backend..."
exec node dist/src/server.js

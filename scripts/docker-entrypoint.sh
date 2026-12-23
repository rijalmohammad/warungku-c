#!/bin/sh
set -e

echo "[WarungKu] Menjalankan migrasi database..."
npx prisma migrate deploy

if [ "${SEED_DB:-false}" = "true" ]; then
  echo "[WarungKu] Mengisi data contoh (seed)..."
  npx tsx prisma/seed.ts
fi

echo "[WarungKu] Menyalakan backend..."
exec node dist/src/server.js

import 'dotenv/config';
import { loadConfig, ConfigLoadError } from '../config/loader.js';
import { ConfigValidationError } from '../config/validator.js';
import { createApp } from './app.js';

function bootstrap(): void {
  let loaded;
  try {
    loaded = loadConfig();
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      console.error('[WarungKu] Konfigurasi produk tidak valid, aplikasi dihentikan:');
      console.error(error.message);
      process.exit(1);
    }
    if (error instanceof ConfigLoadError) {
      console.error(`[WarungKu] ${error.message}`);
      process.exit(1);
    }
    throw error;
  }

  const { config, source } = loaded;
  const port = Number(process.env.PORT ?? 3000);
  const app = createApp({ config });

  app.listen(port, () => {
    console.log(`[WarungKu] Produk "${config.product}" aktif di http://localhost:${port}`);
    console.log(`[WarungKu] Konfigurasi: ${source}`);
    if (config.features.kitchenDisplay) {
      console.log('[WarungKu] Fitur layar dapur (KDS) aktif.');
    }
  });
}

bootstrap();
